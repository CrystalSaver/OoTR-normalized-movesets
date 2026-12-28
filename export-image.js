// OoTR Normalizations: "Export as image" (⋯ menu).
// Saves the view on the right as a PNG: either the whole floor image with its plots, or only the part on screen.
// The current mode and view are what get saved. The background, the SVG overlay (or the Chart view) and the
// results box are drawn onto a canvas; the zoom buttons are left out.
//
// The background comes from tot-image.js (ToT-final.png as a data URL, made by scripts/make_tot_image_js.py) and is
// loaded on first use: when the page is opened from disk, a browser will not save a canvas that ToT-final.png was
// drawn on, but a data URL is fine. Loaded after shared.js, straight.js and angle.js.

const EXPORT_MAX_SIDE = 16000; // canvas limits (px)
const EXPORT_MAX_AREA = 120e6;
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let exportBgPromise = null;

function loadExportBackground() {
    if (exportBgPromise) return exportBgPromise;
    exportBgPromise = new Promise((resolve, reject) => {
        const fromData = () => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error("could not read the background image in tot-image.js"));
            im.src = window.TOT_IMAGE_DATA;
        };
        if (window.TOT_IMAGE_DATA) return fromData();
        const s = document.createElement("script");
        s.src = "tot-image.js";
        s.onload = fromData;
        s.onerror = () => reject(new Error("tot-image.js is missing (run scripts/make_tot_image_js.py)"));
        document.head.appendChild(s);
    });
    exportBgPromise.catch(() => (exportBgPromise = null)); // allow a retry
    return exportBgPromise;
}

// an <svg> element as an image, showing `viewBox` at w × h px
function svgAsImage(source, viewBox, w, h) {
    const clone = source.cloneNode(true);
    clone.removeAttribute("id");
    clone.removeAttribute("class");
    clone.setAttribute("xmlns", NS);
    clone.setAttribute("viewBox", viewBox);
    clone.setAttribute("width", w);
    clone.setAttribute("height", h);
    clone.setAttribute("preserveAspectRatio", "none");
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    return new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => {
            URL.revokeObjectURL(url);
            resolve(im);
        };
        im.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("could not draw the plots"));
        };
        im.src = url;
    });
}

function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

const isClear = (c) => !c || c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);

// Draws an HTML box (the results box) onto the canvas as laid out on screen: its background, coloured elements
// (the dots) and its text, word by word at the browser's own positions. Screen point (ox, oy) → canvas (0, 0);
// f = canvas px per screen px.
function drawHtmlBox(ctx, box, ox, oy, f) {
    const X = (x) => (x - ox) * f;
    const Y = (y) => (y - oy) * f;

    const br = box.getBoundingClientRect();
    const bs = getComputedStyle(box);

    ctx.save();
    roundRectPath(ctx, X(br.left), Y(br.top), br.width * f, br.height * f, parseFloat(bs.borderTopLeftRadius) * f);
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
    ctx.shadowBlur = 10 * f;
    ctx.shadowOffsetY = 2 * f;
    ctx.fillStyle = bs.backgroundColor;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = parseFloat(bs.borderTopWidth) * f;
    ctx.strokeStyle = bs.borderTopColor;
    if (ctx.lineWidth > 0) ctx.stroke();
    ctx.clip(); // content scrolled out of the box stays hidden

    const opacityOf = (node) => {
        let o = 1;
        for (let e = node; e && e !== box.parentElement; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
        return o;
    };

    for (const e of box.querySelectorAll("*")) {
        const s = getComputedStyle(e);
        if (isClear(s.backgroundColor)) continue;
        const r = e.getBoundingClientRect();
        ctx.globalAlpha = opacityOf(e);
        roundRectPath(ctx, X(r.left), Y(r.top), r.width * f, r.height * f, parseFloat(s.borderTopLeftRadius) * f);
        ctx.fillStyle = s.backgroundColor;
        ctx.fill();
        if (parseFloat(s.borderTopWidth) > 0) {
            ctx.lineWidth = parseFloat(s.borderTopWidth) * f;
            ctx.strokeStyle = s.borderTopColor;
            ctx.stroke();
        }
    }

    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        const s = getComputedStyle(t.parentElement);
        if (s.visibility === "hidden" || s.display === "none") continue;
        ctx.font = `${s.fontStyle} ${s.fontWeight} ${parseFloat(s.fontSize) * f}px ${s.fontFamily}`;
        ctx.fillStyle = s.color;
        ctx.globalAlpha = opacityOf(t.parentElement);
        if ("letterSpacing" in ctx) ctx.letterSpacing = `${(parseFloat(s.letterSpacing) || 0) * f}px`;
        const upper = s.textTransform === "uppercase";
        for (const m of t.data.matchAll(/\S+/g)) {
            range.setStart(t, m.index);
            range.setEnd(t, m.index + m[0].length);
            const word = upper ? m[0].toUpperCase() : m[0];
            for (const r of range.getClientRects()) {
                const mt = ctx.measureText(word);

                const asc = mt.fontBoundingBoxAscent ?? parseFloat(s.fontSize) * f * 0.8;
                const desc = mt.fontBoundingBoxDescent ?? parseFloat(s.fontSize) * f * 0.2;
                ctx.fillText(word, X(r.left), Y(r.top) + (r.height * f - (asc + desc)) / 2 + asc);
                break; // a word sits on one line
            }
        }
    }
    ctx.restore();
}

