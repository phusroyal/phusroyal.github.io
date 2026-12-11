const bayer = [
     0,48,12,60, 3,51,15,63, 32,16,44,28,35,19,47,31,
     8,56, 4,52,11,59, 7,55, 40,24,36,20,43,27,39,23,
     2,50,14,62, 1,49,13,61, 34,18,46,30,33,17,45,29,
    10,58, 6,54, 9,57, 5,53, 42,26,38,22,41,25,37,21
];
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const font = 'Consolas, "Liberation Mono", monospace';
const shades = ".,:;i!+xoaO0%#@";
const palette = new Map();

function ink(r, g, b) {
    const quantize = channel => clamp(Math.round(channel / 4), 0, 63);
    const red = quantize(r), green = quantize(g), blue = quantize(b);
    const key = red * 4096 + green * 64 + blue;
    if (!palette.has(key)) palette.set(key, "rgb(" + red * 4 + "," + green * 4 + "," + blue * 4 + ")");
    return palette.get(key);
}

function sample(context, width, height) {
    const pixels = context.getImageData(0, 0, width, height).data;
    const luminance = new Uint8Array(width * height);
    for (let i = 0; i < luminance.length; i++) {
        luminance[i] = pixels[4 * i] * .22 + pixels[4 * i + 1] * .69 + pixels[4 * i + 2] * .09;
    }
    return { pixels, luminance, width, height };
}

export async function readGatehouse(url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const sampler = document.createElement("canvas");
    const w = sampler.width = image.naturalWidth;
    const h = sampler.height = image.naturalHeight;
    const ctx = sampler.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const original = sample(ctx, w, h);
    // Sample a clear stretch of parapet where the hand-drawn knight will stand.
    const knight = { left: .181, right: .205, top: .137, bottom: .195 };
    const kw = (knight.right - knight.left) * w, kh = (knight.bottom - knight.top) * h;
    ctx.drawImage(image, .209 * w, knight.top * h, kw, kh, knight.left * w, knight.top * h, kw, kh);
    for (const top of [.426, .505]) {
        ctx.drawImage(image, .112 * w, top * h, .04 * w, .05 * h, .072 * w, top * h, .04 * w, .05 * h);
    }
    const wall = sample(ctx, w, h);
    const opening = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
        const v = y / h;
        if (v > .21 && v < .28) continue;
        let first = w, last = -1;
        for (let x = Math.floor(w * .145); x < w * .241; x++) {
            const i = y * w + x;
            const r = wall.pixels[4 * i], g = wall.pixels[4 * i + 1], b = wall.pixels[4 * i + 2];
            const sky = g > 104 && b >= r * .88 && b >= g * .88;
            const grass = v > .72 && g > 39 && g > b * 1.14 && r > 32;
            if (sky || grass) {
                opening[i] = 1;
                first = Math.min(first, x);
                last = x;
            }
        }
        // Trees and shadowed grass within the lower opening belong to the
        // distant view. The two masonry reveals delimit it on each scanline.
        if (v > .42 && last >= first) opening.fill(1, y * w + first, y * w + last + 1);
    }
    // The lower edge of the plate contains a dark foreground bank. Across
    // storeys the jamb instead continues directly into the next sky opening.
    function limits(row) {
        const from = row * w, to = from + w;
        const left = opening.indexOf(1, from);
        const right = opening.lastIndexOf(1, to - 1);
        return [left - from, right - from];
    }
    const [upperLeft, upperRight] = limits(0);
    const from = Math.floor(h * .67);
    const [lowerLeft, lowerRight] = limits(from);
    for (let y = from; y < h; y++) {
        const t = (y - from) / (h - 1 - from);
        const bend = t * t * (3 - 2 * t);
        const left = Math.round(lowerLeft + (upperLeft - lowerLeft) * bend);
        const right = Math.round(lowerRight + (upperRight - lowerRight) * bend);
        opening.fill(0, y * w, (y + 1) * w);
        opening.fill(1, y * w + left, y * w + right + 1);
    }
    // The source has antialiased sky along the shadowed left pier. The
    // remapped jamb can expose those texels as bright marks on solid stone.
    // Keep the silhouette and give its lip material from just inside the pier.
    const pierStart = Math.floor(w * .14), pierEnd = Math.ceil(w * .17);
    const lip = Math.ceil(w * .009);
    for (let y = 0; y < h; y++) {
        const row = y * w;
        const first = opening.subarray(row + pierStart, row + pierEnd).indexOf(1);
        if (first < 0) continue;
        const start = row + pierStart + first - lip;
        const source = start - 2 * lip;
        wall.pixels.copyWithin(start * 4, source * 4, start * 4);
        wall.luminance.copyWithin(start, source, start);
    }
    // Reuse one silhouette for every arch. This mask contains only the
    // background ink and transparency, independent of the visible glyphs.
    const maskLeft = Math.floor(w * .12);
    const mask = document.createElement("canvas");
    mask.width = Math.ceil(w * .27) - maskLeft;
    mask.height = h;
    const maskContext = mask.getContext("2d");
    const matte = maskContext.createImageData(mask.width, h);
    for (let y = 0, offset = 0; y < h; y++) {
        for (let x = 0; x < mask.width; x++, offset += 4) {
            if (opening[y * w + maskLeft + x]) continue;
            matte.data[offset] = 16;
            matte.data[offset + 1] = 15;
            matte.data[offset + 2] = 14;
            matte.data[offset + 3] = 255;
        }
    }
    maskContext.putImageData(matte, 0, 0);
    return { original, wall, opening, mask, maskLeft };
}

