# Planche

A free design studio that runs on your own computer: moodboards, posts, posters, slides, documents and videos. Every format downloads in full quality. No account, no watermark, no paid plan.

**[Download the latest version for Windows](https://github.com/SunlayGGX/planche/releases/latest/download/Planche-setup.exe)** · [Web site](https://sunlayggx.github.io/planche/) · [Open it in the browser](https://sunlayggx.github.io/planche/app/)

![A moodboard called Clay and linen, made in Planche](site/img/board.webp)

## What it does

![The editor with a moodboard open and a picture selected](site/img/editor.webp)

| | |
|---|---|
| **Moodboards** | Drop pictures and get a board: five layouts, colors taken from the pictures, title and note. Then move, pin, tape, crop and write on it. |
| **Templates and formats** | 51 templates, 32 formats and any size of your own. Copy a finished design to another format. |
| **Pictures** | Crop, frames, collage grids, 20 looks, light and color controls, blur, background removal with a brush, photo search on Wikimedia Commons. |
| **Text** | 67 font families, your own fonts, fonts of the computer, effects, curved text, lists, font pairs. |
| **Elements** | Shapes, lines and connectors, frames, stickers, icons, tables, 11 kinds of chart, QR codes, freehand drawing, sticky notes. |
| **Style** | Palettes, palettes from a picture, brand kits, one click to restyle all pages. |
| **Motion** | Entrances, loops, page transitions, clips, sound tracks, voice and camera recording, timeline. |
| **Presenting** | Full screen, or two screens with notes, next page and clock. |
| **Work** | Folders, stars, trash, versions, comments, find and replace, one page for each row of a sheet, backup of everything. |
| **Downloads** | PNG, JPG, WebP, SVG, PDF (with bleed and cut marks), MP4, WebM, GIF, PowerPoint, web page, Planche file. |

Designs stay on your computer. Planche goes online only to look for a new version (you can turn that off) and when you search for photos.

## What it does not do

- No paid stock library. Templates and artwork are Planche's own, photos come from Wikimedia Commons.
- No editing by several people at the same time: send a `.planche` file instead.
- No print orders, no posting to social networks, no picture or text generation.
- It does not open PDF or PowerPoint files, and an animated GIF comes in as a still picture.
- Background removal works from colors. Busy pictures need the brush.
- In the browser version, PDF pages are pictures. The Windows app keeps text and shapes as vectors.

## Install

Run `Planche-setup.exe` (Windows 10 version 1809 or later, 64-bit). Install it for everyone or only for you. The installer is not signed yet: if Windows says "Windows protected your PC", choose **More info**, then **Run anyway**. The release page shows the SHA-256 of the file.

## Build

Node 24 or later. The installer also needs [Inno Setup 6](https://jrsoftware.org/isdl.php).

```bash
npm install
npm run dev            # http://localhost:5199
npm test               # drawing, text, charts, templates, updater
npm run build
npm run test:browser   # the built app in a headless Edge or Chrome
npm run package:win    # release/Planche-setup.exe
npm run site           # release/site
node scripts/publish-pages.mjs
```

`src/core` draws and has no browser code; one painter serves the desk, pictures, films, SVG and PDF. `src/lib` holds storage, exports and the library, `src/ui` the interface, `electron` the Windows shell.

## License

[MIT](LICENSE). Icons from [Tabler](https://tabler.io/icons) and stickers from [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT), fonts under the Open Font License and Apache License. `npm install` and the app contain the full list (`licenses.txt`).

Planche is an independent project with its own design and artwork. It is not affiliated with Canva or any other design service.
