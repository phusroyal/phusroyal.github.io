import { drawWoodwork } from "./library-woodwork.js";
import { getGlobeMotion, getLampPull, getMusicBoxMotion, ornamentState, registerOrnament, setOrnamentDisplay } from "./publication-ornaments.js";
import { bindArtEye } from "./art-eye.js";

const surfaces = document.querySelectorAll("[data-library-bay], [data-library-surface], [data-library-ornament]");
const titles = document.querySelectorAll(".publication-book-copy h3");
const titleWidths = new WeakMap();
const theme = getComputedStyle(document.documentElement);
const pigment = Object.fromEntries(
    ["night", "ink", "sand", "walnut", "taupe", "cognac", "brass", "clay", "leaf", "cream", "zinc"]
        .map(name => [name, theme.getPropertyValue("--street-" + name).trim()])
);
const brassChannels = pigment.brass.match(/[\da-f]{2}/gi).map(channel => parseInt(channel, 16));

function fitTitle(title) {
    const text = title.firstElementChild;
    text.style.removeProperty("font-size");
    text.style.removeProperty("width");
    text.style.removeProperty("transform");
    const fits = () => text.getBoundingClientRect().height <= parseFloat(getComputedStyle(text).lineHeight) * 2 + 0.75;
    if (fits()) return;

    const preferred = parseFloat(getComputedStyle(text).fontSize);
    for (let size = preferred - 0.4; size > 14; size -= 0.4) {
        text.style.fontSize = size + "px";
        if (fits()) return;
    }

    text.style.fontSize = "14px";
    if (fits()) return;
    const width = title.clientWidth;
    let scale = 1;
    // Keep the full title visible at narrow widths without shrinking its line height further.
    do {
        scale -= 0.025;
        text.style.width = width / scale + "px";
    } while (scale > 0.55 && !fits());
    text.style.transform = "scaleX(" + scale + ")";
}

const titleObserver = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
        if (titleWidths.get(target) === contentRect.width) continue;
        titleWidths.set(target, contentRect.width);
        fitTitle(target);
    }
});
titles.forEach(title => titleObserver.observe(title));
document.fonts.addEventListener("loadingdone", () => titles.forEach(fitTitle));

function polygon(context, color, points) {
    context.fillStyle = color;
    context.beginPath();
    points.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
    });
    context.closePath();
    context.fill();
}

function gradient(context, x1, y1, x2, y2, colors) {
    const ramp = context.createLinearGradient(x1, y1, x2, y2);
    colors.forEach(([stop, color]) => ramp.addColorStop(stop, color));
    return ramp;
}

function shape(context, d, fill) {
    context.fillStyle = fill;
    context.fill(new Path2D(d));
}

function ellipse(context, x, y, rx, ry, fill) {
    context.fillStyle = fill;
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
}

function drawShelf(context, width, y) {
    context.fillStyle = pigment.walnut;
    context.fillRect(0, y - 9, width, 9);
    context.fillStyle = gradient(context, 0, y, 0, y + 9, [
        [0, pigment.cognac], [0.27, pigment.walnut], [0.78, pigment.night], [1, pigment.ink]
    ]);
    context.fillRect(0, y, width, 9);
    context.fillStyle = pigment.taupe;
    context.fillRect(0, y, width, 1);
}

const sideBindings = [
    { leather: pigment.clay, tint: pigment.cognac, tooling: pigment.brass, bands: [0.2, 0.39, 0.64, 0.81] },
    { leather: pigment.leaf, tint: pigment.taupe, tooling: pigment.sand, bands: [0.12, 0.33, 0.78, 0.91] },
    { leather: pigment.cognac, tint: pigment.clay, tooling: pigment.brass, bands: [0.12, 0.29, 0.55, 0.74, 0.89] },
    { leather: pigment.zinc, tint: pigment.taupe, tooling: pigment.sand, bands: [0.18, 0.42, 0.69, 0.87] },
    { leather: pigment.taupe, tint: pigment.sand, tooling: pigment.brass, bands: [0.1, 0.26, 0.47, 0.71, 0.91] },
    { leather: pigment.walnut, tint: pigment.clay, tooling: pigment.sand, bands: [0.15, 0.36, 0.58, 0.84] }
];

// Dies are drawn at binding scale before the final pass resolves their contours into type.
const finishingDies = [
    new Path2D("M0 22 Q-2 12 0 1 Q4 -8 0 -21 Q-5 -14 -3 -6 Q-9 -15 -15 -13 Q-15 -4 -5 1 Q-16 -4 -19 0 Q-16 7 -6 8 Q-12 8 -13 12 Q-7 16 0 9 Q6 14 12 10 Q10 6 6 5 Q15 5 18 -3 Q10 -4 5 0 Q14 -9 12 -16 Q4 -14 1 -6 Z"),
    new Path2D("M0 -21 L4 -6 L15 -12 L8 -3 L20 0 L6 4 L12 13 L3 7 L0 21 L-4 6 L-14 12 L-7 3 L-20 0 L-6 -4 L-12 -14 L-3 -7 Z"),
    new Path2D("M-3 20 Q0 11 1 4 Q-10 5 -14 -4 Q-4 -5 2 2 L4 -5 Q-5 -7 -7 -15 Q2 -14 5 -8 Q4 -17 12 -22 Q16 -13 8 -6 Q16 -11 21 -9 Q18 0 7 0 L5 7 Q11 1 18 3 Q15 12 4 12 L0 21 Z")
];

function stamp(context, x, y, w, h, die, foil) {
    context.save();
    context.translate(x, y);
    context.scale(w / 40, h / 44);
    context.lineWidth = 2.4;
    context.strokeStyle = pigment.night;
    context.stroke(finishingDies[die]);
    context.fillStyle = foil;
    context.fill(finishingDies[die]);
    context.strokeStyle = pigment.walnut;
    context.lineWidth = 1.7;
    context.stroke(new Path2D(die === 1 ? "M0 -18 L0 16 M-16 0 L16 0" :
        "M-2 18 Q2 7 4 -8 M1 5 L-9 -2 M3 0 L11 -9"));
    context.restore();
}

