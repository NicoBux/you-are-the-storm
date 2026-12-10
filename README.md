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
| H | Raise hands in the simulated crowd |
| S | Crowd surge |

If the beat drifts, use **×½**, **×2** or **Tap on the beat**. Clicking the energy strip jumps to that point in the track.

## Crowd feedbacks

The **Crowd** panel lets the audience shape the storm. Until the overhead infrared camera is set up, a simulated crowd stands in for it: dancers who move harder when the track is loud, bounce on beats and raise their hands on drops. Click the floor map to send them somewhere, or press **Hands up** and **Surge**.

Each feedback can be turned on or off and scaled:

| Feedback | Crowd behaviour | What the storm does |
| --- | --- | --- |
| Pressure | People bunching up | The clouds twist around that spot like a low-pressure centre, turning the way a cyclone turns in that hemisphere |
| Momentum | How much the room moves | The loop plays faster and gains a fine shimmer; a still room lets it slow |
| Convection | A cluster of raised hands | A cold cloud top swells over that spot and fades, with optional lightning |
| Steering | Where the crowd stands | The whole system drifts a few percent toward them |
| Room heat | Dancing over the night, and the clock | Cold tops deepen and the loop quickens, peaking at midnight |

**Night clock:** *Fast night* runs one minute per hour from 21:00, to try the midnight build in a quarter of an hour. Use *Real time* on the night.

### Live feed format

Pick **Live feed (camera)** and connect to a WebSocket (default `ws://localhost:8765`). The camera pipeline sends one JSON message per frame, ideally 10 to 15 a second. Floor coordinates run 0 to 1, x to the right and y down, as seen from directly above; they map onto the square satellite frame.

```json
{
  "people": 42,
  "points": [[0.41, 0.33], [0.45, 0.37]],
  "motion": 0.31,
  "centroid": [0.47, 0.40],
  "events": [{ "kind": "burst", "x": 0.4, "y": 0.6, "strength": 0.8 }]
}
```

- `points`: one per detected person or blob. Instead, `density` can give people per cell: `{"w": 12, "h": 12, "v": [...]}`.
- `motion`: 0 to 1, for example the share of pixels that changed between frames.
- `events`: `burst` for raised hands or a jumping cluster, `surge` for a sudden jump in motion. Other kinds are ignored.

The simulator sends exactly these messages, so the feedbacks behave the same with the real camera. See the top of `docs/assets/js/crowd.js`.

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
    │   ├── js/crowd.js     crowd simulator, live feed and feedback engine
    │   ├── js/crowd-ui.js  crowd panel, floor map and stage overlay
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