const chartShown = () => !$("chart").classList.contains("hidden");
// the legends on show: #results (top-left) and, with "Split legends for both", #resultsR (top-right)
const shownLegends = () =>
    ["results", "resultsR", "resultsS"].map((id) => $(id)).filter((b) => !b.classList.contains("hidden"));
const resultsShown = () => shownLegends().length > 0;
const bgShown = () => $("img").style.visibility !== "hidden";
const dpr = () => Math.max(1, window.devicePixelRatio || 1);

// output size of the whole image: at least 1:1, sharper when zoomed in, within the canvas limits
function wholeScale() {
    return Math.min(
        Math.max(1, scale),
        EXPORT_MAX_SIDE / Math.max(IMG_W, IMG_H),
        Math.sqrt(EXPORT_MAX_AREA / (IMG_W * IMG_H))
    );
}

async function renderExport(which) {
    const bgColor = cssVar("--bg") || "#1d2124";

    let canvas;
    let ctx;
    const makeCanvas = (w, h) => {
        canvas = document.createElement("canvas");
        canvas.width = Math.round(w);
        canvas.height = Math.round(h);
        ctx = canvas.getContext("2d");
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    };

    if (chartShown()) {
        // Chart view: no background image, the chart as it fills the view
        const c = $("chart");
        const k = dpr();
        makeCanvas(c.clientWidth * k, c.clientHeight * k);
        ctx.drawImage(await svgAsImage(c, c.getAttribute("viewBox"), canvas.width, canvas.height), 0, 0);
        return canvas;
    }

    const bg = bgShown() ? await loadExportBackground() : null;
    // the background at the "Opacity" setting, over the plain page colour
    const drawBg = (paint) => {
        ctx.globalAlpha = bgOpacity();
        paint();
        ctx.globalAlpha = 1;
    };
    if (which === "whole") {
        const es = wholeScale();
        makeCanvas(IMG_W * es, IMG_H * es);
        if (bg) drawBg(() => ctx.drawImage(bg, 0, 0, canvas.width, canvas.height));
        ctx.drawImage(await svgAsImage(svg, `0 0 ${IMG_W} ${IMG_H}`, canvas.width, canvas.height), 0, 0);
        for (const box of shownLegends()) {
            // each whole legend (not cut off by the box's scrolling), in its corner: top-left, or top-right for
            // the right movesets' legend
            const keep = [box.style.maxHeight, box.style.maxWidth, box.style.overflow];
            box.style.maxHeight = "none";
            box.style.overflow = "visible";

            const f = Math.max(1, canvas.width / main.clientWidth);
            const br = box.getBoundingClientRect();
            const ox = box.id === "resultsR" ? br.right + 14 - canvas.width / f : br.left - 14;
            drawHtmlBox(ctx, box, ox, br.top - 14, f);
            [box.style.maxHeight, box.style.maxWidth, box.style.overflow] = keep;
        }
        return canvas;
    }

    // visible part: exactly the view on the right (without the scroll bars and the zoom buttons)
    const k = dpr();
    const mr = main.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();

    const w = main.clientWidth;
    const h = main.clientHeight;
    makeCanvas(w * k, h * k);

    const x0 = (mr.left - sr.left) / scale;
    const y0 = (mr.top - sr.top) / scale;
    if (bg) drawBg(() => ctx.drawImage(bg, -x0 * scale * k, -y0 * scale * k, IMG_W * scale * k, IMG_H * scale * k));
    const vb = `${x0} ${y0} ${w / scale} ${h / scale}`;
    ctx.drawImage(await svgAsImage(svg, vb, canvas.width, canvas.height), 0, 0);
    for (const box of shownLegends()) drawHtmlBox(ctx, box, mr.left, mr.top, k);
    return canvas;
}

function exportFileName(which) {
    const view = chartShown() ? "chart" : S.viewMode === "compare" ? "compare" : "full";
    return `OoTR-${isAngle() ? "angle" : "straight"}-${view}${chartShown() ? "" : "-" + which}.png`;
}

