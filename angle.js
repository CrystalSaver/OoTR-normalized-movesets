// OoTR Normalizations: Angle mode. Angles turned around the medallion, plotted as dots on rings around it.
// 0° = straight up (toward the end goal); Left = counterclockwise, Right = clockwise; values are always positive.
// Uses the globals from shared.js; loaded after it.

// ---- Geometry ----
// Radial profile around START: copper disc edge r≈124, dark rim r≈126–133, light band r≈144–153.
// At 100% "Point spacing" (the values below); setSpacing() scales every radius about the centre by that setting.
const R0_BASE = 146; // first ring, in the light band just outside the copper disc's dark rim
const RING_GAP_BASE = 24; // spacing between own rings (image px), squeezed down to RING_GAP_MIN when there are many
const RING_GAP_MIN_BASE = 9;
const R_MAX_BASE = 515; // outermost ring radius (the image ends 527 px below the medallion centre)
const LAP_GAP_MAX_BASE = 24; // spiral: radius gained per 360° lap at most
const BAND_SEP_BASE = 14; // spiral + own rings: gap between one moveset's band and the next

let spacingF = 1;
let R0 = R0_BASE;
let RING_GAP = RING_GAP_BASE;
let RING_GAP_MIN = RING_GAP_MIN_BASE;
let R_MAX = R_MAX_BASE;
let LAP_GAP_MAX = LAP_GAP_MAX_BASE;
let BAND_SEP = BAND_SEP_BASE;

// "Point spacing" (15–120%): below 100% the rings move in toward the centre, above it a little further out
function setSpacing(f) {
    spacingF = f;
    R0 = R0_BASE * f;
    RING_GAP = RING_GAP_BASE * f;
    RING_GAP_MIN = RING_GAP_MIN_BASE * f;
    R_MAX = R_MAX_BASE * f;
    LAP_GAP_MAX = LAP_GAP_MAX_BASE * f;
    BAND_SEP = BAND_SEP_BASE * f;
}

const MAX_STEPS = 36000; // most points a moveset can have (0.01° per step for one rotation)
const STEPS_PLOT_CAP = 2000; // most the "Steps to plot" slider can go up to

const rad = (d) => (d * Math.PI) / 180;
const mod360 = (a) => ((a % 360) + 360) % 360;
// screen angle (clockwise from straight up) of a turn of `deg` in direction `dir`, measured from the 0° direction
const cwOf = (deg, dir) => mod360(zeroCw + (dir === "L" ? -deg : deg));
const dirWord = (d) => (d === "L" ? "left" : "right");
const fmtDeg = (d) => `${+d.toFixed(2)}°`;
const polar = (cw, r) => ({ x: START.x + r * Math.sin(rad(cw)), y: START.y - r * Math.cos(rad(cw)) });

// ---- Editing state ----
let pickFinal = null; // final point in degrees (0–360) in the moveset's direction
let hoverCw = null; // hover position, screen degrees clockwise from up
let editDir = "R";

// ---- Settings (saved in this browser and exported) ----
const ANGLE_SETTINGS_KEY = "ootNormalizationsAngleSettings.v1";
const DEFAULT_TARGET = { name: "Target", deg: 360, dir: "R" }; // a full lap: back on 0°

const ANGLE_DISPLAY_KEYS = {
    numbers: "aNumbers",
    backgroundImage: "aBg",
    pathLines: "aPath",
    movesetNames: "aNames",
    legend: "aLegend", // the results box in the top-left corner of the view
    centerMarker: "aCenter",
    startLine: "aStartLine", // "Show starting line" (Initial settings): the white 0° line and its label
    splitLegends: "aSplit", // "Split legends for both": with Both listed, left movesets top-left, right ones top-right // the white start marker at the medallion centre (the pivot); off by default
    targetSpoke: "aTarget",
};

let ringLayout = "own"; // "own" (a ring per moveset) | "shared" (one ring for all)
let zeroCw = 0; // where 0° (the start) points: screen degrees clockwise from straight up (0 = toward the end goal)
let pickingZero = false; // "Pick on view": the next click on the view sets the 0° direction

// "Steps to plot" slider: 0 (each moveset's own count) up to the max typed beside it (default 500, capped at 2000)
const STEPS_MAX_DEFAULT = 500;

function stepsMaxNow() {
    const v = Number($("aStepsMax").value);
    return Number.isInteger(v) && v >= 1 ? Math.min(v, STEPS_PLOT_CAP) : Number($("aSteps").max) || STEPS_MAX_DEFAULT;
}

// "Draw movesets over N points as a solid ring": N (10–5000, default 1500)
const THIN_CAP_DEFAULT = 1500;

function thinCapNow() {
    const v = Number($("aThinCap").value);
    return Number.isInteger(v) && v >= 10 ? Math.min(v, 5000) : THIN_CAP_DEFAULT;
}

function setStepsMax(v) {
    $("aSteps").max = v; // the slider value drops to the new max if it was above it
    if (document.activeElement !== $("aStepsMax")) $("aStepsMax").value = v;
}

function angleSettingsNow() {
    const steps = Number($("aSteps").value);
    const tDeg = Number($("aTargetDeg").value);
    const display = {};
    for (const [key, id] of Object.entries(ANGLE_DISPLAY_KEYS)) display[key] = $(id).checked;
    return {
        layout: ringLayout,
        zero: zeroCw,
        spiral: $("aSpiral").checked,
        oneLap: $("aOneLap").checked,
        lapMargin: Math.max(0, Number($("aLapMargin").value) || 0), // degrees past 360° that still count as one rotation
        steps: Number.isInteger(steps) && steps >= 1 ? Math.min(steps, STEPS_PLOT_CAP) : null, // slider at 0 = own count
        stepsMax: stepsMaxNow(), // the slider's top end (1–2000)
        overlap: { on: $("aOverlap").checked, px: Math.max(0, Number($("aOverlapPx").value) || 0) },
        thin: { on: $("aThin").checked, cap: thinCapNow() }, // movesets over `cap` points drawn as a solid ring
        quarters: {
            on: $("aQuarters").checked,
            tol: Math.max(0, Number($("aQuarterTol").value) || 0),
            inexact: $("aInexact").checked, // "*" on landings that are off by some degrees
        },
        dotSize: Number($("aDotSize").value) || 100, // % of the normal point size
        spacing: Number($("aSpacing").value) || 100, // % of the normal distance of the rings from the centre
        bgOpacity: Number($("aBgOpacity").value), // background image opacity, 0–100%
        anim: {
            mode: $("anModeRot").checked ? "rot" : "step", // step by step, or all sweeping round together
            end: $("anEndMax").checked ? "max" : "lap", // step by step: up to each one's own 360° or up to `max` steps
            max: animMaxNow(),
            speed: Number($("anSpeed").value) || 10, // steps per second
        },
        target: {
            name: $("aTargetName").value.trim() || DEFAULT_TARGET.name,
            deg: $("aTargetDeg").value !== "" && tDeg >= 0 && tDeg <= 360 ? tDeg : DEFAULT_TARGET.deg,
            dir: $("aTargetDir").value === "L" ? "L" : "R",
        },
        display,
    };
}

function saveAngleSettings() {
    localStorage.setItem(ANGLE_SETTINGS_KEY, JSON.stringify(angleSettingsNow()));
}

function syncAngleUi() {
    const st = angleSettingsNow();
    document.querySelectorAll("#aLayout button").forEach((b) => b.classList.toggle("on", b.dataset.l === ringLayout));
    document.querySelectorAll("#aZero button").forEach((b) => b.classList.toggle("on", Number(b.dataset.z) === zeroCw));
    if (document.activeElement !== $("aZeroDeg")) $("aZeroDeg").value = +zeroCw.toFixed(2);
    $("aZeroPick").classList.toggle("on", pickingZero);
    $("aDotSizeVal").textContent = `${st.dotSize}%`;
    $("aSpacingVal").textContent = `${st.spacing}%`;
    $("aBgOpacityVal").textContent = `${st.bgOpacity}%`;
    $("aBgOpacity").disabled = $("aBgOpacityReset").disabled = !st.display.backgroundImage; // only with the image shown
    $("aBgOpacityRow").classList.toggle("disabled", !st.display.backgroundImage);
    // "Plot only one rotation" replaces "Steps to plot" while it is ticked
    $("aSteps").disabled = $("aStepsMax").disabled = st.oneLap;
    $("aStepsRow").classList.toggle("disabled", st.oneLap);
    $("aStepsVal").textContent = st.steps ? st.steps : "Own count";
    // ...and "Stop at self-overlap" too: a moveset cannot overlap itself within one rotation
    $("aOverlap").disabled = $("aOverlapPx").disabled = st.oneLap;
    $("aOverlapRow").classList.toggle("disabled", st.oneLap);
    // "Mark inexact angles" belongs to "Mark 90° angles"
    $("aInexact").disabled = !st.quarters.on;
    $("aInexactRow").classList.toggle("disabled", !st.quarters.on);
    // the error margin only applies to "Plot only one rotation"
    $("aLapMargin").disabled = !st.oneLap;
    $("aLapMarginRow").classList.toggle("disabled", !st.oneLap);
    $("aZeroPick").textContent = pickingZero ? "Click the view…" : "Pick on view";
    if (document.activeElement !== $("aTargetName")) $("aTargetName").value = st.target.name;
    if (document.activeElement !== $("aTargetDeg")) $("aTargetDeg").value = st.target.deg;
    // bullseye button beside "Final point": hover text names the target (360° by default)
    const tgt = `Sets the final point to ${fmtDeg(st.target.deg)} (${st.target.name}, ${dirWord(st.target.dir)})`;
    $("targetBtn").title = tgt;
    $("targetBtn").setAttribute("aria-label", tgt);
}

function applyAngleSettings(st) {
    // returns true if there were settings to apply
    if (!st || typeof st !== "object") return false;
    if (st.layout === "own" || st.layout === "shared") ringLayout = st.layout;
    if (st.zero != null && st.zero !== "" && Number.isFinite(Number(st.zero))) zeroCw = mod360(Number(st.zero));
    if (typeof st.spiral === "boolean") $("aSpiral").checked = st.spiral;
    if (typeof st.oneLap === "boolean") $("aOneLap").checked = st.oneLap;
    if (st.anim && typeof st.anim === "object") {
        if (st.anim.end === "max" || st.anim.end === "lap")
            $(st.anim.end === "max" ? "anEndMax" : "anEndLap").checked = true;
        if (st.anim.mode === "rot" || st.anim.mode === "step")
            $(st.anim.mode === "rot" ? "anModeRot" : "anModeStep").checked = true;
        if (Number.isInteger(st.anim.max) && st.anim.max >= 1) $("anMax").value = Math.min(st.anim.max, STEPS_PLOT_CAP);
        if (Number(st.anim.speed) >= 1 && Number(st.anim.speed) <= 60) $("anSpeed").value = Number(st.anim.speed);
    }
    if (Number.isFinite(Number(st.lapMargin)) && Number(st.lapMargin) >= 0)
        $("aLapMargin").value = Number(st.lapMargin);
    let max = Number.isInteger(st.stepsMax) && st.stepsMax >= 1 ? Math.min(st.stepsMax, STEPS_PLOT_CAP) : null;
    const steps =
        "steps" in st && Number.isInteger(st.steps) && st.steps >= 1 ? Math.min(st.steps, STEPS_PLOT_CAP) : null;
    if (steps && steps > (max || STEPS_MAX_DEFAULT)) max = steps; // older saves: no max, or a value above it
    setStepsMax(max || STEPS_MAX_DEFAULT);
    if ("steps" in st) $("aSteps").value = steps || 0;
    if (st.overlap && typeof st.overlap === "object") {
        if (typeof st.overlap.on === "boolean") $("aOverlap").checked = st.overlap.on;
        if (Number.isFinite(Number(st.overlap.px)) && Number(st.overlap.px) >= 0)
            $("aOverlapPx").value = Number(st.overlap.px);
    }
    if (st.thin && typeof st.thin === "object") {
        if (typeof st.thin.on === "boolean") $("aThin").checked = st.thin.on;
        if (Number.isInteger(st.thin.cap) && st.thin.cap >= 10) $("aThinCap").value = Math.min(st.thin.cap, 5000);
    }
    if (Number(st.dotSize) >= 10 && Number(st.dotSize) <= 150) $("aDotSize").value = Number(st.dotSize);
    if (Number(st.spacing) >= 15 && Number(st.spacing) <= 120) $("aSpacing").value = Number(st.spacing);
    if (st.bgOpacity != null && Number(st.bgOpacity) >= 0 && Number(st.bgOpacity) <= 100)
        $("aBgOpacity").value = Number(st.bgOpacity);
    if (st.quarters && typeof st.quarters === "object") {
        if (typeof st.quarters.on === "boolean") $("aQuarters").checked = st.quarters.on;
        if (typeof st.quarters.inexact === "boolean") $("aInexact").checked = st.quarters.inexact;
        if (Number.isFinite(Number(st.quarters.tol)) && Number(st.quarters.tol) >= 0)
            $("aQuarterTol").value = Number(st.quarters.tol);
    }
    if (st.target && typeof st.target === "object") {
        if (String(st.target.name ?? "").trim()) $("aTargetName").value = String(st.target.name).trim();
        let d = Number(st.target.deg);
        if (st.target.name === "Target" && d === 180) d = DEFAULT_TARGET.deg; // the old default (180°) → a full lap
        if (Number.isFinite(d) && d >= 0 && d <= 360) $("aTargetDeg").value = d;
        if (st.target.dir === "L" || st.target.dir === "R") $("aTargetDir").value = st.target.dir;
    }
    if (st.display && typeof st.display === "object") {
        for (const [key, id] of Object.entries(ANGLE_DISPLAY_KEYS)) {
            if (typeof st.display[key] === "boolean") $(id).checked = st.display[key];
        }
    }
    syncAngleUi();
    saveAngleSettings();
    applyBg();
    return true;
}