function blindPanel(context, x, y, w, h, trim) {
    const cut = Math.min(7, h * 0.18, w * 0.15);
    const frame = new Path2D();
    frame.moveTo(x + cut, y);
    frame.lineTo(x + w - cut, y);
    frame.quadraticCurveTo(x + w - cut, y + cut, x + w, y + cut);
    frame.lineTo(x + w, y + h - cut);
    frame.quadraticCurveTo(x + w - cut, y + h - cut, x + w - cut, y + h);
    frame.lineTo(x + cut, y + h);
    frame.quadraticCurveTo(x + cut, y + h - cut, x, y + h - cut);
    frame.lineTo(x, y + cut);
    frame.quadraticCurveTo(x + cut, y + cut, x + cut, y);
    frame.closePath();
    context.fillStyle = "rgba(12,9,7,0.42)";
    context.fill(frame);
    context.strokeStyle = pigment.night;
    context.lineWidth = 4;
    context.stroke(frame);
    context.strokeStyle = trim;
    context.lineWidth = 1.7;
    context.stroke(frame);
}

const scrollStem = new Path2D("M1 22 Q0 8 6 6 C13 1 16 6 13 9 C10 12 6 9 8 7 M4 11 Q10 12 19 3 M8 6 Q17 1 27 2");
const scrollLeaves = new Path2D("M3 16 Q4 8 11 12 Q9 16 3 16 Z M16 6 Q15 2 21 1 Q23 5 16 6 Z M21 2 Q24 -1 28 1 Q26 4 21 2 Z");

function finishCorners(context, x, y, w, h, scale, foil) {
    for (const [cx, sx] of [[x, 1], [x + w, -1]]) {
        for (const [cy, sy] of [[y, 1], [y + h, -1]]) {
            context.save();
            context.translate(cx, cy);
            context.scale(sx * scale, sy * scale);
            context.lineWidth = 2.4;
            context.strokeStyle = foil;
            context.stroke(scrollStem);
            context.fillStyle = foil;
            context.fill(scrollLeaves);
            context.restore();
        }
    }
}

// Coordinates run along the book, so the same tooling fits either shelf bay.
function bindEnds(context, length, height, style, inset) {
    context.save();
    for (let side = 0; side < 2; side++) {
        context.save();
        if (side) {
            context.translate(length, 0);
            context.scale(-1, 1);
        }
        const x = inset * 0.65;
        if (style === "corded") {
            for (const cord of [x, x + 7]) raisedBand(context, cord, height, 2.5);
        } else if (style === "gilt") {
            for (const y of [6, height - 6]) {
                const sign = y < height / 2 ? 1 : -1;
                context.strokeStyle = pigment.brass;
                context.lineWidth = 2.1;
                context.setLineDash([9, 3, 5, 2]);
                context.beginPath();
                context.moveTo(x, y + sign * height * 0.26);
                context.quadraticCurveTo(x + 2, y + sign * 2, x + inset * 1.65, y);
                context.stroke();
            }
        } else {
            for (let y = 6; y < height - 4; y += 6) {
                context.strokeStyle = pigment.sand;
                context.lineWidth = 1.5;
                context.beginPath();
                context.moveTo(x - 2, y + 3);
                context.lineTo(x + 2, y);
                context.stroke();
            }
        }
        context.restore();
    }
    context.restore();
}

function raisedBand(context, x, height, radius) {
    context.fillStyle = gradient(context, x - radius, 0, x + radius * 2, 0, [
        [0, "transparent"], [0.19, pigment.taupe], [0.33, pigment.sand],
        [0.48, pigment.cognac], [0.68, pigment.walnut], [0.78, pigment.night], [1, "transparent"]
    ]);
    context.fillRect(x - radius, 3, radius * 3, height - 6);
}

function drawSideBooks(context, width, bottom, thickness, paperLength, left, seed) {
    let offset = 8 + seed % 9;
    for (let index = 0; offset < width; index++) {
        const length = paperLength * (1 + ((19 * index + seed) % 17) / 85);
        const variant = (index + seed) % sideBindings.length;
        context.save();
        context.translate(left ? width - offset : offset, left ? bottom - thickness : bottom);
        context.rotate(left ? Math.PI / 2 : -Math.PI / 2);
        drawDecoratedSpine(context, thickness, length, sideBindings[variant], variant, Math.min(length, width - offset));
        context.restore();
        offset += length + 8;
    }
}

