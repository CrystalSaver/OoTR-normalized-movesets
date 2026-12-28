// OoTR Normalizations: Straight mode. Distances straight up the carpet from the medallion centre.
// Uses the globals from shared.js; loaded after it.

// ---- End goal (finish line): name + distance from the start, editable in the ⋯ menu, saved and exported ----
const SETTINGS_KEY = "ootNormalizationsSettings.v1";
const DEFAULT_GOAL = { name: "Navi", distance: 2100 };
const savedSettings = readJson(SETTINGS_KEY, {}) || {};

let goal = {
    name: (savedSettings.goal && String(savedSettings.goal.name || "").trim()) || DEFAULT_GOAL.name,
    distance:
        Number(savedSettings.goal && savedSettings.goal.distance) > 0
            ? Number(savedSettings.goal.distance)
            : DEFAULT_GOAL.distance,
};

let FULL_DIST = goal.distance; // px from the start to the end goal
let FINISH_Y = START.y - FULL_DIST; // image y of the end goal
const PICK_TOP_Y = 163; // top of the grainy grey panel above the carpet (end of the pick line)
const LANE_GAP = 74; // horizontal spacing between lanes (image px): dot + its number label
const LANES_MAX_WIDTH = 740; // lanes squeeze together beyond this total width
const COMPARE_PAD = 70; // screen px kept free above the top point (and below the start when names are hidden)

// Give the distance either as `step` (pixels per execution) or `toTop` (executions to reach the end goal).
const stepOf = (m) => m.step ?? FULL_DIST / m.toTop;
const pct = (d) => ((d / FULL_DIST) * 100).toFixed(1) + "%";

// ---- Editing state ----
let pickY = null; // image y of the final stop
let hoverY = null;

// ---- Drawing ----
function labelEvery(step) {
    // label every point when they are far apart, otherwise every 2/5/10/... so labels never collide
    for (const k of [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000]) if (step * k >= 34) return k;
    return 1000;
}

function namePad() {
    // screen px needed below the start for the rotated lane names (rough width: 0.62 em per character)
    if (!$("laneNames").checked) return COMPARE_PAD;
    const names = sortedMoves()
        .filter((m) => S.shown.has(m.id) && plottable(m))
        .map((m) => m.name.length);
    return names.length
        ? Math.max(COMPARE_PAD, Math.min(230, 34 + Math.max(...names) * NAME_FONT_ZOOMED * 0.62))
        : COMPARE_PAD;
}

function drawLane(m, x, parent, { faded = false, labelSide = 1, compare = false, u = 1, upTo = null } = {}) {
    const step = stepOf(m);
    // Compare: the first point only; animating: up to the animation's point, stopping at the moveset's end
    const count = compare ? Math.min(1, m.count) : upTo !== null ? Math.min(upTo, m.count) : m.count;
    const endY = START.y - count * step;
    const g = el("g", { opacity: faded ? 0.35 : 1 }, parent);
    if ($("pathLines").checked) {
        el(
            "line",
            {
                x1: x,
                y1: START.y,
                x2: x,
                y2: endY,
                stroke: m.color,
                "stroke-width": (compare ? 2 : 3) * u,
                "stroke-dasharray": compare ? `${6 * u} ${5 * u}` : "10 8",
                opacity: 0.7,
            },
            g
        );
    }
    const r = compare ? 7 * u : Math.max(4, Math.min(13, step * 0.38));
    const every = compare ? 1 : labelEvery(step);
    const showNum = $("numbers").checked;
    for (let i = 1; i <= count; i++) {
        const y = START.y - i * step;
        const p = el("g", {}, g);
        const sw = compare ? 2 * u : r > 6 ? 3 : 1.5;
        if (m.colors) pieDot(x, y, r, m.colors, sw, p);
        else el("circle", { cx: x, cy: y, r, fill: m.color, stroke: "#111", "stroke-width": sw }, p);
        el("title", {}, p).textContent = `${m.members ? m.members.map((mm) => mm.name).join(", ") : m.name} — #${i}: ${(
            i * step
        ).toFixed(2)} px (${pct(i * step)} of start → ${goal.name})${m.comment ? "\n\n" + m.comment : ""}`;
        if (showNum && (i % every === 0 || i === count)) {
            const side = labelSide === 0 ? ((i / every) % 2 ? 1 : -1) : labelSide;
            const fs = compare ? 13 * u : 24;
            el(
                "text",
                {
                    x: x + side * (r + (compare ? 6 * u : 9)),
                    y: y + fs * 0.35,
                    fill: "#fff",
                    stroke: "#111",
                    "stroke-width": compare ? 3.5 * u : 5,
                    "paint-order": "stroke",
                    "font-size": fs,
                    "font-weight": 700,
                    "pointer-events": "none",
                    "text-anchor": side > 0 ? "start" : "end",
                    "font-family": "system-ui, sans-serif",
                },
                g
            ).textContent = compare ? `${step.toFixed(step < 10 ? 2 : 1)} px` : i;
        }
    }
    // y of the points that get a tick across the lanes: the first point when comparing, else just the end
    return compare ? [...Array(count)].map((_, i) => START.y - (i + 1) * step) : [endY];
}

