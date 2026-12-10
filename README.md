# you-are-the-storm
Interactive weather installation for new years 2026

A satellite loop of two tropical cyclones, with playback speed driven by music.

## Using it

Press **Play** to start the built-in track, or use **Load audio file** to try your own.

| Sync mode | What drives the loop |
| --- | --- |
| Beat lock | The estimated tempo, at a set number of frames per beat |
| Energy | Loudness: louder passages play faster |
| Kicks | Each detected kick drum advances the loop |

| Key | Action |
| --- | --- |
| Space | Play or pause |
| F | Full screen |
| 1, 2, 3 | Beat lock, Energy, Kicks |

If the beat drifts, use **×½**, **×2** or **Tap on the beat**. Clicking the energy strip jumps to that point in the track.

## Changing the content

- **Music:** replace `docs/assets/audio/track.mp3`. The on-screen track name, TERRAIN, is set in `docs/assets/js/main.js`.
- **Frames:** replace the images in `docs/assets/frames/`, named `f000.jpg`, `f001.jpg` and so on. If the count or start time changes, update `NF` (number of frames), `T0` (time of the first frame) and `DT` (time between frames) at the top of `main.js`. The month in the on-screen timestamp is hard-coded as `Dec` in `fmtUTC`.

## Project layout

```
.
├── README.md
└── docs/                   the published site
    ├── index.html          page markup
    ├── assets/
    │   ├── css/style.css   styles
    │   ├── js/main.js      audio analysis, rendering, controls
    │   ├── audio/track.mp3 built-in track
    │   └── frames/         201 infrared frames (f000.jpg to f200.jpg)
    └── .nojekyll           tells GitHub Pages to serve files as they are
```

## Run locally

The page loads files with `fetch`, so opening `docs/index.html` directly won't work. Start a server:

```sh
python3 -m http.server 8000 --directory docs
```

Then open http://localhost:8000.

## Deploy to GitHub Pages

1. Merge your changes into `main` and push.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/docs`.
4. After a minute or two the site is live at https://nicobux.github.io/you-are-the-storm/

## Credits

Imagery: EUMETSAT Meteosat Indian Ocean Data Coverage, 10.8 µm infrared, via EUMETView. Contains modified EUMETSAT data, 2026.