function drawDecoratedSpine(context, width, height, { leather, tint, tooling, bands }, variant, visibleLength) {
    const cover = new Path2D();
    cover.roundRect(0, 0, width, height, [width * 0.15, width * 0.1, width * 0.08, width * 0.12]);
    context.fillStyle = gradient(context, 0, 0, width, 0, [
        [0, pigment.night], [0.13, tint], [0.27, leather], [0.62, leather], [0.88, pigment.walnut], [1, pigment.night]
    ]);
    context.fill(cover);
    context.save();
    context.clip(cover);
    context.fillStyle = gradient(context, 0, 0, 0, height, [
        [0, "transparent"], [0.68, "transparent"], [1, pigment.night]
    ]);
    context.fillRect(0, 0, width, height);

    const inset = width * 0.13;
    const panelWidth = width - 2 * inset;
    context.strokeStyle = variant % 2 ? tooling : pigment.walnut;
    context.lineWidth = 1.25;
    context.strokeRect(inset, 5, panelWidth, height - 11);

    for (const fraction of bands) {
        const y = height * fraction;
        context.fillStyle = gradient(context, 0, y - 2, 0, y + 5, [
            [0, pigment.walnut], [0.33, tint], [0.57, pigment.walnut], [1, pigment.night]
        ]);
        context.fillRect(0, y - 2, width, 7);
        context.fillStyle = tooling;
        context.fillRect(inset, y + 1, panelWidth, 1.4);
    }

    // At a viewport edge only the first compartment of a full-length volume shows.
    // Size that compartment to the opening, with subsequent ones at the same scale.
    const pitch = Math.min(width * 1.27, Math.max(50, visibleLength - 7));
    for (let y = 10, panel = 0; y + 12 < visibleLength; y += pitch, panel++) {
        const depth = pitch - 12;
        blindPanel(context, inset, y, panelWidth, depth, panel % 2 ? tint : tooling);
        const cornerScale = Math.min(1.35, panelWidth / 79, depth / 77);
        finishCorners(context, inset + 3, y + 3, panelWidth - 6, depth - 6, cornerScale, tooling);
        const cy = y + depth * 0.5;
        const die = (variant + panel) % finishingDies.length;
        const stampWidth = Math.min(panelWidth * 0.57, depth * 0.59);
        stamp(context, width * 0.5, cy, stampWidth, stampWidth * 1.12, die, tooling);
        for (const sign of [-1, 1]) {
            context.save();
            context.translate(width * 0.5, cy + sign * depth * 0.34);
            context.scale(1, sign);
            context.strokeStyle = tint;
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(-panelWidth * 0.32, 1);
            context.quadraticCurveTo(-panelWidth * 0.15, -6, -3, 0);
            context.quadraticCurveTo(0, 3, 3, 0);
            context.quadraticCurveTo(panelWidth * 0.15, -6, panelWidth * 0.32, 1);
            context.stroke();
            context.restore();
        }
        context.fillStyle = gradient(context, 0, y + depth + 2, 0, y + depth + 10, [
            [0, pigment.night], [0.34, tint], [0.53, tooling], [0.72, leather], [1, pigment.night]
        ]);
        context.fillRect(2, y + depth + 2, width - 4, 8);
    }
    context.save();
    context.translate(0, height);
    context.rotate(-Math.PI / 2);
    bindEnds(context, height, width, ["corded", "gilt", "linen"][variant % 3], width * 0.14);
    context.restore();
    context.restore();
}

function drawPlinth(context) {
    polygon(context, pigment.taupe, [[15, 110], [24, 102], [79, 102], [87, 110]]);
    context.fillStyle = gradient(context, 15, 0, 87, 0, [
        [0, pigment.ink], [0.24, pigment.taupe], [0.72, pigment.walnut], [1, pigment.night]
    ]);
    context.fillRect(15, 110, 72, 10);
    context.fillStyle = pigment.sand;
    context.fillRect(15, 110, 72, 1.5);
    context.fillStyle = pigment.ink;
    context.fillRect(31, 114, 41, 3.5);
    context.fillStyle = pigment.brass;
    context.fillRect(43, 115, 17, 1);
}

function drawBust(context) {
    const marble = gradient(context, 24, 18, 83, 92, [
        [0, pigment.sand], [0.34, pigment.cream], [0.56, pigment.taupe], [0.8, pigment.sand], [1, pigment.ink]
    ]);
    drawPlinth(context);
    shape(context, "M31 103 L31 98 L43 94 L60 94 L72 98 L72 103 Z", pigment.sand);
    shape(context, "M45 96 L47 86 L58 86 L60 97 Z", pigment.taupe);
    shape(context, "M27 81 Q28 71 40 66 L45 60 L45 57 Q40 55 38 52 L38 46 L33 43 L38 36 Q36 19 46 12 Q56 6 65 13 Q75 19 72 35 Q70 45 63 50 L64 59 Q69 66 77 69 Q86 76 85 81 Q71 91 56 94 Q36 93 27 81 Z", marble);
    shape(context, "M41 25 Q41 12 54 11 Q67 10 70 20 L70 28 Q62 19 55 22 Q48 22 41 25 Z", pigment.taupe);
    shape(context, "M43 32 L52 30 L50 34 L44 34 Z M39 49 Q44 46 48 48 L45 51 L39 51 Z", pigment.walnut);
    shape(context, "M53 41 Q66 39 62 32 Q61 29 59 34 L56 35 L58 42 L54 49 L55 58 L46 60 L49 53 L44 53 Z", pigment.taupe);
    shape(context, "M39 69 Q47 67 52 62 L56 69 L72 66 L59 77 L50 91 L42 79 L30 80 Z", pigment.cream);
    shape(context, "M55 92 L69 75 L76 72 L80 76 L65 87 Z M37 79 L45 84 L48 90 L40 87 Z", pigment.taupe);
    context.strokeStyle = pigment.sand;
    context.lineWidth = 1.6;
    context.stroke(new Path2D("M43 22 Q48 14 55 17 M48 22 Q56 14 61 19 M58 21 Q64 17 68 23"));
}

function drawCup(context) {
    const bronze = gradient(context, 25, 0, 76, 0, [
        [0, pigment.walnut], [0.24, pigment.brass], [0.41, pigment.sand], [0.69, pigment.cognac], [1, pigment.walnut]
    ]);
    drawPlinth(context);
    context.lineWidth = 5;
    context.strokeStyle = pigment.cognac;
    const handles = new Path2D("M27 33 Q6 27 9 44 Q12 60 33 65 M74 33 Q95 27 92 44 Q89 60 69 65");
    context.stroke(handles);
    context.lineWidth = 2;
    context.strokeStyle = pigment.brass;
    context.stroke(handles);
    shape(context, "M23 27 Q23 56 40 67 Q46 70 46 78 L46 90 Q43 95 33 97 L33 102 L69 102 L69 97 Q58 95 55 90 L55 78 Q55 71 62 67 Q77 55 78 27 Z", bronze);
    ellipse(context, 50.5, 27, 27.5, 6, pigment.brass);
    ellipse(context, 50.5, 27.5, 23, 3.5, pigment.ink);
    shape(context, "M24 33 Q50 40 77 33 L76 38 Q49 45 25 38 Z", pigment.brass);
    context.strokeStyle = pigment.walnut;
    context.stroke(new Path2D("M31 44 Q39 59 48 59 Q42 49 34 47 M70 44 Q62 59 53 59 Q59 49 67 47"));
    context.fillStyle = pigment.brass;
    context.fillRect(39, 97, 23, 2);
}

