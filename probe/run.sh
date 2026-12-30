#!/bin/bash
ID=io.github.oleg-ryzhov.folderprobe; APP=/Applications/FolderProbe.app
sw_vers | tr '\n' ' '; echo
sed -i '' "s/LSItemContentTypes: \['public.folder'\]/LSItemContentTypes: ['public.folder', 'public.volume']/" probe/pack.mjs
node probe/pack.mjs && cp -R /tmp/out/*/FolderProbe.app /Applications/ && codesign --force --deep --sign - $APP
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f $APP
mkdir -p "/tmp/tést dir/sub"
js() { osascript -l JavaScript -e "ObjC.import('AppKit'); ObjC.import('CoreServices'); ObjC.import('UniformTypeIdentifiers'); $1" 2>&1; }
who() { js "const ws=\$.NSWorkspace.sharedWorkspace; const f=(p)=>{const u=ws.URLForApplicationToOpenURL(\$.NSURL.fileURLWithPath(p)); return u.isNil()?'none':u.path.js}; ['/tmp/tést dir','/'].map(p=>p+' -> '+f(p)).join('\n')"; }
echo "== newer call, no answer wanted"
js "\$.NSWorkspace.sharedWorkspace.setDefaultApplicationAtURLToOpenContentTypeCompletionHandler(\$.NSURL.fileURLWithPath('$APP'), \$.UTType.typeWithIdentifier('public.folder'), null); delay(3); 'sent'"
who; screencapture -x /tmp/shot1.png
cat > /tmp/s.swift <<'S'
import AppKit; import UniformTypeIdentifiers
let ws = NSWorkspace.shared, app = URL(fileURLWithPath: "/Applications/FolderProbe.app")
for t in ["public.folder", "public.volume"] {
  let g = DispatchSemaphore(value: 0)
  ws.setDefaultApplication(at: app, toOpen: UTType(t)!) { e in print(t, e.map { "\($0)" } ?? "ok"); g.signal() }
  if g.wait(timeout: .now() + 8) == .timedOut { print(t, "no answer") }
}
S
echo "== newer call from Swift"; swift /tmp/s.swift; who; screencapture -x /tmp/shot2.png
echo "== older call, disks"; js "\$.LSSetDefaultRoleHandlerForContentType(\$('public.volume'), 0xFFFFFFFF, \$('$ID'))"; sleep 1; who
