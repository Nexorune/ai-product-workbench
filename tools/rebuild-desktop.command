#!/bin/zsh
# 重新构建桌面应用「AI 产品工坊」并安装。双击即可。
#
# 桌面版和网页版（127.0.0.1:8860）是两条独立的构建链，共用同一份界面源码：
#   网页版   → WorkbenchUi/out/renderer + WorkbenchCore/target/debug/workbenchcore
#   桌面版   → AI 产品工坊.app 内部的 app.asar + 自带的 bundled-workbenchcore
# 所以只跑 `bun run package` + `cargo build` 不会让桌面应用发生任何变化。
# 这个脚本走的是桌面版那条：编后端 → 打包进 app → 重新安装。
task_root="$(cd "$(dirname "$0")/.." && pwd)"
task_home="$(cd "$task_root/../.." && pwd)"
task_installer="$task_home/work/install-desktop.sh"
task_app="$task_root/WorkbenchUi/out/mac-arm64/WorkbenchUi.app"
# 本轮新增的界面文案，用来确认新代码真的进了构建产物。
task_marker='文档视图'

task_fail() {
  echo
  echo "✗ $1"
  echo
  echo '窗口不会自动关闭，方便你把上面的错误复制出来。'
  exit 1
}

# --- 找 bun：优先本项目自带的，其次 PM_BUN，最后 PATH ---------------------
task_bun="${PM_BUN:-$task_home/work/tools/node_modules/.bin/bun}"
if [[ ! -x "$task_bun" ]]; then
  task_bun="$(command -v bun || true)"
fi
[[ -n "$task_bun" && -x "$task_bun" ]] || task_fail '未找到 Bun。请按 docs/DEVELOPMENT.md 准备运行环境。'

# 打包器内部会再起一个 shell 执行 `bunx electron-vite build`，走的是 PATH 查找。
# bun 装在 work/tools/node_modules/.bin 下时那个目录通常不在 PATH 上，于是
# 报 `bunx: command not found`。用绝对路径调 bun 解决不了这一层，必须把它
# 所在目录放进 PATH，子进程才找得到同目录的 bunx。
task_bindir="$(cd "$(dirname "$task_bun")" && pwd)"
export PATH="$task_bindir:$PATH"
command -v bunx >/dev/null 2>&1 || task_fail "PATH 里找不到 bunx（已尝试 $task_bindir）。打包器需要它来执行 electron-vite。"

# --- 找 cargo：rustup 装在 ~/.cargo/bin，双击启动时未必在 PATH 里 ---------
task_cargo="$(command -v cargo || true)"
if [[ -z "$task_cargo" && -x "$HOME/.cargo/bin/cargo" ]]; then
  task_cargo="$HOME/.cargo/bin/cargo"
fi
[[ -n "$task_cargo" && -x "$task_cargo" ]] || task_fail '未找到 Cargo。请安装 Rust stable（https://rustup.rs）后重试。'

[[ -x "$task_installer" ]] || task_fail "找不到安装脚本：$task_installer"

echo "项目目录：$task_root"
echo "Bun：$task_bun"
echo "Cargo：$task_cargo"
echo

# --- 1/4 退出正在运行的应用 ------------------------------------------------
# 不先退出的话，正在运行的实例会占住老 bundle，ditto 覆盖会失败。
echo '[1/4] 退出正在运行的「AI 产品工坊」…'
pkill -f 'MacOS/WorkbenchUi' 2>/dev/null && sleep 2 || true
echo '      完成。'

# --- 2/4 后端 --------------------------------------------------------------
echo '[2/4] 编译后端（增量编译，只有改动过的 crate 会重编）…'
( cd "$task_root/WorkbenchCore" && "$task_cargo" +stable build --locked -p workbench-app --bin workbenchcore ) \
  || task_fail '后端编译失败，错误见上方输出。'
task_backend="$task_root/WorkbenchCore/target/debug/workbenchcore"
[[ -f "$task_backend" ]] || task_fail "后端编译没有产出二进制：$task_backend"
echo "      产出：$task_backend"

# --- 3/4 打包桌面应用 ------------------------------------------------------
# AIONUI_BACKEND_LOCAL_BINARY 是项目自带的机制（见 docs/DEVELOPMENT.md）：
# 打包时用这个本地二进制重新生成 resources/bundled-workbenchcore/，而不是去下载发布版。
# 不设它的话，打进 app 的会是 11 月那份旧后端，就地初始化功能依然不会生效。
echo '[3/4] 打包桌面应用（较慢，期间请勿关闭窗口）…'
( cd "$task_root/WorkbenchUi" && AIONUI_BACKEND_LOCAL_BINARY="$task_backend" "$task_bun" run build-mac:arm64 ) \
  || task_fail '打包失败，错误见上方输出。'