function drawVase(context) {
    const ceramic = gradient(context, 21, 0, 82, 0, [
        [0, pigment.ink], [0.25, pigment.leaf], [0.41, pigment.sand], [0.64, pigment.leaf], [1, pigment.walnut]
    ]);
    drawPlinth(context);
    shape(context, "M33 21 Q34 29 41 32 L41 42 Q41 49 28 56 Q17 63 19 77 Q21 94 32 98 L32 103 L68 103 L68 98 Q80 94 82 77 Q84 63 73 56 Q60 49 60 42 L60 32 Q67 27 68 21 Z", ceramic);
    ellipse(context, 50.5, 21, 18, 4.5, pigment.sand);
    ellipse(context, 50.5, 21.3, 14, 2.5, pigment.night);
    shape(context, "M39 35 Q50 38 62 35 L62 39 Q51 42 39 39 Z M21 68 Q51 73 80 68 L81 70 Q52 76 20 70 Z M22 87 Q50 91 79 87 L78 90 Q50 95 24 90 Z", pigment.walnut);
    context.strokeStyle = pigment.walnut;
    context.lineWidth = 1.35;
    for (const x of [30, 40, 50, 60, 70]) {
        const petal = new Path2D();
        petal.moveTo(x, 76);
        petal.quadraticCurveTo(x + 7, 81, x, 86);
        petal.quadraticCurveTo(x - 7, 81, x, 76);
        context.stroke(petal);
        ellipse(context, x, 81, 1.2, 1.2, pigment.brass);
    }
}

function drawLamp(context) {
    const lit = ornamentState.lamp;
    const { drop, sway } = getLampPull();
    if (lit) {
        const glow = context.createRadialGradient(51, 53, 2, 51, 54, 45);
        glow.addColorStop(0, "color-mix(in srgb, " + pigment.brass + " 64%, transparent)");
        glow.addColorStop(1, "transparent");
        context.fillStyle = glow;
        context.fillRect(4, 9, 94, 103);
    }
    const brass = gradient(context, 23, 0, 77, 0, [
        [0, pigment.walnut], [0.35, pigment.cognac], [0.49, pigment.brass], [0.66, pigment.taupe], [1, pigment.ink]
    ]);
    ellipse(context, 50, 111, 32, 9, pigment.ink);
    shape(context, "M22 110 Q26 100 44 99 L46 91 L55 91 L57 99 Q74 102 78 110 L78 116 Q51 122 22 116 Z", brass);
    ellipse(context, 50, 108, 27, 4, brass);
    context.lineWidth = 6;
    context.strokeStyle = pigment.cognac;
    const arm = new Path2D("M50 101 L50 54 Q50 27 68 27 Q76 27 79 42");
    context.stroke(arm);
    context.lineWidth = 2.2;
    context.strokeStyle = pigment.brass;
    context.stroke(arm);
    ellipse(context, 51, 52, 33, 6, lit ? pigment.brass : pigment.cognac);
    const glass = gradient(context, 24, 23, 68, 61, [
        [0, pigment.walnut], [0.23, pigment.leaf], [0.43, pigment.taupe], [0.62, pigment.leaf], [1, pigment.night]
    ]);
    shape(context, "M16 50 L23 33 Q26 28 34 27 L70 27 Q77 28 81 34 L87 50 Q54 55 16 50 Z", glass);
    shape(context, "M17 49 Q54 53 86 49 L86 53 Q51 59 17 53 Z", lit ? pigment.cream : pigment.brass);
    const chainTop = 55;
    const chainEnd = 82 + drop;
    context.strokeStyle = lit ? pigment.brass : pigment.taupe;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(74, chainTop);
    context.quadraticCurveTo(74, (chainTop + chainEnd) / 2, 74 + sway, chainEnd);
    context.stroke();
    for (let link = chainTop + 4; link < chainEnd; link += 5) {
        const progress = (link - chainTop) / (chainEnd - chainTop);
        ellipse(context, 74 + sway * progress ** 2, link, 1.8, 1.6, lit ? pigment.sand : pigment.cognac);
    }
    ellipse(context, 74 + sway, chainEnd, 3.5, 4, lit ? pigment.cream : pigment.brass);
}

function globeLandMask() {
    const map = document.createElement("canvas");
    map.width = 180;
    map.height = 90;
    const context = map.getContext("2d", { willReadFrequently: true });
    shape(context, "M8 16 L20 13 L23 7 L36 7 L41 12 L55 10 L62 14 L59 20 L51 24 L46 24 L42 32 L47 38 L43 39 L37 33 L32 28 L22 25 L18 20 Z M47 39 L54 38 L63 42 L71 48 L66 56 L63 63 L59 67 L57 73 L53 68 L52 59 L47 52 L45 45 Z M59 10 L70 5 L80 6 L81 11 L75 21 L70 22 L68 18 L62 17 Z M83 26 L88 22 L94 20 L94 14 L101 10 L112 13 L119 9 L137 9 L151 11 L174 12 L172 18 L155 22 L153 31 L147 35 L142 31 L137 40 L130 39 L123 42 L118 32 L112 31 L107 37 L103 33 L97 30 L92 31 L91 27 Z M82 31 L90 28 L99 31 L103 36 L109 39 L103 45 L102 52 L95 62 L89 56 L87 46 L79 41 Z M109 52 L112 54 L109 60 L106 60 Z M144 51 L151 48 L158 50 L162 47 L168 53 L169 59 L164 64 L158 61 L148 62 L144 57 Z", "#fff");
    return context.getImageData(0, 0, map.width, map.height).data;
}

let continents;

function projectGlobe(context, rotation) {
    continents ??= globeLandMask();
    for (let y = -34; y <= 34; y += 1.65) {
        for (let x = -34; x <= 34; x += 1.65) {
            const horizontal = x / 35;
            const vertical = -y / 35;
            const radial = horizontal ** 2 + vertical ** 2;
            if (radial > 1) continue;
            const depth = Math.sqrt(1 - radial);
            const latitude = Math.asin(Math.min(1, Math.max(-1, vertical * 0.94 + depth * 0.342)));
            const longitude = Math.atan2(horizontal, depth * 0.94 - vertical * 0.342) + rotation;
            const mapX = Math.floor(((longitude / Math.PI * 90 + 270) % 180 + 180) % 180);
            const mapY = Math.min(89, Math.max(0, Math.floor(45 - latitude / Math.PI * 90)));
            const land = continents[(mapY * 180 + mapX) * 4 + 3] > 127;
            const grid = Math.abs(Math.sin(latitude * 6)) < 0.09 || Math.abs(Math.sin(longitude * 6)) < 0.09;
            if (!land && !grid) continue;
            context.globalAlpha = land ? 0.36 + depth * 0.62 : 0.31;
            context.fillStyle = land ? (x - y < -16 ? pigment.sand : pigment.leaf) : pigment.sand;
            context.fillRect(50 + x, 49 + y, 1.8, 1.8);
        }
    }
}