function angleChanged() {
    syncAngleUi();
    saveAngleSettings();
    if (editing) updateEditUi();
    else draw();
}

document.querySelectorAll("#aLayout button").forEach(
    (b) =>
        (b.onclick = () => {
            ringLayout = b.dataset.l;
            angleChanged();
        })
);

[
    "aSpiral",
    "aOneLap",
    "aOverlap",
    "aThin",
    "aQuarters",
    "aInexact",
    "aNumbers",
    "aPath",
    "aNames",
    "aLegend",
    "aCenter",
    "aSplit",
    "aStartLine",
    "aTarget",
    "aTargetDir",
].forEach((id) => ($(id).onchange = angleChanged));

$("aEnd").onchange = () => draw(); // only the legend's End° column; deliberately not saved

["aSteps", "aLapMargin", "aOverlapPx", "aQuarterTol", "aTargetName", "aTargetDeg", "aDotSize", "aSpacing"].forEach(
    (id) => ($(id).oninput = angleChanged)
);

$("aThinCap").oninput = () => {
    if (Number.isInteger(Number($("aThinCap").value)) && Number($("aThinCap").value) >= 10) angleChanged();
};

$("aThinCap").onblur = () => {
    $("aThinCap").value = thinCapNow(); // show the value in use (e.g. 9000 → 5000)
    angleChanged();
};

$("aStepsMax").oninput = () => {
    const v = Number($("aStepsMax").value);
    if (!Number.isInteger(v) || v < 1) return;
    setStepsMax(Math.min(v, STEPS_PLOT_CAP));
    angleChanged();
};

$("aStepsMax").onblur = () => {
    $("aStepsMax").value = stepsMaxNow(); // show the value in use (e.g. 9000 → 2000)
};

$("aDotSizeReset").onclick = () => {
    $("aDotSize").value = 100;
    angleChanged();
};

$("aBgOpacity").oninput = () => {
    applyBg();
    angleChanged();
};

$("aBgOpacityReset").onclick = () => {
    $("aBgOpacity").value = 25;
    applyBg();
    angleChanged();
};

$("aSpacingReset").onclick = () => {
    $("aSpacing").value = 100;
    angleChanged();
};

// 0° direction: preset buttons, a typed angle, or a click on the view
function setZero(cw) {
    zeroCw = mod360(Math.round(cw * 100) / 100);
    angleChanged();
}

document.querySelectorAll("#aZero button").forEach((b) => (b.onclick = () => setZero(Number(b.dataset.z))));

$("aZeroDeg").oninput = () => {
    const v = Number($("aZeroDeg").value);
    if ($("aZeroDeg").value !== "" && Number.isFinite(v)) setZero(v);
};

$("aZeroDeg").onblur = syncAngleUi;

// reopen: come back to the "Initial settings" window afterwards (a finished or Esc-cancelled pick, not a mode switch)
function setPickingZero(on, reopen = false) {
    pickingZero = on;
    hoverCw = null;
    stage.classList.toggle("picking", on || !!editing);
    syncAngleUi();
    draw();
    if (!on && reopen && isAngle()) setTimeout(() => $("initDialog").showModal()); // after the Esc / click is done
}

$("aZeroPick").onclick = () => {
    if (editing) return; // finish the moveset first
    if (pickingZero) return setPickingZero(false);
    // get the window and the ⋯ menu out of the way of the view
    $("initDialog").close();
    setMenu(false);
    setPickingZero(true);
};

// "Initial settings…" (⋯ menu) opens its own window
$("initBtn").onclick = () => {
    setMenu(false);
    $("initDialog").showModal();
};

$("initX").onclick = () => $("initDialog").close();
// "Plotting limits" (⋯ menu) folds open / closed and remembers which
const ANGLE_UI_KEY = "ootNormalizationsAngleUi.v1";

// which folds of the ⋯ menu are open ("Point settings", "Plotting limits", "Legend settings") is remembered
{
    const ui = readJson(ANGLE_UI_KEY, {});
    $("pointBox").open = !!ui.pointOpen;
    $("limitsBox").open = !!ui.limitsOpen;
    $("legendBox").open = !!ui.legendOpen;
    $("bgBox").open = !!ui.bgOpen;
    $("animBox").open = !!ui.animOpen;
    const saveUi = () =>
        localStorage.setItem(
            ANGLE_UI_KEY,
            JSON.stringify({
                pointOpen: $("pointBox").open,
                limitsOpen: $("limitsBox").open,
                legendOpen: $("legendBox").open,
                bgOpen: $("bgBox").open,
                animOpen: $("animBox").open,
            })
        );
    $("pointBox").ontoggle =
        $("limitsBox").ontoggle =
        $("legendBox").ontoggle =
        $("bgBox").ontoggle =
        $("animBox").ontoggle =
            saveUi;
}

// screen angle of the pointer, snapped to up / right / down / left within 6 screen px
function rawCwFromEvent(e) {
    const p = imagePointFromEvent(e);
    const dx = p.x - START.x;
    const dy = p.y - START.y;
    const cw = mod360((Math.atan2(dx, -dy) * 180) / Math.PI);
    const reach = Math.max(Math.hypot(dx, dy), R0) * scale; // screen px per radian
    for (const c of [0, 90, 180, 270, 360]) if (rad(Math.abs(cw - c)) * reach <= 6) return c % 360;
    return mod360(Math.round(cw * 10) / 10);
}

stage.addEventListener("click", (e) => {
    if (!pickingZero || editing) return;
    zeroCw = rawCwFromEvent(e);
    setPickingZero(false, true);
    angleChanged();
});

stage.addEventListener("mousemove", (e) => {
    if (!pickingZero || editing) return;
    hoverCw = rawCwFromEvent(e);
    draw();
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pickingZero) setPickingZero(false, true);
});

$("aTargetName").onblur = $("aTargetDeg").onblur = syncAngleUi; // put back a valid value if the box was left empty

$("aBg").onchange = () => {
    applyBg();
    angleChanged();
};

// Both / Left / Right: filters the list and the plot (ticked movesets of the other direction stay ticked)
document.querySelectorAll("#dirFilter button").forEach(
    (b) =>
        (b.onclick = () => {
            S.dirFilter = b.dataset.d;
            persist();
            renderList();
            draw();
        })
);

// ---- Layout ----
// Overlap: step k lands within `px` of an earlier step (or the 0° start), measured along the moveset's own ring.
const runCache = new Map();

function overlapRun(deg, n, ringR, px) {
    const key = `${deg}|${n}|${ringR}|${px}`;
    if (runCache.has(key)) return runCache.get(key);
    const seen = [{ a: 0, k: 0 }]; // earlier landing angles (mod 360), sorted
    let res = { steps: n, hit: null };
    for (let k = 1; k <= n; k++) {
        const a = mod360(k * deg);

        let lo = 0;
        let hi = seen.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (seen[mid].a < a) lo = mid + 1;
            else hi = mid;
        }

        let best = null;
        let bestD = Infinity;
        for (const c of [seen[lo % seen.length], seen[(lo - 1 + seen.length) % seen.length]]) {
            const d = Math.min(Math.abs(c.a - a), 360 - Math.abs(c.a - a));
            if (d < bestD || (d === bestD && c.k < best.k)) {
                bestD = d;
                best = c;
            }
        }
        const gap = rad(bestD) * ringR;
        if (gap <= px + 1e-6) {
            res = { steps: k, hit: { step: k, on: best.k, gap } };
            break;
        }
        seen.splice(lo, 0, { a, k });
    }
    if (runCache.size > 500) runCache.clear();
    runCache.set(key, res);
    return res;
}

function angleDraft() {
    const n = angleCount();
    const deg = draftDeg();
    if (!n || deg === null) return null;
    return { name: $("newName").value.trim() || "New moveset", count: n, deg, dir: editDir, color: editColor }; // the color chosen in the editor
}

// Where everything goes: one ring (or spiral band) per moveset, how many steps each plots, and overlaps.
// "Plot only one rotation": the steps that land before 360°, plus one landing on 360° or up to `margin` degrees past it
function oneLapSteps(deg, margin = 0) {
    if (!(deg > 0)) return 0;
    // a landing that shows as within the margin at 2 decimals counts: a final point picked on the view and shown as
    // 0.12 can really be 0.1234°, and degrees may be stored rounded
    return Math.min(MAX_STEPS, Math.max(0, Math.floor((360 + margin + 0.00499) / deg)));
}

// ---- Animate (in "Plotting limits") ----
// Play plots step 1 of every shown moveset, then step 2, … Each moveset stops at its own end: its 360° (with the
// "Plot only one rotation" error margin) or the typed maximum of steps (capped at 2000). When every moveset has
// reached its end it pauses there. The Step slider shows and moves the progress; Stop goes back to the normal plot.
const anim = { step: null, playing: false, timer: 0 }; // step null = not animating
let animTotal = 0; // steps until every shown moveset has reached its end (worked out by angleScene)
const animating = () => anim.step !== null && !editing;

function animMaxNow() {
    const v = Number($("anMax").value);
    return Number.isInteger(v) && v >= 1 ? Math.min(v, STEPS_PLOT_CAP) : 360;
}

// "Same rotation progress": the progress is in degrees (1–360) and every moveset ends at its own 360°
const animRot = () => $("anModeRot").checked;

function animEndOf(m, st) {
    return st.anim.end === "max" && st.anim.mode !== "rot"
        ? st.anim.max
        : Math.max(1, oneLapSteps(m.deg, st.lapMargin));
}

function syncAnimUi() {
    const on = animating();
    $("anPlay").classList.toggle("on", anim.playing);
    $("anPause").disabled = !anim.playing;
    $("anStop").disabled = !on;
    const rot = animRot();
    $("anSpeedVal").textContent = `${$("anSpeed").value}${rot ? "°" : ""}/s`;
    $("anProgressLabel").textContent = rot ? "Angle" : "Step";
    // the step-by-step end choices do not apply to the rotation sweep
    ["anEndLap", "anEndMax", "anMax"].forEach((id) => ($(id).disabled = rot));
    $("anEndLapRow").classList.toggle("disabled", rot);
    $("anEndMaxRow").classList.toggle("disabled", rot);
    $("anProgress").max = Math.max(1, animTotal);
    $("anProgress").value = on ? anim.step : 0;
    $("anProgressVal").textContent = on ? (rot ? `${anim.step}° / 360°` : `${anim.step} / ${animTotal}`) : "–";
}

// one step per tick, every 1/speed seconds (the speed slider is read each tick, so it changes the pace at once)
function animTick() {
    if (!anim.playing) return;
    if (!isAngle()) return pauseAnim(); // switched to Straight mode
    anim.step = Math.min(Math.max(animTotal, 1), anim.step + 1);
    draw();
    if (anim.step >= animTotal) anim.playing = false; // every moveset is at its end: pause there
    syncAnimUi();
    if (anim.playing) anim.timer = setTimeout(animTick, 1000 / Number($("anSpeed").value));
}

function playAnim() {
    if (editing) return;
    if (!animating() || anim.step >= animTotal) anim.step = 1; // from the start (again)
    anim.playing = true;
    draw();
    syncAnimUi();
    clearTimeout(anim.timer);
    anim.timer = setTimeout(animTick, 1000 / Number($("anSpeed").value));
}