export function textCanvas(className, width, height) {
    const canvas = document.createElement("canvas");
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.className = className;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    return ctx;
}

export function drawGrid(ctx, x0, x1, height, step, visitor) {
    const pitch = step * 1.4;
    ctx.font = "600 " + step * 1.72 + "px " + font;
    for (let row = 0; (row + .5) * pitch < height; row++) {
        for (let col = Math.ceil(x0 / step - .5); (col + .5) * step < x1; col++) {
            visitor((col + .5) * step, (row + .5) * pitch, (bayer[(row & 7) * 8 + (col & 7)] + .5) / 64);
        }
    }
}

export function mark(ctx, plate, i, dx, dy, x, y, dither, gain, wall, grass) {
    const luma = plate.luminance;
    const l = luma[i] / 255;
    const gx = luma[i + dx] - luma[i - dx];
    const gy = luma[i + dy] - luma[i - dy];
    const edge = Math.abs(gx) + Math.abs(gy);
    const relief = (2 * luma[i] - luma[i - dx] - luma[i - dy]) / 255;
    const tone = clamp(Math.pow(l, .73) + clamp(relief, -.12, .12) * .34, 0, 1);
    if (dither > (tone - .042) * 1.92 + Math.min(.13, edge / 450)) return;
    let glyph = shades[clamp(Math.floor(tone * (shades.length - 1) + dither), 0, shades.length - 1)];
    if (edge > (wall ? 16 : 24) && dither < .74) {
        if (Math.abs(gy) > Math.abs(gx) * 1.8) glyph = gy < 0 ? "_" : "-";
        else if (Math.abs(gx) > Math.abs(gy) * 1.8) glyph = "|";
        else glyph = gx * gy > 0 ? "/" : "\\";
    }
    const r = plate.pixels[i * 4], g = plate.pixels[i * 4 + 1], b = plate.pixels[i * 4 + 2];
    if (grass && g > b * 1.22 && dither < .7) glyph = edge < 14 ? "'" : gx * gy > 0 ? "/" : "\\";
    const fill = wall ? 14 : 9;
    ctx.fillStyle = ink(r * gain + fill, g * gain + fill, b * gain + fill);
    ctx.fillText(glyph, x, y);
}

export function drawFields({ original }, width, height, step, addSkyCell) {
    const terrain = new Uint8Array(Math.ceil(width / step));
    function drawField(top, shifted) {
        const ctx = textCanvas(shifted ? "writing-meadow" : "writing-terrain", width, height - top);
        ctx.canvas.style.top = top + "px";
        drawGrid(ctx, 0, width, height - top, step, (x, y, dither) => {
            const u = .165 + .063 * x / width + (shifted ? .003 : 0);
            const v = clamp((top + y) / height + (shifted ? .022 : 0), 0, 1);
            const sy = .42 + clamp((v - .24) / .76, 0, 1) * .575;
            const i = Math.floor(u * original.width) + Math.floor(sy * original.height) * original.width;
            const col = Math.floor(x / step);
            if (!shifted && !terrain[col]) {
                const green = original.pixels[i * 4 + 1], blue = original.pixels[i * 4 + 2];
                if (v < .58 || (v < .82 && blue > 134 && blue > green * .93)) {
                    addSkyCell(x, y, dither);
                    return;
                }
                terrain[col] = 1;
            }
            mark(ctx, original, i, 2, original.width * 2, x, y, dither,
                2.02 - original.luminance[i] / 255 * 1.12, false, sy > .73);
        });
        return ctx.canvas;
    }
    return [drawField(0, false), drawField(Math.floor(height * .82), true)];
}