function drawGlobe(context) {
    const stand = gradient(context, 26, 0, 77, 0, [
        [0, pigment.ink], [0.28, pigment.taupe], [0.43, pigment.brass], [0.73, pigment.cognac], [1, pigment.walnut]
    ]);
    shape(context, "M26 114 L28 109 Q33 105 45 102 L46 87 L56 87 L57 102 Q70 105 75 110 L75 115 Q50 122 26 114 Z", stand);
    ellipse(context, 50, 109, 24, 4, stand);
    context.strokeStyle = pigment.cognac;
    context.lineWidth = 5;
    const meridian = new Path2D("M67 9 C98 21 98 68 73 86 Q46 105 25 86");
    context.stroke(meridian);
    context.strokeStyle = pigment.brass;
    context.lineWidth = 2;
    context.stroke(meridian);

    const sphere = new Path2D();
    sphere.arc(50, 49, 35, 0, 2 * Math.PI);
    const ocean = context.createRadialGradient(36, 34, 3, 54, 51, 37);
    ocean.addColorStop(0, pigment.zinc);
    ocean.addColorStop(0.61, pigment.zinc);
    ocean.addColorStop(1, pigment.ink);
    context.fillStyle = ocean;
    context.fill(sphere);
    context.save();
    context.clip(sphere);
    projectGlobe(context, getGlobeMotion().angle);
    context.restore();
    ellipse(context, 66, 12, 4, 3, pigment.brass);
    ellipse(context, 32, 84, 4, 3, pigment.cognac);
}

function drawMusicBox(context) {
    const { lid, phase } = getMusicBoxMotion();
    const wood = gradient(context, 10, 0, 91, 0, [
        [0, pigment.walnut], [0.34, pigment.cognac], [0.6, pigment.clay], [1, pigment.walnut]
    ]);
    context.save();
    context.translate(0, 64);
    context.scale(1, 0.48 + lid * 0.52);
    context.translate(0, -64);
    shape(context, "M15 17 Q18 12 26 12 L71 14 Q80 15 83 21 L94 62 L87 68 L28 63 Z", wood);
    shape(context, "M18 18 L74 20 L87 63 L30 59 Z", pigment.brass);
    shape(context, "M22 22 L71 24 L82 59 L33 55 Z", pigment.ink);
    shape(context, "M25 25 L69 27 L78 55 L35 51 Z", pigment.walnut);
    context.restore();

    polygon(context, pigment.brass, [[7, 77], [28, 62], [88, 63], [95, 71], [76, 83]]);
    polygon(context, pigment.ink, [[16, 76], [31, 65], [86, 66], [88, 71], [73, 79]]);
    context.fillStyle = gradient(context, 0, 60, 0, 75, [
        [0, pigment.taupe], [0.42, pigment.brass], [0.72, pigment.cognac], [1, pigment.walnut]
    ]);
    context.fillRect(31, 60, 34, 15);
    ellipse(context, 31, 67.5, 3.5, 7.5, pigment.taupe);
    ellipse(context, 65, 67.5, 5, 7.5, pigment.cognac);
    ellipse(context, 65, 67.5, 3, 5.5, pigment.brass);
    context.fillStyle = lid > 0.3 ? pigment.cream : pigment.sand;
    for (let pin = 0; pin < 8; pin++) {
        for (const row of [0, 1]) {
            const turn = phase + pin * 0.79 + row * Math.PI;
            if (Math.cos(turn) < 0) continue;
            const pinY = 67.5 + Math.sin(turn) * 5.2;
            context.fillRect(34 + pin * 3.7, pinY, 2.1, 2.2);
        }
    }
    ellipse(context, 65 + Math.cos(phase) * 2.8, 67.5 + Math.sin(phase) * 5, 1.6, 1.6, pigment.cream);
    for (let tooth = 0; tooth < 5; tooth++) {
        const vibration = lid * Math.sin(phase * 9 + tooth * 1.1) * 0.9;
        context.fillRect(72 + tooth * 2.3, 67 + vibration, 1.2, 7 - vibration);
    }

    polygon(context, wood, [[7, 78], [76, 83], [76, 111], [7, 107]]);
    polygon(context, pigment.walnut, [[76, 83], [95, 71], [95, 101], [76, 111]]);
    polygon(context, pigment.ink, [[12, 84], [71, 88], [71, 106], [12, 102]]);
    context.strokeStyle = pigment.brass;
    context.lineWidth = 1.5;
    context.stroke(new Path2D("M11 83 L72 88 L72 107 L11 103 Z M80 86 L91 79 L91 99 L80 105 Z"));
    context.stroke(new Path2D("M38 94 C34 85 23 90 23 94 S31 99 32 94 M46 94 C50 87 61 91 61 97 S53 101 52 96"));
    ellipse(context, 42, 96, 7, 6, pigment.cognac);
    ellipse(context, 42, 96, 2.5, 3.4, pigment.brass);
    shape(context, "M12 107 L23 108 L21 117 L14 116 Z M62 110 L73 110 L71 119 L64 119 Z M88 104 L94 101 L93 110 L88 112 Z", pigment.cognac);
}

const objects = {
    bust: drawBust,
    cup: drawCup,
    globe: drawGlobe,
    lamp: drawLamp,
    "music-box": drawMusicBox,
    vase: drawVase
};

