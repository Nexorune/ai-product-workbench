#!/bin/zsh
set -e
task_root="$(cd "$(dirname "$0")/.." && pwd)"
task_bun="${PM_BUN:-$task_root/../../work/tools/node_modules/.bin/bun}"
if [[ ! -x "$task_bun" ]]; then
  task_bun="$(command -v bun || true)"
fi
if [[ -z "$task_bun" || ! -x "$task_bun" ]]; then
  echo '未找到 Bun。请按 docs/DEVELOPMENT.md 准备运行环境。'
  exit 1
fi
cd "$task_root"
task_url='http://127.0.0.1:8860'
if ! curl --fail --silent --max-time 2 "$task_url/api/auth/status" >/dev/null; then
  mkdir -p "$task_root/runtime"
  # Give the web host its own OS session, independent of the launcher's process group.
  python3 - "$task_root" "$task_bun" <<'PYTHON'
import os
import subprocess
import sys
root, bun = sys.argv[1:]
with open(os.path.join(root, 'runtime', 'launcher.log'), 'wb') as log:
    subprocess.Popen(
        [bun, 'tools/start-workbench.ts'], cwd=root,
        stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
        start_new_session=True,
    )
PYTHON
fi
for task_attempt in {1..30}; do
  if curl --fail --silent --max-time 2 "$task_url/api/auth/status" >/dev/null; then
    echo '工作台已在后台运行，可以关闭此窗口。'
    # 重新构建之后必须先停再起：本脚本开头的 curl 探测一旦成功就复用旧进程，
    # 新构建不会被加载。
    echo '停止请运行 tools/stop-workbench.command（重新构建后也要先停再起）。'
    open "$task_url/#/guid"
    exit 0
  fi
  sleep 1
done
echo "启动失败，请查看 $task_root/runtime/launcher.log"
exit 1
