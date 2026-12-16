import { describe, expect, it, vi } from 'vitest';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { prepareWorkbenchCore } = require('../../../packages/shared-scripts/src/prepare-workbenchcore');

describe('prepare-workbenchcore local bundle input', () => {
  it('rejects an unconfigured remote source before creating an output directory', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'workbench-backend-source-'));
    vi.stubEnv('PM_WORKBENCH_BACKEND_REPO', '');
    vi.stubEnv('AIONUI_BACKEND_LOCAL_BUNDLE_DIR', '');
    vi.stubEnv('AIONUI_BACKEND_LOCAL_BINARY', '');
    try {
      expect(() => prepareWorkbenchCore({ projectRoot: tmp, platform: 'win32', arch: 'x64' })).toThrow(
        /PM_WORKBENCH_BACKEND_REPO/
      );
      expect(existsSync(join(tmp, 'resources'))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects an unsafe remote repository before invoking external commands', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'workbench-backend-source-'));
    vi.stubEnv('PM_WORKBENCH_BACKEND_REPO', 'owner/repo;echo unsafe');
    vi.stubEnv('AIONUI_BACKEND_LOCAL_BUNDLE_DIR', '');
    vi.stubEnv('AIONUI_BACKEND_LOCAL_BINARY', '');
    try {
      expect(() => prepareWorkbenchCore({ projectRoot: tmp, platform: 'win32', arch: 'x64' })).toThrow(
        /PM_WORKBENCH_BACKEND_REPO/
      );
    } finally {
      vi.unstubAllEnvs();
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('hard fails local bundle input that lacks managed-resources manifest', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'workbench-local-bundle-'));
    const projectRoot = join(tmp, 'project');
    const localBundle = join(tmp, 'bundle');
    mkdirSync(join(localBundle, 'managed-resources'), { recursive: true });
    writeFileSync(join(localBundle, 'workbenchcore.exe'), '');

    const previous = process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR;
    process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR = localBundle;
    try {
      expect(() =>
        prepareWorkbenchCore({
          projectRoot,
          platform: 'win32',
          arch: 'x64',
          version: 'v0.1.46',
        })
      ).toThrow(/managed-resources\/manifest\.json/);
    } finally {
      if (previous === undefined) delete process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR;
      else process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR = previous;
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it.skipIf(process.platform === 'win32')('preserves relative symlinks in managed runtimes', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'workbench-local-bundle-links-'));
    const projectRoot = join(tmp, 'project');
    const localBundle = join(tmp, 'bundle');
    const nodeRoot = join(localBundle, 'managed-resources', 'node', 'node-v24.11.0-darwin-arm64');
    mkdirSync(join(nodeRoot, 'bin'), { recursive: true });
    writeFileSync(join(localBundle, 'workbenchcore'), '');
    writeFileSync(join(nodeRoot, 'bin', 'node'), '');
    symlinkSync('node', join(nodeRoot, 'bin', 'npm'));
    writeFileSync(
      join(localBundle, 'managed-resources', 'manifest.json'),
      JSON.stringify({
        schemaVersion: 2,
        runtimeKey: 'darwin-arm64',
        node: {
          version: '24.11.0',
          root: 'node/node-v24.11.0-darwin-arm64',
          executable: 'bin/node',
        },
        clis: [],
      })
    );

    const previous = process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR;
    process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR = localBundle;
    try {
      prepareWorkbenchCore({
        projectRoot,
        platform: 'darwin',
        arch: 'arm64',
        version: 'latest',
      });

      expect(
        JSON.parse(readFileSync(join(projectRoot, 'resources/bundled-workbenchcore/darwin-arm64/manifest.json'), 'utf8'))
          .version
      ).toBe('local');

      expect(
        readlinkSync(
          join(
            projectRoot,
            'resources',
            'bundled-workbenchcore',
            'darwin-arm64',
            'managed-resources',
            'node',
            'node-v24.11.0-darwin-arm64',
            'bin',
            'npm'
          )
        )
      ).toBe('node');
    } finally {
      if (previous === undefined) delete process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR;
      else process.env.AIONUI_BACKEND_LOCAL_BUNDLE_DIR = previous;
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