function drawOrnament(context, canvas, draw, x, y, scale) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    draw(context);
    context.restore();

    const control = canvas.parentElement.querySelector("[data-ornament-control]");
    if (control) {
        control.style.left = x + 6 * scale + "px";
        control.style.top = y + 9 * scale + "px";
        control.style.width = 88 * scale + "px";
        control.style.height = 111 * scale + "px";
        control.hidden = false;
    }
    if (draw === drawLamp && ornamentState.lamp) return { x: x + 51 * scale, y: y + 53 * scale, scale };
    if (draw === drawMusicBox) {
        const { lid } = getMusicBoxMotion();
        if (lid > 0) return { x: x + 51 * scale, y: y + 67 * scale, scale, mechanism: lid };
    }
}

function drawBay(context, width, height, canvas) {
    const artifact = objects[canvas.dataset.libraryBay];
    const left = canvas.parentElement.classList.contains("library-bay-left");
    const seed = Number(canvas.dataset.variation);
    const bayTop = canvas.getBoundingClientRect().top;
    const books = Array.from(canvas.closest(".library-shelf").querySelectorAll(".publication-book"),
        book => book.getBoundingClientRect());
    context.fillStyle = gradient(context, left ? 0 : width, 0, left ? width : 0, 0, [
        [0, pigment.ink], [0.8, pigment.ink], [1, pigment.night]
    ]);
    context.fillRect(0, 0, width, height);

    let top = 0;
    let light;
    books.forEach((book, index) => {
        const last = index === books.length - 1;
        const bottom = last ? height : Math.min(height, Math.round(book.bottom - bayTop + 1));
        const spacing = bottom - top;
        if (spacing < 24) return;
        context.save();
        context.beginPath();
        context.rect(0, top, width, spacing);
        context.clip();
        context.fillStyle = gradient(context, 0, top, 0, bottom, [
            [0, pigment.night], [0.4, "transparent"], [0.82, "transparent"], [1, pigment.night]
        ]);
        context.fillRect(0, top, width, bottom - top);
        context.fillStyle = pigment.walnut;
        context.fillRect(0, bottom - 12, width, 12);
        const thickness = Math.min(book.height * 1.05, spacing - 5);
        const bindingIndex = index * 2 + seed;
        if (artifact && last) {
            const alcoveWidth = Math.min(width, Math.max(120, thickness * 1.14));
            const bookWidth = width - alcoveWidth;
            const scale = Math.min((alcoveWidth - 24) / 100, (spacing - 16) / 120, 1.78);
            const alcoveLeft = left ? bookWidth : 0;
            const center = alcoveLeft + alcoveWidth / 2;
            const x = center - 50 * scale;
            const y = bottom - 7 - 120 * scale;
            if (bookWidth > 22) {
                context.save();
                context.translate(left ? 0 : alcoveWidth, 0);
                drawSideBooks(context, bookWidth, bottom - 5, thickness, book.width, left, bindingIndex);
                context.restore();
            }
            ellipse(context, center, bottom - 4, alcoveWidth * 0.36, 7, pigment.night);
            light = drawOrnament(context, canvas, artifact, x, y, scale);
        } else {
            drawSideBooks(context, width, bottom - 5, thickness, book.width, left, bindingIndex);
        }
        context.restore();
        if (!last) drawShelf(context, width, bottom - 6);
        top = bottom;
    });
    return light;
}

function drawBoundVolume(context, length, thickness, leather, style, divider, head, lamplight) {
    const radius = Math.max(6, Math.min(20, thickness * 0.12));
    const binding = new Path2D();
    binding.moveTo(radius * 0.66, 2);
    binding.quadraticCurveTo(length * 0.48, -1, length - radius * 0.66, 2);
    binding.bezierCurveTo(length + radius * 0.26, radius, length + radius * 0.26,
        thickness - radius, length - radius * 0.66, thickness - 2);
    binding.quadraticCurveTo(length * 0.5, thickness + 1, radius * 0.66, thickness - 2);
    binding.bezierCurveTo(-radius * 0.26, thickness - radius, -radius * 0.26, radius, radius * 0.66, 2);
    binding.closePath();
    const grain = gradient(context, 0, 0, 0, thickness, [
        [0, pigment.night], [0.06, leather], [0.17, pigment.walnut],
        [0.26, style === "linen" ? pigment.walnut : pigment.cognac], [0.41, leather],
        [0.69, leather], [0.86, pigment.walnut], [0.98, pigment.night], [1, pigment.walnut]
    ]);
    context.fillStyle = grain;
    context.fill(binding);

    context.save();
    context.clip(binding);
    const end = Math.min(16, thickness * 0.09, head * 0.3);
    // Turn-ins and headcaps are the first places where handling abrades the cover.
    // Irregular short creases and scuffed cloth ends follow these bands along the spine.
    context.save();
    context.globalAlpha = 0.55;
    context.strokeStyle = style === "linen" ? pigment.taupe : pigment.cognac;
    context.lineWidth = 1.4;
    for (let x = 6, step = 0; x < length - 5; step++) {
        const grain = (step * 73 + Math.floor(length) * 7) % 29;
        const y = step % 2 ? thickness - 5 - grain * 0.07 : 5 + grain * 0.09;
        const turn = step % 2 ? -1 : 1;
        context.beginPath();
        context.moveTo(x, y);
        context.quadraticCurveTo(x + grain * 0.28 + 2, y + turn * 2.8, x + grain * 0.56 + 5, y);
        if (style !== "linen" && grain > 16) context.lineTo(x + grain * 0.79, y + turn * 3);
        context.stroke();
        x += 8 + grain;
    }
    context.restore();
    context.globalAlpha = 0.48;
    context.strokeStyle = pigment.brass;
    context.lineWidth = 1.8;
    context.stroke(binding);
    context.globalAlpha = 1;
    bindEnds(context, length, thickness, style, end);
    const die = style === "corded" ? 0 : style === "gilt" ? 1 : 2;
    const foil = style === "linen" ? pigment.sand : pigment.brass;
    const capWidth = head - end - 5;
    if (capWidth >= 12) {
        const mid = end + capWidth * 0.5;
        const stampWidth = Math.min(capWidth * 0.87, thickness * 0.34);
        blindPanel(context, end + 1, 8, capWidth - 2, thickness - 16, pigment.cognac);
        stamp(context, mid, thickness * 0.52, stampWidth, Math.min(stampWidth * 1.65, thickness * 0.53), die, foil);
        for (const y of [thickness * 0.2, thickness * 0.82]) {
            polygon(context, foil, [[mid - 3, y], [mid, y - 4], [mid + 3, y], [mid, y + 4]]);
        }
    }
    const labelEnd = divider || length - end - 3;
    if (style !== "linen") {
        blindPanel(context, head - 1, 4, labelEnd - head - 4, thickness - 8,
            style === "corded" ? pigment.cognac : pigment.taupe);
    }
    if (divider > 0) {
        const tailWidth = length - divider - end - 12;
        blindPanel(context, divider + 6, 8, tailWidth, thickness - 16, pigment.cognac);
        if (style === "gilt") {
            finishCorners(context, divider + 9, 10, tailWidth - 5, thickness - 21,
                Math.min(0.74, tailWidth / 150), pigment.brass);
        }
        raisedBand(context, divider, thickness, 4.5);
        context.fillStyle = foil;
        context.fillRect(divider - 3.8, thickness * 0.18, 1.5, thickness * 0.29);
    }
    if (lamplight > 0) {
        context.globalAlpha = lamplight;
        const reflection = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        reflection.addColorStop(0, pigment.brass);
        reflection.addColorStop(1, "transparent");
        context.translate(end, thickness * 0.25);
        context.scale(Math.min(length * 0.65, 360), thickness * 0.22);
        context.fillStyle = reflection;
        context.fillRect(-1, -1, 2, 2);
    }
    context.restore();
}

