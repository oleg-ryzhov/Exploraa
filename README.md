<p align="center"><img src="docs/images/icon.png" width="112" alt=""></p>
<h1 align="center">Exploraá</h1>
<p align="center">A file manager for the Mac that looks and works like Windows 11 File Explorer.</p>

![A folder in Exploraá](docs/images/details.png)

Exploraá takes over from Finder for everyday work with files. Once it is in the Applications folder, “Show in Finder” in other apps leads to Exploraá, and it starts with the Mac. Up to macOS 15, folders opened from other apps open in it too. The layout, the menus and the keyboard shortcuts are the ones you know from Windows, and a few things that are annoying in Finder or in Explorer itself are fixed.

**[Read the user guide](docs/USER_GUIDE.md)**

## What it fixes

| Problem | In Exploraá |
| --- | --- |
| Finder's preview is glitchy and hard to resize | A preview pane next to your files, as wide as you drag it. It keeps its width in every folder and after a restart. |
| Opening one photo shows only that photo | Open any picture, video or song and go through the whole folder with the arrow keys. Nothing to select first. |
| Older videos and music don't open in QuickTime | WMV, AVI, MKV, MPEG, camcorder files, WMA and more play in the same viewer. Nothing else to install. |
| No cut and paste for files in Finder's Edit menu | `Ctrl+X` and `Ctrl+V` move files. |
| Enter renames instead of opening | `Enter` opens and `F2` renames. |
| Finder mixes folders and files | Folders come first. You can turn this off. |
| Explorer hides file name extensions | They are shown by default. |
| Explorer doesn't show folder sizes | It can: turn on **Show folder sizes** in Settings. |
| Explorer opens some folders in the wrong view | Folders of photos open as thumbnails, everything else as a list. A view you pick for a folder is remembered. |
| Replacing a file by mistake loses the old one | The old file goes to the Trash, and `Ctrl+Z` brings it back. |
| Several copy questions at once | Questions are asked one at a time, and the rest of the copy can be paused or cancelled. |

## Features

- **Tabs and windows**, with reopening of closed tabs and, if you like, of last time's tabs
- **Eight views**, from extra large icons to details, with grouping, sorting and columns you can resize
- **Preview and details panes** for pictures, video, sound, PDF and text; Quick Look with the space bar
- **Viewer** for pictures, videos and music in its own window, with arrow keys, full screen, zoom, rotate, slide show and a filmstrip
- **Gallery** of the pictures in the folders you choose
- **Search as you type**, with filters such as `kind:photo size:>5mb date:2026-03`
- **Address bar** you can click through or type into
- **Undo and redo** for copying, moving, renaming, creating and deleting
- **Renaming many files** at once, with a preview of the new names
- **ZIP files**: make them and extract them
- **Drag and drop** to folders, tabs, the sidebar and other apps
- **Light and dark** themes, and window buttons on the right or the left
- **Private**: no account, no tracking, and no internet connection

| Photos and the preview pane | Viewer |
| --- | --- |
| ![Photo folder with the preview pane](docs/images/photos.png) | ![Viewer](docs/images/viewer.png) |
| **Right-click menu** | **Dark theme** |
| ![Right-click menu](docs/images/menu.png) | ![Home page in the dark theme](docs/images/dark.png) |

The screenshots were taken with a development build on Linux, so names such as “File system” differ slightly on a Mac.

## Install

Exploraá needs macOS 13 or later, on an Apple silicon or Intel Mac.

### Download

| **Apple menu › About This Mac** says | Download |
| --- | --- |
| **Chip** Apple M1, M2, M3 or later | [Exploraa-Apple-silicon.dmg](https://github.com/oleg-ryzhov/Exploraa/releases/latest/download/Exploraa-Apple-silicon.dmg) |
| **Processor** Intel | [Exploraa-Intel.dmg](https://github.com/oleg-ryzhov/Exploraa/releases/latest/download/Exploraa-Intel.dmg) |

Open the `.dmg` and drag Exploraá to Applications. If you open it straight from the `.dmg`, it offers to move itself there. To update, quit the app, do the same and choose **Replace**; your settings stay. All versions are on the [download page](https://github.com/oleg-ryzhov/Exploraa/releases).

The app is not notarized by Apple, so macOS blocks a downloaded copy the first time. To allow it, try to open it once, then go to **System Settings › Privacy & Security** and click **Open Anyway**. A copy you built yourself opens normally.

### Build it yourself

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
git clone https://github.com/oleg-ryzhov/Exploraa.git
```

```bash
cd Exploraa && npm install && npm run package
```

The first time, this also builds the converter for older video formats, which takes a few minutes. It needs Apple's command line tools (`xcode-select --install`), and [`nasm`](https://www.nasm.us) for an Intel build.

The app and a `.dmg` are now in the `dist` folder. Open the `.dmg` and drag Exploraá to Applications.

## Development

```bash
npm install
```

```bash
npm start
```

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app from the source |
| `npm test` | Tests copying, moving, undo and search |
| `npm run test:app` | Starts the real app and uses it with mouse and keyboard |
| `npm run test:mac` | Tests the parts that only exist on macOS |
| `npm run package` | Builds the app for this Mac; add `-- all` for both Apple silicon and Intel |
| `npm run icons` | Regenerates the toolbar icons |

The app is written in plain JavaScript on [Electron](https://www.electronjs.org), with no other libraries at run time and no build step. Video and sound that Electron can't play goes through a small [FFmpeg](https://ffmpeg.org) program inside the app, built by `scripts/ffmpeg.sh`.

| Folder | Contents |
| --- | --- |
| `src/main` | Files, clipboard, Trash, thumbnails, video conversion and settings |
| `src/renderer` | Everything you see: the window, views, panes, dialogs and the viewer |
| `src/shared` | File types and the search syntax |
| `test` | Tests |
| `docs` | User guide and pictures |

Icons are from Microsoft's Fluent System Icons. See [third-party notices](THIRD_PARTY_NOTICES.md). Exploraá is not made by or connected with Microsoft or Apple.
