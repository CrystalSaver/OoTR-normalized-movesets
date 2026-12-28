// OoTR Normalizations: logic shared by both modes.
// Geometry, per-mode state and storage, the moveset list, drawing helpers, the Chart view, the add/edit panel,
// the ⋯ menu, import/export, zoom and the Straight / Angle switch.
//
// These are plain scripts (not modules) so the page also works when opened straight from disk. They share one
// global scope and load in order: constants.js, shared.js, straight.js, angle.js. Functions from the other files are only called
// at run time; start-up waits for DOMContentLoaded, by which point all three files have loaded.

// ---- Geometry measured on ToT-final.png (image pixels) ----
const IMG_W = 1920;
const IMG_H = 3143;
const START = { x: 957, y: 2616 }; // centre of the bottom medallion

const COLORS = [
    "#33c6ff",
    "#7dff5a",
    "#ffb02e",
    "#c77dff",
    "#ff5ad1",
    "#3dffd8",
    "#ff7a45",
    "#e8ff3d",
    "#5a8cff",
    "#ff3b6b",
    // 18 more, picked to stand apart from the ones above and from the stone, rings and medallion of the background
    "#f0a8c6",
    "#e4f0a8",
    "#ff00ff",
    "#ffbb99",
    "#a8aef0",
    "#90d161",
    "#99ffff",
    "#c6ba39",
    "#00ff00",
    "#f7a1f7",
    "#f471a8",
    "#39c680",
    "#aaff00",
    "#ff5500",
    "#f4717c",
    "#a1f7b6",
    "#26d962",
    "#def471",
]; // shown as the 2 × 14 preset grid in the editor; new movesets take the first one not in use

const $ = (id) => document.getElementById(id);
$("appVersion").textContent = `Last updated: ${DATE_LAST_UPDATED}`; // constants.js
const NS = "http://www.w3.org/2000/svg";
const svg = $("overlay");
const stage = $("stage");

function readJson(key, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(key));
        return v ?? fallback;
    } catch {
        return fallback;
    }
}

// ---- Per-mode state ----
// Each mode has its own movesets, shown set, colours, sort, view and storage keys.
// Straight mode keeps the original keys, so existing saves load unchanged.
const MODE_CFG = {
    straight: {
        storeKey: "ootNormalizationsMovesets.v1", // custom movesets
        viewKey: "ootNormalizationsView.v1", // shown ids + colour overrides + sort + view
        sorts: ["manual", "name", "count", "step"],
        // step 0 = a move that does not travel (kept, not plotted)
        valid: (m) => m && m.name && m.count > 0 && m.step >= 0,
    },
    angle: {
        storeKey: "ootNormalizationsAngleMovesets.v1",
        viewKey: "ootNormalizationsAngleView.v1",
        sorts: ["manual", "name", "dir", "count", "step"],
        valid: (m) => m && m.name && m.count > 0 && m.deg >= 0 && (m.dir === "L" || m.dir === "R"),
    },
};

const APP_KEY = "ootNormalizationsApp.v1"; // { mode }

function loadState(key) {
    const cfg = MODE_CFG[key];
    let custom = readJson(cfg.storeKey, []);
    if (!Array.isArray(custom)) custom = [];
    custom = custom.filter(cfg.valid);
    custom.forEach((m, i) => {
        if (!m.id) m.id = "c-" + Date.now().toString(36) + "-" + i;
    });
    const view = readJson(cfg.viewKey, {});
    return {
        key,
        cfg,
        custom,
        shown: new Set(Array.isArray(view.shown) ? view.shown : []),
        colors: view.colors && typeof view.colors === "object" ? view.colors : {},
        // list (and lane) order: "manual" (your dragged order) | "name" | "dir" | "count" | "step"; dir 1 ascending / -1 descending
        sort:
            view.sort && cfg.sorts.includes(view.sort.key)
                ? { key: view.sort.key, dir: view.sort.dir === -1 ? -1 : 1 }
                : { key: "count", dir: 1 }, // default: fewest points at the top
        viewMode: ["compare", "chart"].includes(view.mode) ? view.mode : view.mode === "first2" ? "compare" : "full",
        dirFilter: ["L", "R", "all"].includes(view.dirFilter) ? view.dirFilter : "L", // Left unless another was picked
        // requirements filter (angle): the items you do NOT have; movesets needing any of them are hidden
        reqMissing: Array.isArray(view.reqMissing) ? view.reqMissing.filter((i) => typeof i === "string") : [],
    };
}

function persistState(st) {
    localStorage.setItem(st.cfg.storeKey, JSON.stringify(st.custom));
    const view = { shown: [...st.shown], colors: st.colors, sort: st.sort, mode: st.viewMode };
    if (st.key === "angle") view.dirFilter = st.dirFilter;
    view.reqMissing = st.reqMissing;
    localStorage.setItem(st.cfg.viewKey, JSON.stringify(view));
}

const states = { straight: loadState("straight"), angle: loadState("angle") };
let mode = readJson(APP_KEY, {}).mode === "angle" ? "angle" : "straight";
let S = states[mode]; // the current mode's state
const isAngle = () => mode === "angle";
persistState(states.straight); // stores ids assigned to older saves
persistState(states.angle);
const persist = () => persistState(S);

const allMoves = (st = S) => st.custom.map((m) => ({ ...m, custom: true, color: st.colors[m.id] || m.color }));
const valOf = (m) => (isAngle() ? m.deg : stepOf(m)); // px per execution, or degrees per step
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

function sortedMoves() {
    const sort = S.sort;
    if (sort.key === "manual") return sort.dir > 0 ? allMoves() : allMoves().reverse();
    const val = { count: (m) => m.count, step: valOf }[sort.key];
    return allMoves().sort((a, b) => {
        const primary =
            sort.key === "dir"
                ? (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0) * sort.dir
                : (val ? val(a) - val(b) : byName(a, b)) * sort.dir;
        if (primary) return primary;
        // equal point counts: the longer distance always ranks higher, whichever way the column is sorted
        if (sort.key === "count" && valOf(a) !== valOf(b)) return valOf(b) - valOf(a);
        // still tied: a moveset with "Has priority when there is a tie" (straight) goes first, last when reversed
        if (!!a.tiePriority !== !!b.tiePriority) return (a.tiePriority ? -1 : 1) * sort.dir;
        return byName(a, b) * (sort.key === "dir" ? 1 : sort.dir);
    });
}

const plottable = (m) => valOf(m) > 0; // a 0-distance moveset stays in the list but has nothing to draw
// degrees always with 2 decimals; pixels with 2 below 10 px, else 1
const fmtVal = (v) => (isAngle() ? `${v.toFixed(2)}°` : `${v.toFixed(v < 10 ? 2 : 1)} px`);

// ---- Editing state (each mode keeps its own pick state in its own file) ----
let editing = null; // null | { id: null (new) | existing id }

// ---- Sidebar list ----
function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function renderSortHeader() {
    document.querySelectorAll("#colhead .sortbtn").forEach((b) => {
        const on = b.dataset.sort === S.sort.key;
        b.classList.toggle("active", on);
        b.querySelector(".arrow").textContent = on && S.sort.key !== "manual" ? (S.sort.dir > 0 ? "▲" : "▼") : "";
    });
    const stepBtn = document.querySelector('#colhead [data-sort="step"]');
    stepBtn.querySelector(".lbl").textContent = isAngle() ? "Deg" : "Dist";
    stepBtn.title = isAngle() ? "Sort by degrees per step" : "Sort by distance per execution (px)";
    document
        .querySelectorAll("#dirFilter button")
        .forEach((b) => b.classList.toggle("on", b.dataset.d === S.dirFilter));
}

