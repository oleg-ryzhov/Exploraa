import { packager } from '@electron/packager';
await packager({ dir: 'probe/app', out: '/tmp/out', overwrite: true, platform: 'darwin', arch: process.arch, name: 'FolderProbe', appBundleId: 'io.github.oleg-ryzhov.folderprobe', electronVersion: '45.8.2', quiet: true,
  extendInfo: { CFBundleDocumentTypes: [{ CFBundleTypeName: 'Folder', CFBundleTypeRole: 'Viewer', LSHandlerRank: 'Alternate', LSItemContentTypes: ['public.folder'] }] } });
