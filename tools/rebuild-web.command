#!/bin/zsh
# 重新构建并重启【网页版】工作台（http://127.0.0.1:8860）。双击即可。
#
# ⚠️ 这个脚本只更新网页版。如果你平时用的是桌面应用「AI 产品工坊」
#    （/Applications 里那个，桌面上有快捷方式），请改用同目录下的
#    rebuild-desktop.command —— 两者是独立的构建链，互不影响。
#
# 为什么需要这一步：网页版跑的是 WorkbenchUi/out/renderer 里的产物和
# WorkbenchCore/target/debug/workbenchcore 这个二进制，改了源码不重新编译是不会生效的。
# 而 start-workbench.command 开头会探测 8860，端口通就复用旧进程，
# 所以顺序必须是「先停 → 再编译 → 再起」。
task_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$task_root"

task_fail() {
  echo
  echo "✗ $1"
  echo
  echo '窗口不会自动关闭，方便你把上面的错误复制出来。'
  exit 1
}

# --- 找 bun：优先本项目自带的，其次 PM_BUN，最后 PATH ---------------------
task_bun="${PM_BUN:-$task_root/../../work/tools/node_modules/.bin/bun}"
if [[ ! -x "$task_bun" ]]; then
  task_bun="$(command -v bun || true)"
fi
[[ -n "$task_bun" && -x "$task_bun" ]] || task_fail '未找到 Bun。请按 docs/DEVELOPMENT.md 准备运行环境。'

# --- 找 cargo：rustup 默认装在 ~/.cargo/bin，双击启动时未必在 PATH 里 -----
task_cargo="$(command -v cargo || true)"
if [[ -z "$task_cargo" && -x "$HOME/.cargo/bin/cargo" ]]; then
  task_cargo="$HOME/.cargo/bin/cargo"
fi
[[ -n "$task_cargo" && -x "$task_cargo" ]] || task_fail '未找到 Cargo。请安装 Rust stable（https://rustup.rs）后重试。'

echo "项目目录：$task_root"
echo "Bun：$task_bun"
echo "Cargo：$task_cargo"
echo

# --- 1/4 停止 --------------------------------------------------------------
echo '[1/4] 停止正在运行的工作台…'
if curl --fail --silent --max-time 2 'http://127.0.0.1:8860/api/auth/status' >/dev/null; then
  pkill -f "$task_root/tools/start-workbench.ts" 2>/dev/null || pkill -f 'tools/start-workbench.ts' 2>/dev/null || true
  for task_attempt in {1..15}; do
    curl --fail --silent --max-time 2 'http://127.0.0.1:8860/api/auth/status' >/dev/null || break
    sleep 1
  done
  if curl --fail --silent --max-time 2 'http://127.0.0.1:8860/api/auth/status' >/dev/null; then
    echo '占用 8860 的进程：'
    lsof -nP -iTCP:8860 -sTCP:LISTEN || true
    task_fail '未能停止旧服务。手动结束上面的进程后重试。'
  fi
  echo '      已停止。'
else
  echo '      本来就没在运行。'
fi

# --- 2/4 前端 --------------------------------------------------------------
echo '[2/4] 编译界面（几分钟，期间请勿关闭窗口）…'
( cd "$task_root/WorkbenchUi" && "$task_bun" run package ) || task_fail '界面编译失败，错误见上方输出。'

# --- 3/4 后端 --------------------------------------------------------------
echo '[3/4] 编译后端（增量编译，只有改动过的 crate 会重编）…'
( cd "$task_root/WorkbenchCore" && "$task_cargo" +stable build --locked -p workbench-app --bin workbenchcore ) \
  || task_fail '后端编译失败，错误见上方输出。'

# --- 4/4 自检并启动 --------------------------------------------------------
echo '[4/4] 自检并启动…'
# 构建产物里应当能搜到本轮新增的界面文案。搜不到说明编译没真正覆盖到，
# 此时直接启动会让人误以为“改了没用”，所以在这里拦住。
if ! grep -rqs '直接使用所选文件夹' "$task_root/WorkbenchUi/out/renderer"; then
  task_fail '界面产物里没有找到本轮新增的文案，构建可能没有覆盖到。请把上面的输出发给我。'
fi
echo '      自检通过：新界面文案已进入构建产物。'
exec "$task_root/tools/start-workbench.command"