document.querySelectorAll("#colhead .sortbtn").forEach(
    (b) =>
        (b.onclick = () => {
            if (b.dataset.sort === "manual") S.sort = { key: "manual", dir: 1 };
            else if (S.sort.key === b.dataset.sort) S.sort.dir = -S.sort.dir;
            else S.sort = { key: b.dataset.sort, dir: 1 };
            persist();
            renderList();
            draw();
        })
);

// angle mode's Both / Left / Right buttons: which turn directions are listed and plotted
// ...and the requirements filter (funnel button): hides movesets that need an item you have not ticked
const reqOk = (m) =>
    m.requires && m.requires.length
        ? !m.requires.some((i) => S.reqMissing.includes(i))
        : !S.reqMissing.includes("None"); // "Nothing" unticked: hide the movesets that need no items
const dirOk = (m) => (!isAngle() || S.dirFilter === "all" || m.dir === S.dirFilter) && reqOk(m);

// listed = matches the filter box (and, in angle mode, the Left / Right filter)
function isListed(m) {
    const q = $("filter").value.trim().toLowerCase();
    if (q && !m.name.toLowerCase().includes(q)) return false;
    return dirOk(m);
}

function renderList() {
    renderSortHeader();
    const moves = sortedMoves();
    const visible = moves.filter(isListed);
    const list = $("list");
    list.innerHTML = "";
    if (!visible.length) {
        list.innerHTML = moves.length
            ? `<li class="empty">No movesets match.</li>`
            : `<li class="empty">No movesets yet. Add one with “+ New moveset” or import a .json file.</li>`;
    }
    for (const m of visible) {
        const v = valOf(m);
        const li = document.createElement("li");
        li.className = "item";
        const detail = isAngle()
            ? `${m.count} points, ${v.toFixed(2)}° per step to the ${dirWord(m.dir)}, total ${fmtDeg(m.count * v)}`
            : `${m.count} points, ${v.toFixed(2)} px per execution`;
        li.innerHTML = `
            <input type="checkbox" ${S.shown.has(m.id) ? "checked" : ""} aria-label="Show ${escapeHtml(m.name)}">
            <span class="swatch" style="background:${m.color}" title="Change colour"><input type="color" value="${
                m.color
            }"></span>
            <div class="meta" title="${escapeHtml(m.name)}: ${detail}${
                m.comment ? "\n\n" + escapeHtml(m.comment) : ""
            }">${escapeHtml(m.name)}${m.comment ? '<span class="note" aria-label="has a comment">💬</span>' : ""}${
                m.link
                    ? `<a class="note linknote" href="${escapeHtml(
                          m.link
                      )}" target="_blank" rel="noopener noreferrer" title="Open the reference link: ${escapeHtml(
                          m.link
                      )}">🔗</a>`
                    : ""
            }</div>
            ${
                isAngle()
                    ? `<span class="tag ${m.dir}" title="${
                          m.dir === "L" ? "Left (counterclockwise)" : "Right (clockwise)"
                      }">${m.dir}</span>`
                    : ""
            }
            <span class="num cnt" title="Number of points">${m.count}</span>
            <span class="num px" title="${isAngle() ? "Degrees per step" : "Pixels per execution"}">${fmtVal(v)}</span>
            ${m.custom ? `<button class="icon edit" title="Edit or delete">✎</button>` : "<span></span>"}`;
        li.draggable = true;
        li.dataset.id = m.id;
        const cb = li.querySelector('input[type="checkbox"]');
        cb.onchange = () => {
            cb.checked ? S.shown.add(m.id) : S.shown.delete(m.id);
            persist();
            updateCount();
            draw();
        };
        li.querySelector(".linknote")?.addEventListener("click", (e) => e.stopPropagation()); // opens the link only
        li.querySelector(".meta").onclick = () => {
            cb.checked = !cb.checked;
            cb.onchange();
        };
        const color = li.querySelector('input[type="color"]');
        color.oninput = () => {
            S.colors[m.id] = color.value;
            li.querySelector(".swatch").style.background = color.value;
            persist();
            draw();
        };
        if (m.custom) li.querySelector(".edit").onclick = () => startEditing(m);
        list.appendChild(li);
    }
    fitListNames(list);
    updateCount();
}

// Names too long for one line at the normal size get a smaller font (they still wrap if even that is too long)
function fitListNames(list) {
    const metas = [...list.querySelectorAll(".meta")];
    metas.forEach((e) => e.classList.add("oneline"));
    const long = metas.map((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth);
    metas.forEach((e, i) => {
        e.classList.remove("oneline");
        e.classList.toggle("small", long[i]);
    });
}

// ---- Drag to rearrange ----
// Dropping writes the order you see into the saved order and switches the list to "⇅ your order".
let dragId = null;
const list = $("list");

function clearDropMarks() {
    list.querySelectorAll(".drop-before, .drop-after").forEach((e) => e.classList.remove("drop-before", "drop-after"));
}

list.addEventListener("dragstart", (e) => {
    const li = e.target.closest?.(".item");
    if (!li) return;
    dragId = li.dataset.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
    requestAnimationFrame(() => li.classList.add("dragging"));
});

list.addEventListener("dragover", (e) => {
    const li = e.target.closest(".item");
    if (!dragId || !li) return;
    e.preventDefault();
    clearDropMarks();
    if (li.dataset.id === dragId) return;
    const r = li.getBoundingClientRect();
    li.classList.add(e.clientY < r.top + r.height / 2 ? "drop-before" : "drop-after");
});

list.addEventListener("dragleave", (e) => {
    if (!list.contains(e.relatedTarget)) clearDropMarks();
});

list.addEventListener("drop", (e) => {
    e.preventDefault();
    const li = e.target.closest(".item");
    const after = li?.classList.contains("drop-after");
    clearDropMarks();
    if (!dragId || !li || li.dataset.id === dragId) return;
    const order = sortedMoves()
        .map((m) => m.id)
        .filter((id) => id !== dragId);
    order.splice(order.indexOf(li.dataset.id) + (after ? 1 : 0), 0, dragId);
    const rank = new Map(order.map((id, i) => [id, i]));
    S.custom.sort((a, b) => rank.get(a.id) - rank.get(b.id));
    S.sort = { key: "manual", dir: 1 };
    persist();
    renderList();
    draw();
});

list.addEventListener("dragend", () => {
    dragId = null;
    clearDropMarks();
    list.querySelectorAll(".dragging").forEach((e) => e.classList.remove("dragging"));
});

function updateCount() {
    const n = allMoves().filter((m) => S.shown.has(m.id) && dirOk(m)).length;
    $("shownCount").textContent = `${n} of ${allMoves().length} shown`;
    // header checkbox: ticked when every listed moveset that can be plotted is shown, dash when only some are
    const pool = listedMoves().filter(plottable);
    const on = pool.filter((m) => S.shown.has(m.id)).length;
    $("selectAll").checked = pool.length > 0 && on === pool.length;
    $("selectAll").indeterminate = on > 0 && on < pool.length;
}

const listedMoves = () => allMoves().filter(isListed);

function selectAll(on) {
    // selecting skips 0-distance movesets (nothing to plot); deselecting clears every listed one
    listedMoves().forEach((m) => (on && plottable(m) ? S.shown.add(m.id) : !on && S.shown.delete(m.id)));
    persist();
    renderList();
    draw();
}

$("selectAll").onchange = () => selectAll($("selectAll").checked);

// filter: hidden behind the 🔍 button beside the "N of M shown" line; × or Esc clears and closes it
function syncFilterBtn() {
    const open = !$("filterRow").classList.contains("hidden");
    $("filterBtn").setAttribute("aria-expanded", String(open));
    $("filterBtn").classList.toggle("on", open && $("filter").value.trim() !== ""); // highlighted while filtering
}

function openFilter() {
    $("filterRow").classList.remove("hidden");
    syncFilterBtn();
    $("filter").focus();
}

function closeFilter() {
    $("filterRow").classList.add("hidden");
    if ($("filter").value) {
        $("filter").value = "";
        renderList();
    }
    syncFilterBtn();
}

$("filterBtn").onclick = () => ($("filterRow").classList.contains("hidden") ? openFilter() : closeFilter());

$("filterClose").onclick = () => {
    closeFilter();
    $("filterBtn").focus();
};

$("filter").oninput = () => {
    renderList();
    syncFilterBtn();
};

$("filter").addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    closeFilter();
    $("filterBtn").focus();
});

// ---- Drawing ----
function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
}

// "full": every point. "compare": first point only.
const isCompare = () => S.viewMode === "compare" && !editing;
const NAME_FONT = 11; // screen px, moveset names when zoomed out
const NAME_FONT_ZOOMED = 14; // from 50% zoom up
// Compare view spreads its lanes in screen pixels, so names can always use the larger size there
const nameFont = () => (isCompare() || scale >= 0.5 ? NAME_FONT_ZOOMED : NAME_FONT);

function draw() {
    // Chart view draws in its own layer; while adding/editing it falls back to the image so picking works
    const chartOn = S.viewMode === "chart" && !editing;
    document.querySelector(".viewer").classList.toggle("chart-on", chartOn);
    $("chart").classList.toggle("hidden", !chartOn);
    $("zoomSection").classList.toggle("hidden", chartOn);
    $("results").classList.add("hidden"); // angle mode shows them again
    $("resultsR").classList.add("hidden");
    $("resultsS").classList.add("hidden"); // ...and straight mode its own
    if (chartOn) return drawChart();
    return isAngle() ? drawAngle() : drawStraight();
}

function drawStartMarker(compare = false, u = 1) {
    el(
        "circle",
        {
            cx: START.x,
            cy: START.y,
            r: compare ? 9 * u : 16,
            fill: "#1d2124",
            stroke: "#fff",
            "stroke-width": compare ? 3 * u : 5,
        },
        svg
    );
    el("circle", { cx: START.x, cy: START.y, r: compare ? 3 * u : 5, fill: "#fff" }, svg);
}

// ---- Chart view ----
// First point of each shown moveset, lanes spread evenly across the whole view, the tallest reaching the top.
// What is charted comes from straightChartConfig() / angleChartConfig().
function niceStep(max, ticks = 5) {
    const raw = max / ticks;
    const mag = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((f) => f * mag).find((v) => v >= raw) || 10 * mag;
}

function drawChart() {
    const c = $("chart");
    c.innerHTML = "";

    const W = c.clientWidth;
    const H = c.clientHeight;
    c.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const cfg = isAngle() ? angleChartConfig() : straightChartConfig();
    const moves = sortedMoves().filter((m) => S.shown.has(m.id) && dirOk(m) && plottable(m));
    if (!moves.length) {
        el(
            "text",
            {
                x: W / 2,
                y: H / 2,
                fill: COLOR_MUTED,
                "text-anchor": "middle",
                "font-size": 15,
                "font-family": "system-ui, sans-serif",
            },
            c
        ).textContent = "Tick some movesets in the list to chart them.";
        return;
    }
    const n = moves.length;
    const gap0 = (W - 70 - 40) / n; // lane spacing before deciding the font
    const fs = Math.max(10, Math.min(15, gap0 * 0.8)); // name font, shrinks only when lanes get very tight
    const bottom = cfg.names
        ? Math.min(H * 0.4, 40 + Math.max(...moves.map((m) => cfg.label(m).length)) * fs * 0.62)
        : 40;

    const top = 46; // top leaves room for the value label above the tallest dot
    const left = 70;
    const right = 40;

    const plotW = W - left - right;
    const plotH = H - top - bottom;
    const y0 = top + plotH; // baseline = the start (medallion centre)
    const gap = plotW / n;
    const xs = moves.map((_, i) => left + (i + 0.5) * gap);
    const max = Math.max(...moves.map(cfg.val));
    const yOf = (d) => y0 - (d / max) * plotH;
    const font = "system-ui, sans-serif";

    // faint gridlines with values
    const step = niceStep(max);
    for (let v = step; v <= max * 1.0001; v += step) {
        el("line", { x1: left, y1: yOf(v), x2: W - right, y2: yOf(v), stroke: "#fff", opacity: 0.08 }, c);
        el(
            "text",
            {
                x: left - 10,
                y: yOf(v),
                fill: COLOR_MUTED,
                "font-size": 12,
                "text-anchor": "end",
                "dominant-baseline": "central",
                "font-family": font,
            },
            c
        ).textContent = `${+v.toFixed(2)}${cfg.unit}`;
    }

    // ticks across the lanes at each point
    if (cfg.ticks && n > 1) {
        moves.forEach((m) =>
            el(
                "line",
                {
                    x1: xs[0] - 14,
                    y1: yOf(cfg.val(m)),
                    x2: xs[n - 1] + 14,
                    y2: yOf(cfg.val(m)),
                    stroke: m.color,
                    "stroke-width": 1.5,
                    "stroke-dasharray": "3 4",
                    opacity: 0.7,
                },
                c
            )
        );
    }
    // finish line, when the chart's range reaches it
    if (cfg.finish && cfg.finish.value <= max) {
        el(
            "line",
            {
                x1: left,
                y1: yOf(cfg.finish.value),
                x2: W - right,
                y2: yOf(cfg.finish.value),
                stroke: COLOR_GOAL,
                "stroke-width": 2,
                "stroke-dasharray": "10 6",
                opacity: 0.9,
            },
            c
        );
        el(
            "text",
            {
                x: W - right,
                y: yOf(cfg.finish.value) - 8,
                fill: COLOR_GOAL,
                "font-size": 12,
                "font-weight": 700,
                "text-anchor": "end",
                "font-family": font,
            },
            c
        ).textContent = cfg.finish.text;
    }
    // baseline (start)
    el(
        "line",
        {
            x1: Math.min(xs[0], left),
            y1: y0,
            x2: Math.max(xs[n - 1], W - right),
            y2: y0,
            stroke: "#fff",
            "stroke-width": 3,
            opacity: 0.85,
        },
        c
    );
    el(
        "text",
        {
            x: left - 10,
            y: y0,
            fill: "#e6e8e6",
            "font-size": 12,
            "text-anchor": "end",
            "dominant-baseline": "central",
            "font-family": font,
        },
        c
    ).textContent = "start";

    moves.forEach((m, i) => {
        const x = xs[i];
        const d = cfg.val(m);
        const y = yOf(d);
        if (cfg.paths) {
            el(
                "line",
                {
                    x1: x,
                    y1: y0,
                    x2: x,
                    y2: y,
                    stroke: m.color,
                    "stroke-width": 2,
                    "stroke-dasharray": "6 5",
                    opacity: 0.7,
                },
                c
            );
        }
        const g = el("g", {}, c);
        el("circle", { cx: x, cy: y, r: 7, fill: m.color, stroke: "#111", "stroke-width": 2 }, g);
        el("title", {}, g).textContent = `${cfg.tip(m, d)}${m.comment ? "\n\n" + m.comment : ""}`;
        if (cfg.numbers) {
            // value centred above the dot so it stays inside its own lane (the gridlines carry the unit)
            el(
                "text",
                {
                    x,
                    y: y - 13,
                    fill: "#fff",
                    stroke: "#111",
                    "stroke-width": 3.5,
                    "paint-order": "stroke",
                    "font-size": Math.min(13, Math.max(10, gap * 0.3)),
                    "font-weight": 700,
                    "text-anchor": "middle",
                    "pointer-events": "none",
                    "font-family": font,
                },
                c
            ).textContent = d.toFixed(d < 10 ? 2 : 1);
        }
        if (cfg.names) {
            const ny = y0 + 14;
            el(
                "text",
                {
                    x,
                    y: ny,
                    transform: `rotate(-90 ${x} ${ny})`,
                    fill: m.color,
                    "font-size": fs,
                    "font-weight": 600,
                    "text-anchor": "end",
                    "dominant-baseline": "central",
                    "pointer-events": "none",
                    "font-family": font,
                },
                c
            ).textContent = cfg.label(m);
        }
    });
}

// ---- New / edit moveset panel ----
// The mode files supply: start…Edit(m), update…EditUi(), …EditData(name, count, comment), pick…At(e), hover…At(e).
function newCount() {
    const n = Number($("newCount").value);
    return Number.isInteger(n) && n >= 1 ? n : null;
}

const updateEditUi = () => (isAngle() ? updateAngleEditUi() : updateStraightEditUi());

// Which value stays fixed when the number of points changes:
// "stop" = the picked final point (distance / degrees per step are recalculated),
// "dist" = the typed distance or degrees per step (the final point moves).
let lock = "stop";
let typedStep = null; // straight: px; angle: degrees per step

// ---- Reference link: a web address (usually a video of the moveset), opened in a new tab ----
// "youtu.be/…" gets "https://" added; anything that is not http(s) is refused (null)
function webLink(text) {
    let s = String(text).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
    try {
        const u = new URL(s);
        return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
    } catch {
        return null;
    }
}

// Start time: typed as HH:MM:SS, MM:SS or seconds, saved inside the link as t=803 (as YouTube links do)
function timeSeconds(text) {
    const s = String(text).trim();
    if (!s) return 0;
    if (!/^\d+(:\d{1,2}){0,2}$/.test(s)) return null;
    const parts = s.split(":").map(Number);
    if (parts.slice(1).some((p) => p > 59)) return null;
    return parts.reduce((a, p) => a * 60 + p, 0);
}

const fmtTime = (sec) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const two = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
};

// a link's t= value in seconds (803, 803s, 13m23s, 1h2m3s); 0 if none
function linkTime(url) {
    let t;
    try {
        t = new URL(url).searchParams.get("t");
    } catch {
        return 0;
    }
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t || "");
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}

// the link with its t= set to sec (removed for 0)
function withTime(url, sec) {
    const u = new URL(url);
    u.searchParams.delete("t");
    if (sec > 0) u.searchParams.set("t", String(sec));
    return u.href;
}

// fills the two boxes from a saved or pasted link: the address without t=, and the time
function showLink(url) {
    const t = linkTime(url);
    $("newLink").value = t || /[?&]t=/.test(url) ? withTime(url, 0) : url;
    $("newLinkTime").value = t ? fmtTime(t) : "";
}

// the link to save or open: null if the address or the time is not valid, "" if the box is empty
function linkFromBoxes() {
    const text = $("newLink").value.trim();
    const sec = timeSeconds($("newLinkTime").value);
    if (!text) return "";
    const url = webLink(text);
    return url === null || sec === null ? null : withTime(url, sec);
}

function syncLinkUi() {
    const text = $("newLink").value.trim();

    const okUrl = !text || webLink(text) !== null;
    const okTime = timeSeconds($("newLinkTime").value) !== null;
    $("linkOpenBtn").disabled = !text || !okUrl || !okTime;
    $("newLink").classList.toggle("bad", !okUrl);
    $("newLinkTime").classList.toggle("bad", !okTime);
    $("linkHint").textContent = !okUrl
        ? "Use a web address, e.g. https://youtu.be/…"
        : !okTime
          ? "Use a start time like 1:02:05, 13:23 or 803."
          : "";
    $("linkHint").classList.toggle("hidden", okUrl && okTime);
}

$("newLink").oninput = syncLinkUi;
$("newLinkTime").oninput = syncLinkUi;

// a pasted link that already has a time: move the time into the time box
$("newLink").onchange = () => {
    const url = webLink($("newLink").value);
    if (url && linkTime(url)) showLink(url);
    syncLinkUi();
};

$("linkOpenBtn").onclick = () => {
    const url = linkFromBoxes();
    if (url) window.open(url, "_blank", "noopener");
};

function startEditing(m) {
    editing = { id: m ? m.id : null };
    $("editTitle").textContent = m ? "Edit moveset" : "New moveset";
    $("deleteBtn").classList.toggle("hidden", !m);
    $("newName").value = m ? m.name : "";
    $("newComment").value = m ? m.comment || "" : "";
    $("newInstructions").value = m ? m.instructions || "" : "";
    showLink(m && m.link ? m.link : "");
    syncLinkUi();
    $("newCount").value = m ? m.count : "";
    setEditColor(m ? m.color : freeColor(S));
    setColorPop(false);
    lock = "stop";
    typedStep = null;
    if (isAngle()) startAngleEdit(m);
    else {
        $("countSlot").append($("countRow")); // angle mode moves it into "Measure with only this moveset"
        startStraightEdit(m);
    }
    $("viewPanel").classList.add("hidden");
    $("editPanel").classList.remove("hidden");
    stage.classList.toggle("picking", isAngle()); // straight: only while picking on the line
    updateEditUi();
    $("newName").focus();
}

function stopEditing() {
    editing = null;
    pickY = hoverY = null; // straight.js
    setStraightPicking(false);
    pickFinal = hoverCw = null; // angle.js
    $("viewPanel").classList.remove("hidden");
    $("editPanel").classList.add("hidden");
    stage.classList.remove("picking");
    renderList();
    draw();
}

function imagePointFromEvent(e) {
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * IMG_W, y: ((e.clientY - r.top) / r.height) * IMG_H };
}

stage.addEventListener("click", (e) => {
    if (!editing) return;
    if (isAngle()) pickAngleAt(e);
    else if (!pickStraightAt(e)) return; // straight: only while picking (the ⌖ button beside Distance)
    lock = "stop";
    typedStep = null;
    updateEditUi();
});

stage.addEventListener("mousemove", (e) => {
    if (!editing) return;
    if (isAngle()) hoverAngleAt(e);
    else hoverStraightAt(e);
    draw();
});

stage.addEventListener("mouseleave", () => {
    if (!editing) return;
    hoverY = hoverCw = null;
    draw();
});

// ---- editor color: the hex box, the swatch (opens the browser's own picker) and the preset grid ----
let editColor = COLORS[0];

const hexOf = (raw) => {
    const h = String(raw).trim().replace(/^#/, "").toLowerCase();
    if (/^[0-9a-f]{6}$/.test(h)) return "#" + h;
    if (/^[0-9a-f]{3}$/.test(h)) return "#" + [...h].map((c) => c + c).join("");
    return null;
};

function setEditColor(c, fromHexBox = false) {
    editColor = c;
    $("newColor").value = c;
    $("newColorSwatch").style.background = c;
    $("colorBtn").style.background = c;
    if (!fromHexBox) $("newColorHex").value = c;
    $("newColorHex").classList.remove("bad");
    $("palette")
        .querySelectorAll("button")
        .forEach((b) => b.classList.toggle("on", b.dataset.c === c));
    syncColorWarn();
}

// the color is already assigned to another moveset of this mode: say which, and offer a free one
function syncColorWarn() {
    const c = editColor.toLowerCase();
    const same = editing ? allMoves().filter((m) => m.id !== editing.id && m.color.toLowerCase() === c) : [];
    $("colorWarn").classList.toggle("hidden", !same.length);
    const names = same.map((m) => m.name);
    $("colorWarnText").textContent = same.length
        ? `This color is also assigned to ${names.slice(0, 3).join(", ")}${
              names.length > 3 ? ` and ${names.length - 3} more` : ""
          }.`
        : "";
}

$("colorFree").onclick = () => {
    const used = new Set(
        allMoves()
            .filter((m) => !editing || m.id !== editing.id)
            .map((m) => m.color.toLowerCase())
    );
    const free = COLORS.find((c) => !used.has(c.toLowerCase()));
    if (free) setEditColor(free);
    else $("colorWarnText").textContent = "Every preset color is in use: pick one with the color circle.";
    draw();
};

$("palette").innerHTML = COLORS.map(
    (c) => `<button type="button" data-c="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`
).join("");

