# you-are-the-storm
Interactive weather installation for new years 2026

A satellite loop of two tropical cyclones, with playback speed driven by music.

## Project layout

```
.
├── index.html          page markup
├── assets/
│   ├── css/style.css   styles
│   ├── js/main.js      audio analysis, rendering, controls
│   ├── audio/track.mp3 built-in track
│   └── frames/         201 infrared frames (f000.jpg to f200.jpg)
└── .nojekyll           tells GitHub Pages to serve files as they are
```

## Run locally

The page loads files with `fetch`, so opening `index.html` directly won't work. Start a server:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy to GitHub Pages

1. Merge your changes into `main` and push.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.
4. After a minute or two the site is live at https://nicobux.github.io/you-are-the-storm/

## Credits

Imagery: EUMETSAT Meteosat Indian Ocean Data Coverage, 10.8 µm infrared, via EUMETView. Contains modified EUMETSAT data, 2026.