function drawSpine(context, width, height, book) {
    const leather = getComputedStyle(book).getPropertyValue("--book-leather").trim();
    const bounds = book.getBoundingClientRect();
    const divider = book.querySelector(".publication-book-meta").getBoundingClientRect().left - bounds.left;
    const lamp = book.closest(".library-shelf").querySelector('[data-ornament-control="lamp"]');
    let reflection = 0;
    if (lamp && ornamentState.lamp && lamp.offsetWidth) {
        const rect = lamp.getBoundingClientRect();
        const distance = Math.abs(bounds.top + height * 0.25 - rect.top - rect.height * 0.5);
        reflection = 0.75 * Math.exp(-distance / 135);
    }
    const head = book.querySelector(".publication-book-copy").getBoundingClientRect().left - bounds.left - 4;
    drawBoundVolume(context, width, height, leather, book.dataset.binding,
        window.matchMedia("(min-width: 521px)").matches ? divider : 0, head, reflection);
    book.dataset.bound = "";
}

function ornamentIllumination(light, x, y) {
    const horizontal = (x - light.x) / light.scale;
    const vertical = (y - light.y) / light.scale;
    if (light.mechanism) {
        return Math.max(0, 1 - Math.hypot(horizontal / 45, vertical / 24)) * light.mechanism * 0.82;
    }
    const rim = Math.max(0, 1 - Math.hypot(horizontal / 54, vertical / 27));
    const spill = Math.max(0, 1 - Math.hypot(horizontal / 74, (vertical - 31) / 49));
    return Math.max(rim ** 1.18, spill ** 1.13 * 0.96);
}

function drawGlyphs(canvas, source, width, height, surface, light) {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext("2d");
    context.scale(scale, scale);
    const textSurface = surface === "spine";
    const binding = textSurface && canvas.parentElement.dataset.binding;
    const ambient = surface ? 1 : Number(getComputedStyle(canvas).getPropertyValue("--library-decoration-opacity"));
    const revealed = document.body.classList.contains("art-revealed");
    const wash = revealed && textSurface ? 0.38 : textSurface ? 0.17 : 0.13;
    context.globalAlpha = wash * ambient;
    context.drawImage(source.canvas, 0, 0);
    context.globalAlpha = ambient;
    const pixels = source.getImageData(0, 0, width, height).data;
    const glyphs = " .,:;+oxO8%@";
    const cellWidth = textSurface ? 2.45 : 3.65;
    const cellHeight = textSurface ? 3.8 : 5.55;
    context.font = (textSurface ? "4.6px" : "6.35px") + " Cascadia Mono, Consolas, monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";

    for (let row = 0, y = cellHeight / 2; y < height; row++, y += cellHeight) {
        for (let col = 0, x = cellWidth / 2; x < width; col++, x += cellWidth) {
            const px = Math.floor(x);
            const py = Math.floor(y);
            const offset = (py * width + px) * 4;
            if (pixels[offset + 3] < 128) continue;
            const red = pixels[offset];
            const green = pixels[offset + 1];
            const blue = pixels[offset + 2];
            const illumination = light ? ornamentIllumination(light, x, y) : 0;
            const luminance = (red * 0.21 + green * 0.72 + blue * 0.07) / 255 + illumination * 0.23;
            const seed = Math.imul(row + 5, 374761393) ^ Math.imul(col + 3, 668265263);
            const noise = ((seed ^ (seed >>> 13)) & 255) / 256;
            const level = Math.min(glyphs.length - 1, Math.floor(Math.max(0, luminance - 0.08) * 15 + noise));
            if (level === 0) continue;
            const across = px > 1 ? green - pixels[offset - 7] : 0;
            const down = py > 1 ? green - pixels[offset - width * 8 + 1] : 0;
            let glyph = glyphs[level];
            const ax = Math.abs(across);
            const ay = Math.abs(down);
            const foil = luminance > 0.57 && red > blue + 14;
            if (foil) {
                // Fine finishing tools leave bright edges and a softer, pitted impression.
                glyph = Math.max(ax, ay) > 34 ? (ax > ay * 1.8 ? "|" : ay > ax * 1.8 ? "-" :
                    across * down > 0 ? "/" : "\\") : noise < 0.2 ? ":" : noise > 0.76 ? "+" : "o";
            } else if (Math.max(ax, ay) > 22) {
                if (ax > ay * 2.2) glyph = "|";
                else if (ay > ax * 2.2) glyph = "-";
                else glyph = across * down > 0 ? "/" : "\\";
            } else if (textSurface) {
                const outer = y < height * 0.13 || y > height * 0.84 || x < 20 || x > width - 20;
                if (binding === "linen") {
                    if ((col + 2 * row) % (outer ? 3 : 7) !== 0) continue;
                    glyph = row % 2 ? "/" : ":";
                } else {
                    if (noise < (outer ? 0.32 : 0.71)) continue;
                    glyph = noise > 0.93 ? "'" : noise > 0.84 ? "," : ".";
                }
            }
            const gain = textSurface ? 1.05 : 1.42;
            if (illumination > 0) {
                const warmth = illumination * 0.85;
                context.globalAlpha = ambient + (1 - ambient) * illumination;
                const glow = [red, green, blue].map((channel, index) =>
                    Math.min(255, (channel * gain + 8) * (1 - warmth) + brassChannels[index] * warmth));
                context.fillStyle = "rgb(" + glow.join(",") + ")";
            } else {
                context.globalAlpha = ambient;
                context.fillStyle = "rgb(" + Math.min(255, red * gain + 8) + "," +
                    Math.min(255, green * gain + 8) + "," + Math.min(255, blue * gain + 8) + ")";
            }
            context.fillText(glyph, x, y);
        }
    }
}