$("palette").onclick = (e) => {
    const b = e.target.closest("button[data-c]");
    if (b) {
        setEditColor(b.dataset.c);
        draw(); // the moveset being edited is drawn in this color
    }
};

// the circle beside the name opens / closes the color popup; clicking elsewhere or Esc closes it
function setColorPop(open) {
    $("colorPop").classList.toggle("hidden", !open);
    $("colorBtn").setAttribute("aria-expanded", String(open));
}

$("colorBtn").onclick = (e) => {
    e.stopPropagation();
    setColorPop($("colorPop").classList.contains("hidden"));
};

document.addEventListener("click", (e) => {
    if (!$("colorPop").classList.contains("hidden") && !$("colorPop").contains(e.target)) setColorPop(false);
});

$("colorPop").addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation(); // only the popup closes, not the editor
    setColorPop(false);
    $("colorBtn").focus();
});

$("newColor").oninput = () => {
    setEditColor($("newColor").value);
    draw();
};

$("newColorHex").oninput = () => {
    const c = hexOf($("newColorHex").value);
    if (c) {
        setEditColor(c, true);
        draw();
    } else $("newColorHex").classList.add("bad");
};

$("newColorHex").onblur = () => ($("newColorHex").value = editColor);

function freeColor(st) {
    const used = new Set(allMoves(st).map((m) => m.color));
    return COLORS.find((c) => !used.has(c)) || COLORS[st.custom.length % COLORS.length];
}

