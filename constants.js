// OoTR Normalizations: app-wide constants. Loaded before every other script.

// Shown under the title. Bump it to the current date whenever any file of the app changes on a new day.
const DATE_LAST_UPDATED = "2026-12-27";

// Plot colours. The SVG plots need real colour values (an exported image can't read CSS variables), so they live here;
// styles.css has the same values as --accent, --goal and --muted.
const COLOR_ACCENT = "#ffcc33"; // highlights: picking on the view, the start ring, the hover line
const COLOR_GOAL = "#7dff9a"; // the end goal (finish line) and the target spoke
const COLOR_MUTED = "#9aa3a6"; // the chart's placeholder text
