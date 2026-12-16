#!/bin/zsh
# 停止工作台。
#
# 启动器用 start_new_session 把服务脱离了自己的进程组，所以关掉启动窗口
# 并不会结束服务：它会一直占着 8860、持有 SQLite 实例锁，直到重启电脑。
# 更要紧的是 start-workbench.command 会先探测 8860，端口通就复用旧进程——
# 重新构建之后若不先停掉，看到的仍然是旧版本。
set -e
task_root="$(cd "$(dirname "$0")/.." && pwd)"
task_url='http://127.0.0.1:8860'

if ! curl --fail --silent --max-time 2 "$task_url/api/auth/status" >/dev/null; then
  echo '工作台没有在运行。'
  exit 0
fi

# 只结束本目录下的那个启动进程，避免误杀同名的其他项目。
# 后端 workbenchcore 自己监控父进程，父进程退出后会跟着结束。
pkill -f "$task_root/tools/start-workbench.ts" 2>/dev/null || pkill -f 'tools/start-workbench.ts' 2>/dev/null || true

for task_attempt in {1..15}; do
  if ! curl --fail --silent --max-time 2 "$task_url/api/auth/status" >/dev/null; then
    echo '工作台已停止，可以关闭此窗口。'
    exit 0
  fi
  sleep 1
done

echo '未能在 15 秒内停止。占用 8860 的进程：'
lsof -nP -iTCP:8860 -sTCP:LISTEN || true
echo "可手动结束后重试，或查看 $task_root/runtime/launcher.log"
exit 1