const newId = (st, i = "") => (st.key === "angle" ? "a-" : "c-") + Date.now().toString(36) + (i === "" ? "" : "-" + i);

$("newBtn").onclick = () => startEditing(null);
$("cancelBtn").onclick = stopEditing;
$("closeEditBtn").onclick = stopEditing; // the × at the top right of the editor

// "Delete this moveset" asks first, in its own window (Confirm / Cancel / ×; Esc cancels)
$("deleteBtn").onclick = () => {
    const m = editing && S.custom.find((c) => c.id === editing.id);
    if (!m) return;
    $("delName").textContent = m.name;
    $("delDialog").showModal();
    $("delCancel").focus(); // Enter does not delete by accident
};

$("delConfirm").onclick = () => {
    $("delDialog").close();
    const m = editing && S.custom.find((c) => c.id === editing.id);
    if (!m) return;
    S.custom = S.custom.filter((c) => c.id !== m.id);
    S.shown.delete(m.id);
    delete S.colors[m.id];
    persist();
    stopEditing();
    noteMovesetChange();
};

$("delCancel").onclick = $("delX").onclick = () => $("delDialog").close();

// "Reset entire app to default" at the bottom of both Initial settings windows: asks first, then deletes everything
// the app saved in this browser (every key starts with "ootNormalizations") and reloads, like a first visit
document.querySelectorAll(".resetapp").forEach(
    (b) =>
        (b.onclick = () => {
            $("resetDialog").showModal();
            $("resetCancel").focus(); // Enter does not reset by accident
        })
);

