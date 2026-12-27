# Third-party notices

Exploraá is built with the following software.

## Fluent System Icons

Used for the toolbar and menu icons. https://github.com/microsoft/fluentui-system-icons

```text
MIT License

Copyright (c) 2020 Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Electron

Runs the app. https://github.com/electron/electron — MIT License.

```text
Copyright (c) Electron contributors
Copyright (c) 2013-2020 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

Electron includes Chromium, Node.js and other components. Their licences are in the
`LICENSES.chromium.html` file of each [Electron release](https://github.com/electron/electron/releases).

## FFmpeg

Converts video and sound formats that the built-in player can't play. https://ffmpeg.org

Exploraá.app contains a separate, unmodified FFmpeg 8.1.4 program, `Contents/MacOS/ffmpeg`, under the
GNU Lesser General Public License, version 2.1 or later. None of FFmpeg's GPL or non-free parts are used.

- The licence is in `Contents/Resources/FFMPEG-LICENSE.txt` inside the app.
- The source is at https://github.com/FFmpeg/FFmpeg/tree/n8.1.4 (commit `b591b1fc0f69af869a2462963b96ef8aeeb456b6`).
- [`scripts/ffmpeg.sh`](scripts/ffmpeg.sh) downloads that source and builds the program, with every option used.
  You may replace the program in the app with your own build.
