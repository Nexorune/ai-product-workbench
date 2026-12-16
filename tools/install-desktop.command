#!/bin/zsh
# 把已经打包好的桌面应用装进 /Applications，并验证装的确实是新版本。
#
# 什么时候用：打包已经成功（out/mac-arm64/WorkbenchUi.app 是新的），只是没装上，
# 或者装完打开还是旧界面。不需要重新编译，几十秒就能跑完。
# 要连编译一起重来，用同目录的 rebuild-desktop.command。
task_root="$(cd "$(dirname "$0")/.." && pwd)"
task_home="$(cd "$task_root/../.." && pwd)"
task_installer="$task_home/work/install-desktop.sh"
task_app="$task_root/WorkbenchUi/out/mac-arm64/WorkbenchUi.app"
task_installed='/Applications/AI 产品工坊.app'
# 本轮新增的界面文案，用来判断某一份产物是新是旧。
task_marker='直接使用所选文件夹'

task_fail() {
  echo
  echo "✗ $1"
  echo
  echo '窗口不会自动关闭，方便你把上面的错误复制出来。'
  exit 1
}

[[ -x "$task_installer" ]] || task_fail "找不到安装脚本：$task_installer"
[[ -d "$task_app" ]] || task_fail "没有打包产物：$task_app。请先跑 rebuild-desktop.command。"

# --- 1/3 先确认要装的那份是新的 -------------------------------------------
# 装一份旧的上去，只会让人再确认一遍「改了没用」，所以先验来源。
echo '[1/3] 检查待安装的应用包…'
grep -qs "$task_marker" "$task_app/Contents/Resources/app.asar" \
  || task_fail "打包产物里没有新界面文案「$task_marker」，它本身就是旧的。请先跑 rebuild-desktop.command 重新打包。"
echo "      来源是新版本：$task_app"

# --- 2/3 退出后安装 --------------------------------------------------------
# 还在运行的实例会占住旧 bundle，导致替换失败。
echo '[2/3] 退出正在运行的应用并安装…'
pkill -f 'MacOS/WorkbenchUi' 2>/dev/null && sleep 2 || true
"$task_installer" || task_fail '安装失败，错误见上方输出。常见原因：/Applications 下的旧版本仍被占用，或权限不足。'

# --- 3/3 验证最终那一份 ----------------------------------------------------
# 只验打包产物是不够的：你真正打开的是 /Applications 里这一份。
echo '[3/3] 验证已安装的版本…'
[[ -d "$task_installed" ]] || task_fail "安装后找不到 $task_installed"
grep -qs "$task_marker" "$task_installed/Contents/Resources/app.asar" \
  || task_fail "已安装的应用里仍然是旧界面，说明替换没有真正生效。请把上面的输出发给我。"

echo
echo '✓ 完成。已安装的就是新版本，应用已启动。'
echo '  新建项目弹窗里应当出现「直接使用所选文件夹 / 在所选文件夹中新建同名子文件夹」'
echo '  两个选项，以及一行实时的项目目录预览。'
echo
echo '  如果打开后仍是旧界面，说明你看到的是没退干净的旧窗口：'
echo '  按 ⌘Q 彻底退出（不是关窗口），再从启动台打开。'