$("resetConfirm").onclick = () => {
    Object.keys(localStorage)
        .filter((k) => k.startsWith("ootNormalizations"))
        .forEach((k) => localStorage.removeItem(k));
    location.reload();
};

$("resetCancel").onclick = $("resetX").onclick = () => $("resetDialog").close();

$("resetDialog").addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.stopPropagation();
});

// "About" beside the date under the title: what the app does and what the measurements found
$("aboutBtn").onclick = () => {
    $("aboutDialog").showModal();
    $("aboutDialog").querySelector(".aboutbody").scrollTop = 0;
    $("aboutClose").focus();
};

$("aboutClose").onclick = $("aboutX").onclick = () => $("aboutDialog").close();

$("aboutDialog").addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.stopPropagation();
});

// Esc inside the window closes only the window, not the editor behind it
$("delDialog").addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.stopPropagation();
});

$("newName").oninput = updateEditUi;

$("newCount").oninput = () => {
    if (!isAngle()) keepTypedDistance();
    updateEditUi();
};

$("saveBtn").onclick = () => {
    const name = $("newName").value.trim();
    const comment = $("newComment").value.trim();
    const data = isAngle() ? angleEditData(name, newCount(), comment) : straightEditData(name, newCount(), comment);
    if (!data) return;
    // how to perform the moveset (both modes); kept like the comment: an empty box removes it
    const instructions = $("newInstructions").value.trim();
    if (instructions) data.instructions = instructions;
    // reference link (both modes), e.g. a video of the moveset; an empty box removes it
    const link = linkFromBoxes();
    if (link === null) {
        syncLinkUi();
        $("newLink").focus();
        return;
    }
    if (link) data.link = link;
    const oldName = editing.id ? S.custom.find((c) => c.id === editing.id).name : null;
    if (editing.id) {
        const m = S.custom.find((c) => c.id === editing.id);
        Object.assign(m, data, { color: editColor });
        delete S.colors[m.id]; // the list swatch's color, now saved on the moveset itself
        if (!comment) delete m.comment;
        if (!instructions) delete m.instructions;
        if (!link) delete m.link;
        S.shown.add(editing.id);
    } else {
        const id = newId(S);
        if (!comment) delete data.comment;
        S.custom.push({ id, ...data, color: editColor });
        S.shown.add(id);
    }
    if (isAngle()) refreshMeasured(S, oldName, name); // angle.js: movesets measured against this one
    persist();
    stopEditing();
    noteMovesetChange();
};

document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !editing || !$("menu").classList.contains("hidden")) return; // Esc closes the ⋯ menu first
    if (!$("colorPop").classList.contains("hidden"))
        setColorPop(false); // ...and the color popup
    else if (pickingLine) {
        setStraightPicking(false); // ...and straight mode's picking on the line
        updateEditUi();
    } else stopEditing();
});

// ---- Requirements: items (or a notched controller) needed to perform a moveset (both modes) ----
// Saved as requires: ["Sword", "Other", …] (empty = None) and requiresOther: the text typed for "Other". The main
// items are always listed; the rarely needed ones sit in a "More items" fold (in the editor and the filter window).
const REQ_MAIN = ["Sword", "Shield", "Hookshot", "Bow", "Notched_Controller"];

const REQ_MORE = [
    "Ocarina",
    "Farore's Wind",
    "Hammer",
    "Iron Boots",
    "Hover Boots",
    "Bombs",
    "Bombchus",
    "Biggoron Sword",
];

const REQ_ITEMS = [...REQ_MAIN, ...REQ_MORE, "Other"];
const reqCheck = (i) =>
    `<label class="check"><input type="checkbox" data-req="${escapeHtml(i)}" /> ${escapeHtml(i)}</label>`;
$("reqMainList").innerHTML = REQ_MAIN.map(reqCheck).join("");
$("reqMoreList").innerHTML = REQ_MORE.map(reqCheck).join("");
const reqBox = (name) => [...$("reqBox").querySelectorAll("input[data-req]")].find((b) => b.dataset.req === name);

function reqFromUi() {
    if (reqBox("None").checked) return { requires: [], requiresOther: undefined };
    const requires = REQ_ITEMS.filter((i) => reqBox(i).checked);
    const other = $("reqOtherText").value.trim();
    return { requires, requiresOther: requires.includes("Other") && other ? other : undefined };
}