# --- 4/4 自检并安装 --------------------------------------------------------
echo '[4/4] 自检并安装…'
[[ -d "$task_app" ]] || task_fail "打包产物不存在：$task_app"
# app.asar 是归档，但里面的 UTF-8 文案是明文，可以直接搜。搜不到说明新界面
# 没进包，此时装上去只会让人再一次误以为「改了没用」，所以在这里拦住。
# electron-builder 返回后 asar 可能还没完全落盘，立刻 grep 会偶发读不到。
# 重试几次再判定失败，避免把一次成功的打包误报成“没覆盖到”。
task_marker_found=0
for task_try in {1..10}; do
  # `sync` flushes electron-builder's writes for this file; without it a 278MB
  # asar can still be mid-flush when the loop starts. `-a` keeps grep reading
  # the archive as text so a stray NUL byte cannot turn the match into a
  # "binary file matches" verdict, and LC_ALL=C matches the bytes as written.
  sync
  if LC_ALL=C grep -aqs "$task_marker" "$task_app/Contents/Resources/app.asar"; then
    task_marker_found=1
    break
  fi
  sleep 1
done
if [[ "$task_marker_found" -ne 1 ]]; then
  task_fail "应用包里没有找到本轮新增的界面文案「$task_marker」，构建可能没覆盖到。请把上面的输出发给我。"
fi
task_packed_backend="$task_app/Contents/Resources/bundled-workbenchcore/darwin-arm64/workbenchcore"
[[ -f "$task_packed_backend" ]] || task_fail "应用包里缺少后端二进制：$task_packed_backend"
if [[ "$task_packed_backend" -ot "$task_backend" ]]; then
  task_fail '应用包里的后端比刚编译出来的还旧，说明 AIONUI_BACKEND_LOCAL_BINARY 没有生效。'
fi
echo '      自检通过：新界面与新后端都已进入应用包。'

"$task_installer" || task_fail '安装失败，错误见上方输出。'

# 打包成功不等于安装成功：替换 /Applications 下的旧 app 可能因为权限、
# 或者还有实例占着 bundle 而失败。只验证打包产物，就会出现「脚本说成功、
# 打开应用还是旧界面」。所以这里直接验证最终那一份。
task_installed='/Applications/AI 产品工坊.app'
[[ -d "$task_installed" ]] || task_fail "安装后找不到 $task_installed"
if ! LC_ALL=C grep -aqs "$task_marker" "$task_installed/Contents/Resources/app.asar"; then
  task_fail "已安装的应用里仍然是旧界面。/Applications 下的旧版本没有被真正替换（权限不足，或仍有实例占用）。请把上面的输出发给我。"
fi
echo "      已安装版本自检通过：$task_installed"
echo
echo '✓ 完成。应用已重新安装并启动。'
echo '  新建项目弹窗里应当出现「直接使用所选文件夹 / 在所选文件夹中新建同名子文件夹」两个选项，'
echo '  以及一行实时的项目目录预览。'

# --- 5/5 同步网页版（仅当 8860 正在运行时）---------------------------------
# 桌面版和网页版共用同一份界面产物（WorkbenchUi/out/renderer，第 3 步重写过）和
# 同一份后端二进制（WorkbenchCore/target/debug/workbenchcore，第 2 步重编译过）。网页版
# 进程只在启动时加载后端，所以这里把它重启一次，让它用上刚编出来的代码；
# 网页版自己的数据目录 runtime/ 不动，也不碰桌面端数据。
task_web='http://127.0.0.1:8860/api/auth/status'
if curl --fail --silent --max-time 2 "$task_web" >/dev/null; then
  echo
  echo '[5/5] 网页版正在运行，重启以加载同一份新代码…'
  pkill -f "$task_root/tools/start-workbench.ts" 2>/dev/null || pkill -f 'tools/start-workbench.ts' 2>/dev/null || true
  for task_attempt in {1..15}; do
    curl --fail --silent --max-time 2 "$task_web" >/dev/null || break
    sleep 1
  done
  if curl --fail --silent --max-time 2 "$task_web" >/dev/null; then
    echo '      ⚠ 网页版没能停下来，跳过自动重启；请手动运行 tools/rebuild-web.command。'
  else
    python3 - "$task_root" "$task_bun" <<'PY'
import os, subprocess, sys
root, bun = sys.argv[1:]
os.makedirs(os.path.join(root, 'runtime'), exist_ok=True)
with open(os.path.join(root, 'runtime', 'launcher.log'), 'wb') as log:
    subprocess.Popen(
        [bun, 'tools/start-workbench.ts'], cwd=root,
        stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
        start_new_session=True,
    )
PY
    for task_attempt in {1..30}; do
      curl --fail --silent --max-time 2 "$task_web" >/dev/null && break
      sleep 1
    done
    if curl --fail --silent --max-time 2 "$task_web" >/dev/null; then
      echo '      网页版已用新代码重启（数据目录仍是 runtime/，未动桌面端数据）。'
    else
      echo '      ⚠ 网页版没有重新起来：请手动运行 tools/start-workbench.command，或看 runtime/launcher.log。'
    fi
  fi
else
  echo
  echo '[5/5] 网页版当前没在运行，跳过重启；下次启动就会读到这份新代码。'
fi