function pauseAnim() {
    anim.playing = false;
    clearTimeout(anim.timer);
    syncAnimUi();
}

function stopAnim(redraw = true) {
    pauseAnim();
    anim.step = null;
    syncAnimUi();
    if (redraw) draw();
}

$("anPlay").onclick = playAnim;
$("anPause").onclick = pauseAnim;
$("anStop").onclick = () => stopAnim();

$("anProgress").oninput = () => {
    if (editing) return;
    anim.step = Math.max(1, Number($("anProgress").value));
    draw();
    syncAnimUi();
};

$("anSpeed").oninput = () => {
    syncAnimUi();
    saveAngleSettings();
};

["anEndLap", "anEndMax"].forEach((id) => ($(id).onchange = angleChanged));

// switching between step by step and the rotation sweep starts over
["anModeStep", "anModeRot"].forEach(
    (id) =>
        ($(id).onchange = () => {
            stopAnim(false);
            angleChanged();
        })
);

$("anMax").oninput = () => {
    if (Number.isInteger(Number($("anMax").value)) && Number($("anMax").value) >= 1) angleChanged();
};

$("anMax").onblur = () => {
    $("anMax").value = animMaxNow(); // show the value in use (e.g. 9000 → 2000)
    angleChanged();
};

function angleScene() {
    const st = angleSettingsNow();
    setSpacing(st.spacing / 100);
    const compare = isCompare();
    const active = sortedMoves().filter(
        (m) => S.shown.has(m.id) && dirOk(m) && plottable(m) && !(editing && editing.id === m.id)
    );
    const draft = editing ? angleDraft() : null;
    const lanes = draft ? [draft, ...active] : active; // the draft takes the first ring, on the pick circle
    const own = st.layout === "own";
    const spiral = st.spiral && !compare;
    const n = lanes.length;
    const ringGap = own && n > 1 ? Math.max(RING_GAP_MIN, Math.min(RING_GAP, (R_MAX - R0) / (n - 1))) : RING_GAP;
    const rings = lanes.map((m, i) => {
        const ringR = own ? R0 + i * ringGap : R0; // the ring that overlaps are measured on (spiral ignored)
        // while animating: up to the animation's step, each moveset stopping at its own end
        const animEnd = animating() && !compare && m !== draft ? animEndOf(m, st) : null;
        const want = compare
            ? Math.min(1, m.count)
            : m === draft
              ? m.count
              : animEnd !== null
                ? st.anim.mode === "rot"
                    ? // the steps that have landed by the sweep's angle (at 360°: the whole rotation, margin included)
                      anim.step >= 360
                        ? animEnd
                        : Math.min(animEnd, Math.floor(anim.step / m.deg + 1e-9))
                    : Math.min(anim.step, animEnd)
                : st.oneLap
                  ? oneLapSteps(m.deg, st.lapMargin)
                  : st.steps === null
                    ? m.count
                    : st.steps;
        const run =
            st.overlap.on &&
            !(animEnd === null ? st.oneLap : st.anim.end === "lap" || st.anim.mode === "rot") &&
            !compare &&
            m !== draft
                ? overlapRun(m.deg, want, ringR, st.overlap.px)
                : { steps: want, hit: null };
        // the spiral is laid out for the whole run, so it does not shift while the animation plays
        const full = animEnd !== null ? animEnd * m.deg : null;
        // "…as a solid ring": over the cap, a ring with marker points (every > 1 marks it); not while animating
        const every =
            st.thin.on && animEnd === null && !compare && run.steps > st.thin.cap
                ? Math.ceil(run.steps / st.thin.cap)
                : 1;
        return { m, ringR, run, every, total: run.steps * m.deg, full, draft: m === draft, animEnd };
    });
    animTotal =
        st.anim.mode === "rot"
            ? rings.some((g) => g.animEnd !== null)
                ? 360
                : 0
            : Math.max(0, ...rings.map((g) => g.animEnd || 0));
    let lapGap = LAP_GAP_MAX;
    if (spiral && n) {
        const laps = rings.map((g) => (g.full ?? g.total) / 360);
        if (own) {
            // each moveset gets a band as wide as its laps, bands stacked outward
            const sum = laps.reduce((a, b) => a + b, 0);
            if (sum > 0) lapGap = Math.max(0.5, Math.min(LAP_GAP_MAX, (R_MAX - R0 - (n - 1) * BAND_SEP) / sum));
            let r = R0;
            rings.forEach((g, i) => {
                g.r0 = r;
                r += laps[i] * lapGap + BAND_SEP;
            });
        } else {
            const most = Math.max(...laps);
            if (most > 0) lapGap = Math.max(0.5, Math.min(LAP_GAP_MAX, (R_MAX - R0) / most));
            rings.forEach((g) => (g.r0 = R0));
        }
        rings.forEach((g) => (g.rOf = (t) => g.r0 + (t / 360) * lapGap));
    } else {
        rings.forEach((g) => {
            g.r0 = g.ringR;
            g.rOf = () => g.ringR;
        });
    }
    const outerR = Math.max(R0, ...rings.map((g) => g.rOf(g.full ?? g.total)));
    const sep = spiral ? lapGap : own && n > 1 ? ringGap : RING_GAP;
    // "Point size" setting; worked out from the spacing at 100%, so "Point spacing" does not shrink the points
    const dotR = Math.max(2, Math.min(7, (sep / spacingF) * 0.32)) * (st.dotSize / 100);
    let nameGap = own && n > 1 ? ringGap : 30;
    if (spiral && own && n > 1) nameGap = Math.min(...rings.slice(1).map((g, i) => g.r0 - rings[i].r0));
    return { st, compare, spiral, own, rings, draft, outerR, dotR, nameGap };
}

// A moveset over the limit ("Draw movesets over N points as a solid ring") is drawn as a solid ring with marker
// points: the steps nearest 90°, 180° and 270°, every 1000th step and the last one.
const RING_MARK_EVERY = 1000;

function drawnSteps(g) {
    const n = g.run.steps;
    if (g.every > 1) {
        const marks = new Set([n]);
        for (const q of [90, 180, 270]) {
            const i = Math.round(q / g.m.deg);
            if (i >= 1 && i <= n) marks.add(i);
        }
        for (let i = RING_MARK_EVERY; i <= n; i += RING_MARK_EVERY) marks.add(i);
        return [...marks].sort((a, b) => a - b);
    }
    return Array.from({ length: n }, (_, i) => i + 1);
}

// the line a moveset's points run along: a full circle, or (spiral, part of a rotation) a polyline
function ringLine(g, sc, attrs, parent) {
    if (!sc.spiral && g.total >= 360) return el("circle", { cx: START.x, cy: START.y, r: g.ringR, ...attrs }, parent);
    const pts = [];
    const dt = Math.max(1, g.total / 3000);
    for (let t = 0; ; t += dt) {
        const tt = Math.min(t, g.total);
        const p = polar(cwOf(tt, g.m.dir), g.rOf(tt));
        pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        if (tt >= g.total) break;
    }
    return el("polyline", { points: pts.join(" "), ...attrs }, parent);
}

// point radius for one moveset: half size when the moveset has more than 500 points, so dense plots stay readable
const BIG_MOVESET = 500;

function dotROf(g, sc) {
    return g.m.count > BIG_MOVESET ? sc.dotR / 2 : sc.dotR;
}

// "Rings" zoom: the outermost ring fits the view
function ringsScale(sc = angleScene()) {
    const availW = main.clientWidth - 2 * MARGIN;
    const availH = main.clientHeight - 2 * MARGIN;
    const s = Math.min(availW, availH) / (2 * (sc.outerR + 60));
    return Math.min(ZOOM_MAX, Math.max(presetScale("fit"), s));
}

function fitRings() {
    zoomMode = "rings";
    applyScale(ringsScale(), START.y);
}