// "None" greys out the rest; "Other" enables its text box; the collapsed title lists what is ticked
function syncReqUi() {
    const none = reqBox("None").checked;
    REQ_ITEMS.forEach((i) => {
        const b = reqBox(i);
        b.disabled = none;
        b.closest("label").classList.toggle("off", none);
    });
    $("reqOtherText").disabled = none || !reqBox("Other").checked;
    const { requires, requiresOther } = reqFromUi();
    $("reqSummary").textContent = requires.length ? reqText(requires, requiresOther) : "None";
}

const reqText = (requires, other) => requires.map((i) => (i === "Other" && other ? other : i)).join(", ");

function startReq(m) {
    const req = (m && Array.isArray(m.requires) ? m.requires : []).filter((i) => REQ_ITEMS.includes(i));
    reqBox("None").checked = !req.length; // existing and new movesets: None
    REQ_ITEMS.forEach((i) => (reqBox(i).checked = req.includes(i)));
    $("reqOtherText").value = (m && m.requiresOther) || "";
    $("reqBox").open = false;
    $("reqMore").open = req.some((i) => REQ_MORE.includes(i)); // open when one of its items is ticked
    syncReqUi();
}

$("reqBox").addEventListener("change", (e) => {
    const name = e.target.dataset && e.target.dataset.req;
    if (!name) return;
    if (name === "None" && e.target.checked) REQ_ITEMS.forEach((i) => (reqBox(i).checked = false));
    // ticking an item unticks None (unticking None just frees the others; nothing ticked still saves as None)
    if (name !== "None" && e.target.checked) reqBox("None").checked = false;
    syncReqUi();
    if (name === "Other" && e.target.checked) $("reqOtherText").focus();
});

$("reqOtherText").oninput = syncReqUi;

// file: "requires" as a list of the names above (any case), "requiresOther" as text
function parseReq(raw) {
    const list = Array.isArray(raw.requires) ? raw.requires : [];
    const requires = REQ_ITEMS.filter((i) => list.some((x) => String(x).trim().toLowerCase() === i.toLowerCase()));
    const other = typeof raw.requiresOther === "string" ? raw.requiresOther.trim() : "";
    return { requires, requiresOther: requires.includes("Other") && other ? other : undefined };
}

// for the export files: requires ([] = None) and requiresOther
const reqExport = (m) => ({
    requires: m.requires && m.requires.length ? m.requires : [],
    ...(m.requiresOther ? { requiresOther: m.requiresOther } : {}),
});

// ---- Requirements filter (the funnel button beside 🔍): tick the items you have ----
// Movesets needing an unticked item are hidden from the list and the plot; "Nothing" covers the movesets whose
// requirements are None. Each mode has its own filter, saved with its view (reqMissing: the unticked items, "None"
// for Nothing).
$("reqFilterMain").innerHTML = REQ_MAIN.map(reqCheck).join("") + reqCheck("Other");
$("reqFilterMore").innerHTML = REQ_MORE.map(reqCheck).join("");
const reqFilterBoxes = () => [...$("reqDialog").querySelectorAll("input[data-req]")];

function syncReqFilter() {
    reqFilterBoxes().forEach((b) => (b.checked = !S.reqMissing.includes(b.dataset.req)));
    const on = S.reqMissing.length > 0;
    $("reqFilterBtn").classList.toggle("on", on); // highlighted while filtering
    $("reqFilterBtn").title = on
        ? `Filtering by requirements: hiding movesets that need ${S.reqMissing
              .map((i) => (i === "None" ? "nothing" : i))
              .join(", ")}`
        : "Filter movesets by requirements";
}

function setReqMissing(list) {
    S.reqMissing = list;
    persist();
    syncReqFilter();
    renderList();
    draw();
}

$("reqDialog").addEventListener("change", (e) => {
    if (e.target.dataset && e.target.dataset.req)
        setReqMissing(
            reqFilterBoxes()
                .filter((b) => !b.checked)
                .map((b) => b.dataset.req)
        );
});

$("reqReset").onclick = () => setReqMissing([]);

$("reqFilterBtn").onclick = () => {
    syncReqFilter();
    $("reqFilterMoreBox").open = S.reqMissing.some((i) => REQ_MORE.includes(i));
    $("reqDialog").showModal();
};

$("reqX").onclick = $("reqClose").onclick = () => $("reqDialog").close();

// ---- ⋯ settings menu (zoom type, display checkboxes, end goal / target) ----
function setMenu(open) {
    $("menu").classList.toggle("hidden", !open);
    $("menuBtn").setAttribute("aria-expanded", String(open));
}

$("menuBtn").onclick = (e) => {
    e.stopPropagation();
    setMenu($("menu").classList.contains("hidden"));
};

document.addEventListener("click", (e) => {
    if (!$("menu").classList.contains("hidden") && !$("menu").contains(e.target)) setMenu(false);
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("menu").classList.contains("hidden")) setMenu(false);
});

// the folds of the ⋯ menu: opening one closes the others
document.querySelectorAll("#menu details.menufold").forEach((d) =>
    d.addEventListener("toggle", () => {
        if (d.open)
            document.querySelectorAll("#menu details.menufold[open]").forEach((o) => o !== d && (o.open = false));
    })
);

// background image on/off follows the current mode's checkbox
function applyBg() {
    $("img").style.visibility = (isAngle() ? $("aBg") : $("bgImage")).checked ? "" : "hidden";
    $("img").style.opacity = bgOpacity(); // each mode's "Opacity" slider (Background settings)
}

function bgOpacity() {
    return Number($(isAngle() ? "aBgOpacity" : "sBgOpacity").value) / 100;
}

// ---- Import / export JSON ----
// One file for the whole tool:
// { "format": "oot-normalizations-movesets", "version": 2, "image", "start", "exported",
//   "straight": { "settings": {...}, "movesets": [ { name, count, step | endY | toTop, color?, comment? } ] },
//   "angle":    { "settings": {...}, "movesets": [ { name, dir: "L" | "R", count, deg | total, color?, comment? } ] } }
// Version-1 files (top-level "settings" + "movesets") and bare arrays import into straight mode.
// the message under Import / Export goes away after 15 seconds
let statusTimer = 0;

function setStatus(msg, ok = true) {
    const s = $("ioStatus");
    s.textContent = msg;
    s.classList.toggle("done", ok);
    s.style.color = ok ? "" : "var(--danger)";
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (s.textContent = ""), 15000);
}

// Export reminder: moveset changes (save, delete, import) since the last export, kept across reloads. From
// REMIND_AFTER changes on, a note under Import / Export suggests a backup, until the next export.
const UNEXPORTED_KEY = "ootNormalizationsUnexported.v1";
const REMIND_AFTER = 5;
let unexported = Math.max(0, Number(readJson(UNEXPORTED_KEY, 0)) || 0);

function syncReminder() {
    const on = unexported >= REMIND_AFTER;
    $("ioReminder").classList.toggle("hidden", !on);
    $("ioReminder").textContent = on
        ? `${unexported} moveset changes since your last export. Export JSON to keep a backup.`
        : "";
}

function noteMovesetChange() {
    unexported++;
    localStorage.setItem(UNEXPORTED_KEY, JSON.stringify(unexported));
    syncReminder();
}

syncReminder();

const round = (v, f) => Math.round(v * f) / f;

