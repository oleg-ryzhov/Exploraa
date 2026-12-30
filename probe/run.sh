#!/bin/bash
# What does macOS do when another app is set as the one for folders?
ID=io.github.oleg-ryzhov.folderprobe; APP=/Applications/FolderProbe.app
sw_vers | tr '\n' ' '; echo
node probe/pack.mjs && cp -R /tmp/out/*/FolderProbe.app /Applications/ && codesign --force --deep --sign - $APP
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f $APP
mkdir -p "/tmp/tést dir/sub"; echo hi > "/tmp/tést dir/file.txt"
js() { osascript -l JavaScript -e "ObjC.import('AppKit'); ObjC.import('CoreServices'); $1" 2>&1; }
who() { js "const ws=\$.NSWorkspace.sharedWorkspace; const f=(p)=>{const u=ws.URLForApplicationToOpenURL(\$.NSURL.fileURLWithPath(p)); return u.isNil()?'none':u.path.js}; ['/tmp/tést dir','/Volumes','/','/Applications/Safari.app','/System/Library/Frameworks/AppKit.framework'].map(p=>p+' -> '+f(p)).join('\n')"; }
kill_app() { pkill -x FolderProbe; sleep 1; rm -f /tmp/probe.log /tmp/ae.txt; }
start() { open --env AEDebugReceives=1 --stderr /tmp/ae.txt $APP; sleep 5; echo "-- started: $(cat /tmp/probe.log | tr '\n' '|')"; : > /tmp/probe.log; : > /tmp/ae.txt; }
seen() { sleep 4; echo "  log: $(cat /tmp/probe.log 2>/dev/null | tr '\n' '|')"; grep -vE '^\s*$' /tmp/ae.txt 2>/dev/null | cut -c1-300 | head -${1:-14} | sed 's/^/  ae: /'; echo "  running: $(pgrep -x FolderProbe | tr '\n' ' ')"; : > /tmp/probe.log 2>/dev/null; : > /tmp/ae.txt 2>/dev/null; }
reveal() { js "\$.NSWorkspace.sharedWorkspace.activateFileViewerSelectingURLs(\$([\$.NSURL.fileURLWithPath('/tmp/tést dir/file.txt')]))"; }
selectold() { js "\$.NSWorkspace.sharedWorkspace.selectFileInFileViewerRootedAtPath('/tmp/tést dir/file.txt', '')"; }
echo "== before"; who
echo "== set the app for folders"
time js "\$.LSSetDefaultRoleHandlerForContentType(\$('public.folder'), 0xFFFFFFFF, \$('$ID'))"
sleep 2; who; screencapture -x /tmp/shot1.png
defaults read com.apple.LaunchServices/com.apple.launchservices.secure LSHandlers 2>&1 | grep -B3 -A6 -i folder
kill_app
echo "== open a folder, app not running"; open "/tmp/tést dir"; seen
kill_app; start
echo "== open a folder, app running"; open "/tmp/tést dir"; seen
echo "== reveal without NSFileViewer"; reveal; seen
defaults write -g NSFileViewer -string $ID
echo "== reveal, app running"; reveal; seen 40
echo "== older reveal, app running"; selectold; seen 40
echo "== open -R, app running"; open -R "/tmp/tést dir/file.txt"; seen 40
echo "== reveal a folder"; open -R "/tmp/tést dir/sub"; seen 14
kill_app
echo "== reveal, app not running"; reveal; sleep 3; seen
echo "== Finder opens a folder itself"; osascript -e 'tell application "Finder" to open (POSIX file "/tmp/tést dir" as alias)' 2>&1; seen
echo "== open with Finder by name"; open -b com.apple.finder "/tmp/tést dir"; seen
echo "== show in Finder on purpose"; js "\$.NSWorkspace.sharedWorkspace.openURLsWithApplicationAtURLConfigurationCompletionHandler(\$([\$.NSURL.fileURLWithPath('/tmp/tést dir/file.txt')]), \$.NSURL.fileURLWithPath('/System/Library/CoreServices/Finder.app'), \$.NSWorkspaceOpenConfiguration.configuration, null)"; seen 3
osascript -e 'tell application "Finder" to get POSIX path of (target of front window as alias)' 2>&1
echo "== login item"; kill_app; touch /tmp/login; start; rm /tmp/login
echo "== app deleted without switching back"; kill_app; mv $APP /tmp/gone.app; mv /tmp/gone.app /tmp/gone; rm -rf /tmp/gone; sleep 2; who; osascript -e 'tell application "Finder" to close windows' 2>&1; open "/tmp/tést dir"; echo "open: $?"; sleep 2; osascript -e 'tell application "Finder" to get name of windows' 2>&1; osascript -e 'tell application "Finder" to close windows' 2>&1; reveal; sleep 2; echo "after reveal:"; osascript -e 'tell application "Finder" to get name of windows' 2>&1
echo "== back to Finder"; js "\$.LSSetDefaultRoleHandlerForContentType(\$('public.folder'), 0xFFFFFFFF, \$('com.apple.finder'))"; defaults delete -g NSFileViewer; sleep 1; who
screencapture -x /tmp/shot2.png