// ---- Drawing ----
function drawAngle() {
    const sc = angleScene();
    syncAnimUi(); // the Step slider follows the animation (and how far it can go)
    // keep the "Rings" zoom fitted to whatever is shown (applyScale redraws)
    if (zoomMode === "rings") {
        const target = ringsScale(sc);
        if (Math.abs(target - scale) / scale > 0.002) return fitRings();
    }
    svg.innerHTML = "";
    const k = 1 / scale; // image px per screen px
    const font = "system-ui, sans-serif";
    const { st, rings, dotR } = sc;
    // hovering a legend row fades every other moveset
    const focus = !editing && st.display.legend && rings.some((g) => g.m.id === legendFocus) ? legendFocus : null;
    const faded = (g) => (editing && !g.draft) || (focus !== null && g.m.id !== focus);
    const tipR = sc.outerR + 24;

    // pick circle while adding / editing
    if (editing) {
        el(
            "circle",
            { cx: START.x, cy: START.y, r: R0, fill: "none", stroke: "#111", "stroke-width": 12, opacity: 0.45 },
            svg
        );
        el(
            "circle",
            { cx: START.x, cy: START.y, r: R0, fill: "none", stroke: COLOR_ACCENT, "stroke-width": 4, opacity: 0.9 },
            svg
        );
    }
    // faint guide rings
    if (!sc.spiral) {
        if (sc.own) {
            rings.forEach((g) =>
                el(
                    "circle",
                    {
                        cx: START.x,
                        cy: START.y,
                        r: g.ringR,
                        fill: "none",
                        stroke: g.m.color,
                        "stroke-width": 1.5 * k,
                        opacity: faded(g) ? 0.12 : 0.4,
                    },
                    svg
                )
            );
        } else if (rings.length) {
            el(
                "circle",
                {
                    cx: START.x,
                    cy: START.y,
                    r: R0,
                    fill: "none",
                    stroke: "#fff",
                    "stroke-width": 1.5 * k,
                    opacity: 0.4,
                },
                svg
            );
        }
    }
    // 0° spoke: the start direction (straight up, toward the end goal, unless changed); "Show starting line"
    if (st.display.startLine || pickingZero) {
        const z1 = polar(zeroCw, Math.max(0, R0 - 22));
        const z2 = polar(zeroCw, tipR);
        const zl = polar(zeroCw, tipR + 7 * k + 6 * k * Math.abs(Math.sin(rad(zeroCw))));
        el(
            "line",
            {
                x1: z1.x,
                y1: z1.y,
                x2: z2.x,
                y2: z2.y,
                stroke: "#fff",
                "stroke-width": 2 * k,
                opacity: 0.85,
            },
            svg
        );
        el(
            "text",
            {
                x: zl.x + 8 * k * Math.sin(rad(zeroCw)),
                y: zl.y,
                fill: "#fff",
                stroke: "#111",
                "stroke-width": 3 * k,
                "paint-order": "stroke",
                "font-size": 12 * k,
                "font-weight": 700,
                "text-anchor": "middle",
                "dominant-baseline": "central",
                "pointer-events": "none",
                "font-family": font,
            },
            svg
        ).textContent = "0°";
    }
    // "Pick on view": preview of the new 0° direction under the pointer
    if (pickingZero && hoverCw !== null) {
        const a = polar(hoverCw, Math.max(0, R0 - 22));
        const b = polar(hoverCw, tipR);
        el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: COLOR_ACCENT, "stroke-width": 2.5 * k }, svg);
    }
    // target spoke (always while editing, so clicks can snap to it)
    if (st.display.targetSpoke || editing) {
        const cw = cwOf(st.target.deg, st.target.dir);

        const a = polar(cw, Math.max(0, R0 - 22));
        const b = polar(cw, tipR + 10);
        const t = polar(cw, tipR + 26 + 20 * Math.abs(Math.sin(rad(cw))));
        el(
            "line",
            {
                x1: a.x,
                y1: a.y,
                x2: b.x,
                y2: b.y,
                stroke: COLOR_GOAL,
                "stroke-width": 2.5 * k,
                "stroke-dasharray": `${8 * k} ${5 * k}`,
                opacity: 0.95,
                "pointer-events": "none",
            },
            svg
        );
        el(
            "text",
            {
                x: t.x,
                y: t.y,
                fill: COLOR_GOAL,
                stroke: "#111",
                "stroke-width": 3 * k,
                "paint-order": "stroke",
                "font-size": 13 * k,
                "font-weight": 700,
                "text-anchor": "middle",
                "dominant-baseline": "central",
                "pointer-events": "none",
                "font-family": font,
            },
            svg
        ).textContent = `${st.target.name} (${fmtDeg(st.target.deg)} ${dirWord(st.target.dir)})`;
    }
    // dotted path along each moveset's ring / spiral
    if (st.display.pathLines) {
        rings.forEach((g) => {
            if (!g.total) return;
            const attrs = {
                fill: "none",
                stroke: g.m.color,
                "stroke-width": 2 * k,
                "stroke-dasharray": `${6 * k} ${5 * k}`,
                opacity: faded(g) ? 0.25 : 0.75,
            };
            ringLine(g, sc, attrs, svg);
        });
    }
    // the points
    const drawn = rings.map(drawnSteps);
    const totalDots = drawn.reduce((a, d) => a + d.length, 0);
    const tips = totalDots <= 4000; // hover text for each point, unless there are very many
    rings.forEach((g, gi) => {
        const m = g.m;
        const dotR = dotROf(g, sc);
        const dotScale = dotR / sc.dotR;
        const grp = el("g", { opacity: faded(g) ? 0.35 : 1 }, svg);
        if (g.every > 1 && g.total > 0) {
            // solid ring (dark edge, then the color); its marker points are drawn on top below
            const w = Math.max(1.5 * k, dotR * 1.3);
            const round = { fill: "none", "stroke-linecap": "round" };
            ringLine(g, sc, { ...round, stroke: "#111", "stroke-width": w + 2.5 * k }, grp);
            const line = ringLine(g, sc, { ...round, stroke: m.color, "stroke-width": w }, grp);
            el("title", {}, line).textContent = `${m.name} — ${m.count} steps of ${fmtVal(
                m.deg
            )}, drawn as a solid ring${m.comment ? "\n\n" + m.comment : ""}`;
        }
        for (const i of drawn[gi]) {
            const t = i * m.deg;
            const p = polar(cwOf(t, m.dir), g.rOf(t));
            const c = el(
                "circle",
                {
                    cx: p.x,
                    cy: p.y,
                    r: dotR,
                    fill: m.color,
                    stroke: "#111",
                    "stroke-width": Math.max((0.8 * st.dotSize) / 100, dotR * 0.3) * dotScale,
                },
                grp
            );
            if (tips) {
                el("title", {}, c).textContent = `${m.name} — step #${i}: ${fmtDeg(t)} ${dirWord(
                    m.dir
                )} (lands at ${fmtDeg(mod360(t))})${m.comment ? "\n\n" + m.comment : ""}`;
            }
        }
        // overlap: solid ring on the step that overlapped, dashed ring on the step (or start) it landed on
        if (g.run.hit) {
            const h = g.run.hit;
            const p = polar(cwOf(h.step * m.deg, m.dir), g.rOf(h.step * m.deg));
            const q = polar(cwOf(h.on * m.deg, m.dir), g.rOf(h.on * m.deg));
            el(
                "circle",
                { cx: p.x, cy: p.y, r: dotR + 3 + 3 * k, fill: "none", stroke: "#fff", "stroke-width": 2.5 * k },
                grp
            );
            el(
                "circle",
                {
                    cx: q.x,
                    cy: q.y,
                    r: dotR + 3 + 6 * k,
                    fill: "none",
                    stroke: "#fff",
                    "stroke-width": 1.5 * k,
                    "stroke-dasharray": `${3 * k} ${3 * k}`,
                },
                grp
            );
        }
    });
    // step numbers (or, in Compare, the degrees of the first step), just outside each point
    if (st.display.numbers) {
        const fs = 11 * k;
        rings.forEach((g, gi) => {
            const m = g.m;
            const dotR = dotROf(g, sc);
            for (const i of drawn[gi]) {
                const t = i * m.deg;
                const p = polar(cwOf(t, m.dir), g.rOf(t) + dotR + 4 * k + fs * 0.7);
                el(
                    "text",
                    {
                        x: p.x,
                        y: p.y,
                        fill: "#fff",
                        stroke: "#111",
                        "stroke-width": 3 * k,
                        "paint-order": "stroke",
                        "font-size": fs,
                        "font-weight": 700,
                        "text-anchor": "middle",
                        "dominant-baseline": "central",
                        "pointer-events": "none",
                        opacity: faded(g) ? 0.35 : 1,
                        "font-family": font,
                    },
                    svg
                ).textContent = sc.compare ? fmtDeg(m.deg) : i;
            }
        });
    }
    // names: a line in the moveset's color runs straight out from one of its points to past the outermost ring,
    // with the name at its end, so names never sit on the plots
    renderResults(sc); // first, so the names can keep clear of the results panel
    if (st.display.movesetNames && rings.length) {
        const fs = nameFont() * k;
        const labels = placeNameLabels(sc, k, fs, tipR, font);
        const lines = el("g", { "pointer-events": "none" }, svg);
        labels.forEach((L) => {
            const o = faded(L.g) ? 0.35 : 1;
            const seg = { x1: L.a.x, y1: L.a.y, x2: L.e.x, y2: L.e.y, "stroke-linecap": "round", opacity: o };
            el("line", { ...seg, stroke: "#111", "stroke-width": 4 * k }, lines);
            el("line", { ...seg, stroke: L.g.m.color, "stroke-width": 2 * k }, lines);
            el(
                "circle",
                {
                    cx: L.p.x,
                    cy: L.p.y,
                    r: dotROf(L.g, sc) + 2.5 * k,
                    fill: "none",
                    stroke: L.g.m.color,
                    "stroke-width": 1.5 * k,
                    opacity: o,
                },
                lines
            );
            el(
                "text",
                {
                    x: L.box.cx,
                    y: L.box.cy,
                    fill: L.g.m.color,
                    stroke: "#111",
                    "stroke-width": 3 * k,
                    "paint-order": "stroke",
                    "font-size": fs,
                    "font-weight": 600,
                    "text-anchor": "middle",
                    "dominant-baseline": "central",
                    opacity: o,
                    "font-family": font,
                },
                lines
            ).textContent = L.g.m.name;
        });
    }
    // hover + picked final point on the pick circle
    if (editing) {
        if (hoverCw !== null) {
            const a = polar(hoverCw, Math.max(0, R0 - 30));
            const b = polar(hoverCw, R0 + 30);
            const p = polar(hoverCw, R0);
            el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#fff", "stroke-width": k, opacity: 0.9 }, svg);
            el(
                "circle",
                { cx: p.x, cy: p.y, r: 5, fill: "none", stroke: "#fff", "stroke-width": Math.max(1, 1.5 * k) },
                svg
            );
        }
        const total = angleTotal();
        const fin = total !== null ? mod360(total) : pickFinal;
        if (fin !== null) {
            const cw = cwOf(fin, editDir);

            const a = polar(cw, Math.max(0, R0 - 24));
            const b = polar(cw, R0 + 24);
            const p = polar(cw, R0);
            el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: COLOR_ACCENT, "stroke-width": 1.5 * k }, svg);
            el(
                "circle",
                { cx: p.x, cy: p.y, r: 6, fill: "none", stroke: COLOR_ACCENT, "stroke-width": Math.max(1.5, 2 * k) },
                svg
            );
        }
    }
    if (st.display.centerMarker) drawStartMarker();
}

// ---- Name labels ----
let measureCtx = null;

function textWidth(text, fs, weight, font) {
    measureCtx = measureCtx || document.createElement("canvas").getContext("2d");
    measureCtx.font = `${weight} ${fs}px ${font}`;
    return measureCtx.measureText(text).width;
}

const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// does segment (x1,y1)-(x2,y2) cross the box {x0,y0,x1,y1}?
function segHitsBox(s, b) {
    let t0 = 0;
    let t1 = 1;

    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const clip = (p, q) => {
        if (p === 0) return q >= 0;
        const r = q / p;
        if (p < 0) {
            if (r > t1) return false;
            if (r > t0) t0 = r;
        } else {
            if (r < t0) return false;
            if (r < t1) t1 = r;
        }
        return true;
    };
    return (
        clip(-dx, s.x1 - b.x0) && clip(dx, b.x1 - s.x1) && clip(-dy, s.y1 - b.y0) && clip(dy, b.y1 - s.y1) && t0 <= t1
    );
}

const boxesHit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const boxInside = (a, b) => a.x0 >= b.x0 && a.y0 >= b.y0 && a.x1 <= b.x1 && a.y1 <= b.y1;

// nearest distance from the medallion centre to a box
function boxDist(b) {
    const dx = Math.max(b.x0 - START.x, 0, START.x - b.x1);
    const dy = Math.max(b.y0 - START.y, 0, START.y - b.y1);
    return Math.hypot(dx, dy);
}

// A box w × h placed just beyond point e, out along direction cw (its edge touches e)
function boxBeyond(e, cw, w, h, gap) {
    const ux = Math.sin(rad(cw));
    const uy = -Math.cos(rad(cw));

    const hw = w / 2;
    const hh = h / 2;
    const t = Math.min(
        Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity,
        Math.abs(uy) > 1e-6 ? hh / Math.abs(uy) : Infinity
    );

    const cx = e.x + ux * (t + gap);
    const cy = e.y + uy * (t + gap);
    return { cx, cy, x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
}

// Pick, for each moveset, which of its points the name line starts from: names stay inside the image, off the plots
// and off each other; lines avoid crossing other points and the 0° / target spokes; names spread around the circle.
function placeNameLabels(sc, k, fs, tipR, font) {
    const { rings, dotR, st } = sc;
    const pad = 3 * k; // room for the text outline
    const h = fs * 1.25 + pad;
    const baseR = tipR + 12 * k; // past the outermost ring and the 0° spoke's tip
    const clearR = sc.outerR + dotR + 2 * k; // labels must stay outside this
    const edge = 4;

    // every plotted point, binned by whole screen degree: radii of all points (for crowding), and per moveset the
    // outermost point in each bin (where its line would start)
    const allBins = Array.from({ length: 360 }, () => []);
    const perRing = rings.map((g) => {
        const best = new Map();
        for (const i of drawnSteps(g)) {
            const t = i * g.m.deg;
            const cw = cwOf(t, g.m.dir);
            const r = g.rOf(t);
            const b = Math.round(cw) % 360;
            allBins[b].push(r);
            const cur = best.get(b);
            if (!cur || r > cur.r) best.set(b, { cw, r });
        }
        if (!best.size) best.set(Math.round(zeroCw) % 360, { cw: zeroCw, r: g.r0 }); // nothing plotted: the start
        return [...best.values()];
    });
    allBins.forEach((b) => b.sort((x, y) => x - y));
    const spread = Math.max(1, Math.ceil(((dotR + 2 * k) / R0) * (180 / Math.PI))); // bins a line can brush
    // how many points lie farther out than r near angle cw (the points this line would cross)
    const crowd = (cw, r) => {
        let n = 0;
        const b = Math.round(cw);
        for (let d = -spread; d <= spread; d++) {
            const arr = allBins[mod360(b + d)];

            let lo = 0;
            let hi = arr.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (arr[mid] > r + 0.5) hi = mid;
                else lo = mid + 1;
            }
            n += arr.length - lo;
        }
        return n;
    };

    // fixed things to keep clear of: the 0° label and the target label
    const obstacles = [];
    const spokes = [zeroCw];
    {
        const zfs = 12 * k;
        const zl = polar(zeroCw, tipR + 7 * k + 6 * k * Math.abs(Math.sin(rad(zeroCw))));
        const zw = textWidth("0°", zfs, 700, font) + pad;
        obstacles.push({ x0: zl.x - zw / 2, x1: zl.x + zw / 2, y0: zl.y - zfs * 0.7, y1: zl.y + zfs * 0.7 });
    }
    if (st.display.targetSpoke || editing) {
        const cw = cwOf(st.target.deg, st.target.dir);
        const tfs = 13 * k;
        const tl = polar(cw, tipR + 26 + 20 * Math.abs(Math.sin(rad(cw))));
        const tw =
            textWidth(`${st.target.name} (${fmtDeg(st.target.deg)} ${dirWord(st.target.dir)})`, tfs, 700, font) + pad;
        obstacles.push({ x0: tl.x - tw / 2, x1: tl.x + tw / 2, y0: tl.y - tfs * 0.7, y1: tl.y + tfs * 0.7 });
        spokes.push(cw);
    }

    // the part of the image visible in the view, and the legends over it (image coordinates)
    const mr = main.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const toImg = (r) => ({
        x0: (r.left - sr.left) / scale,
        y0: (r.top - sr.top) / scale,
        x1: (r.right - sr.left) / scale,
        y1: (r.bottom - sr.top) / scale,
    });
    const view = toImg({
        left: mr.left,
        top: mr.top,
        right: mr.left + main.clientWidth,
        bottom: mr.top + main.clientHeight,
    });
    const panels = LEGENDS.map((L) => $(L.id))
        .filter((b) => !b.classList.contains("hidden"))
        .map((b) => toImg(b.getBoundingClientRect()));

    const placed = [];
    // movesets with the fewest choices go first
    const order = rings.map((_, i) => i).sort((a, b) => perRing[a].length - perRing[b].length || a - b);
    for (const i of order) {
        const g = rings[i];
        const w = textWidth(g.m.name, fs, 600, font) + pad;
        let best = null;
        for (let j = 0; j < 8; j++) {
            const R = baseR + j * h * 1.1; // farther out only if nothing closer fits
            for (const c of perRing[i]) {
                const e = polar(c.cw, R);
                const a = polar(c.cw, c.r + dotR + 1.5 * k);
                const box = boxBeyond(e, c.cw, w, h, 2 * k);
                const line = { x1: a.x, y1: a.y, x2: e.x, y2: e.y };
                if (box.x0 < edge || box.y0 < edge || box.x1 > IMG_W - edge || box.y1 > IMG_H - edge) continue;
                if (boxDist(box) < clearR) continue;
                if (obstacles.some((o) => boxesHit(o, box) || segHitsBox(line, o))) continue;
                if (placed.some((p) => boxesHit(p.box, box) || segHitsBox(line, p.box) || segHitsBox(p.line, box)))
                    continue;
                const nearSpoke = spokes.some((s) => angDiff(s, c.cw) < 4);
                const gapTo = placed.length ? Math.min(...placed.map((p) => angDiff(p.cw, c.cw))) : 180;
                if (c.crowd === undefined) c.crowd = crowd(c.cw, c.r);
                // off the visible part of the view, or under a legend: only if nothing else fits
                const soft = !boxInside(box, view) || panels.some((pn) => boxesHit(box, pn) || segHitsBox(line, pn));
                const score = c.crowd * 3 + (nearSpoke ? 200 : 0) - Math.min(gapTo, 45) + j * 40 + (soft ? 5000 : 0);
                if (!best || score < best.score)
                    best = { score, soft, g, cw: c.cw, p: polar(c.cw, c.r), a, e, box, line };
            }
            if (best && !best.soft) break;
        }
        if (!best) {
            // nothing fits: the farthest spot on its outermost point, overlaps allowed
            const c = perRing[i].reduce((x, y) => (y.r > x.r ? y : x));

            const e = polar(c.cw, baseR);
            const a = polar(c.cw, c.r + dotR + 1.5 * k);
            best = { g, cw: c.cw, p: polar(c.cw, c.r), a, e, box: boxBeyond(e, c.cw, w, h, 2 * k) };
            best.line = { x1: a.x, y1: a.y, x2: e.x, y2: e.y };
        }
        placed.push(best);
    }
    return placed;
}