$("exportBtn").onclick = () => {
    const st = states.straight;
    const an = states.angle;
    const data = {
        format: "oot-normalizations-movesets",
        version: 2,
        image: "ToT-final.png",
        start: START,
        exported: new Date().toISOString(),
        straight: { settings: currentSettings(), movesets: st.custom.map((m) => straightExportMoveset(m, st)) },
        angle: { settings: angleSettingsNow(), movesets: an.custom.map((m) => angleExportMoveset(m, an)) },
    };
    const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "OoTR-normalizations.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const n = st.custom.length + an.custom.length;
    unexported = 0;
    localStorage.setItem(UNEXPORTED_KEY, "0");
    syncReminder();
    setStatus(
        `Exported ${n} moveset${n === 1 ? "" : "s"} (${st.custom.length} straight, ${
            an.custom.length
        } angle) and settings to OoTR-normalizations.json.`
    );
};

// fields every moveset has; parseMoveset (straight.js) and parseAngleMoveset (angle.js) add the rest
function parseCommon(raw, i) {
    const where = `Moveset ${i + 1}${raw && raw.name ? ` ("${raw.name}")` : ""}`;
    if (!raw || typeof raw !== "object") throw new Error(`${where} is not an object.`);
    const name = String(raw.name ?? "").trim();
    if (!name) throw new Error(`${where} has no name.`);
    const count = Number(raw.count);
    if (!Number.isInteger(count) || count < 1) throw new Error(`${where}: "count" must be a whole number ≥ 1.`);
    const color = /^#[0-9a-f]{6}$/i.test(raw.color ?? "") ? raw.color : null;
    const out = { name, count, color };
    // only a file that has a "comment" field changes the comment ("" clears it)
    if (typeof raw.comment === "string") out.comment = raw.comment.trim();
    if (typeof raw.instructions === "string") out.instructions = raw.instructions.trim(); // the same for instructions
    if (typeof raw.link === "string") {
        out.link = raw.link.trim() ? webLink(raw.link) : ""; // ...and the reference link
        if (out.link === null) throw new Error(`${where}: "link" must be a web address (http or https).`);
    }
    return { where, out };
}

// 0 is allowed: a move that does not travel / turn at all (kept in the list, not plotted)
const validNum = (v) => Number.isFinite(v) && v >= 0;

function mergeInto(st, parsed) {
    let added = 0;
    let updated = 0;
    for (const p of parsed) {
        // same name (case-insensitive) as a saved moveset → update it; otherwise add a new one
        const existing = st.custom.find((c) => c.name.toLowerCase() === p.name.toLowerCase());
        const { color, ...rest } = p;
        if (existing) {
            Object.assign(existing, rest);
            if (existing.comment === "") delete existing.comment;
            if (existing.instructions === "") delete existing.instructions;
            if (existing.link === "") delete existing.link;
            if (color) st.colors[existing.id] = color;
            updated++;
        } else {
            if (rest.comment === "") delete rest.comment;
            if (rest.instructions === "") delete rest.instructions;
            if (rest.link === "") delete rest.link;
            st.custom.push({ id: newId(st, added), ...rest, color: color || freeColor(st) });
            added++;
        }
    }
    persistState(st);
    return { added, updated };
}

$("importBtn").onclick = () => $("importFile").click();

// After a file is picked: add its movesets to the list, or replace the list with them.
// Resolves "add", "replace" or null (Cancel, × or Esc).
function askImportChoice(fileName, plan) {
    const fileCount = (k) => plan.filter((p) => p.k === k && p.parsed).reduce((n, p) => n + p.parsed.length, 0);
    const counts = (s, a) => `${s} straight and ${a} angle moveset${a === 1 ? "" : "s"}`;
    $("importName").textContent = fileName;
    $("importFileCounts").textContent = `The file has ${counts(fileCount("straight"), fileCount("angle"))}.`;
    $("importYourCounts").textContent =
        `You have ${counts(states.straight.custom.length, states.angle.custom.length)}.`;
    const dlg = $("importDialog");
    return new Promise((resolve) => {
        const done = (choice) => {
            dlg.close();
            resolve(choice);
        };
        $("importAdd").onclick = () => done("add");
        $("importReplace").onclick = () => done("replace");
        $("importCancel").onclick = $("importX").onclick = () => done(null);
        dlg.oncancel = () => resolve(null); // Esc
        dlg.onkeydown = (e) => {
            if (e.key === "Escape") e.stopPropagation(); // Esc closes only this window, not the editor behind it
        };
        dlg.showModal();
        $("importAdd").focus();
    });
}

// "Replace my list": both modes start empty (the file's movesets are then added)
function clearMovesets() {
    if (editing) stopEditing();
    for (const st of Object.values(states)) {
        st.custom = [];
        st.shown.clear();
        st.colors = {};
        persistState(st);
    }
}

$("importFile").onchange = async () => {
    const file = $("importFile").files[0];
    $("importFile").value = ""; // allow re-importing the same file
    if (!file) return;
    importText(await file.text(), file.name);
};

// Imports a JSON file's text (Import JSON, or the master file loaded at start-up when auto is true).
// auto: no Add / Replace question (the lists are empty), not counted as a change since the last export
async function importText(text, fileName, { auto = false } = {}) {
    try {
        const data = JSON.parse(text);
        const sections = []; // [mode, { settings?, movesets? }]
        const looksAngle = (a) => a.length > 0 && a.every((m) => m && (m.dir != null || m.deg != null));
        if (Array.isArray(data)) sections.push([looksAngle(data) ? "angle" : "straight", { movesets: data }]);
        else if (data && typeof data === "object") {
            if (data.straight || data.angle) {
                if (data.straight && typeof data.straight === "object") sections.push(["straight", data.straight]);
                if (data.angle && typeof data.angle === "object") sections.push(["angle", data.angle]);
            } else sections.push(["straight", { settings: data.settings, movesets: data.movesets }]);
        }
        // parse everything first, so a bad entry imports nothing
        const plan = sections.map(([k, sec]) => ({
            k,
            settings: sec.settings,
            parsed: Array.isArray(sec.movesets)
                ? sec.movesets.map(k === "angle" ? parseAngleMoveset : parseMoveset)
                : null,
        }));
        if (!plan.some((p) => p.parsed || (p.settings && typeof p.settings === "object"))) {
            throw new Error('No "movesets" list found in the file.');
        }
        // with no movesets in either list there is nothing to add to or replace, so the file just loads
        const empty = !states.straight.custom.length && !states.angle.custom.length;
        const choice = empty ? "add" : await askImportChoice(fileName, plan);
        if (!choice) return setStatus(`Import of ${fileName} cancelled.`);
        if (choice === "replace") clearMovesets();
        const parts = [];
        for (const p of plan) {
            const applied = p.k === "angle" ? applyAngleSettings(p.settings) : applySettings(p.settings);
            const r = p.parsed ? mergeInto(states[p.k], p.parsed) : null;
            if (r && p.k === "angle") {
                refreshMeasured(states.angle); // angle.js: movesets measured against an imported reference
                persistState(states.angle);
            }
            const what = r ? `${r.added} new, ${r.updated} updated` : "settings only";
            parts.push(
                `${plan.length > 1 || p.k === "angle" ? p.k + ": " : ""}${what}${
                    r && applied ? ", settings applied" : ""
                }`
            );
        }
        renderList();
        draw();
        if (auto) {
            const n = (k) => states[k].custom.length;
            return setStatus(
                `Loaded the master movesets (${n("straight")} straight, ${n("angle")} angle). ` +
                    "Tick them in the list to show them."
            );
        }
        if (plan.some((p) => p.parsed && p.parsed.length)) noteMovesetChange();
        const how = choice === "replace" ? " (replaced your list)" : "";
        setStatus(`Imported ${fileName}${how}: ${parts.join("; ")}. Tick them in the list to show them.`);
    } catch (err) {
        setStatus(`Could not import ${fileName}: ${err.message}`, false);
    }
}