async function saveExport(which) {
    $("imgStatus").textContent = "Drawing the image…";
    $("imgStatus").classList.remove("done");
    document.querySelectorAll("#imgDialog button").forEach((b) => (b.disabled = true));
    try {
        const canvas = await renderExport(which);
        const blob = await new Promise((resolve, reject) =>
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("the image is too large to save"))), "image/png")
        );
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = exportFileName(which);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        $("imgDialog").close();
    } catch (err) {
        $("imgStatus").textContent = `Could not export the image: ${err.message}`;
    } finally {
        document.querySelectorAll("#imgDialog button").forEach((b) => (b.disabled = false));
    }
}

function openImageDialog() {
    const chart = chartShown();
    const es = wholeScale();
    const k = dpr();
    $("imgWhole").classList.toggle("hidden", chart);
    $("imgWholeInfo").textContent =
        `${Math.round(IMG_W * es)} × ${Math.round(IMG_H * es)} px: the entire floor image with the plots` +
        (shownLegends().length > 1
            ? " (legends in the top corners)"
            : resultsShown()
              ? " (legend in the top-left corner)"
              : "");
    const v = chart ? $("chart") : main;
    $("imgVisible").querySelector("b").textContent = chart ? "Chart" : "Visible part";
    $("imgVisibleInfo").textContent = `${Math.round(v.clientWidth * k)} × ${Math.round(v.clientHeight * k)} px: ${
        chart ? "the chart as shown" : "only what is shown on the screen now"
    }`;
    $("imgEachInfo").textContent = `${Math.round(v.clientWidth * k)} × ${Math.round(v.clientHeight * k)} px each: ${
        isAngle()
            ? "every moveset on its own, zoomed in as when it is the only one selected"
            : "every moveset on its own"
    }`;
    $("imgAdv").open = false;
    $("imgStatus").textContent = "";
    $("imgDialog").showModal();
}

$("exportImgBtn").onclick = () => {
    setMenu(false);
    openImageDialog();
};

$("imgWhole").onclick = () => saveExport("whole");
$("imgVisible").onclick = () => saveExport("visible");
$("imgCancel").onclick = () => $("imgDialog").close();
$("imgX").onclick = () => $("imgDialog").close();

// ---- "Export multiple images" (Advanced, in the Export as image window) ----
// Goes through the movesets in the list as shown (angle: Left / Right / Both; search box, item filter; movesets with
// nothing to plot skipped), shows each one on its own, and saves the visible part into a folder you pick, as
// "<name> [L].png" in angle mode or "<name>.png" in straight mode. The movesets shown before are restored afterwards.
// Needs Chrome or Edge (folder picker).
const safeFileName = (s) => s.replace(/[\\/:*?"<>|]/g, "_").replace(/[. ]+$/, "") || "moveset";
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

async function exportEachMoveset() {
    const status = $("imgStatus");
    status.classList.remove("done");
    if (!window.showDirectoryPicker) {
        status.textContent = "Choosing a folder needs Chrome or Edge.";
        return;
    }
    const moves = sortedMoves().filter(isListed).filter(plottable);
    if (!moves.length) {
        status.textContent = "No movesets in the list to export.";
        return;
    }
    let folder;
    try {
        folder = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (err) {
        status.textContent = err.name === "AbortError" ? "" : `Could not open the folder: ${err.message}`;
        return;
    }
    const before = [...S.shown];
    const used = new Set();
    let saved = 0;
    document.querySelectorAll("#imgDialog button").forEach((b) => (b.disabled = true));
    document.body.style.cursor = "progress";
    try {
        for (const m of moves) {
            status.textContent = `Exporting… ${saved + 1} of ${moves.length}`;
            S.shown.clear();
            S.shown.add(m.id);
            draw();
            await nextFrame();
            const canvas = await renderExport("visible");
            const blob = await new Promise((resolve, reject) =>
                canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("the image is too large"))), "image/png")
            );
            const base = safeFileName(isAngle() ? `${m.name} [${m.dir}]` : m.name);
            let name = `${base}.png`;
            for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).png`;
            used.add(name.toLowerCase());
            const file = await folder.getFileHandle(name, { create: true });
            const out = await file.createWritable();
            await out.write(blob);
            await out.close();
            saved++;
        }
        status.textContent = `Saved ${saved} images to the folder "${folder.name}".`;
        status.classList.add("done");
    } catch (err) {
        status.textContent = `Stopped after ${saved} of ${moves.length} images: ${err.message}`;
    } finally {
        S.shown.clear();
        before.forEach((id) => S.shown.add(id));
        draw();
        document.querySelectorAll("#imgDialog button").forEach((b) => (b.disabled = false));
        document.body.style.cursor = "";
    }
}

$("imgEach").onclick = exportEachMoveset;