// Landings on the quarter turns: for 90°, 180°, 270° and 360°, the plotted step closest to it among the run of
// consecutive steps that first lands within `tol` degrees of it (small steps can put several points inside the
// window; ties keep the earlier step). Angles are in the moveset's own direction; 360° = back on the 0° line, never
// the start itself.
const QUARTERS = [90, 180, 270, 360];

function quarterHits(deg, steps, tol) {
    const found = {};
    const done = new Set();
    for (let k = 1; k <= steps && done.size < QUARTERS.length; k++) {
        const a = mod360(k * deg);
        for (const q of QUARTERS) {
            if (done.has(q)) continue;
            if (k * deg < q - tol - 1e-9) continue; // not turned that far yet (a tiny first step is not a 360°)
            let off = a - (q % 360); // + = past the quarter, − = short of it
            if (off > 180) off -= 360;
            if (off < -180) off += 360;
            if (Math.abs(off) <= tol + 1e-9) {
                if (!found[q] || Math.abs(off) < Math.abs(found[q].off) - 1e-9) found[q] = { step: k, off };
            } else if (found[q]) done.add(q); // left the window: the closest landing of this pass is final
        }
    }
    return found;
}

// one cell per quarter turn: the closest step of the first pass within the tolerance (its offset in the hover text)
// ("Mark inexact angles": a * after a step that is off by some degrees)
function quarterCells(g, tol, inexact) {
    const hits = quarterHits(g.m.deg, g.run.steps, tol);
    return QUARTERS.map((q) => {
        const h = hits[q];
        if (!h) return `<td class="num miss" title="Did not land on ${q}°">–</td>`;
        const isOff = Math.abs(h.off) >= 0.005;
        const off = isOff ? `, ${h.off > 0 ? "+" : "−"}${+Math.abs(h.off).toFixed(2)}° off` : "";
        const star = isOff && inexact ? `<span class="ast">*</span>` : "";
        return `<td class="num" title="Step ${h.step} landed on ${q}°${off}">${h.step}${star}</td>`;
    }).join("");
}

// Legend (top-left of the view): a table of the plotted movesets. Columns: colour, name, L/R, degrees per step,
// End° (where the last plotted step lands, 0–360; with "Plot only one rotation" just the total turned, which can
// be a little past 360° within the error margin), Steps (unless "Plot only one rotation"), and with "Mark 90° angles"
// the step that first landed on 90° / 180° / 270° / 360°. Hovering a row fades every other moveset.
// where a total turn lands on the circle: 0 for no turn, 360 (not 0) for landing back on the start line
function endAngle(total) {
    if (total <= 0) return 0;
    const a = mod360(total);
    return a < 5e-7 || a > 360 - 5e-7 ? 360 : a;
}

let legendFocus = null; // id of the moveset hovered in the legend

// Two legend boxes: #results (top-left) and #resultsR (top-right). With "Split legends for both" and Both listed,
// the left movesets go in #results and the right ones in #resultsR; otherwise #results shows them all. Each box has
// its own spot (dragged), collapsed state and contents, kept until the page reloads.
const LEGENDS = [
    { id: "results", side: "left", pos: null, collapsed: false, html: "" },
    { id: "resultsR", side: "right", pos: null, collapsed: false, html: "" },
];

const legendOf = (el) => LEGENDS.find((L) => L.id === el.closest(".results").id);

function renderResults(sc) {
    const all = editing || !sc.st.display.legend ? [] : sc.rings;
    const split = sc.st.display.splitLegends && S.dirFilter === "all";
    if (split) {
        renderLegend(
            LEGENDS[0],
            sc,
            all.filter((g) => g.m.dir === "L"),
            "Left"
        );
        renderLegend(
            LEGENDS[1],
            sc,
            all.filter((g) => g.m.dir === "R"),
            "Right"
        );
    } else {
        renderLegend(LEGENDS[0], sc, all, "");
        renderLegend(LEGENDS[1], sc, [], "");
    }
}

