import { clamp, drawFields, drawGrid, mark, readGatehouse, textCanvas } from "./writing-gatehouse.js";
import { createCloudSky } from "./writing-clouds.js";
import { placeKnight } from "./writing-knight.js";

const stage = document.querySelector(".writing-stage");
const face = stage.querySelector(".writing-stone");
const gallery = stage.querySelector(".writing-gallery");
const distance = stage.querySelector(".writing-distance");
const nav = document.querySelector(".writing-landscape > .navbar");
const stone = await readGatehouse(stage.dataset.gatehouseSrc);
const seam = .294;
const centermarks = [.193, .214, .174, .203, .182, .220];
const bays = new Map();
let layout;
let resizeFrame;
let sky;
let skyTimer;
let skySeconds = 0;
let lastSkyFrame;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function paintSky() {
    clearTimeout(skyTimer);
    if (!sky || document.hidden) {
        lastSkyFrame = undefined;
        return;
    }
    const now = performance.now();
    if (lastSkyFrame !== undefined) skySeconds += (now - lastSkyFrame) / 1000;
    lastSkyFrame = reducedMotion.matches ? undefined : now;
    sky.paint(skySeconds);
    if (!reducedMotion.matches) skyTimer = setTimeout(paintSky, 100);
}

function measure() {
    const width = stage.clientWidth, height = stage.clientHeight;
    const navHeight = nav.offsetHeight;
    const view = Math.max(160, document.documentElement.clientHeight - navHeight);
    const column = face.offsetLeft;
    const gutter = Math.min(76, width * .046, column * .16);
    const join = column - gutter;
    const formerStart = clamp(.145 - column / view * .27, 0, .074);
    const start = Math.min(.074, formerStart + gutter * (seam - formerStart) / column);
    const project = u => u < seam ? (u - start) * join / (seam - start)
        : join + (u - seam) * (width - join) / (1 - seam);
    const apertureX = Math.floor(project(.142));
    return { width, height, view, navHeight, column, gutter, join, start, project,
        right: column + face.offsetWidth, anchor: stage.getBoundingClientRect().top + scrollY,
        feather: clamp(column * .07, 6, 32), step: clamp(column / 174, 1.4, 3.35),
        apertureX, apertureWidth: Math.ceil(project(.245)) - apertureX };
}

function gateSample(u, v) {
    const { wall, opening } = stone;
    const sx = clamp(Math.floor(u * wall.width), 5, wall.width - 6);
    const sy = clamp(Math.floor(v * wall.height), 5, wall.height - 6);
    const i = sy * wall.width + sx;
    return opening[i] ? 0 : i + 1;
}

function renderBay(bay) {
    const m = layout;
    const { wall } = stone;
    const knight = placeKnight(m.project(bay.center), bay.height * .199,
        m.project(.160), m.project(.232), clamp(m.view * .080, 40, 68));
    const arch = textCanvas("writing-reveal", m.apertureWidth, bay.height);
    arch.canvas.style.left = m.apertureX + "px";
    const sourceScale = (seam - m.start) * wall.width / m.join;
    const sourceX = m.start * wall.width + m.apertureX * sourceScale - stone.maskLeft;
    arch.drawImage(stone.mask, sourceX, 0, m.apertureWidth * sourceScale, stone.mask.height,
        0, 0, m.apertureWidth, bay.height);
    arch.translate(-m.apertureX, 0);
    knight.occlude(arch);

    const ctx = textCanvas("writing-masonry", m.width, bay.height);
    function engrave(u0, u1, step, isWall) {
        const x0 = m.project(u0), x1 = m.project(u1);
        const du = (u1 - u0) / (x1 - x0);
        const dx = Math.max(1, Math.round(step * du * wall.width * .7));
        const rise = Math.max(1, Math.round(step * wall.height / bay.height));
        drawGrid(ctx, x0, x1, bay.height, step, (x, y, dither) => {
            const u = u0 + (x - x0) * du, v = y / bay.height;
            let sample;
            if (isWall) {
                // Courses meet at the same weathered edge on successive tiers.
                const sy = clamp(Math.floor((bay.index % 2 ? 1 - v : v) * wall.height), rise, wall.height - rise - 1);
                const sx = clamp(Math.floor(u * wall.width), dx, wall.width - dx - 1);
                sample = sy * wall.width + sx + 1;
            } else {
                sample = gateSample(u, v);
                if (!sample) return;
            }
            const plate = wall, i = sample - 1;
            const inset = Math.min(x - m.column, m.right - x, bay.top + y, m.height - bay.top - y);
            const t = clamp(inset / m.feather, 0, 1);
            ctx.globalAlpha = 1 - .84 * t * t * (3 - 2 * t);
            const reading = clamp((x - m.join) / Math.max(m.gutter, 1), 0, 1);
            const gain = isWall ? 1.91 - reading * .56 : 2.02 - plate.luminance[i] / 255 * 1.12;
            const row = Math.floor(i / plate.width);
            const dy = Math.min(rise, row, plate.height - 1 - row) * plate.width;
            mark(ctx, plate, i, dx, dy, x, y, dither, gain, isWall, false);
        });
    }
    engrave(m.start, seam, m.step, false);
    engrave(seam, 1, clamp(m.width / 397, 2.5, 4.4), true);
    knight.draw(ctx, (x, y) => !gateSample(m.start + x * (seam - m.start) / m.join, y / bay.height));
    bay.element.replaceChildren(arch.canvas, ctx.canvas);
}

const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
        const bay = bays.get(entry.target);
        if (bay && entry.isIntersecting) {
            renderBay(bay);
            visibility.unobserve(entry.target);
        }
    }
}, { rootMargin: "180px 0px" });

function rebuild() {
    const next = measure();
    if (layout && ["width", "height", "view", "column", "anchor", "right"].every(key => layout[key] === next[key])
        && layout.ratio === devicePixelRatio) return;
    layout = next;
    layout.ratio = devicePixelRatio;
    visibility.disconnect();
    bays.clear();
    distance.style.left = next.apertureX + "px";
    distance.style.top = next.navHeight + "px";
    distance.style.width = next.apertureWidth + "px";
    distance.style.height = next.view + "px";
    sky = createCloudSky(next.apertureWidth, next.view, next.step);
    distance.replaceChildren(sky.canvas, ...drawFields(stone, next.apertureWidth, next.view, next.step, sky.addCell));
    paintSky();
    const nodes = [];
    const rhythm = [.61, .68, .58, .65];
    for (let index = 0, top = 0; top < next.height; index++) {
        const height = Math.round(Math.max(280, next.view * (index ? rhythm[(index - 1) % rhythm.length] : .89)));
        const element = document.createElement("div");
        element.className = "writing-bay";
        element.style.top = top + "px";
        element.style.height = height + "px";
        const bay = { element, index, top, height, center: centermarks[index % centermarks.length] };
        bays.set(element, bay);
        nodes.push(element);
        top += height;
    }
    gallery.replaceChildren(...nodes);
    const offset = scrollY + next.navHeight - next.anchor;
    const current = nodes.find(element => bays.get(element).top + bays.get(element).height > offset) || nodes[nodes.length - 1];
    renderBay(bays.get(current));
    for (const element of nodes) if (element !== current) visibility.observe(element);
}

function scheduleLayout() {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(rebuild);
}

const observer = new ResizeObserver(scheduleLayout);
observer.observe(stage);
observer.observe(nav);
window.addEventListener("resize", scheduleLayout);
reducedMotion.addEventListener("change", paintSky);
document.addEventListener("visibilitychange", paintSky);
scheduleLayout();