// The master file shipped beside index.html: when the app opens with both lists empty (a first visit, or after
// "Reset entire app to default"), a window offers to load it (asked every time; No thanks / × / Esc leave the lists
// empty). Opened from a folder on disk, browsers block reading it, so the status line says to use Import JSON instead.
const MASTER_FILE = "OoTR-normalizations-master.json";

async function offerMasterIfEmpty() {
    if (states.straight.custom.length || states.angle.custom.length) return;
    let text;
    let data;
    try {
        const res = await fetch(MASTER_FILE, { cache: "no-cache" }); // pick up an updated master file
        if (!res.ok) throw new Error(res.statusText);
        text = await res.text();
        data = JSON.parse(text);
    } catch {
        return setStatus(`To load the master movesets, use Import JSON and pick ${MASTER_FILE}.`);
    }
    const straight = data.straight?.movesets?.length ?? 0;
    const angle = Array.isArray(data.angle?.movesets) ? data.angle.movesets : [];
    const dirCount = (d) => angle.filter((m) => m && m.dir === d).length;
    $("masterMsg").textContent =
        "This will load all normalized movements from the master JSON file " +
        `(${straight} Straight; Angle: ${dirCount("L")} Left, ${dirCount("R")} Right).`;
    const dlg = $("masterDialog");
    $("masterLoad").onclick = () => {
        dlg.close();
        importText(text, MASTER_FILE, { auto: true });
    };
    $("masterNo").onclick = $("masterX").onclick = () => dlg.close();
    dlg.showModal();
    $("masterLoad").focus();
}

// ---- Zoom ----
// zoomMode: "fit" | "width" | "1" | "rings" (preset buttons), "custom" (+/− buttons) or "compare" (straight
// Compare view, fitted to the first points)
const MARGIN = 16;
const ZOOM_MAX = 10;
const ZOOM_STEP = 1.25;
const main = stage.parentElement;
let zoomMode = "width"; // default zoom: image fills the view's width
let scale = 1;

function presetScale(z) {
    const availW = main.clientWidth - 2 * MARGIN;
    const availH = main.clientHeight - 2 * MARGIN;
    if (z === "fit") return Math.min(availW / IMG_W, availH / IMG_H);
    if (z === "width") return availW / IMG_W;
    if (z === "rings") return ringsScale();
    return Number(z);
}

function applyScale(s, anchorY) {
    // anchorY: image y to keep at the vertical middle of the view (undefined = keep current middle)
    const cy = anchorY ?? (main.scrollTop + main.clientHeight / 2 - MARGIN) / scale;
    scale = s;
    stage.style.width = IMG_W * s + "px";
    stage.style.height = IMG_H * s + "px";
    main.scrollTop = cy * s + MARGIN - main.clientHeight / 2;
    main.scrollLeft = (main.scrollWidth - main.clientWidth) / 2; // always keep the image's horizontal centre in the middle
    if (document.activeElement !== $("zoomPct")) $("zoomPct").value = `${Math.round(s * 100)}%`;
    $("zoomOut").disabled = s <= presetScale("fit") + 1e-4;
    $("zoomIn").disabled = s >= ZOOM_MAX - 1e-4;
    document.querySelectorAll("#zoom button").forEach((b) => b.classList.toggle("on", b.dataset.z === zoomMode));
    draw(); // names (and compare-view marks) are sized in screen pixels
}

function layout() {
    if (zoomMode === "compare") return fitCompare();
    if (zoomMode === "rings") return fitRings();
    applyScale(zoomMode === "custom" ? scale : presetScale(zoomMode));
}

function setViewMode(v) {
    S.viewMode = v;
    document.querySelectorAll("#viewMode button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    persist();
    if (v === "chart") return draw();
    if (isAngle()) return fitRings(); // both angle views centre on the rings around the medallion
    if (v === "compare") return fitCompare();
    zoomMode = "width";
    applyScale(presetScale("width"));
}

document.querySelectorAll("#viewMode button").forEach((b) => (b.onclick = () => setViewMode(b.dataset.v)));

document.querySelectorAll("#zoom button").forEach(
    (b) =>
        (b.onclick = () => {
            if (b.dataset.z === "rings") return fitRings();
            zoomMode = b.dataset.z;
            applyScale(presetScale(zoomMode));
        })
);

window.addEventListener("resize", layout); // layout → applyScale → draw, which also redraws the chart

// « / » at the top right of the aside: slide it out to the left (a strip with the button stays) and back.
// Not remembered: every page load starts with it shown.
$("asideBtn").onclick = () => {
    const hide = !document.querySelector(".layout").classList.contains("aside-hidden");
    setMenu(false);
    document.querySelector(".layout").classList.toggle("aside-hidden", hide);

    const b = $("asideBtn");
    const tip = hide ? "Show the side panel" : "Hide the side panel";
    b.textContent = hide ? "»" : "«";
    b.title = tip;
    b.setAttribute("aria-label", tip);
    b.setAttribute("aria-expanded", String(!hide));
};

// the view refits once the slide has finished (it has changed width)
document.querySelector("aside").addEventListener("transitionend", (e) => {
    if (e.target === e.currentTarget && e.propertyName === "margin-left") window.dispatchEvent(new Event("resize"));
});

function zoomBy(factor) {
    const next = Math.min(ZOOM_MAX, Math.max(presetScale("fit"), scale * factor));
    if (Math.abs(next - scale) < 1e-4) return;
    zoomMode = "custom";
    applyScale(next);
}

$("zoomIn").onclick = () => zoomBy(ZOOM_STEP);
$("zoomOut").onclick = () => zoomBy(1 / ZOOM_STEP);
// the percentage can be clicked and typed over: Enter (or leaving the box) zooms to it, kept between the
// "fit" zoom and the 1000% maximum; Esc puts the current zoom back
const zoomShow = () => ($("zoomPct").value = `${Math.round(scale * 100)}%`);

function zoomToTyped() {
    const v = parseFloat($("zoomPct").value.replace("%", "").replace(",", "."));
    if (Number.isFinite(v) && v > 0) {
        const next = Math.min(ZOOM_MAX, Math.max(presetScale("fit"), v / 100));
        if (Math.abs(next - scale) >= 1e-4) {
            zoomMode = "custom";
            applyScale(next);
        }
    }
    zoomShow();
}

$("zoomPct").addEventListener("focus", () => $("zoomPct").select());

$("zoomPct").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        zoomToTyped();
        $("zoomPct").select(); // ready to type another
    } else if (e.key === "Escape") {
        e.stopPropagation();
        zoomShow();
        $("zoomPct").blur();
    }
});

$("zoomPct").addEventListener("blur", zoomToTyped);

// ---- Mode switch (Straight / Angle) ----
function setMode(k, { force = false } = {}) {
    if (k === mode && !force) return;
    if (editing) stopEditing();
    if (pickingZero) setPickingZero(false); // angle.js: cancel a pending "Pick on view"
    mode = k;
    S = states[k];
    localStorage.setItem(APP_KEY, JSON.stringify({ mode }));
    document.body.classList.toggle("mode-angle", isAngle());
    document.querySelectorAll("#modeSwitch button").forEach((b) => b.classList.toggle("on", b.dataset.m === k));
    applyBg();
    syncReqFilter(); // each mode has its own requirements filter
    renderList();
    setViewMode(S.viewMode);
}

document.querySelectorAll("#modeSwitch button").forEach((b) => (b.onclick = () => setMode(b.dataset.m)));

// ---- Start-up (after straight.js and angle.js have loaded) ----
document.addEventListener("DOMContentLoaded", () => {
    applyAngleSettings(readJson(ANGLE_SETTINGS_KEY, null)) || syncAngleUi();
    syncGoalUi();
    setMode(mode, { force: true });
    if (!isAngle() && S.viewMode === "full") main.scrollTop = main.scrollHeight; // start at the bottom, where the moves start
    offerMasterIfEmpty();
});
