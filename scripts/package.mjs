// Builds Exploraá.app into dist/.   npm run package [-- arm64|x64|all]
// On a Mac it also signs the app for this computer ("ad hoc") and makes a .dmg.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
const asked = process.argv[2] || (process.platform === 'darwin' ? process.arch : 'all');
const access = (what) => `Exploraá shows and organises the files in ${what}.`;

const archs = asked === 'all' ? ['arm64', 'x64'] : [asked], mac = process.platform === 'darwin';
// Plays the formats the built-in player can't. It can only be built on a Mac.
if (mac) for (const arch of archs) execFileSync(path.join(root, 'scripts/ffmpeg.sh'), [arch], { stdio: 'inherit' });
else console.warn('Not on a Mac: this app is built without the converter for older video and sound formats.');

const folders = await packager({
  dir: root, out: path.join(root, 'dist'), overwrite: true, platform: 'darwin', arch: archs,
  name: 'Exploraá', executableName: 'Exploraa', appBundleId: 'io.github.oleg-ryzhov.exploraa', appCategoryType: 'public.app-category.utilities',
  appVersion: pkg.version, icon: path.join(root, 'build/icon.icns'), asar: true, quiet: true,
  ignore: [/^\/(dist|docs|test|scripts|build|vendor|node_modules|\.github)($|\/)/, /^\/(\.git|\.gitignore|package-lock\.json|README\.md|THIRD_PARTY_NOTICES\.md)$/, /\.log$/],
  extraResource: [path.join(root, 'THIRD_PARTY_NOTICES.md'), ...(mac ? [path.join(root, 'vendor/FFMPEG-LICENSE.txt')] : [])],
  extendInfo: {
    CFBundleDocumentTypes: [{ CFBundleTypeName: 'Folder', CFBundleTypeRole: 'Viewer', LSHandlerRank: 'Alternate', LSItemContentTypes: ['public.folder'] }],
    NSDesktopFolderUsageDescription: access('your Desktop folder'),
    NSDocumentsFolderUsageDescription: access('your Documents folder'),
    NSDownloadsFolderUsageDescription: access('your Downloads folder'),
    NSRemovableVolumesUsageDescription: access('USB sticks and external disks'),
    NSNetworkVolumesUsageDescription: access('network disks'),
  },
});

for (const folder of folders) {
  // Looked up rather than spelled out: the á can be stored in two ways.
  const app = path.join(folder, fs.readdirSync(folder).find((n) => n.endsWith('.app'))), arch = path.basename(folder).split('-').at(-1);
  // The packager puts the executable's name here, whatever extendInfo says.
  const plist = path.join(app, 'Contents/Info.plist'), info = fs.readFileSync(plist, 'utf8');
  const named = info.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/, '$1Exploraá');
  if (named === info) throw new Error('Info.plist has no display name to change');
  fs.writeFileSync(plist, named);
  // Comes with the downloaded Electron, next to the app.
  fs.copyFileSync(path.join(folder, 'LICENSES.chromium.html'), path.join(app, 'Contents/Resources/LICENSES.chromium.html'));
  if (mac) {
    const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
    const converter = path.join(app, 'Contents/MacOS/ffmpeg');
    fs.copyFileSync(path.join(root, `vendor/ffmpeg-${arch}`), converter); fs.chmodSync(converter, 0o755);
    run('/usr/bin/codesign', '--force', '--sign', '-', converter);
    run('/usr/bin/codesign', '--force', '--deep', '--sign', '-', app);
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', app);
    const dmg = path.join(root, 'dist', `Exploraa-${pkg.version}-${arch}.dmg`), stage = path.join(root, 'dist', `dmg-${arch}`);
    fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(stage);
    run('/usr/bin/ditto', app, path.join(stage, 'Exploraá.app'));
    fs.symlinkSync('/Applications', path.join(stage, 'Applications'));
    // Now and then the disk image is still in use by another part of macOS. A moment later it works.
    for (let tries = 1; ; tries++) {
      try { run('/usr/bin/hdiutil', 'create', '-ov', '-format', 'UDZO', '-volname', 'Exploraá', '-srcfolder', stage, dmg); break; } catch (e) {
        if (tries === 5) throw e;
        await new Promise((r) => setTimeout(r, tries * 3000));
      }
    }
    run('/usr/bin/hdiutil', 'verify', '-quiet', dmg);
    fs.rmSync(stage, { recursive: true, force: true });
    console.log(dmg);
  }
  console.log(app);
}
