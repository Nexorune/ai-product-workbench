import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startWebHost } from '../WorkbenchUi/packages/web-host/src/index.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Deployment overrides. Every default reproduces the local loopback workbench
 * (127.0.0.1:8860, ./runtime, local auth bypass); a public deployment sets the
 * PM_* / PORT variables instead of editing this file:
 *
 *   PORT             listen port                          (default 8860)
 *   PM_DATA_DIR      data + projects directory            (default ./runtime)
 *   PM_ALLOW_REMOTE  "true" → bind 0.0.0.0, LAN reachable  (default false)
 *   PM_LOCAL_AUTH    "false" → backend runs WITHOUT --local, real accounts
 *                    and JWT are enforced                (default true)
 *   PM_WORKBENCHCORE_BIN  path to the workbenchcore binary          (default debug build)
 *   PM_STATIC_DIR    built renderer directory             (default out/renderer)
 */
const envFlag = (name: string, fallback: boolean): boolean => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return !['0', 'false', 'off', 'no'].includes(raw.trim().toLowerCase());
};
const port = Number(process.env.PORT || process.env.PM_PORT || 8860);
const dataDir = process.env.PM_DATA_DIR ? path.resolve(process.env.PM_DATA_DIR) : path.join(root, 'runtime');
const allowRemote = envFlag('PM_ALLOW_REMOTE', false);
// The local bypass accepts any non-empty placeholder password. It is correct
// for a loopback workbench and unacceptable for anything reachable over a
// network, so a public deployment must set PM_LOCAL_AUTH=false and bootstrap a
// real account first (`workbenchcore user set-password --password-stdin`).
const localAuth = envFlag('PM_LOCAL_AUTH', true);
const workDir = path.join(dataDir, 'projects');
const backend = process.env.PM_WORKBENCHCORE_BIN
  ? path.resolve(process.env.PM_WORKBENCHCORE_BIN)
  : path.join(root, 'WorkbenchCore/target/debug/workbenchcore');
const staticDir = process.env.PM_STATIC_DIR
  ? path.resolve(process.env.PM_STATIC_DIR)
  : path.join(root, 'WorkbenchUi/out/renderer');
if (!fs.existsSync(backend) || !fs.existsSync(path.join(staticDir, 'index.html'))) {
  throw new Error('Build WorkbenchCore and WorkbenchUi before starting the workbench. See docs/DEVELOPMENT.md.');
}
fs.mkdirSync(workDir, { recursive: true });
process.env.AIONUI_LOG_LEVEL ??= 'info';
const host = await startWebHost({
  app: { version: '0.2.2', isPackaged: false, resourcesPath: root, userDataPath: dataDir },
  staticDir,
  port,
  allowRemote,
  local: localAuth,
  dataDir,
  logDir: path.join(dataDir, 'logs'),
  dirs: { cacheDir: dataDir, workDir, logDir: path.join(dataDir, 'logs') },
  backend: { kind: 'ownBackend', resolveBackend: () => backend },
});
// Seed only the fresh, isolated WebUI account; never reset existing credentials.
const auth = (await fetch(`http://127.0.0.1:${host.backendPort}/api/auth/status`).then((r) => r.json())) as
  | { needs_setup?: boolean }
  | { data?: { needs_setup?: boolean } };
const needsSetup = (auth as { needs_setup?: boolean }).needs_setup ?? (auth as { data?: { needs_setup?: boolean } }).data?.needs_setup ?? false;
if (localAuth) {
  if (needsSetup) {
    const response = await fetch(`http://127.0.0.1:${host.backendPort}/api/webui/reset-password`, {
      method: 'POST',
    });
    const payload = (await response.json()) as { data?: { new_password?: string } };
    const password = payload.data?.new_password;
    if (!response.ok || !password) {
      await host.stop();
      throw new Error('Initial local account setup failed.');
    }
    const user = (await fetch(
      `http://127.0.0.1:${host.backendPort}/api/auth/internal/users/system`
    ).then((r) => r.json())) as { data?: { username?: string } };
    const credentials = path.join(dataDir, 'local-login.json');
    fs.writeFileSync(credentials, JSON.stringify({ username: user.data?.username || 'admin', password }), { mode: 0o600 });
    console.log(`Initial local login saved privately: ${credentials}`);
  }
} else if (needsSetup) {
  // Public mode: `/api/webui/reset-password` is local-only on purpose, so a
  // node without an account would serve a login page nobody can pass. Stop
  // with the fix instead of pretending to be up.
  await host.stop();
  throw new Error(
    'WebUI account is not bootstrapped. Run `workbenchcore --data-dir <data-dir> user set-password --password-stdin` first ' +
      '(the container entrypoint does this when PM_ADMIN_PASSWORD is set).'
  );
}
console.log(`Product manager workbench: ${host.localUrl}`);
console.log(`Project data: ${dataDir}`);
console.log(
  `Auth: ${localAuth ? 'local bypass (loopback only)' : 'WebUI account required'}${allowRemote ? ', remote access ON' : ''}`
);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  // Browser WebSockets can keep the HTTP close pending. The backend observes
  // parent-pid, so exiting also ends its managed process without leaving a peer.
  const deadline = setTimeout(() => process.exit(0), 3000);
  await host.stop();
  clearTimeout(deadline);
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