function renderLegend(L, sc, rows, side) {
    const box = $(L.id);
    box.classList.toggle("hidden", !rows.length);
    box.classList.toggle("collapsed", L.collapsed);
    if (!rows.length) {
        L.html = "";
        return;
    }
    const ov = sc.st.overlap.on && !sc.st.oneLap && !sc.compare;
    const qs = sc.st.quarters.on && !sc.compare;

    const showEnd = !sc.compare && $("aEnd").checked; // "Show End°": off on every page load (not saved)
    const showSteps = !sc.compare && !sc.st.oneLap;
    const title = [
        side,
        sc.compare ? "First step" : ov ? `Self-overlap within ${+sc.st.overlap.px.toFixed(2)} px` : "Plotted",
        sc.st.oneLap && !sc.compare ? `one rotation (±${+sc.st.lapMargin.toFixed(3)}°)` : "",
        qs ? `landings within ${+sc.st.quarters.tol.toFixed(2)}°` : "",
    ]
        .filter(Boolean)
        .join(" · ");
    const head = [
        `<th></th><th class="name">Name</th><th>L/R</th><th class="num">Deg</th>`,
        showEnd ? `<th class="num">End°</th>` : "",
        showSteps ? `<th class="num">Steps</th>` : "",
        qs ? QUARTERS.map((q) => `<th class="num">${q}°</th>`).join("") : "",
    ].join("");
    const body = rows
        .map((g) => {
            const m = g.m;
            const h = g.run.hit;
            let steps = "";
            if (showSteps) {
                const n = g.run.steps;
                if (ov && h)
                    steps = `<td class="num hit" title="Overlapped itself at step ${h.step} (lands on ${
                        h.on ? "step " + h.on : "the start"
                    })">${n}</td>`;
                else if (ov) steps = `<td class="num ok" title="Has not overlapped yet">${n}</td>`;
                else steps = `<td class="num">${n}</td>`;
            }
            return `<tr data-id="${escapeHtml(m.id)}"><td><span class="dot" style="background:${
                m.color
            }"></span></td><td class="name">${escapeHtml(m.name)}${
                g.every > 1
                    ? ` <span class="thinnote" title="Drawn as a solid ring, with points at 90°, 180°, 270°, every ${RING_MARK_EVERY}th step and the last">ring</span>`
                    : ""
            }</td><td><span class="tag ${m.dir}" title="${
                m.dir === "L" ? "Left (counterclockwise)" : "Right (clockwise)"
            }">${m.dir}</span></td><td class="num">${fmtVal(m.deg)}</td>${
                showEnd ? `<td class="num">${(sc.st.oneLap ? g.total : endAngle(g.total)).toFixed(2)}°</td>` : ""
            }${steps}${qs ? quarterCells(g, sc.st.quarters.tol, sc.st.quarters.inexact) : ""}</tr>`;
        })
        .join("");
    const html = `<div class="rtitle" title="Drag to move the legend">${title}<span class="rbtns"><button class="rcollapse" title="${
        L.collapsed ? "Expand the legend" : "Collapse the legend"
    }" aria-label="${L.collapsed ? "Expand" : "Collapse"} legend" aria-expanded="${!L.collapsed}">${
        L.collapsed ? "▸" : "▾"
    }</button><button class="rreset" title="Put the legend back in the corner" aria-label="Reset legend position">↺</button></span></div><table class="legend"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    // rebuild only when something changed, so hovering (which redraws) keeps the rows under the pointer
    if (L.html !== html) {
        box.innerHTML = html;
        L.html = html;
    }
    placeLegend(L);
    const focus = rows.some((g) => g.m.id === legendFocus) ? legendFocus : null;
    box.querySelectorAll("tbody tr").forEach((tr) => tr.classList.toggle("dim", !!focus && tr.dataset.id !== focus));
}

function setLegendFocus(id) {
    if (id === legendFocus) return;
    legendFocus = id;
    draw();
}

// Height cap: up to LEGEND_ROWS movesets show without a scrollbar. Measured from the rows themselves, since their
// height differs a little between screens and fonts; the CSS max-height still keeps it inside the view (the right
// legend also keeps clear of the zoom buttons in the bottom-right corner).
const LEGEND_ROWS = 35;

function fitLegendHeight(L) {
    const box = $(L.id);
    const rows = box.querySelectorAll(".legend tbody tr");
    // collapsed: the rows are hidden (and measure 0), so there is nothing to cap
    if (rows.length <= LEGEND_ROWS || !box.offsetParent || L.collapsed) {
        box.style.maxHeight = "";
        return;
    }
    const cs = getComputedStyle(box);
    const top = rows[LEGEND_ROWS].getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const cap = top + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
    box.style.maxHeight = `min(${Math.ceil(cap)}px, calc(100% - ${L.side === "right" ? 84 : 28}px))`;
}

// Moving a legend: drag its title row; the ↺ button (shown once moved) puts it back in its corner.
// pos = {x, y}: top-left corner inside the viewer, null = the default corner. Kept only until the page reloads.
function placeLegend(L) {
    const box = $(L.id);
    fitLegendHeight(L);
    box.classList.toggle("moved", !!L.pos);
    if (!L.pos) {
        box.style.left = box.style.top = box.style.right = "";
        return;
    }
    const vr = box.parentElement.getBoundingClientRect();

    // it may hang off the left edge, but the title row's buttons (and a little of the title to grab) stay in view
    const br = box.getBoundingClientRect();
    const bb = box.querySelector(".rbtns").getBoundingClientRect();
    const keep = br.right - bb.left + 12;

    const x = Math.max(keep - box.offsetWidth, Math.min(L.pos.x, vr.width - box.offsetWidth));
    const y = Math.max(0, Math.min(L.pos.y, vr.height - box.offsetHeight));
    box.style.right = "auto";
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
}

// the same handling for straight mode's legend (STRAIGHT_LEGEND, straight.js)
for (const L of [...LEGENDS, STRAIGHT_LEGEND]) {
    const box = $(L.id);
    box.addEventListener("mouseover", (e) => {
        const tr = e.target.closest("tbody tr[data-id]");
        setLegendFocus(tr ? tr.dataset.id : null);
    });
    box.addEventListener("mouseleave", () => setLegendFocus(null));
    box.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || !e.target.closest(".rtitle") || e.target.closest(".rbtns button")) return;
        e.preventDefault();

        const vr = box.parentElement.getBoundingClientRect();
        const br = box.getBoundingClientRect();

        const dx = e.clientX - br.left;
        const dy = e.clientY - br.top;
        box.classList.add("dragging");
        const move = (ev) => {
            L.pos = { x: ev.clientX - vr.left - dx, y: ev.clientY - vr.top - dy };
            placeLegend(L);
        };
        const up = () => {
            box.classList.remove("dragging");
            removeEventListener("pointermove", move);
            removeEventListener("pointerup", up);
            removeEventListener("pointercancel", up);
            draw(); // the moveset names keep clear of the legend's new spot
        };
        addEventListener("pointermove", move);
        addEventListener("pointerup", up);
        addEventListener("pointercancel", up);
    });
    box.addEventListener("click", (e) => {
        if (e.target.closest(".rcollapse")) {
            L.collapsed = !L.collapsed;
            draw(); // rebuilds the legend, and the moveset names keep clear of its new size
            return;
        }
        if (!e.target.closest(".rreset")) return;
        L.pos = null;
        placeLegend(L);
        draw();
    });
}

addEventListener("resize", () => [...LEGENDS, STRAIGHT_LEGEND].forEach(placeLegend));

function angleChartConfig() {
    return {
        val: (m) => m.deg,
        unit: "°",
        label: (m) => `${m.name} (${m.dir})`,
        numbers: $("aNumbers").checked,
        names: $("aNames").checked,
        paths: $("aPath").checked,
        ticks: false,
        finish: null,
        tip: (m, d) => `${m.name} — first step: ${d.toFixed(2)}° to the ${dirWord(m.dir)}`,
    };
}

// ---- New / edit moveset ----
// full rotations typed in the editor (whole number, 0 or more)
function lapsNow() {
    const v = Number($("aLaps").value);
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

// a total turn → whole rotations + final point (0 ≤ final < 360), ignoring float noise (e.g. 23039.9999999 → 64 laps, 0°)
function splitTurn(total) {
    const t = Math.round(total * 1e6) / 1e6;

    let laps = Math.floor(t / 360);
    let final = Math.round((t - laps * 360) * 1e6) / 1e6;
    if (final >= 360) ((laps += 1), (final -= 360));
    return { laps, final };
}

// ---- How the degrees per step are set: one of four methods, each with a "Use this method" tick ----
// "self":   Number of points + full rotations + final point (picked on the view or typed)
// "ref":    Measure with reference movesets (points = the steps landed)
// "back":   Measure one step back to 0° (points = the steps that fit up to 360°, as with "direct")
// "direct": degrees per step typed in (points = the steps that fit from 0° up to 360°, the last on or before it)
let measureMethod = "self";

const METHOD_UI = {
    self: { tick: "useSelf", box: "selfBox" },
    ref: { tick: "useRef", box: "measureBox" },
    back: { tick: "useBack", box: "backBox" },
    direct: { tick: "useDirect", box: "directBox" },
};

const methodOf = (m) => (m && METHOD_UI[m.method] ? m.method : m && m.measure ? "ref" : "self"); // older saves: no method

function setMethod(method) {
    measureMethod = method;
    for (const [key, ui] of Object.entries(METHOD_UI)) {
        const on = key === method;
        const box = $(ui.box);
        $(ui.tick).checked = on;
        box.classList.toggle("off", !on);
        box.querySelectorAll("input, select, button").forEach((el) => {
            if (el.id !== ui.tick) el.disabled = !on; // the tick itself stays usable
        });
        if (on) box.open = true;
    }
    if (method !== "self") hoverCw = null;
}

// the tick sits in the section's title row: clicking it must not open or close the section
for (const [key, ui] of Object.entries(METHOD_UI)) {
    $(ui.tick)
        .closest(".usepick")
        .addEventListener("click", (e) => {
            e.preventDefault(); // no expand/collapse (this also stops the browser toggling the box itself)
            setTimeout(() => {
                setMethod(key); // one method is always in use: ticking the one in use keeps it ticked
                updateEditUi();
            });
        });
}

const DIRECT_MIN = 0.01; // Direct degree entry: 0.01° to 360° per step (0.01° → 36,000 points)

function directDeg() {
    const v = Number($("aDirectDeg").value);
    return $("aDirectDeg").value !== "" && v >= DIRECT_MIN && v <= 360 ? v : null;
}

// steps for a direct entry to go from 0° round to 360°: the last one lands on or just before 360° (at least 1 step)
const directCount = (d) => Math.min(MAX_STEPS, Math.max(1, Math.floor(360 / d + 1e-9)));

// number of points of the draft, from the method in use
function angleCount() {
    if (measureMethod === "ref") {
        const ms = measureFromUi();
        return ms ? ms.steps : null;
    }
    if (measureMethod === "direct" || measureMethod === "back") {
        const d = draftDeg();
        return d !== null && d > 0 ? directCount(d) : null;
    }
    return newCount();
}

function draftDeg() {
    if (measureMethod === "ref") return measureDeg(measureFromUi());
    if (measureMethod === "direct") return directDeg();
    if (measureMethod === "back") return backDeg(backFromUi());
    const n = newCount();
    return n && pickFinal !== null ? (lapsNow() * 360 + pickFinal) / n : null;
}

// total turn of the draft
function angleTotal() {
    const n = angleCount();
    const d = draftDeg();
    if (!n || d === null) return null;
    return measureMethod === "self" ? lapsNow() * 360 + pickFinal : n * d;
}

function updateAngleEditUi() {
    document.querySelectorAll("#dirPick button").forEach((b) => b.classList.toggle("on", b.dataset.d === editDir));
    const name = $("newName").value.trim();
    const n = angleCount();
    const total = angleTotal();
    const deg = draftDeg();
    const msg = $("pickStep");
    const self = measureMethod === "self";
    if (total === null) {
        msg.textContent = !self
            ? measureMethod === "ref" || measureMethod === "back"
                ? "Fill in the reference measurement."
                : "Enter the degrees per step."
            : pickFinal === null
              ? "Click around the yellow circle to set where the final point lands, or type an angle."
              : "Enter the number of points.";
        msg.classList.remove("done");
    } else {
        const laps = total / 360;
        msg.textContent =
            `${n} points; final point at ${fmtDeg(splitTurn(total).final)} ${dirWord(editDir)}; total turn ` +
            `${fmtDeg(total)} (${+laps.toFixed(2)} lap${+laps.toFixed(2) === 1 ? "" : "s"}).`;
        msg.classList.add("done");
    }
    if (document.activeElement !== $("aFinal")) $("aFinal").value = pickFinal !== null ? +pickFinal.toFixed(2) : "";
    // the degrees per step from the method in use, on its own line under the colors
    $("degLine").textContent = deg !== null ? `Degrees per step: ${+deg.toFixed(6)}` : "";
    $("degLine").classList.toggle("hidden", deg === null);
    const dd = directDeg();
    const ddBad = dd === null && $("aDirectDeg").value !== ""; // typed, but not 0.01–360
    $("directInfo").textContent = ddBad
        ? "Must be between 0.01 and 360."
        : dd !== null
          ? `${directCount(dd)} point${directCount(dd) === 1 ? "" : "s"} to go from 0° to 360° (last one at ${fmtDeg(
                directCount(dd) * dd
            )}).`
          : "Type the degrees per step (0.01 to 360); the number of points is the steps that fit up to 360°.";
    $("directInfo").classList.toggle("done", dd !== null && measureMethod === "direct");
    $("directInfo").classList.toggle("err", ddBad);
    renderMeasure();
    renderBack();
    renderSelfResult();
    $("saveBtn").disabled = !(name && n && deg !== null);
    draw();
}

$("aDirectDeg").oninput = () => updateEditUi();

// movesets whose degrees come from this one: measured with it as a reference (the method they use)
function dependentsOf(name, st = S) {
    const uses = (refs) => refs.some((r) => r.ref.toLowerCase() === name.toLowerCase());
    return st.custom.filter(
        (c) =>
            c.name.toLowerCase() !== name.toLowerCase() &&
            ((methodOf(c) === "ref" && c.measure && uses(measureRefs(c.measure))) ||
                (methodOf(c) === "back" && c.back && uses(c.back.refs)))
    );
}

// in the editor: "25 movesets are measured against this one ▸", opening to their names
function renderDependents(m) {
    const deps = m ? dependentsOf(m.name).sort((a, b) => byName(a, b)) : [];
    $("depBox").classList.toggle("hidden", !deps.length);
    $("depBox").open = false;
    $("depSummary").textContent = `${deps.length} moveset${
        deps.length === 1 ? " is" : "s are"
    } measured against this one`;
    $("depList").innerHTML = deps
        .map(
            (c) =>
                `<span><span class="dot" style="background:${S.colors[c.id] || c.color}"></span>${escapeHtml(
                    c.name
                )}</span>`
        )
        .join("");
}

function startAngleEdit(m) {
    stopAnim(false);
    renderDependents(m);
    if (pickingZero) {
        pickingZero = false;
        syncAngleUi();
    }
    pickFinal = hoverCw = null;
    editDir = m ? m.dir : S.dirFilter === "L" ? "L" : "R";
    $("aLaps").value = 1;
    const method = methodOf(m);
    // each section shows what was last entered in it, even when another method was the one used
    if (m && m.self) {
        $("newCount").value = m.self.count;
        $("aLaps").value = m.self.laps;
        pickFinal = m.self.final;
    } else if (m) {
        // older saves: worked out from the moveset's points and degrees
        const { laps, final } = splitTurn(m.count * m.deg);
        $("aLaps").value = laps;
        pickFinal = final;
    }
    const direct = m && validNum(m.direct) && m.direct > 0 ? m.direct : m && method === "direct" ? m.deg : null;
    $("aDirectDeg").value = direct !== null ? +direct.toFixed(10) : "";
    // Number of points sits in "Measure with only this moveset" (Straight mode keeps it at the top)
    $("selfBody").append($("countRow"));
    startMeasure(m);
    startBack(m);
    startReq(m);
    // only the saved method's section starts expanded
    for (const ui of Object.values(METHOD_UI)) $(ui.box).open = false;
    setMethod(method);
}

// what is filled in under "Measure with only this moveset" (null until all of it is)
function selfFromUi() {
    const n = newCount();
    return n && pickFinal !== null ? { count: n, laps: lapsNow(), final: pickFinal } : null;
}

// every method's entries are saved whenever they are filled in, even while another method is in use, so switching
// methods later keeps them; only the ticked method sets the points and degrees per step
function angleEditData(name, _n, comment) {
    const n = angleCount();
    const deg = draftDeg();
    if (!name || !n || deg === null) return null;
    return {
        name,
        dir: editDir,
        count: n,
        deg,
        comment,
        method: measureMethod,
        self: selfFromUi() || undefined,
        measure: measureFromUi(),
        back: backFromUi() || undefined,
        ...reqFromUi(),
        direct: directDeg() ?? undefined,
    };
}

// ---- Measure with reference movesets ----
// `steps` steps of the new moveset land just short of (or past) `laps` × 360°, then some steps of one or more
// reference movesets (e.g. ZBowAimBB, all turned the same way) make it exact:
//   steps × deg ± Σ refSteps × refDeg = laps × 360   →   deg = (laps × 360 ∓ Σ refSteps × refDeg) / steps
// The measurement is saved with the moveset ({ steps, laps, past, refs: [{ ref, refSteps }] }), so correcting a
// reference's degrees later recalculates it. Older saves hold a single { ref, refSteps } instead of refs.
const DEFAULT_REF = "ZBowAimBB";
const findByName = (st, name) => st.custom.find((c) => c.name.toLowerCase() === String(name).toLowerCase());
const measureRefs = (ms) =>
    !ms ? [] : Array.isArray(ms.refs) ? ms.refs : ms.ref ? [{ ref: ms.ref, refSteps: ms.refSteps }] : [];

function measureDeg(ms, st = states.angle) {
    const refs = measureRefs(ms);
    if (!ms || !refs.length || !(ms.steps >= 1) || !(ms.laps >= 1)) return null;
    let sum = 0;
    for (const r of refs) {
        const ref = findByName(st, r.ref);
        if (!ref || !(r.refSteps >= 0)) return null;
        sum += r.refSteps * ref.deg;
    }
    const deg = (ms.laps * 360 + (ms.past ? 1 : -1) * sum) / ms.steps;
    return deg >= 0 ? deg : null;
}

// reference rows live in "Measure with reference movesets" (#mRefs) and "Measure one step back to 0°" (#bRefs)
const refRows = (box = "mRefs") => [...$(box).querySelectorAll(".mref")];

// reference steps may be fractional (e.g. 9.75 × a moveset); 0 or more
function refStepsOf(row) {
    const el = row.querySelector(".mRefSteps");
    const v = Number(el.value);
    return el.value !== "" && Number.isFinite(v) && v >= 0 ? v : null;
}

// what is missing or wrong in the measurement, for the message under it
function measureProblem() {
    const whole = (id) => $(id).value !== "" && Number.isInteger(Number($(id).value)) && Number($(id).value) >= 1;
    if (!whole("mSteps")) return "Enter the steps landed (a whole number, 1 or more).";
    if (!whole("mLaps")) return "Full rotations must be a whole number, 1 or more.";
    if (refRows().some((row) => refStepsOf(row) === null))
        return "Enter how many steps of each reference moveset made it exact (0 or more; decimals are fine).";
    return "Enter the steps taken, then how many reference steps made it exact.";
}

function measureFromUi() {
    const int = (el) => {
        const v = Number(el.value);
        return el.value !== "" && Number.isInteger(v) ? v : null;
    };

    const steps = int($("mSteps"));
    const laps = int($("mLaps"));
    if (!(steps >= 1) || !(laps >= 1)) return null;
    const refs = [];
    for (const row of refRows()) {
        const refSteps = refStepsOf(row);
        const ref = row.querySelector(".mRefSel").value;
        if (refSteps === null || !ref) return null;
        refs.push({ ref, refSteps });
    }
    if (!refs.length) return null;
    return { steps, laps, past: $("mSide").value === "past", refs };
}

// movesets that can be a reference (not the one being edited)
function refChoices() {
    const own = editing && editing.id;
    return states.angle.custom.filter((c) => c.id !== own).sort(byName);
}

// one "then 3 × ReferenceMoveset" line; a new line picks a moveset not used yet (ZBowAimBB, else the finest-turning)
function addRefRow(r = {}, box = "mRefs") {
    const opts = refChoices();
    const used = new Set(refRows(box).map((row) => row.querySelector(".mRefSel").value.toLowerCase()));
    const free = opts.filter((c) => !used.has(c.name.toLowerCase()));
    const pick =
        (r.ref && opts.find((c) => c.name.toLowerCase() === String(r.ref).toLowerCase())) ||
        findByName({ custom: free }, DEFAULT_REF) ||
        free.filter((c) => c.deg > 0).sort((a, b) => a.deg - b.deg)[0] ||
        free[0] ||
        opts[0];
    const row = document.createElement("div");
    row.className = "mline mref";
    row.innerHTML =
        `<span class="mRefWord"></span>` +
        `<input type="number" class="mRefSteps" min="0" step="any" aria-label="Reference moveset steps" />` +
        `<span>×</span>` +
        // the hidden select holds the value; the button opens the three-column list (refMenu below)
        `<select class="mRefSel" hidden aria-hidden="true" tabindex="-1">${opts
            .map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`)
            .join("")}</select>` +
        `<button type="button" class="refPick" aria-haspopup="listbox" aria-expanded="false" title="Reference moveset"></button>` +
        `<button type="button" class="mRefDel" title="Remove this reference moveset" aria-label="Remove reference">×</button>`;
    row.querySelector(".mRefSteps").value = r.refSteps ?? "";
    if (pick) row.querySelector(".mRefSel").value = pick.name;
    syncRefPick(row);
    $(box).append(row);
    syncRefRows(box);
    return row;
}

// ---- Reference moveset picker: a list with Name, L/R and Degrees, left movesets first, each side finest first ----
const refDegText = (c) => `${+c.deg.toFixed(4)}°`;

// in the list, whole degrees line up: missing decimals are padded with invisible zeros after the ° (77° → 77°.0000)
function refDegCell(c) {
    const [int, frac = ""] = String(+c.deg.toFixed(4)).split(".");
    const pad = (frac ? "" : ".") + "0".repeat(4 - frac.length);
    return `${int}${frac ? "." + frac : ""}°<span class="rmpad">${pad}</span>`; // ° stays next to the number
}

function refPickHtml(c) {
    return c
        ? `<span class="rpname">${escapeHtml(c.name)}</span><span class="tag ${c.dir}">${c.dir}</span>` +
              `<span class="rpdeg">(${+c.deg.toFixed(2)}°)</span><span class="rpcaret">▾</span>` // up to 2 decimals here, 4 in the list
        : `<span class="rpname">Choose…</span><span class="rpcaret">▾</span>`;
}

// the closed button shows the chosen moveset: name, L/R tag and (degrees)
function syncRefPick(row) {
    const name = row.querySelector(".mRefSel").value;
    row.querySelector(".refPick").innerHTML = refPickHtml(findByName(states.angle, name));
}

const refMenu = document.createElement("div");
refMenu.className = "refmenu hidden";
refMenu.setAttribute("role", "listbox");
refMenu.tabIndex = -1;
document.body.append(refMenu);
let refMenuRow = null; // the reference row whose list is open
let refMenuActive = -1; // keyboard-highlighted item

function refMenuItems() {
    return [...refMenu.querySelectorAll(".rmitem")];
}

function setRefMenuActive(i) {
    const items = refMenuItems();
    if (!items.length) return;
    refMenuActive = Math.max(0, Math.min(items.length - 1, i));
    items.forEach((el, k) => el.classList.toggle("active", k === refMenuActive));
    items[refMenuActive].scrollIntoView({ block: "nearest" });
}

function openRefMenu(row) {
    const btn = row.querySelector(".refPick");
    const cur = row.querySelector(".mRefSel").value.toLowerCase();
    const opts = refChoices().sort((a, b) =>
        a.dir !== b.dir ? (a.dir === "L" ? -1 : 1) : a.deg - b.deg || byName(a, b)
    );
    refMenu.innerHTML =
        `<div class="rmhead"><span>Name</span><span>L/R</span><span class="rmdeg">Deg</span></div>` +
        opts
            .map(
                (c) =>
                    `<div class="rmitem${
                        c.name.toLowerCase() === cur ? " on" : ""
                    }" role="option" data-name="${escapeHtml(c.name)}"><span class="rpname">${escapeHtml(
                        c.name
                    )}</span><span class="tag ${c.dir}">${c.dir}</span><span class="rmdeg">${refDegCell(
                        c
                    )}</span></div>`
            )
            .join("");
    refMenuRow = row;
    btn.setAttribute("aria-expanded", "true");
    refMenu.classList.remove("hidden");
    // under the button (above it when there is no room below), at least as wide as the button
    const r = btn.getBoundingClientRect();
    refMenu.style.minWidth = `${r.width}px`;
    refMenu.style.left = `${Math.min(r.left, innerWidth - refMenu.offsetWidth - 8)}px`;
    const below = innerHeight - r.bottom - 8;
    refMenu.style.top =
        below >= Math.min(refMenu.offsetHeight, 220)
            ? `${r.bottom + 2}px`
            : `${Math.max(8, r.top - 2 - refMenu.offsetHeight)}px`;
    refMenu.style.maxHeight = `${Math.max(160, below >= Math.min(refMenu.offsetHeight, 220) ? below : r.top - 10)}px`;
    const items = refMenuItems();
    setRefMenuActive(
        Math.max(
            0,
            items.findIndex((el) => el.classList.contains("on"))
        )
    );
    refMenu.focus({ preventScroll: true });
}

function closeRefMenu(refocus = false) {
    if (!refMenuRow) return;
    const btn = refMenuRow.querySelector(".refPick");
    btn.setAttribute("aria-expanded", "false");
    refMenu.classList.add("hidden");
    refMenuRow = null;
    if (refocus) btn.focus();
}

function pickRefMenu(name) {
    const row = refMenuRow;
    const sel = row.querySelector(".mRefSel");
    closeRefMenu(true);
    if (sel.value === name) return;
    sel.value = name;
    syncRefPick(row);
    sel.dispatchEvent(new Event("change", { bubbles: true })); // the section recalculates
}

document.addEventListener("click", (e) => {
    const btn = e.target.closest(".refPick");
    if (btn) {
        const row = btn.closest(".mref");
        if (refMenuRow === row) closeRefMenu();
        else {
            closeRefMenu();
            openRefMenu(row);
        }
        return;
    }
    const item = e.target.closest(".rmitem");
    if (item && refMenuRow) pickRefMenu(item.dataset.name);
    else if (!refMenu.contains(e.target)) closeRefMenu();
});

document.addEventListener("keydown", (e) => {
    const btn = e.target.closest && e.target.closest(".refPick");
    if (btn && !refMenuRow && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        openRefMenu(btn.closest(".mref"));
    }
});

refMenu.addEventListener("keydown", (e) => {
    e.stopPropagation(); // Esc closes only this list, not the editor
    const items = refMenuItems();
    if (e.key === "Escape" || e.key === "Tab") {
        if (e.key === "Escape") e.preventDefault();
        closeRefMenu(true);
    } else if (e.key === "ArrowDown") setRefMenuActive(refMenuActive + 1);
    else if (e.key === "ArrowUp") setRefMenuActive(refMenuActive - 1);
    else if (e.key === "Home") setRefMenuActive(0);
    else if (e.key === "End") setRefMenuActive(items.length - 1);
    else if (e.key === "Enter" || e.key === " ") {
        if (items[refMenuActive]) pickRefMenu(items[refMenuActive].dataset.name);
    } else return;
    e.preventDefault();
});

refMenu.addEventListener("mousemove", (e) => {
    const i = refMenuItems().indexOf(e.target.closest(".rmitem"));
    if (i >= 0 && i !== refMenuActive) setRefMenuActive(i);
});

// the list is placed against the page: close it when anything else scrolls or the window resizes
addEventListener("scroll", (e) => refMenuRow && !refMenu.contains(e.target) && closeRefMenu(), true);
addEventListener("resize", () => closeRefMenu());

// "then +" on every line when the steps landed before the full rotation, "then −" when after (always "then −" when
// going back to 0°); a line can be removed only while there is more than one (its × is hidden otherwise)
function syncRefRows(box = "mRefs") {
    const rows = refRows(box);
    const word = box === "bRefs" || $("mSide").value === "past" ? "then −" : "then +";
    rows.forEach((row) => {
        row.querySelector(".mRefWord").textContent = word;
        row.querySelector(".mRefDel").style.display = rows.length > 1 ? "" : "none"; // one row: the picker takes its space
    });
}

function renderMeasure() {
    const out = $("mResult");

    const ms = measureFromUi();
    const d = measureDeg(ms);
    out.classList.toggle("done", false);
    if (!refChoices().length) {
        out.textContent = "Save a reference moveset (such as ZBowAimBB) first.";
    } else if (d === null) {
        out.textContent = ms ? "That works out below 0° per step." : measureProblem();
    } else {
        const inUse = measureMethod === "ref";
        const sign = ms.past ? "+" : "−";
        const terms = ms.refs
            .map((r) => ` ${sign} ${r.refSteps} × ${+findByName(states.angle, r.ref).deg.toFixed(4)}°`)
            .join("");
        out.textContent = `(${ms.laps * 360}°${terms}) ÷ ${ms.steps} = ${+d.toFixed(5)}° per step`;
        out.classList.toggle("done", inUse);
    }
}

// the same line for "Measure with only this moveset": its working-out, green while it is the method in use
function renderSelfResult() {
    const out = $("selfResult");
    const n = newCount();
    out.classList.remove("done");
    if (!n || pickFinal === null) {
        out.textContent = !n
            ? "Enter the number of points."
            : "Click around the yellow circle to set the final point, or type an angle.";
        return;
    }
    const inUse = measureMethod === "self";
    const total = lapsNow() * 360 + pickFinal;
    out.textContent = `(${lapsNow() * 360}° + ${+pickFinal.toFixed(4)}°) ÷ ${n} = ${+(total / n).toFixed(5)}° per step`;
    out.classList.toggle("done", inUse);
}

const applyMeasure = () => updateEditUi();
["mSteps", "mLaps"].forEach((id) => ($(id).oninput = applyMeasure));

$("mSide").onchange = () => {
    syncRefRows();
    applyMeasure();
};

$("mRefs").addEventListener("input", applyMeasure);
$("mRefs").addEventListener("change", applyMeasure);

$("mRefs").addEventListener("click", (e) => {
    const del = e.target.closest(".mRefDel");
    if (!del || refRows().length < 2) return;
    del.closest(".mref").remove();
    syncRefRows();
    applyMeasure();
});

$("mAddRef").onclick = () => {
    addRefRow().querySelector(".mRefSteps").focus();
    applyMeasure();
};

function startMeasure(m) {
    const ms = m && m.measure;
    $("mSteps").value = ms ? ms.steps : "";
    $("mLaps").value = ms ? ms.laps : 1;
    $("mSide").value = ms && ms.past ? "past" : "short";
    $("mRefs").innerHTML = "";
    const refs = measureRefs(ms);
    (refs.length ? refs : [{}]).forEach((r) => addRefRow(r));
}

// ---- Measure one step back to 0° ----
// `steps` steps of the new moveset (usually 1), then reference movesets turned the other way bring it back to 0°:
//   steps × deg = Σ refSteps × refDeg   →   deg = Σ refSteps × refDeg / steps
// Saved with the moveset as { steps, refs: [{ ref, refSteps }] }; points = the steps that fit up to 360°.
function backDeg(b, st = states.angle) {
    if (!b || !b.refs.length || !(b.steps >= 1)) return null;
    let sum = 0;
    for (const r of b.refs) {
        const ref = findByName(st, r.ref);
        if (!ref || !(r.refSteps >= 0)) return null;
        sum += r.refSteps * ref.deg;
    }
    return sum > 0 ? sum / b.steps : null;
}

function backFromUi() {
    const v = Number($("bSteps").value);
    if ($("bSteps").value === "" || !Number.isInteger(v) || v < 1) return null;
    const refs = [];
    for (const row of refRows("bRefs")) {
        const refSteps = refStepsOf(row);
        const ref = row.querySelector(".mRefSel").value;
        if (refSteps === null || !ref) return null;
        refs.push({ ref, refSteps });
    }
    return refs.length ? { steps: v, refs } : null;
}

function renderBack() {
    const out = $("bResult");

    const b = backFromUi();
    const d = backDeg(b);
    out.classList.remove("done");
    if (!refChoices().length) out.textContent = "Save a reference moveset (such as ZBowAimBB) first.";
    else if (!b) {
        const v = Number($("bSteps").value);
        out.textContent =
            $("bSteps").value === "" || !Number.isInteger(v) || v < 1
                ? "Enter the steps forward (a whole number, 1 or more)."
                : "Enter how many steps of each reference moveset brought it back to 0° (decimals are fine).";
    } else if (d === null) out.textContent = "That works out to 0° per step.";
    else {
        const terms = b.refs
            .map((r) => `${r.refSteps} × ${+findByName(states.angle, r.ref).deg.toFixed(4)}°`)
            .join(" + ");
        const n = directCount(d);
        out.textContent =
            (b.steps === 1 ? `${terms}` : `(${terms}) ÷ ${b.steps}`) +
            ` = ${+d.toFixed(5)}° per step; ${n} points fit up to 360° (last one at ${fmtDeg(n * d)}).`;
        out.classList.toggle("done", measureMethod === "back");
    }
}

$("bSteps").oninput = applyMeasure;
$("bRefs").addEventListener("input", applyMeasure);
$("bRefs").addEventListener("change", applyMeasure);

$("bRefs").addEventListener("click", (e) => {
    const del = e.target.closest(".mRefDel");
    if (!del || refRows("bRefs").length < 2) return;
    del.closest(".mref").remove();
    syncRefRows("bRefs");
    applyMeasure();
});

$("bAddRef").onclick = () => {
    addRefRow({}, "bRefs").querySelector(".mRefSteps").focus();
    applyMeasure();
};

function startBack(m) {
    const b = m && m.back;
    $("bSteps").value = b ? b.steps : 1;
    $("bRefs").innerHTML = "";
    (b && b.refs.length ? b.refs : [{}]).forEach((r) => addRefRow(r, "bRefs"));
}

// { steps, refs: [{ ref, refSteps }] }, or undefined when not valid
function parseBack(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.refs)) return undefined;
    const steps = raw.steps == null ? 1 : Number(raw.steps);
    const refs = raw.refs.map((r) => ({ ref: String((r && r.ref) ?? "").trim(), refSteps: Number(r && r.refSteps) }));
    const ok =
        Number.isInteger(steps) &&
        steps >= 1 &&
        refs.length > 0 &&
        refs.every((r) => r.ref && Number.isFinite(r.refSteps) && r.refSteps >= 0);
    return ok ? { steps, refs } : undefined;
}

