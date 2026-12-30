# Exploraá user guide

- [In one minute](#in-one-minute)
- [First start](#first-start)
- [The window](#the-window)
- [Opening and moving around](#opening-and-moving-around)
- [Tabs and windows](#tabs-and-windows)
- [Selecting](#selecting)
- [Copying, moving and deleting](#copying-moving-and-deleting)
- [Renaming](#renaming)
- [Views, sorting and columns](#views-sorting-and-columns)
- [Preview and details panes](#preview-and-details-panes)
- [Pictures, videos and music](#pictures-videos-and-music)
- [Search](#search)
- [ZIP files](#zip-files)
- [Settings](#settings)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Keys that macOS uses itself](#keys-that-macos-uses-itself)
- [Problems and answers](#problems-and-answers)
- [Limits](#limits)

## In one minute

- **See a file without opening it:** click it once. It appears in the pane on the right. Drag the left edge of that pane to make it as big as you like. `Alt+P` hides it and brings it back.
- **Open a picture, video or song in its own window:** double-click it.
- **Go to the next or previous file there:** press `→` or `←`. `Esc` closes the window.
- **Everything else** works as in Windows: `Ctrl+C`, `Ctrl+V`, `Ctrl+Z`, `F2` to rename, `Delete` to delete. Press `F1` to see all shortcuts.

## First start

1. Install the app as described in the [README](../README.md#install) and open it. If you open it straight from the download, it offers to move itself to Applications. Click **Move to Applications**.
2. macOS asks for permission the first time you open Desktop, Documents, Downloads or an external disk. Click **Allow**.
3. Recommended: turn on **Full Disk Access**. Without it, macOS hides the contents of the Trash from every app except Finder, so the Trash page stays empty and undoing a deletion may not work. Open **··· › Settings › Permissions › Open System Settings**, and turn on Exploraá in the list. Then quit Exploraá and open it again. The Home page reminds you while this permission is missing. If you'd rather not turn it on, close the reminder and it stays away.

From then on, Exploraá takes over from Finder by itself. There is nothing to set up, and it shows all your files where they already are:

- Folders you open from other apps open in Exploraá. From macOS 26 on, macOS keeps this for Finder.
- **Show in Finder** in other apps opens Exploraá, with the file selected. Apps that were already running may need to be started again first.
- Exploraá starts with the Mac and waits in the Dock.

To undo this, turn off **Use Exploraá instead of Finder** in [Settings](#settings). Some things always stay with Finder: see [Problems and answers](#problems-and-answers).

You can also open a window from any app with `Ctrl+Alt+E` once you turn that on in [Settings](#settings).

> On a Mac keyboard, `Alt` is the `Option` key. `Command` works in place of `Ctrl` for nearly every shortcut, so use whichever your fingers prefer. The [exceptions](#keys-that-macos-uses-itself) are listed below.

## The window

![Exploraá with the Documents folder open](images/details.png)

- **Tabs** are at the top. The window buttons are on the right, and can be moved to the left in Settings.
- **Address bar**: back, forward, up, refresh, then the path. Click any part of the path to go there, or the arrow after it to pick a folder inside it. Click the empty space to type a path.
- **Search box**, to the right of the address bar.
- **Command bar**: New, cut, copy, paste, rename, share, delete, Sort, View, and **···** for everything else.
- **Sidebar**: Home, Gallery, your pinned folders, This Mac with your disks, and the Trash.
- **Status bar**: the number of items, the size of the selection, free space, and buttons for the details and large icons views.
- **Preview pane**, on the right: shows the selected file. See [below](#preview-and-details-panes).

Drag the edges of the sidebar and of the preview pane to make them wider or narrower.

**Home** shows pinned folders and recently opened files. **This Mac** shows your folders and disks with their free space.

## Opening and moving around

| To do this | Do this |
| --- | --- |
| Open a file or folder | Double-click, or `Enter` |
| Go back or forward | `Alt+←` / `Alt+→`, `Backspace`, or the side buttons of a mouse. Right-click the arrows at the top for a list of where you have been. |
| Go to the folder above | `Alt+↑` |
| Type a path | `Ctrl+L`, `Alt+D` or `F4`. Suggestions appear as you type. `~` is your home folder. |
| Open in a new tab | `Ctrl+Enter`, or click with the middle button |
| Open with another app | Right-click, **Open with** |
| Look inside an app | Right-click, **Show package contents** |
| Open in Terminal, or show in Finder | Right-click |

**Pinning folders**: right-click a folder and choose **Pin to sidebar**, or drag it to an empty part of the sidebar. Drag pinned folders up and down to reorder them. To remove one, right-click it and choose **Unpin from sidebar**.

## Tabs and windows

`Ctrl+T` opens a tab, `Ctrl+W` closes it and `Ctrl+Shift+T` brings back the last one you closed. `Ctrl+Tab` goes to the next tab, and `Ctrl+1` to `Ctrl+8` go straight to a tab; `Ctrl+9` is always the last. `Ctrl+N` opens a window.

Right-click a tab to duplicate it, move it to a new window, or close the others. While dragging files, hold them over a tab to switch to it.

## Selecting

- Click selects one item. `Ctrl+click` adds or removes one. `Shift+click` selects everything in between.
- Drag from an empty spot to draw a box around items. Hold `Ctrl` to add to what is already selected.
- `Ctrl+A` selects all, `Esc` clears the selection.
- Start typing a name to jump to it.
- `Ctrl+arrows` moves without selecting, and `Ctrl+Space` adds the item you are on.
- Prefer check boxes? Turn on **Item check boxes** in Settings.

## Copying, moving and deleting

`Ctrl+C` copies, `Ctrl+X` cuts and `Ctrl+V` pastes. Files you copy can be pasted in Finder and other apps, and the other way round.

**Dragging** follows the rules of Windows:

| | Result |
| --- | --- |
| To a folder on the same disk | Moves |
| To another disk | Copies |
| With `Ctrl` or `Alt` held | Copies |
| With `Shift` held | Moves |
| From another app or another Exploraá window | Copies, unless `Shift` is held |

A label next to the pointer tells you what will happen before you let go.

**Longer jobs** show a card with the progress and buttons to pause and cancel.

**If a file with that name exists**, you can replace it, keep both, or skip it, and use the same answer for the rest. A file you replace goes to the Trash, not away for good.

**Deleting**: `Delete` or `Ctrl+D` moves to the Trash. `Shift+Delete` deletes permanently, after asking. On a Mac laptop, `Delete` is `Fn+Delete` or `Ctrl+Backspace`. If you want `Backspace` alone to delete, change it in Settings.

**Undo**: `Ctrl+Z` undoes copying, moving, renaming, creating and moving to the Trash, one step at a time, including files that were replaced. `Ctrl+Y` does it again. Permanent deletion can't be undone.

**Trash page**: select items and choose **Restore** to put them back where they came from, or **Empty Trash**. Items put in the Trash by Finder or other apps are listed too, but Exploraá doesn't know where they came from. Use **Put Back** in Finder for those.

## Renaming

Press `F2`, type the new name and press `Enter`. The extension is left out of the selection so you don't change it by accident. Press `Tab` instead of `Enter` to go on to the next file.

**Several files at once**: select them and press `F2`.

- **Name and number** gives them one name with a number: `Lake (01).jpg`, `Lake (02).jpg` and so on.
- **Find and replace** changes part of every name.

You see all the new names before anything happens, and `Ctrl+Z` undoes the whole lot.

## Views, sorting and columns

Choose a view from **View** or with the keyboard. `Ctrl` and the scroll wheel also goes through them.

| Shortcut | View | Shortcut | View |
| --- | --- | --- | --- |
| `Ctrl+Shift+1` | Extra large icons | `Ctrl+Shift+5` | List |
| `Ctrl+Shift+2` | Large icons | `Ctrl+Shift+6` | Details |
| `Ctrl+Shift+3` | Medium icons | `Ctrl+Shift+7` | Tiles |
| `Ctrl+Shift+4` | Small icons | `Ctrl+Shift+8` | Content |

Each folder remembers its own view, sorting and grouping. Folders that hold mostly photos and videos start as large icons. **View › Use this view for all folders** applies the current one everywhere.

In the details view:

- Click a column heading to sort, and again to reverse.
- Drag the line between two headings to resize a column.
- Right-click the headings to choose columns or to size them all to fit.

**Sort › Group by** puts items under headings such as Today and Yesterday. Click a heading to fold it. It stays folded until you leave the folder.

**Folder sizes**: turn on **Show folder sizes** in Settings. They are measured in the background. Press `F5` to measure again.

## Preview and details panes

![A photo folder with the preview pane open](images/photos.png)

The **preview pane** is on the right from the start. Click a file once to see it there: pictures, videos, music, PDF and text files. For other types you see the picture macOS has for them.

- **Resize it** by dragging its left edge. The picture grows with it. The width stays the same in every folder and tab, and after a restart. Double-click the edge for the normal width.
- **Open in a large window** below a picture, video or song opens it in the [viewer](#pictures-videos-and-music).
- `Alt+P` hides the pane and brings it back.
- `Alt+Shift+P` shows the **details pane** instead, with the size, dates and other facts.

`Space` opens Quick Look for the selected file.

## Pictures, videos and music

![The viewer](images/viewer.png)

Double-click any picture, video or song. It opens in a new window, and videos and songs start playing. Press `→` for the next file in the folder and `←` for the previous one, whatever kind it is. The order is the same as in the main window, and you don't have to select anything first. The arrows at the edges of the window do the same with the mouse, and so does a sideways swipe on a trackpad.

To go through only some of the files, select those and press `Enter`.

| Key | Does |
| --- | --- |
| `←` `→` or `↑` `↓` | Previous, next |
| `Space` | Play and pause a video or song; next picture |
| `Shift+←` `Shift+→` | Back or forward 10 seconds in a video or song |
| `Home` `End` | First, last |
| `F11` or `F` | Full screen, and back |
| `F5` | Start or stop the slide show |
| `+` `-` or scroll | Zoom a picture |
| `0` / `1` | Fit the picture to the window, or show it at its real size |
| `R` / `Shift+R` | Turn a picture right or left |
| `T` | Show or hide the strip of pictures |
| `Ctrl+C` | Copy the file |
| `Delete` or `Ctrl+D` | Move to the Trash and show the next one |
| `Ctrl+Z` | Undo, for example to bring back the file you just deleted |
| `Esc` | Leave full screen or the slide show; otherwise close |

The buttons at the top do the same, and one of them shows the file in its folder. Turning a picture changes only what you see, not the file.

**Full screen**: double-click a video, or press `F11`. The buttons go away when the mouse rests and come back when you move it. The arrow keys work as before. Double-clicking a picture zooms in and out instead.

**Slide show**: each picture stays for four seconds. Videos and songs play to the end.

**Volume**: the viewer and the preview pane remember it. Mute lasts until you close the window.

The viewer opens at the size and place where you last closed it. You can have several open. Opening another file pauses the ones that are playing.

**What it can show**

| | |
| --- | --- |
| Pictures | JPEG, PNG, GIF, WebP, HEIC, TIFF, BMP and most cameras' raw files |
| Videos | MP4, MOV, M4V, AVI, WMV, MKV, WebM, MPEG, VOB, 3GP, FLV, and MTS or M2TS from camcorders |
| Music and sound | MP3, M4A, AAC, WAV, FLAC, OGG, WMA, AIFF and audiobooks (M4B) |

Older formats are converted while they play. The file itself never changes. They may take a second or two to start.

If a file is damaged or can't be shown, the viewer says so and offers to open it in another app. The arrow keys still take you on to the next one, and a slide show goes on by itself. Films and songs with copy protection, such as rentals from Apple, only play in Apple's own apps.

If you would rather use Preview, QuickTime or Music, turn off **Open photos, videos and music in Exploraá** in Settings. **Open in default app** in the right-click menu does it for one file.

**Gallery** in the sidebar shows all pictures from your Pictures folder, newest first. Add or remove folders in **Settings › Gallery folders**. Photos kept inside the library of Apple's Photos app aren't shown.

## Search

Press `Ctrl+F` and type. Results from the folder and everything inside it appear while you type. Capitals and accents don't matter.

| Type | To find |
| --- | --- |
| `lake trip` | Names with both words |
| `"lake trip"` | Names with exactly that phrase |
| `IMG_*.jpg` | Names that match: `*` is any text, `?` is one character |
| `ext:pdf` or `ext:doc,docx` | File name extensions |
| `kind:photo` | A kind: `photo`, `video`, `music`, `document`, `folder`, `app`, `archive`, `code` |
| `size:>10mb` | Larger than, or `<` for smaller. Units: `kb`, `mb`, `gb`, `tb` |
| `date:today` | Changed `today`, `yesterday`, or in the last `week`, `month` or `year` |
| `date:2026`, `date:2026-03`, `date:>2026-03-15` | Changed in a year, in a month, or after a day |

You can combine them: `report ext:pdf date:month`.

Right-click a result and choose **Open file location** to go to its folder. `Esc` ends the search. Search looks at names, not at the text inside files.

## ZIP files

Right-click files and choose **Compress to ZIP file**. To unpack, right-click an archive and choose **Extract all**; the contents go into a new folder next to it.

## Settings

Open them with `Ctrl+,` or from the **···** menu.

| Setting | What it does |
| --- | --- |
| Theme | Light, dark or the same as the system |
| Window buttons | On the right as in Windows, or on the left as on a Mac |
| Compact view | Less space between items |
| New tabs open | The page or folder you start with |
| Reopen tabs from last time | Starts where you left off |
| Open items with a single click | Instead of a double-click |
| Open photos, videos and music in Exploraá | Turn off to use your default apps |
| Open a window from any app | `Ctrl+Alt+E` works everywhere, like `Win+E` |
| Use Exploraá instead of Finder | Opens folders and **Show in Finder** from other apps here, and starts Exploraá with the Mac. On by default |
| Show hidden items | Also `Ctrl+Shift+.` |
| Show file name extensions | On by default |
| Keep folders above files | On by default |
| Show folder sizes | Measures folders in the background |
| Item check boxes | For selecting without the keyboard |
| Ask before moving items to the Trash | A question before each deletion |
| Backspace key | Goes back, or moves to the Trash |
| Ctrl and click | Selects as in Windows, or opens the menu as on a Mac |
| Gallery folders | Where the Gallery looks for pictures |

## Keyboard shortcuts

`F1` shows this list in the app.

### Files

| Shortcut | Does |
| --- | --- |
| `Enter` | Open |
| `Ctrl+Enter` | Open folder in a new tab |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Copy, cut, paste |
| `Ctrl+Z` / `Ctrl+Y` | Undo, redo |
| `F2` | Rename |
| `Ctrl+Shift+N` | New folder |
| `Delete` or `Ctrl+D` | Move to the Trash |
| `Shift+Delete` | Delete permanently |
| `Alt+Enter` | Properties |
| `Ctrl+Shift+C` | Copy as path |
| `Tab` while renaming | Next file |
| `Space` | Quick Look |

### Selecting

| Shortcut | Does |
| --- | --- |
| `Ctrl+A` | Select all |
| `Shift+arrows` | Extend the selection |
| `Ctrl+arrows` | Move without selecting |
| `Ctrl+Space` | Add or remove one item |
| `Esc` | Clear the selection, then cancel a cut |
| `Shift+F10` | Open the right-click menu |

### Getting around

| Shortcut | Does |
| --- | --- |
| `Alt+←` / `Alt+→` | Back, forward |
| `Alt+↑` | Up one folder |
| `Backspace` | Back |
| `Ctrl+L`, `Alt+D`, `F4` | Address bar |
| `Ctrl+F`, `Ctrl+E`, `F3` | Search |
| `F5` or `Ctrl+R` | Refresh |
| `F6` | Next part of the window |

### Tabs, windows and view

| Shortcut | Does |
| --- | --- |
| `Ctrl+T` / `Ctrl+W` | New tab, close tab |
| `Ctrl+Shift+T` | Reopen a closed tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next, previous tab |
| `Ctrl+1` to `Ctrl+9` | Go to a tab |
| `Ctrl+N` / `Ctrl+Shift+W` | New window, close window |
| `F11` | Full screen |
| `Ctrl+Shift+1` to `8` | Views |
| `Alt+P` / `Alt+Shift+P` | Preview pane, details pane |
| `Ctrl+Shift+.` | Hidden items |
| `Ctrl+scroll` | Bigger or smaller icons |
| `Ctrl+,` | Settings |

The viewer has [its own list](#pictures-videos-and-music).

## Keys that macOS uses itself

macOS takes some keys before any app sees them. Either use the other key given here, or free the key in **System Settings › Keyboard › Keyboard Shortcuts**.

| Key | macOS uses it for | Instead |
| --- | --- | --- |
| `Ctrl+↑ ↓ ← →` | Mission Control and Spaces | Turn off under **Mission Control** |
| `Ctrl+1`, `Ctrl+2`… | Switching desktops, if turned on | `Command+1` |
| `Ctrl+Space` | Switching keyboard language, if you have several | `Ctrl+click` |
| `F11` | Show desktop | Turn off under **Mission Control** |
| `F1` to `F12` | Brightness, volume and so on | Hold `Fn`, or turn on **Use F1, F2, etc. keys as standard function keys** |
| `Command+Tab` | Switching apps | `Ctrl+Tab` |
| `Command+Space` | Spotlight | `Ctrl+Space` |

## Problems and answers

**macOS says the app can't be opened or can't be checked.** Try to open it once, then click **Open Anyway** in **System Settings › Privacy & Security**.

**The Trash is empty, though it shouldn't be.** Turn on Full Disk Access, as described under [First start](#first-start), and restart the app.

**Exploraá offers to move to Applications.** It was opened from the download instead of from the Applications folder. Let it move: otherwise macOS may keep asking for permissions, and the app is gone once you eject the disk image. If you keep it somewhere else on purpose, tick **Don’t ask again** and click **Not now**.

**A folder says I don't have access.** Allow it in **System Settings › Privacy & Security › Files and Folders**, or turn on Full Disk Access.

**The permissions are gone after an update.** The app isn't signed with an Apple developer certificate, so macOS sees each new version as a new app. Remove the old entry from the list and add the new one.

**Ctrl+click opens nothing.** That is the Windows behaviour. Use a right-click or a two-finger click, or change **Ctrl and click** in Settings.

**Does it replace Finder completely?** As far as macOS allows. The desktop itself and the Finder icon in the Dock belong to Finder, so a folder you open from the desktop still opens there. In Exploraá, choose **Desktop** in the sidebar instead. The windows for opening and saving in other apps are part of macOS.

**How do I go back to Finder?** Turn off **Use Exploraá instead of Finder** in Settings. If you delete the app without doing so, macOS returns to Finder by itself.

**A video or song has no sound.** Click the loudspeaker below it. The volume is kept from one file to the next.

**Which language does a film with several sound tracks play in?** The one the film is marked to start with. You can't switch to another one in Exploraá; use **Open in default app** for that.

**Do shortcuts work with a Russian or Greek keyboard?** Yes. The letters are taken from their place on the keyboard, so `Ctrl+C` is always the same key.

**Where are my settings?** In `~/Library/Application Support/Exploraa`. Delete `settings.json` there while the app is closed to start afresh.

## Limits

- Copied folders don't keep Finder tags or custom folder icons. Files keep theirs.
- Only items that Exploraá put in the Trash can be restored from it.
- iCloud files that aren't on this Mac are downloaded when you open them. Previews appear after that.
- Search looks at file names only.
- Shared network places have to be connected in Finder first (**Go › Connect to Server**). They then appear under This Mac.