function renderCanvas(canvas) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 6 || height < 8) return;
    const { librarySurface: surface, libraryOrnament: ornament } = canvas.dataset;
    if (surface && surface !== "spine") {
        drawWoodwork(canvas, width, height, surface, pigment);
        return;
    }
    const art = document.createElement("canvas");
    art.width = width;
    art.height = height;
    const source = art.getContext("2d", { willReadFrequently: true });
    let light;
    if (surface === "spine") {
        drawSpine(source, width, height, canvas.parentElement);
    } else if (ornament) {
        const scale = Math.min((width - 10) / 100, (height - 6) / 120);
        light = drawOrnament(source, canvas, objects[ornament], (width - 100 * scale) / 2, height - 4 - 120 * scale, scale);
    } else {
        light = drawBay(source, width, height, canvas);
    }
    drawGlyphs(canvas, source, width, height, surface, light);
}

const nearby = new Set();
const pending = new Set();
const paintedSizes = new WeakMap();
let shelfFrame;

function paintShelfCanvas(canvas) {
    const size = [canvas.clientWidth, canvas.clientHeight, devicePixelRatio].join("/");
    if (paintedSizes.get(canvas) === size) return;
    renderCanvas(canvas);
    paintedSizes.set(canvas, size);
}

function paintShelves() {
    shelfFrame = undefined;
    const deadline = performance.now() + 10;
    for (const canvas of pending) {
        pending.delete(canvas);
        paintShelfCanvas(canvas);
        if (performance.now() >= deadline) break;
    }
    if (pending.size) shelfFrame = requestAnimationFrame(paintShelves);
}

function queueCanvas(canvas) {
    if (!nearby.has(canvas)) return;
    pending.add(canvas);
    if (shelfFrame === undefined) shelfFrame = requestAnimationFrame(paintShelves);
}

const sizes = new ResizeObserver(entries => entries.forEach(({target}) => queueCanvas(target)));
const shelfVisibility = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
        if (isIntersecting) {
            nearby.add(target);
            sizes.observe(target);
            queueCanvas(target);
        } else {
            nearby.delete(target);
            pending.delete(target);
            sizes.unobserve(target);
        }
    }
}, { rootMargin: "160px 0px" });
const visibleOrnaments = new Map();
let ornamentFrame;
let lastOrnamentDraw = 0;
const previousMotion = new Set();

function animateOrnaments(now) {
    ornamentFrame = undefined;
    const moving = { globe: getGlobeMotion(now).moving, lamp: getLampPull(now).moving, "music-box": getMusicBoxMotion(now).moving };
    let active = false;
    for (const [canvas, kind] of visibleOrnaments) {
        if (moving[kind]) {
            active = true;
            previousMotion.add(canvas);
            if (kind === "globe" || now - lastOrnamentDraw >= 35) renderCanvas(canvas);
        } else if (previousMotion.delete(canvas)) {
            renderCanvas(canvas);
        }
    }
    if (now - lastOrnamentDraw >= 35) lastOrnamentDraw = now;
    if (active) requestOrnamentFrame();
}

function requestOrnamentFrame() {
    if (!ornamentFrame && visibleOrnaments.size) ornamentFrame = requestAnimationFrame(animateOrnaments);
}

const ornamentVisibility = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
            visibleOrnaments.set(target, target.dataset.libraryOrnament || target.dataset.libraryBay);
            paintedSizes.delete(target);
            queueCanvas(target);
        } else {
            visibleOrnaments.delete(target);
            previousMotion.delete(target);
        }
    }
    requestOrnamentFrame();
});

surfaces.forEach(canvas => {
    shelfVisibility.observe(canvas);
    const control = canvas.parentElement.querySelector("[data-ornament-control]");
    const animated = Boolean(control);
    if (animated) ornamentVisibility.observe(canvas);

    let frame;
    registerOrnament(control, () => {
        if (control?.dataset.ornamentControl === "lamp") {
            const shelf = control.closest(".library-shelf");
            shelf?.querySelectorAll('[data-library-surface="spine"]').forEach(spine => {
                paintedSizes.delete(spine);
                queueCanvas(spine);
            });
        }
        paintedSizes.delete(canvas);
        if (!nearby.has(canvas)) return;
        if (animated) requestOrnamentFrame();
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = undefined;
            renderCanvas(canvas);
        });
    });
});

bindArtEye(open => {
    setOrnamentDisplay(open);
    for (const canvas of surfaces) {
        // The frame's woodwork changes opacity in CSS. Books and exhibits have
        // different ink and lighting in each mode and need a new drawing.
        if (!canvas.dataset.librarySurface || canvas.dataset.librarySurface === "spine") paintedSizes.delete(canvas);
        const rect = canvas.getBoundingClientRect();
        if (rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight) {
            pending.delete(canvas);
            paintShelfCanvas(canvas);
        } else {
            queueCanvas(canvas);
        }
    }
});