// after a save: follow a rename, then recalculate every measured moveset from its references
function refreshMeasured(st, oldName, newName) {
    const renamed = oldName && newName && oldName.toLowerCase() !== newName.toLowerCase();
    const follow = (refs) =>
        refs.forEach((r) => {
            if (r.ref.toLowerCase() === oldName.toLowerCase()) r.ref = newName;
        });
    st.custom.forEach((c) => {
        if (c.back && renamed) follow(c.back.refs);
        if (!c.measure) return;
        c.measure = parseMeasure(c.measure); // older single-reference saves → refs
        if (c.measure && renamed) follow(c.measure.refs);
    });
    for (let pass = 0; pass < 5; pass++) {
        // a few passes, in case one measured moveset is the reference for another
        let changed = false;
        for (const c of st.custom) {
            if (methodOf(c) === "back" && c.back) {
                if (c.back.refs.some((r) => r.ref.toLowerCase() === c.name.toLowerCase())) continue;
                const d = backDeg(c.back, st);
                if (d !== null && d !== c.deg) ((c.deg = d), (c.count = directCount(d)), (changed = true));
                continue;
            }
            if (methodOf(c) !== "ref" || !c.measure) continue;
            if (c.measure.refs.some((r) => r.ref.toLowerCase() === c.name.toLowerCase())) continue;
            const d = measureDeg(c.measure, st);
            if (d !== null && d !== c.deg) ((c.deg = d), (changed = true));
        }
        if (!changed) break;
    }
}

