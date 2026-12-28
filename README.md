# OoTR Normalized Movesets

A small web app for comparing **normalized movesets** in the Temple of Time in Ocarina of Time (Switch 2): how far each moveset travels, and how many degrees each one turns the camera.

DEMO: https://crystalsaver.github.io/OoTR-normalized-movesets/

A normalized moveset is a set of inputs that always gives the same result when done the same way: the same distance
travelled, or the same camera turn. Knowing how far one execution goes lets you count your way to a spot or an angle, which
helps speedrunners build precise setups and blindfolded runners play without seeing the screen.

By Saver / CrystalSaver.

## Opening the app

Use the link above, or download this repo and open `index.html` in a browser (Chrome or Edge recommended). Nothing needs to be installed and no server is
needed: it works straight from the folder.

When both lists are empty (a first visit, or after a reset), the app offers to load all the measured movesets (32
Straight; Angle: 22 Left, 15 Right) from `OoTR-normalizations-master.json`. Opened straight from the folder, browsers
block this, so click **Import JSON** and pick that file instead.

Movesets are saved in that browser only (local storage). Use **Export JSON** to keep a backup or share your data, and
**Import JSON** to load a file. **Reset entire app to default** (at the bottom of Initial settings) deletes all movesets
and settings saved in the browser, after asking first.

## The two modes

- **Straight**: distances up the carpet, measured in pixels on a top-down image of the hall, from the center of the bottom
  medallion toward the end goal (Navi, 2100 px). Every stop of each moveset is drawn along the carpet.
- **Angle**: camera turns, left (counterclockwise) or right (clockwise). Each moveset's steps are drawn around a circle
  until they reach a full 360° rotation.

Both modes also have a **Chart** view, a legend, filters for the items you have, and **Export as image** (⋯ menu), which
can save the whole image, the visible part, or one image per moveset (under Advanced).

Each moveset can carry instructions, a comment, the items it needs, and a reference link (usually a YouTube video,
optionally at a start time). The 🔗 in the list opens it.

## Files

| File                              | What it does                                                                                                                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                      | The page: layout, menus and dialogs. Loads the scripts below in this order.                                                                                                                        |
| `constants.js`                    | App-wide constants: the "Last updated" date and the plot colours.                                                                                                                                  |
| `shared.js`                       | Everything both modes use: saved state, the moveset list, the editor, the chart, JSON import/export.                                                                                               |
| `straight.js`                     | Straight mode: drawing the carpet plots, picking a final stop, Straight settings.                                                                                                                  |
| `angle.js`                        | Angle mode: drawing the circle plots, the measuring methods, Angle settings.                                                                                                                       |
| `export-image.js`                 | "Export as image": draws the view onto a canvas and saves it as PNG.                                                                                                                               |
| `styles.css`                      | All styles for both modes. Theme colours are CSS variables at the top (`:root`).                                                                                                                   |
| `ToT-final.png`                   | The top-down image of the Temple of Time shown behind the plots.                                                                                                                                   |
| `tot-image.js`                    | The same image as a data URL, used only by Export as image (see below).                                                                                                                            |
| `OoTR-normalizations-master.json` | All my initial measured movesets and settings, ready for Import JSON. Each moveset's final distance/steps per rotation are not to be taken as facts, but as my own observed and calculated values. |
| `.prettierrc`                     | Code formatting settings (Prettier).                                                                                                                                                               |

### Why the image is there twice

When the page is opened straight from disk, browsers refuse to save a canvas that a local image file was drawn on. A data
URL doesn't have that limit, so Export as image draws from `tot-image.js` instead.

## JSON format

**Export JSON** writes one file with both modes:

```json
{
    "format": "oot-normalizations-movesets",
    "version": 2,
    "image": "ToT-final.png",
    "start": { "x": 957, "y": 2616 },
    "exported": "2026-12-27T03:19:27.225Z",
    "straight": { "settings": { ... }, "movesets": [ ... ] },
    "angle": { "settings": { ... }, "movesets": [ ... ] }
}
```

**Import JSON** also accepts a plain list of movesets. If you already have movesets, it asks what to do with the file:

- **Add to my list**: a moveset with the same name (ignoring case) as a saved one updates it; any other is added.
- **Replace my list**: all your movesets (Straight and Angle) are deleted and only the file's are used.

With no movesets in either list, the file just loads. If any entry is invalid, nothing is imported.

### Fields of every moveset

| Field           | Meaning                                                                                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`          | The moveset's name (required).                                                                                                                                                          |
| `count`         | Number of points (executions or steps) to plot (required, 1 or more).                                                                                                                   |
| `color`         | Plot colour, `#rrggbb`.                                                                                                                                                                 |
| `comment`       | Notes.                                                                                                                                                                                  |
| `instructions`  | How to perform it: setup and inputs.                                                                                                                                                    |
| `link`          | Reference link (http/https), e.g. `https://youtu.be/…?t=803`. The start time is stored in the link as `t=`.                                                                             |
| `requires`      | Items needed, from: Sword, Shield, Hookshot, Bow, Notched_Controller, Ocarina, Farore's Wind, Hammer, Iron Boots, Hover Boots, Bombs, Bombchus, Biggoron Sword, Other. `[]` means none. |
| `requiresOther` | What "Other" means for this moveset.                                                                                                                                                    |

### Straight movesets

| Field         | Meaning                                                                            |
| ------------- | ---------------------------------------------------------------------------------- |
| `step`        | Pixels per execution. Alternatively `endY` (image y of the final stop) or `toTop`. |
| `endY`        | Image y of the final stop (written on export for reference).                       |
| `tiePriority` | `true`: comes first among movesets with the same points and distance when sorting. |

### Angle movesets

| Field     | Meaning                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| `dir`     | `"L"` (counterclockwise) or `"R"` (clockwise).                                                             |
| `deg`     | Degrees per step (written on export; recalculated from the method below).                                  |
| `total`   | `count × deg` (written on export for reference).                                                           |
| `method`  | How the degrees were measured: `self`, `ref`, `back` or `direct`.                                          |
| `self`    | Measured with only this moveset: `{ count, laps, final }` (steps, full rotations, final point in degrees). |
| `measure` | Measured with reference movesets: `{ steps, laps, past, refs: [{ ref, refSteps }] }`.                      |
| `back`    | Measured one step back to 0°: `{ steps, refs: [{ ref, refSteps }] }`.                                      |

For `measure`, `past` says whether the steps landed past 360° (the reference movesets then turn back) or before it (they
finish the turn). A moveset measured against another one is recalculated whenever that reference changes.

## About the measurements

Key data points are measured visually, then calculated, not read from in-game data. Straight distances come from marking
each stop on the top-down image. Angles come from repeating a moveset until it comes back around to (or past) the starting
direction, using the plaque's text as the 0° marker, and finishing any leftover with very fine movesets.

Some bow-aim movesets turn by slightly different amounts depending on how far away the thing under the reticle is. The
degrees in the app are full-rotation averages from the start spot: right for full turns, but short turns can vary a little.
The About window in the app has more on this.

## Credits

The app's code was written with the help of Claude Code.

All initial normalized movesets were found, documented, performed and measured by hand on real hardware by myself with no AI, modding, or external help.

Credits to the OoTR community voting for Mido Skip in Glitchless, giving me a burning hatred and passion to find and document all these normalized movesets.