// a point split into equal slices, one per color (identical movesets sharing a lane), clockwise from the top
function pieDot(x, y, r, colors, strokeW, parent) {
    colors.forEach((c, i) => {
        const a0 = (i / colors.length) * 2 * Math.PI - Math.PI / 2;
        const a1 = ((i + 1) / colors.length) * 2 * Math.PI - Math.PI / 2;

        const p0 = [x + r * Math.cos(a0), y + r * Math.sin(a0)];
        const p1 = [x + r * Math.cos(a1), y + r * Math.sin(a1)];
        el(
            "path",
            {
                d: `M${x},${y} L${p0[0]},${p0[1]} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p1[0]},${p1[1]} Z`,
                fill: c,
            },
            parent
        );
    });
    el("circle", { cx: x, cy: y, r, fill: "none", stroke: "#111", "stroke-width": strokeW }, parent);
}

// "Combine identical movesets": movesets with the same points and distance become one lane. The lane takes the
// name and color of the one with "Has priority when there is a tie" (else the first in the list) plus "+N".
function combineIdentical(moves) {
    const groups = new Map();
    for (const m of moves) {
        const key = `${m.count}|${Math.round(stepOf(m) * 1e4)}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(m);
    }
    return [...groups.values()].map((ms) => {
        if (ms.length === 1) return ms[0];
        const lead = ms.find((m) => m.tiePriority) || ms[0];
        return {
            ...lead,
            name: `${lead.name} +${ms.length - 1}`,
            members: ms,
            colors: [lead, ...ms.filter((m) => m !== lead)].map((m) => m.color),
        };
    });
}

function laneXs(k, gapMax = LANE_GAP, maxWidth = LANES_MAX_WIDTH) {
    if (k <= 1) return [START.x];
    const gap = Math.min(gapMax, maxWidth / (k - 1));
    return Array.from({ length: k }, (_, i) => START.x + (i - (k - 1) / 2) * gap);
}

function compareScale() {
    // scale at which the longest shown moveset's first point reaches near the top and the start sits near the bottom
    const active = sortedMoves().filter((m) => S.shown.has(m.id) && plottable(m));
    if (!active.length) return presetScale("fit");
    const span = Math.max(...active.map((m) => stepOf(m)));
    const s = (main.clientHeight - COMPARE_PAD - namePad()) / span;
    return Math.min(ZOOM_MAX, Math.max(presetScale("fit"), s));
}

function fitCompare() {
    // start just above the bottom of the view, longest first point just below the top
    zoomMode = "compare";
    const s = compareScale();
    applyScale(s, START.y - (main.clientHeight / 2 - namePad()) / s);
}

// Full path: sizes in image pixels. Compare: zoomed in, sizes in screen pixels.
function drawStraight() {
    // in the Compare view, keep the zoom fitted to whatever is shown (applyScale redraws)
    if (isCompare() && zoomMode === "compare") {
        const target = compareScale();
        if (Math.abs(target - scale) / scale > 0.002) return fitCompare();
    }
    svg.innerHTML = "";
    const active = sortedMoves().filter((m) => S.shown.has(m.id) && plottable(m) && !(editing && editing.id === m.id));
    const draft =
        editing && pickY !== null && newCount()
            ? {
                  name: $("newName").value.trim() || "New moveset",
                  count: newCount(),
                  step: (START.y - pickY) / newCount(),
                  color: editColor, // the color chosen in the editor
              }
            : null;
    // identical movesets on one lane (not while editing, so the one being changed stays on its own)
    const plotted = $("sCombine").checked && !editing ? combineIdentical(active) : active;
    // while editing, the draft sits on the pick line (centre) and the shown movesets keep their lanes, faded
    const lanes = draft ? [...plotted, draft] : plotted;
    const compare = isCompare();
    const u = compare ? 1 / scale : 1; // image px per screen px, so compare-view marks keep a fixed on-screen size
    const xs = compare
        ? laneXs(plotted.length, 150 * u, Math.max(150, main.clientWidth - 220) * u)
        : [...laneXs(plotted.length), ...(draft ? [START.x] : [])];

    const left = Math.min(START.x, ...xs);
    const right = Math.max(START.x, ...xs);

    if (editing && pickingLine) {
        el(
            "line",
            {
                x1: START.x,
                y1: START.y,
                x2: START.x,
                y2: PICK_TOP_Y,
                stroke: "#111",
                "stroke-width": 14,
                opacity: 0.45,
                "stroke-linecap": "round",
            },
            svg
        );
        el(
            "line",
            {
                x1: START.x,
                y1: START.y,
                x2: START.x,
                y2: PICK_TOP_Y,
                stroke: COLOR_ACCENT,
                "stroke-width": 6,
                opacity: 0.9,
                "stroke-linecap": "round",
            },
            svg
        );
        el(
            "line",
            {
                x1: START.x - 40,
                y1: PICK_TOP_Y,
                x2: START.x + 40,
                y2: PICK_TOP_Y,
                stroke: COLOR_ACCENT,
                "stroke-width": 6,
                "stroke-linecap": "round",
            },
            svg
        );
    }

    // start bar joining the lanes, then the lanes themselves
    if (lanes.length > 1) {
        el(
            "line",
            {
                x1: left,
                y1: START.y,
                x2: right,
                y2: START.y,
                stroke: "#fff",
                "stroke-width": compare ? 3 * u : 4,
                opacity: 0.8,
            },
            svg
        );
    }
    const single = plotted.length <= 1;
    // hovering a legend row fades every other moveset
    const focus = !editing && $("sLegend").checked && active.some((m) => m.id === legendFocus) ? legendFocus : null;
    const dim = (m) => (editing && m !== draft) || (focus !== null && !(m.members || [m]).some((x) => x.id === focus));
    sAnimTotal = Math.max(0, ...active.map((m) => m.count)); // the animation pauses once every lane is at its end
    const upTo = sAnimating() && !compare ? sAnim.step : null;
    const ticks = lanes.map((m, i) =>
        drawLane(m, xs[i], svg, {
            faded: dim(m),
            labelSide: compare ? 1 : m === draft || single ? 0 : 1,
            compare,
            u,
            upTo: m === draft ? null : upTo,
        })
    );

    // ticks across all lanes at each moveset's end (or at the first point when comparing)
    if (lanes.length > 1 && $("endTicks").checked) {
        lanes.forEach((m, i) =>
            ticks[i].forEach((y) => {
                el(
                    "line",
                    {
                        x1: left - (compare ? 14 * u : 22),
                        y1: y,
                        x2: right + (compare ? 14 * u : 22),
                        y2: y,
                        stroke: m.color,
                        "stroke-width": compare ? 1.5 * u : 2.5,
                        "stroke-dasharray": compare ? `${3 * u} ${4 * u}` : "4 6",
                        opacity: dim(m) ? 0.3 : 0.85,
                    },
                    svg
                );
            })
        );
    }

    if (editing) {
        const k = 1 / scale; // image px per screen px, for hairlines that stay 1 px on screen
        if (pickingLine) {
            // end goal (finish line) marker on the pick line; clicks near it snap to it exactly
            el(
                "line",
                {
                    x1: START.x - 46,
                    y1: FINISH_Y,
                    x2: START.x + 46,
                    y2: FINISH_Y,
                    stroke: COLOR_GOAL,
                    "stroke-width": Math.max(2, 2 * k),
                },
                svg
            );
            el(
                "text",
                {
                    x: START.x + 52,
                    y: FINISH_Y,
                    fill: COLOR_GOAL,
                    stroke: "#111",
                    "stroke-width": 3 * k,
                    "paint-order": "stroke",
                    "font-size": 13 * k,
                    "font-weight": 700,
                    "dominant-baseline": "central",
                    "pointer-events": "none",
                    "font-family": "system-ui, sans-serif",
                },
                svg
            ).textContent = `${goal.name} (${+FULL_DIST.toFixed(2)} px)`;
        }
        if (hoverY !== null) {
            // small ring plus a 1 px crosshair line for precise placement
            el(
                "line",
                {
                    x1: START.x - 30,
                    y1: hoverY,
                    x2: START.x + 30,
                    y2: hoverY,
                    stroke: "#fff",
                    "stroke-width": k,
                    opacity: 0.9,
                },
                svg
            );
            el(
                "circle",
                { cx: START.x, cy: hoverY, r: 5, fill: "none", stroke: "#fff", "stroke-width": Math.max(1, 1.5 * k) },
                svg
            );
        }
        if (pickY !== null) {
            el(
                "line",
                {
                    x1: START.x - 24,
                    y1: pickY,
                    x2: START.x + 24,
                    y2: pickY,
                    stroke: COLOR_ACCENT,
                    "stroke-width": 1.5 * k,
                },
                svg
            );
            el(
                "circle",
                {
                    cx: START.x,
                    cy: pickY,
                    r: 6,
                    fill: "none",
                    stroke: COLOR_ACCENT,
                    "stroke-width": Math.max(1.5, 2 * k),
                },
                svg
            );
        }
    }

    // finish line (end goal) across the hall, fixed on-screen thickness
    if ($("finishLine").checked) {
        const k = 1 / scale;
        el(
            "line",
            {
                x1: 0,
                y1: FINISH_Y,
                x2: IMG_W,
                y2: FINISH_Y,
                stroke: COLOR_GOAL,
                "stroke-width": 2 * k,
                "stroke-dasharray": `${10 * k} ${6 * k}`,
                opacity: 0.9,
                "pointer-events": "none",
            },
            svg
        );
        el(
            "text",
            {
                x: right + 70 * k,
                y: FINISH_Y - 8 * k,
                fill: COLOR_GOAL,
                stroke: "#111",
                "stroke-width": 3 * k,
                "paint-order": "stroke",
                "font-size": 13 * k,
                "font-weight": 700,
                "pointer-events": "none",
                "font-family": "system-ui, sans-serif",
            },
            svg
        ).textContent = `${goal.name} (${+FULL_DIST.toFixed(2)} px)`;
    }

    // lane names, rotated, just below the start line (fixed on-screen size at any zoom)
    if ($("laneNames").checked) {
        const k = 1 / scale;
        lanes.forEach((m, i) => {
            // start below the start marker's outer edge (r 16 + stroke in image px, or r 9 + stroke on screen in Compare)
            const markerEdge = compare ? 10.5 : 18.5 * scale; // screen px
            const y0 = START.y + (markerEdge + 10) * k;
            el(
                "text",
                {
                    x: xs[i],
                    y: y0,
                    transform: `rotate(-90 ${xs[i]} ${y0})`,
                    fill: m.color,
                    stroke: "#111",
                    "stroke-width": 3 * k,
                    "paint-order": "stroke",
                    "font-size": nameFont() * k,
                    "font-weight": 600,
                    "text-anchor": "end",
                    "dominant-baseline": "central",
                    "pointer-events": "none",
                    opacity: dim(m) ? 0.35 : 1,
                    "font-family": "system-ui, sans-serif",
                },
                svg
            ).textContent = m.name;
        });
    }

    drawStartMarker(compare, u);
    renderStraightLegend(editing ? [] : active);
    syncStraightAnimUi(); // the Step slider follows the animation (and how far it can go)
}

// ---- Legend (top left; drag, collapse and reset are handled with angle mode's legends in angle.js) ----
// One row per shown moveset: Points, Px per step, End distance and % of the end goal, each column on/off in
// "Legend settings". Its spot and collapsed state are kept until the page reloads.
const STRAIGHT_LEGEND = { id: "resultsS", side: "left", pos: null, collapsed: false, html: "" };

function renderStraightLegend(lanes) {
    const L = STRAIGHT_LEGEND;
    const box = $(L.id);
    const rows = $("sLegend").checked ? lanes : [];
    box.classList.toggle("hidden", !rows.length);
    box.classList.toggle("collapsed", L.collapsed);
    if (!rows.length) {
        L.html = "";
        return;
    }
    const cols = [
        ["sLegPts", "Pts", (m) => m.count],
        ["sLegStep", "Px/step", (m) => (+stepOf(m).toFixed(2)).toString()],
        ["sLegEnd", "End px", (m) => (+(m.count * stepOf(m)).toFixed(1)).toString()],
        ["sLegPct", `% ${escapeHtml(goal.name)}`, (m) => pct(m.count * stepOf(m))],
    ].filter(([id]) => $(id).checked);
    const head = `<th></th><th class="name">Name</th>${cols.map((c) => `<th class="num">${c[1]}</th>`).join("")}`;
    const body = rows
        .map(
            (m) =>
                `<tr data-id="${escapeHtml(m.id)}"><td><span class="dot" style="background:${
                    m.color
                }"></span></td><td class="name">${escapeHtml(m.name)}</td>${cols
                    .map((c) => `<td class="num">${c[2](m)}</td>`)
                    .join("")}</tr>`
        )
        .join("");
    const title = $("sLegPct").checked
        ? `Movesets · ${escapeHtml(goal.name)} at ${+FULL_DIST.toFixed(2)} px`
        : "Movesets";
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
    const focus = rows.some((m) => m.id === legendFocus) ? legendFocus : null;
    box.querySelectorAll("tbody tr").forEach((tr) => tr.classList.toggle("dim", !!focus && tr.dataset.id !== focus));
}

function straightChartConfig() {
    return {
        val: stepOf,
        unit: " px",
        label: (m) => m.name,
        numbers: $("numbers").checked,
        names: $("laneNames").checked,
        paths: $("pathLines").checked,
        ticks: $("endTicks").checked,
        finish: $("finishLine").checked
            ? { value: FULL_DIST, text: `${goal.name} (${+FULL_DIST.toFixed(2)} px)` }
            : null,
        tip: (m, d) => `${m.name} — first point: ${d.toFixed(2)} px (${pct(d)} of start → ${goal.name})`,
    };
}

// ---- New / edit moveset ----
function draftStep() {
    const n = newCount();
    if (lock === "dist" && typedStep !== null) return typedStep;
    return pickY !== null && n ? (START.y - pickY) / n : null;
}

function updateStraightEditUi() {
    const name = $("newName").value.trim();
    const n = newCount();
    const step = $("pickStep");
    if (pickY === null) {
        step.textContent = pickingLine
            ? "Click on the orange line to set the final stopping point (Esc to cancel)."
            : "Type a distance, or click the ⌖ button beside it to pick the final stop on the line.";
        step.classList.remove("done");
    } else {
        const d = START.y - pickY;
        step.textContent = `Final stop: ${d.toFixed(1)} px from the start (${pct(d)} of start → ${goal.name})${
            pickingLine ? ". Click on the orange line to move it (Esc to cancel)." : "."
        }`;
        step.classList.add("done");
    }
    // keep the distance box in sync, but never overwrite it while the user is typing in it
    if (document.activeElement !== $("newDist")) {
        const s = draftStep();
        $("newDist").value = s !== null ? +s.toFixed(2) : "";
    }
    $("saveBtn").disabled = !(name && n && pickY !== null);
    draw();
}

function startStraightEdit(m) {
    setStraightPicking(false); // the pick line shows only after the ⌖ button beside Distance
    startReq(m); // requirements (shared.js)
    $("tiePriority").checked = !!(m && m.tiePriority);
    sStopAnim(false);
    pickY = m ? START.y - m.count * m.step : null;
    hoverY = null;
}

// the number of points changed: with a typed distance, the final stop moves
function keepTypedDistance() {
    const n = newCount();
    if (lock === "dist" && typedStep !== null && n) pickY = START.y - n * typedStep;
}

function straightEditData(name, n, comment) {
    if (!name || !n || pickY === null) return null;
    const step = draftStep();
    // tiePriority: comes first among movesets with the same points and distance when sorting
    return {
        name,
        count: n,
        step,
        endY: START.y - n * step,
        comment,
        tiePriority: $("tiePriority").checked || undefined,
        ...reqFromUi(), // requirements (shared.js)
    };
}

$("newDist").oninput = () => {
    const v = Number($("newDist").value);
    if ($("newDist").value === "" || !(v >= 0)) return;
    lock = "dist";
    typedStep = v;
    const n = newCount();
    if (n) pickY = START.y - n * v;
    updateEditUi();
};

$("newDist").onblur = updateEditUi; // tidy the shown value once the user leaves the box

function imageYFromEvent(e) {
    return Math.min(START.y - 1, Math.max(PICK_TOP_Y, imagePointFromEvent(e).y)); // snap onto the pick line
}

// within 6 screen px of the end goal → exactly on it
const snapNavi = (y) => (Math.abs(y - FINISH_Y) * scale <= 6 ? FINISH_Y : y);
// Picking the final stop: the ⌖ button beside Distance shows the orange line; one click on it sets the stop and
// hides the line again (the button or Esc cancels). Without it, clicks on the view do nothing.
let pickingLine = false;

function setStraightPicking(on) {
    pickingLine = on;
    hoverY = null;
    $("sPickBtn").classList.toggle("on", on);
    $("sPickBtn").setAttribute("aria-pressed", String(on));
    stage.classList.toggle("picking", on);
}

$("sPickBtn").onclick = () => {
    setStraightPicking(!pickingLine);
    updateEditUi();
};

// returns false when not picking (the click is ignored)
function pickStraightAt(e) {
    if (!pickingLine) return false;
    pickY = snapNavi(Math.round(imageYFromEvent(e) * 10) / 10);
    setStraightPicking(false);
    return true;
}

const hoverStraightAt = (e) => (hoverY = pickingLine ? snapNavi(imageYFromEvent(e)) : null);

$("naviBtn").onclick = () => {
    pickY = FINISH_Y;
    lock = "stop";
    typedStep = null;
    updateEditUi();
};

// ---- Settings: end goal + display checkboxes ----
const DISPLAY_KEYS = {
    numbers: "numbers",
    backgroundImage: "bgImage",
    pathLines: "pathLines",
    movesetNames: "laneNames",
    endTicks: "endTicks",
    finishLine: "finishLine",
    combineIdentical: "sCombine",
    legend: "sLegend",
    legendPoints: "sLegPts",
    legendStep: "sLegStep",
    legendEnd: "sLegEnd",
    legendPercent: "sLegPct",
};

function currentSettings() {
    const display = {};
    for (const [key, id] of Object.entries(DISPLAY_KEYS)) display[key] = $(id).checked;
    return {
        goal: { name: goal.name, distance: FULL_DIST },
        display,
        bgOpacity: Number($("sBgOpacity").value), // background image opacity, 0–100%
        anim: { speed: Number($("sAnSpeed").value) },
    };
}

// goal, background opacity and animation speed are remembered between visits
function saveStraightSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(currentSettings()));
}

// background opacity (0–100) and animation speed (1–60/s) from saved or imported settings
function applyStraightExtras(st) {
    const o = Number(st.bgOpacity);
    if (st.bgOpacity != null && o >= 0 && o <= 100) $("sBgOpacity").value = o;
    const sp = Number(st.anim && st.anim.speed);
    if (sp >= 1 && sp <= 60) $("sAnSpeed").value = sp;
    syncStraightBgUi();
    syncStraightAnimUi();
}

function setGoal(name, distance) {
    goal = {
        name: String(name || "").trim() || DEFAULT_GOAL.name,
        distance: distance > 0 ? distance : DEFAULT_GOAL.distance,
    };
    FULL_DIST = goal.distance;
    FINISH_Y = START.y - FULL_DIST;
    saveStraightSettings();
    syncGoalUi();
    renderList();
    if (editing) updateEditUi();
    else draw();
}

function syncGoalUi() {
    if (document.activeElement !== $("goalName")) $("goalName").value = goal.name;
    if (document.activeElement !== $("goalDist")) $("goalDist").value = goal.distance;
    // bullseye button beside Distance: hover text names the end goal
    const tgt = `Sets the final stop to ${goal.name} (${+goal.distance.toFixed(2)} px)`;
    $("naviBtn").title = tgt;
    $("naviBtn").setAttribute("aria-label", tgt);
}

function applySettings(st) {
    // returns true if the file carried settings
    if (!st || typeof st !== "object") return false;
    if (st.display && typeof st.display === "object") {
        for (const [key, id] of Object.entries(DISPLAY_KEYS)) {
            if (typeof st.display[key] === "boolean") $(id).checked = st.display[key];
        }
    }
    applyStraightExtras(st);
    applyBg();
    if (st.goal && typeof st.goal === "object") setGoal(st.goal.name ?? goal.name, Number(st.goal.distance));
    else draw();
    return true;
}

$("goalName").oninput = () => {
    if ($("goalName").value.trim()) setGoal($("goalName").value, FULL_DIST);
};

$("goalDist").oninput = () => {
    const v = Number($("goalDist").value);
    if ($("goalDist").value !== "" && v > 0) setGoal(goal.name, v);
};

$("goalName").onblur = $("goalDist").onblur = syncGoalUi; // put back a valid value if the box was left empty

// "Initial settings…" (⋯ menu) opens its own window: the end goal and the finish line
$("sInitBtn").onclick = () => {
    setMenu(false);
    $("sInitDialog").showModal();
};

$("sInitX").onclick = () => $("sInitDialog").close();

$("numbers").onchange = draw;
$("pathLines").onchange = draw;
$("finishLine").onchange = draw;

$("bgImage").onchange = () => {
    applyBg();
    syncStraightBgUi();
};

$("laneNames").onchange = () => (zoomMode === "compare" && isCompare() ? fitCompare() : draw());
$("endTicks").onchange = draw;
$("sCombine").onchange = draw;
["sLegend", "sLegPts", "sLegStep", "sLegEnd", "sLegPct"].forEach((id) => ($(id).onchange = draw));

// the display checkboxes are remembered between visits (from the saved settings, then on every change)
for (const [key, id] of Object.entries(DISPLAY_KEYS)) {
    const d = savedSettings.display;
    if (d && typeof d[key] === "boolean") $(id).checked = d[key];
    $(id).addEventListener("change", saveStraightSettings);
}

// ---- Background settings: opacity slider (only with the image shown) ----
function syncStraightBgUi() {
    $("sBgOpacityVal").textContent = `${$("sBgOpacity").value}%`;
    const off = !$("bgImage").checked;
    $("sBgOpacity").disabled = $("sBgOpacityReset").disabled = off;
    $("sBgOpacityRow").classList.toggle("disabled", off);
}

$("sBgOpacity").oninput = () => {
    applyBg();
    syncStraightBgUi();
    saveStraightSettings();
};

$("sBgOpacityReset").onclick = () => {
    $("sBgOpacity").value = 25;
    $("sBgOpacity").oninput();
};

// ---- Animate ----
// Play plots point 1 of every shown moveset, then point 2, … Each moveset stops at its own end point; when every
// moveset has reached its end it pauses there. The Step slider shows and moves the progress; Stop goes back to the
// normal plot. Only the full-path view animates (Compare shows just the first points).
const sAnim = { step: null, playing: false, timer: 0 }; // step null = not animating
let sAnimTotal = 0; // points until every shown moveset has reached its end (worked out by drawStraight)
const sAnimating = () => sAnim.step !== null && !editing;
const sAnimDelay = () => 1000 / Number($("sAnSpeed").value);

function syncStraightAnimUi() {
    const on = sAnimating();
    $("sAnPlay").classList.toggle("on", sAnim.playing);
    $("sAnPause").disabled = !sAnim.playing;
    $("sAnStop").disabled = !on;
    $("sAnSpeedVal").textContent = `${$("sAnSpeed").value}/s`;
    $("sAnProgress").max = Math.max(1, sAnimTotal);
    $("sAnProgress").value = on ? sAnim.step : 0;
    $("sAnProgressVal").textContent = on ? `${sAnim.step} / ${sAnimTotal}` : "–";
}

// one point per tick, every 1/speed seconds (the speed slider is read each tick, so it changes the pace at once)
function sAnimTick() {
    if (!sAnim.playing) return;
    if (isAngle()) return sPauseAnim(); // switched to Angle mode
    sAnim.step = Math.min(Math.max(sAnimTotal, 1), sAnim.step + 1);
    draw();
    if (sAnim.step >= sAnimTotal) sAnim.playing = false; // every moveset is at its end: pause there
    syncStraightAnimUi();
    if (sAnim.playing) sAnim.timer = setTimeout(sAnimTick, sAnimDelay());
}

function sPlayAnim() {
    if (editing) return;
    if (!sAnimating() || sAnim.step >= sAnimTotal) sAnim.step = 1; // from the start (again)
    sAnim.playing = true;
    draw();
    syncStraightAnimUi();
    clearTimeout(sAnim.timer);
    sAnim.timer = setTimeout(sAnimTick, sAnimDelay());
}

function sPauseAnim() {
    sAnim.playing = false;
    clearTimeout(sAnim.timer);
    syncStraightAnimUi();
}

function sStopAnim(redraw = true) {
    sPauseAnim();
    sAnim.step = null;
    syncStraightAnimUi();
    if (redraw) draw();
}

$("sAnPlay").onclick = sPlayAnim;
$("sAnPause").onclick = sPauseAnim;
$("sAnStop").onclick = () => sStopAnim();

$("sAnProgress").oninput = () => {
    if (editing) return;
    sAnim.step = Math.max(1, Number($("sAnProgress").value));
    draw();
    syncStraightAnimUi();
};

$("sAnSpeed").oninput = () => {
    syncStraightAnimUi();
    saveStraightSettings();
};

// which folds of the Straight ⋯ menu are open is remembered
const STRAIGHT_UI_KEY = "ootNormalizationsStraightUi.v1";

{
    const folds = { pointOpen: "sPointBox", legendOpen: "sLegendBox", animOpen: "sAnimBox", bgOpen: "sBgBox" };
    const ui = readJson(STRAIGHT_UI_KEY, {}) || {};
    for (const [key, id] of Object.entries(folds)) $(id).open = !!ui[key];
    const saveUi = () => {
        const out = {};
        for (const [key, id] of Object.entries(folds)) out[key] = $(id).open;
        localStorage.setItem(STRAIGHT_UI_KEY, JSON.stringify(out));
    };
    for (const id of Object.values(folds)) $(id).ontoggle = saveUi;
}

applyStraightExtras(savedSettings); // the saved opacity and speed

// ---- Import / export ----
function straightExportMoveset(m, st) {
    return {
        name: m.name,
        count: m.count,
        step: round(m.step, 10000),
        endY: round(START.y - m.count * m.step, 10),
        color: st.colors[m.id] || m.color,
        ...(m.comment ? { comment: m.comment } : {}),
        ...(m.instructions ? { instructions: m.instructions } : {}),
        ...(m.link ? { link: m.link } : {}),
        ...(m.tiePriority ? { tiePriority: true } : {}),
        ...reqExport(m), // requires ([] = None), requiresOther
    };
}

// { name, count, step (px per execution) | endY (image y of the final stop) | toTop, color?, comment?, instructions?, link?, tiePriority?,
//   requires?, requiresOther? }
function parseMoveset(raw, i) {
    const { where, out } = parseCommon(raw, i);
    let step = raw.step != null && raw.step !== "" ? Number(raw.step) : NaN;
    if (!validNum(step) && raw.endY != null) step = Math.max(0, (START.y - Number(raw.endY)) / out.count);
    if (!validNum(step) && raw.toTop != null) step = FULL_DIST / Number(raw.toTop);
    if (!validNum(step)) throw new Error(`${where} needs a "step" (0 or more), "endY" or "toTop".`);
    return {
        ...out,
        step,
        endY: START.y - out.count * step,
        tiePriority: raw.tiePriority === true || undefined,
        ...parseReq(raw),
    };
}