// reads both { refs: [{ ref, refSteps }] } and the older single { ref, refSteps }
function parseMeasure(raw) {
    if (!raw || typeof raw !== "object") return null;
    const refs = measureRefs(raw).map((r) => ({
        ref: String((r && r.ref) ?? "").trim(),
        refSteps: Number(r && r.refSteps),
    }));
    const ms = {
        steps: Number(raw.steps),
        laps: raw.laps == null ? 1 : Number(raw.laps),
        past: raw.past === true,
        refs,
    };
    const ok =
        Number.isInteger(ms.steps) &&
        ms.steps >= 1 &&
        Number.isInteger(ms.laps) &&
        ms.laps >= 1 &&
        refs.length > 0 &&
        refs.every((r) => r.ref && Number.isFinite(r.refSteps) && r.refSteps >= 0);
    return ok ? ms : null;
}

$("aFinal").oninput = () => {
    const v = Number($("aFinal").value);
    if ($("aFinal").value === "" || !(v >= 0 && v <= 360)) return;
    pickFinal = v;
    lock = "stop";
    typedStep = null;
    updateEditUi();
};

$("aFinal").onblur = updateEditUi;

$("aLaps").oninput = () => {
    const v = Number($("aLaps").value);
    if ($("aLaps").value === "" || !(v >= 0)) return;
    updateEditUi();
};

$("aLaps").onblur = () => {
    $("aLaps").value = lapsNow();
    updateEditUi();
};

document.querySelectorAll("#dirPick button").forEach(
    (b) =>
        (b.onclick = () => {
            editDir = b.dataset.d;
            updateEditUi();
        })
);

// screen angle of the pointer (clockwise from up), snapped to 0° or the target spoke within 6 screen px
function cwFromEvent(e) {
    const p = imagePointFromEvent(e);
    const dx = p.x - START.x;
    const dy = p.y - START.y;
    const cw = mod360((Math.atan2(dx, -dy) * 180) / Math.PI);
    const reach = Math.max(Math.hypot(dx, dy), R0) * scale; // screen px per radian
    const t = angleSettingsNow().target;
    for (const c of [zeroCw, cwOf(t.deg, t.dir)]) {
        const d = Math.min(Math.abs(cw - c), 360 - Math.abs(cw - c));
        if (rad(d) * reach <= 6) return c;
    }
    return mod360(Math.round(cw * 10) / 10);
}

// screen angle → degrees from 0° in the moveset's direction
const finalFromCw = (cw) => (editDir === "R" ? mod360(cw - zeroCw) : mod360(zeroCw - cw));

// picking the final point on the view only works while "Measure with only this moveset" is in use
const pickAngleAt = (e) => {
    if (measureMethod === "self") pickFinal = finalFromCw(cwFromEvent(e));
};

const hoverAngleAt = (e) => (hoverCw = measureMethod === "self" ? cwFromEvent(e) : null);

$("targetBtn").onclick = () => {
    const t = angleSettingsNow().target;
    pickFinal = mod360(t.dir === editDir ? t.deg : -t.deg);
    if (pickFinal === 0 && lapsNow() === 0) $("aLaps").value = 1; // 0° / 360° means a full lap, never "no turn"
    lock = "stop";
    typedStep = null;
    updateEditUi();
};

// ---- Import / export ----
function angleExportMoveset(m, st) {
    return {
        name: m.name,
        dir: m.dir,
        count: m.count,
        deg: round(m.deg, 10000),
        total: round(m.count * m.deg, 100),
        color: st.colors[m.id] || m.color,
        ...(m.comment ? { comment: m.comment } : {}),
        ...(m.instructions ? { instructions: m.instructions } : {}),
        ...(m.link ? { link: m.link } : {}),
        method: methodOf(m), // always written: a file can now hold every method's entries
        ...(m.self ? { self: m.self } : {}),
        ...(m.measure ? { measure: m.measure } : {}),
        ...(m.back ? { back: m.back } : {}),
        ...reqExport(m), // requires ([] = None), requiresOther
        ...(m.direct ? { direct: m.direct } : {}),
    };
}

// the saved "Measure with only this moveset" entries: { count, laps, final }
function parseSelf(raw) {
    if (!raw || typeof raw !== "object") return undefined;

    const count = Number(raw.count);
    const laps = Number(raw.laps);
    const final = Number(raw.final);
    const ok =
        Number.isInteger(count) && count >= 1 && Number.isInteger(laps) && laps >= 0 && final >= 0 && final <= 360;
    return ok ? { count, laps, final } : undefined;
}

// { name, dir: "L" | "R" (or "left" / "right"), count, deg (degrees per step) | total, color?, comment? }
function parseAngleMoveset(raw, i) {
    const { where, out } = parseCommon(raw, i);
    const d = String(raw.dir ?? raw.direction ?? "")
        .trim()
        .toUpperCase();
    const dir = d === "L" || d === "LEFT" ? "L" : d === "R" || d === "RIGHT" ? "R" : null;
    if (!dir) throw new Error(`${where} needs a "dir" of "L" or "R".`);
    let deg = raw.deg != null && raw.deg !== "" ? Number(raw.deg) : raw.degrees != null ? Number(raw.degrees) : NaN;
    const fromTotal = raw.total != null && raw.total !== "" ? Number(raw.total) / out.count : NaN;
    if (!validNum(deg)) deg = fromTotal;
    // "deg" is exported rounded to 4 decimals; when total / count matches it to that rounding, total / count is
    // the exact value (e.g. 64 laps over 922 steps lands exactly back on 0°)
    else if (validNum(fromTotal) && Math.abs(fromTotal - deg) <= 6e-5) deg = fromTotal;
    if (!validNum(deg)) throw new Error(`${where} needs a "deg" (degrees per step, 0 or more) or a "total".`);
    // a file entry without a valid "measure" clears it, so its own degrees per step win
    const measure = parseMeasure(raw.measure);
    const back = parseBack(raw.back);
    // "method": how the degrees were set ("self" | "ref" | "back" | "direct"); older files: measured = "ref"
    let method = METHOD_UI[raw.method] ? raw.method : measure ? "ref" : "self";
    if ((method === "ref" && !measure) || (method === "back" && !back)) method = "self";
    // the other methods' entries, kept for switching later: "self": { count, laps, final }, "direct": degrees per step
    const self = parseSelf(raw.self);
    const direct = validNum(Number(raw.direct)) && Number(raw.direct) > 0 ? Number(raw.direct) : undefined;
    return { ...out, dir, deg, method, measure, back, self, direct, ...parseReq(raw) };
}
