import { createStreetRenderer } from "./street-renderer.js";
import { bindArtEye } from "./art-eye.js";

bindArtEye();

(() => {
    const scene = document.querySelector("[data-street]");
    let canvas = scene.querySelector("canvas");
    let gpu;
    try {
        gpu = createStreetRenderer(canvas);
    } catch (error) {
        console.warn("The street is using its canvas renderer.", error);
        const replacement = canvas.cloneNode();
        canvas.replaceWith(replacement);
        canvas = replacement;
    }
    const context = gpu ? null : canvas.getContext("2d");
    if (!gpu && !context) return;

    const backdrop = document.createElement("canvas");
    const backdropContext = backdrop.getContext("2d");
    const finale = document.querySelector("[data-junction]");
    const streetFooter = document.querySelector(".street-footer-on-road");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const origin = Number(scene.dataset.origin);
    const roadEdge = 14.55;
    const sidewalkDepth = 3.2;
    const sidewalkTop = 0.188;
    const houseLine = roadEdge + sidewalkDepth;
    const streetEnd = 420;
    const chunkLength = 14;
    const incline = 0.82;
    const sideRoad = {halfWidth: 3.12, cornerRadius: 2.36, sidewalkWidth: 1.53};

    // Triangles are rasterized onto the character grid, with depth per character.
    // Each material supplies its own glyphs so roof tiles, pavement and foliage read differently.
    const materials = [];
    function material(token, glyphs, strength) {
        return materials.push({token, glyphs, strength});
    }

    const ground = material("taupe", ".,:.", 0.44);
    const road = material("taupe", ".,.:", 0.49);
    const paving = material("sand", ".,+:", 0.71);
    const curb = material("sand", "=-_-", 0.92);
    const stripe = material("brass", "++=#", 0.9);
    const plaster = material("sand", ".:o+", 0.9);
    const ochre = material("brass", ":;x+", 0.78);
    const clay = material("clay", "+:x=", 0.99);
    const concrete = material("taupe", ".:i+", 0.76);
    const roof = material("cognac", "/=~^", 0.96);
    const tile = material("clay", "==~-", 0.87);
    const metal = material("sand", "/:/:", 0.66);
    const recess = material("night", ".:.", 0.3);
    const rail = material("cream", "-|+|", 0.85);
    const glass = material("taupe", "|:o:", 0.73);
    const light = material("brass", "+#@+", 1);
    const lampLens = material("brass", "*+@o", 1);
    const cream = material("cream", "o++*", 0.94);
    const leaf = material("leaf", "%*+v", 1);
    const wood = material("cognac", "|:i;", 0.82);
    const shutter = material("leaf", "-_:-", 0.74);
    const shadow = material("taupe", ".,..", 0.3);
    const wicker = material("brass", "x:;x", 0.78);
    const canvasCloth = material("cream", ".:+x", 0.81);
    const cable = material("sand", "|/|:", 0.64);
    const alleyPaving = material("taupe", ":.:;", 0.55);
    const zincBlue = material("zinc", "/=-:", 0.9);
    const greenRoof = material("leaf", "=~-:", 0.82);
    const bronze = material("brass", "+o#:", 0.91);

    const city = [];
    const blocks = new Map();
    const pendingLots = new Set();
    const people = [];
    const lamps = [];
    const shopLights = [];
    const foodStalls = [];
    const cars = [];
    const routeMesh = [];
    const sidewalkObstacles = [[], []];
    let columns, rows, cellWidth, cellHeight, ratio, projection, width, height, scale;
    let staticDepth, staticInk, depth, ink, colors;
    let frameId = 0;
    let previousFrame = 0;
    let elapsed = 0;
    let position = origin;
    let minimumZ, maximumZ;
    let outerRows = 0;
    let junctionZ;
    let markings = [];

    function scatter(x, y) {
        const n = Math.imul(x + 5023, 374761393) + Math.imul(y + 17, 668265263);
        return ((n ^ (n >>> 13)) >>> 0) % 997 / 997;
    }

    function face(mesh, paint, shade, ...vertices) {
        const range = vertices.map(vertex => vertex[2]);
        mesh.push({paint, shade, vertices, nearZ: Math.min(...range), farZ: Math.max(...range)});
    }

    function slab(mesh, x, z, width, length, y, paint, shade = 0.85) {
        face(mesh, paint, shade, [x, y, z], [x + width, y, z],
            [x + width, y, z + length], [x, y, z + length]);
    }

    function box(mesh, x, y, z, width, height, length, wall, top = wall, shade = 1) {
        const a = [x, y + height, z];
        const b = [x + width, y + height, z];
        const c = [x + width, y + height, z + length];
        const d = [x, y + height, z + length];
        face(mesh, top, shade, a, b, c, d);
        face(mesh, wall, shade * 0.85, [x, y, z], [x + width, y, z], b, a);
        face(mesh, wall, shade * 0.68, [x + width, y, z], [x + width, y, z + length], c, b);
        face(mesh, wall, shade * 0.55, [x + width, y, z + length], [x, y, z + length], d, c);
        face(mesh, wall, shade * 0.81, [x, y, z + length], [x, y, z], a, d);
    }

    function line(mesh, from, to, paint, shade = 1, directional = false) {
        face(mesh, paint, shade, from, to);
        if (directional || paint === cable) {
            const screenX = ([x, y]) => -(x + Math.max(-1, Math.min(1, x / roadEdge)) * y * (x > 0 ? 0.46 : 0.37));
            const dx = screenX(to) - screenX(from);
            const dy = (to[2] - from[2]) * incline - (to[1] - from[1]) * 0.58;
            const glyph = Math.abs(dy) < Math.abs(dx) * 0.27 ? "-" : Math.abs(dx) < Math.abs(dy) * 0.38
                ? "|" : dx * dy > 0 ? "\\" : "/";
            mesh[mesh.length - 1].stroke = glyph.charCodeAt(0);
        }
    }

    function crown(mesh, x, y, z, rx, ry, rz, paint, shade) {
        const top = [x, y + ry, z];
        const bottom = [x, y - ry * 0.7, z];
        for (let side = 0; side < 6; side++) {
            const a = side * Math.PI / 3;
            const b = (side + 1) * Math.PI / 3;
            const p = [x + rx * Math.cos(a), y, z + rz * Math.sin(a)];
            const q = [x + rx * Math.cos(b), y, z + rz * Math.sin(b)];
            face(mesh, paint, shade * (0.75 + scatter(side, 3) * 0.25), top, p, q);
            face(mesh, paint, shade * 0.5, bottom, p, q);
        }
    }

    function tube(mesh, base, tip, lower, upper, paint, shade = 1) {
        const [dx, dy, dz] = tip.map((value, i) => value - base[i]);
        const span = Math.hypot(dx, dy, dz) || 1;
        const side = Math.hypot(dy, dz);
        const tangent = side ? [0, dz / side, -dy / side] : [0, 0, 1];
        const across = [(dy * tangent[2] - dz * tangent[1]) / span,
            -dx * tangent[2] / span, dx * tangent[1] / span];
        const ring = (center, radius) => Array.from({length: 6}, (_, i) => {
            const angle = i * Math.PI / 3;
            return center.map((value, j) => value + radius * (Math.cos(angle) * tangent[j] + Math.sin(angle) * across[j]));
        });
        const bottom = ring(base, lower);
        const top = ring(tip, upper);
        face(mesh, paint, shade, ...top);
        for (let i = 0; i < 6; i++) {
            const next = (i + 1) % 6;
            face(mesh, paint, shade * (0.72 + (i % 3) * 0.13), bottom[i], bottom[next], top[next], top[i]);
        }
    }

    function basket(mesh, x, y, z, size, stocked = true, rimLight = 0) {
        tube(mesh, [x, y, z], [x, y + size * 0.76, z], size * 0.72, size, wicker, 0.91);
        tube(mesh, [x, y + size * 0.72, z], [x, y + size * 0.83, z], size, size, ochre, 0.85);
        if (rimLight > 0) {
            const rim = y + size * 0.86;
            const near = Math.sign(x) * size;
            const edge = [x + near, rim, z];
            for (const sign of [-1, 1]) {
                line(mesh, edge, [x + near * 0.64, rim, z + sign * size * 0.72], light, rimLight, true);
            }
        }
        if (!stocked) return;
        for (let i = 0; i < 4; i++) {
            const angle = i * Math.PI / 2;
            crown(mesh, x + Math.cos(angle) * size * 0.51, y + size * 0.86,
                z + Math.sin(angle) * size * 0.52, size * 0.31, size * 0.27, size * 0.33,
                i % 2 ? leaf : clay, 1);
        }
    }

    function tree(x, z, size) {
        box(city, x - 0.12, 0, z - 0.12, 0.24, size * 1.65, 0.24, wood);
        crown(city, x, size * 1.7, z, size * 0.82, size * 0.9, size * 0.76, leaf, 0.79);
        crown(city, x + size * 0.49, size * 1.81, z - size * 0.2, size * 0.62, size * 0.66, size * 0.58, leaf, 1);
        crown(city, x - size * 0.34, size * 1.32, z - size * 0.43, size * 0.55, size * 0.5, size * 0.58, leaf, 0.71);
    }

    function roofPigment(seed) {
        return [tile, metal, zincBlue, greenRoof, concrete, roof, plaster][seed % 7];
    }

    function house(side, z, length, levels, paint, style, seed, setback, closed = false) {
        const streetLeft = side > 0;
        const front = side * (houseLine + setback - (streetLeft ? 0.21 : 0));
        const width = (streetLeft ? 3.45 : 4.1) + scatter(seed, 1) * (streetLeft ? 1.65 : 2.45);
        const x = side < 0 ? front - width : front;
        const height = levels * 1.96 + 0.24;
        const floor = 0.17;
        const roofY = floor + height;
        const roofColor = roofPigment(seed);
        box(city, x, floor, z, width, height, length, paint, concrete);
        const shadeX = side < 0 ? front : front - 0.95;
        slab(city, shadeX, z - 0.55, 0.95, length + 0.71, 0.139, shadow, 0.85);

        const facade = (start, end, bottom, top, surface, offset, shade = 0.95) => {
            const plane = front - side * offset;
            face(city, surface, shade, [plane, bottom, z + start], [plane, bottom, z + end],
                [plane, top, z + end], [plane, top, z + start]);
        };
        const terrace = (offset, start, y, w, h, length, color, top = color) => {
            const left = side < 0 ? front + offset : front - offset - w;
            box(city, left, y, z + start, w, h, length, color, top);
        };

        terrace(0.62, 0.11, 0.12, 0.61, 0.12, length - 0.22, concrete, plaster);
        facade(0.35, length - 0.35, floor, 1.75, recess, 0.025);
        facade(0.49, length * 0.31, 0.29, 1.65, style === 2 ? glass : light, 0.04, 0.8);
        facade(length * 0.62, length - 0.48, 0.29, 1.69, style === 0 ? shutter : glass, 0.04);
        facade(length * 0.58, length * 0.62, 0.19, 1.72, paint, 0.06);
        if (closed) {
            const plane = front - side * 0.11;
            facade(0.26, length - 0.26, 0.34, 1.83, shutter, 0.1, 0.67);
            for (let h = 0.37; h < 1.84; h += 0.23) {
                line(city, [plane, h, z + 0.28], [plane, h, z + length - 0.28], metal, 0.59, true);
            }
        } else if (style !== 0) {
            facade(0.12, length - 0.12, 1.9, 2.13, ochre, 0.15);
            for (let awning = 0; awning < 7; awning++) {
                const start = z + 0.12 + awning * (length - 0.24) / 7;
                const end = start + (length - 0.24) / 7;
                face(city, awning % 2 ? cream : style === 1 ? tile : leaf, 0.94,
                    [front, 1.97, start], [front, 1.97, end],
                    [front - side * 0.92, 1.67, end], [front - side * 0.92, 1.67, start]);
            }
        }
        const corner = side < 0 ? x + width * 0.46 : x + width * 0.22;
        box(city, corner, floor, z - 0.026, width * 0.36, 1.82, 0.02, recess);
        box(city, corner + 0.09, floor + 0.1, z - 0.045, width * 0.32, 1.58, 0.016,
            style === 2 ? shutter : glass);
        box(city, corner - 0.16, 1.88, z - 0.53, width * 0.41, 0.14, 0.52, paint, style === 1 ? clay : leaf);

        for (let level = 1; level < levels; level++) {
            const y = level * 1.96 + 0.3;
            const balcony = style !== 1 || level % 2 === 0;
            facade(0.02, length - 0.02, y - 0.21, y - 0.11, plaster, 0.07);
            facade(0.02, 0.18, y - 0.16, y + 1.56, plaster, 0.06);
            facade(length - 0.18, length - 0.02, y - 0.16, y + 1.56, plaster, 0.06);
            for (let window = 0; window < 2; window++) {
                const start = length * (0.16 + window * 0.42);
                const end = start + length * 0.27;
                facade(start - 0.08, end + 0.08, y + 0.13, y + 1.57, plaster, 0.028);
                facade(start, end, y + 0.19, y + 1.48,
                    !closed && scatter(seed + level, window) > 0.64 ? light : glass, 0.05, 0.82);
                facade((start + end) / 2 - 0.055, (start + end) / 2 + 0.055,
                    y + 0.19, y + 1.48, recess, 0.075);
                facade(start, end, y + 1.04, y + 1.13, wood, 0.075);
                if (style === 1) {
                    facade(start - 0.28, start - 0.07, y + 0.19, y + 1.49, shutter, 0.09);
                    facade(end + 0.07, end + 0.28, y + 0.19, y + 1.49, shutter, 0.09);
                }
                if (streetLeft && level === 1 && window === 0) {
                    terrace(0.35, start - 0.19, y + 1.55, 0.34, 0.075, end - start + 0.38, paint, roofColor);
                }
            }
            if (balcony) {
                terrace(0.72, 0.12, y - 0.04, 0.71, 0.16, length - 0.24, plaster);
                facade(0.18, length - 0.18, y + 0.52, y + 0.62, rail, 0.71);
                for (let post = 1; post < 10; post++) {
                    const start = length * post / 10;
                    facade(start, start + 0.063, y + 0.12, y + 0.55, rail, 0.71);
                }
                terrace(0.56, length * 0.69, y + 0.12, 0.4, 0.24, 0.62, clay);
                crown(city, front - side * 0.45, y + 0.5, z + length * 0.75, 0.39, 0.38, 0.48, leaf, 0.92);
            }
            // End windows and lintels give the narrow buildings depth from the approach.
            if (seed % 3 !== 2) {
                for (const offset of [0.23, 0.55]) {
                    const start = x + width * offset;
                    box(city, start, y + 0.13, z - 0.025, width * 0.16, 0.88, 0.025, recess);
                    box(city, start + 0.055, y + 0.2, z - 0.04, width * 0.16 - 0.11, 0.73, 0.018,
                        scatter(seed, level) > 0.57 ? light : glass);
                    box(city, start - 0.1, y + 1.02, z - 0.19, width * 0.16 + 0.2, 0.1, 0.19, paint, plaster);
                }
            }
        }

        if (style === 1) {
            const eave = roofY + 0.07;
            const ridge = [x + width * 0.52, eave + 1.65];
            const a = [x - 0.18, eave, z - 0.13];
            const b = [x + width + 0.18, eave, z - 0.13];
            const c = [x + width + 0.18, eave, z + length + 0.13];
            const d = [x - 0.18, eave, z + length + 0.13];
            const r = [...ridge, z - 0.13];
            const s = [...ridge, z + length + 0.13];
            face(city, roofColor, 0.93, a, r, s, d);
            face(city, roofColor, 0.79, b, r, s, c);
            face(city, roof, 0.72, a, b, r);
            face(city, roof, 0.63, c, d, s);
            line(city, r, s, ochre, 0.97);
            line(city, a, d, roofColor, 1);
            line(city, b, c, roofColor, 1);
            for (let seam = r[2] + 0.22; seam < s[2]; seam += 0.39) {
                for (const edge of [a, b]) {
                    line(city, [r[0], r[1] + 0.03, seam], [edge[0], eave + 0.03, seam],
                        roofColor, edge === a ? 1.08 : 0.61, true);
                }
            }
        } else {
            box(city, x - 0.06, roofY, z - 0.05, width + 0.12, 0.14, length + 0.1, plaster, roofColor);
            box(city, x, roofY + 0.14, z, width, 0.38, 0.16, paint, plaster);
            box(city, x, roofY + 0.14, z + length - 0.16, width, 0.38, 0.16, paint, plaster);
            terrace(0.04, 0, roofY + 0.14, 0.18, 0.38, length, paint, plaster);
            roofTank(x + width * 0.38, roofY + 0.19, z + length * 0.66);
            if (seed % 3 === 0) {
                for (let vent = 0; vent < 3; vent++) {
                    box(city, x + width * 0.23 + vent * 0.24, roofY + 0.13, z + length * 0.22, 0.14, 0.31, 0.23, metal, plaster);
                }
            }
            if (seed % 4 === 0) {
                line(city, [x + 0.67, roofY + 0.12, z + 0.7], [x + 0.67, roofY + 1.35, z + 0.7], metal);
                line(city, [x + 0.2, roofY + 1.2, z + 0.7], [x + 1.25, roofY + 1.2, z + 0.7], metal);
            }
            if (style === 2) {
                box(city, x + width * 0.15, roofY + 0.14, z + 0.39, width * 0.39, 0.62, length * 0.39, plaster, tile);
            }
        }
        if (streetLeft && seed % 3 === 1) {
            const leanTo = width + front - 0.16;
            box(city, leanTo, 0.14, z + length * 0.19, 1.22, 1.41, length * 0.62, concrete, zincBlue, 0.79);
        }
    }

    function roofTank(x, y, z) {
        box(city, x + 0.07, y - 0.03, z - 0.22, 0.14, 0.25, 0.44, rail);
        box(city, x + 0.76, y - 0.03, z - 0.22, 0.14, 0.25, 0.44, rail);
        for (let side = 0; side < 8; side++) {
            const a = side * Math.PI / 4;
            const b = (side + 1) * Math.PI / 4;
            const rim = (end, angle) => [end, y + 0.34 + Math.sin(angle) * 0.23, z + Math.cos(angle) * 0.23];
            const end = x + 0.97;
            face(city, metal, 0.63 + 0.36 * Math.max(0, Math.sin(a)),
                rim(x, a), rim(x, b), rim(end, b), rim(end, a));
            face(city, concrete, 0.88, [x, y + 0.34, z], rim(x, a), rim(x, b));
            face(city, concrete, 0.88, [end, y + 0.34, z], rim(end, b), rim(end, a));
        }
        box(city, x + 0.62, y + 0.54, z - 0.095, 0.22, 0.06, 0.19, rail);
    }

    function templeRoof(x, z, halfWidth, halfLength, y, rise, paint) {
        const footprint = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
        const ring = (scale, height, flare) => footprint.map(([dx, dz], i) =>
            [x + dx * halfWidth * scale, y + height + (i % 2 ? 0 : flare), z + dz * halfLength * scale]);
        const hem = ring(1, 0, 0.24);
        const shoulder = ring(0.78, rise * 0.25, 0.08);
        const ridge = ring(0.24, rise, 0.075);
        for (let i = 0; i < hem.length; i++) {
            const next = (i + 1) % hem.length;
            const shade = i < 4 ? 1 : 0.73;
            face(city, paint, shade, hem[i], hem[next], shoulder[next], shoulder[i]);
            face(city, paint, shade * 0.91, shoulder[i], shoulder[next], ridge[next], ridge[i]);
            line(city, hem[i], hem[next], wicker, 1);
            line(city, [hem[i][0], hem[i][1] - 0.085, hem[i][2]],
                [hem[next][0], hem[next][1] - 0.085, hem[next][2]], ochre, 0.81);
            if (i % 2 === 0) line(city, shoulder[i], ridge[i], wicker, 0.91);
        }
        face(city, paint, 0.94, ridge[0], ridge[2], ridge[4], ridge[6]);
    }

    function temple(side, z, length, tower) {
        const center = z + length * 0.5;
        const front = side * (houseLine + 0.53);
        const halfWidth = tower ? 2.43 : 2.66;
        const x = front + side * halfWidth;
        const edge = x - halfWidth;
        const halfLength = (length - 0.55) * 0.5;
        box(city, edge - 0.08, 0.01, center - halfLength, halfWidth * 2 + 0.16, 0.35,
            halfLength * 2, concrete, paving);
        for (let step = 0; step < 3; step++) {
            box(city, front - side * (step * 0.23 + 0.31) - 0.28, 0.12, center - 1.14,
                0.55, 0.28 - step * 0.06, 2.28, concrete, rail);
        }
        const floors = tower ? 6 : 5;
        const floorStep = tower ? 1.89 : 1.91;
        const taper = tower ? 0.105 : 0.126;
        for (let floor = 0; floor < floors; floor++) {
            const size = 1 - floor * taper;
            const level = 0.31 + floor * floorStep;
            const room = 1.62 * size + 0.32;
            const width = halfWidth * size;
            const span = halfLength * size * 0.89;
            box(city, x - width * 0.82, level, center - span * 0.79, width * 1.64, room,
                span * 1.58, floor === 0 ? clay : ochre, recess, 0.91);
            const doorX = x - side * width * 0.84;
            for (const offset of [-0.73, -0.22, 0.22, 0.73]) {
                const doorZ = center + offset * span;
                box(city, doorX - 0.09, level + 0.09, doorZ - 0.1, 0.18, room * 0.9, 0.2, clay, wood, 0.94);
                crown(city, doorX - side * 0.15, level + room * 0.68, doorZ + 0.23 * size,
                    0.101, 0.13 * size, 0.105, light, 0.96);
            }
            if (floor === 0) {
                for (const offset of [-0.48, 0, 0.48]) {
                    const jamb = center + offset * span;
                    box(city, doorX - side * 0.05 - 0.045, level + 0.19, jamb - span * 0.13,
                        0.09, room * 0.62, span * 0.26, ochre, light, 0.86);
                    line(city, [doorX - side * 0.13, level + 0.2, jamb],
                        [doorX - side * 0.13, level + room * 0.74, jamb], wood, 0.96);
                }
            }
            const paint = tower && floor % 2 === 0 ? greenRoof : roof;
            templeRoof(x, center, width, span, level + room, tower ? 0.77 : 1.14, paint);
        }
        const topSize = 1 - (floors - 1) * taper;
        const pinnacle = 0.63 + (floors - 1) * floorStep + topSize * 1.62 + (tower ? 0.77 : 1.14);
        tube(city, [x, pinnacle - 0.31, center], [x, pinnacle + 0.55, center], 0.18, 0.021, bronze, 1);
        for (const end of [-1, 1]) {
            const planterZ = center + end * (halfLength - 0.45);
            const planterX = front - side * 0.21;
            tube(city, [planterX, 0.15, planterZ], [planterX, 0.46, planterZ], 0.24, 0.3, clay);
            crown(city, planterX, 0.74, planterZ, 0.33, 0.52, 0.32, leaf, 0.99);
            const lanternZ = center + end * 1.09;
            const lanternX = front - side * 0.21;
            line(city, [lanternX, 1.81, lanternZ], [lanternX, 2.22, lanternZ], rail, 0.98);
            crown(city, lanternX, 1.77, lanternZ, 0.17, 0.23, 0.18, light, 1);
            shopLights.push([lanternX, 1.77, lanternZ, 0.74, 0.33]);
        }
    }

    function parkedMotorbike(x, z, paint, bearing) {
        const sin = Math.sin(bearing);
        const cos = Math.cos(bearing);
        const p = (cross, y, along) => [x + cross * cos + along * sin, y + 0.14, z - cross * sin + along * cos];
        for (const hub of [-0.6, 0.62]) {
            for (let spoke = 0; spoke < 10; spoke++) {
                const rim = i => p(0, 0.23 + 0.22 * Math.sin(i * Math.PI / 5), hub + 0.22 * Math.cos(i * Math.PI / 5));
                line(city, rim(spoke), rim(spoke + 1), spoke % 2 ? concrete : metal, 0.91);
                if (spoke % 3 === 0) line(city, p(0, 0.23, hub), rim(spoke), metal, 0.64);
            }
        }
        for (const side of [-1, 1]) {
            face(city, paint, 0.94, p(side * 0.22, 0.42, -0.72), p(side * 0.23, 0.64, -0.49),
                p(side * 0.18, 0.61, 0.1), p(side * 0.19, 0.36, 0.54));
            line(city, p(side * 0.115, 0.24, 0.62), p(side * 0.13, 0.85, 0.44), metal, 0.82);
            line(city, p(side * 0.17, 0.86, 0.42), p(side * 0.32, 0.96, 0.48), metal, 0.95);
            line(city, p(side * 0.31, 0.96, 0.48), p(side * 0.37, 1.01, 0.48), rail, 0.82);
        }
        tube(city, p(0, 0.7, -0.61), p(0, 0.69, -0.08), 0.17, 0.14, recess);
        tube(city, p(0, 0.78, 0.52), p(0, 0.77, 0.68), 0.12, 0.094, cream, 0.68);
        reserveSidewalk(x, z, 0.29 + Math.abs(sin) * 0.82, 0.86);
    }

    function parkedCar(mesh, x, z, paint) {
        const width = 1.68;
        const left = x - width * 0.5;
        box(mesh, left, 0.18, z - 1.93, width, 0.55, 3.86, paint, paint);
        box(mesh, left - 0.045, 0.19, z - 1.98, width + 0.09, 0.11, 0.15, metal, metal, 0.82);
        box(mesh, left - 0.045, 0.19, z + 1.84, width + 0.09, 0.11, 0.14, metal, metal, 0.78);
        const roofX = width * 0.39;
        slab(mesh, x - roofX, z - 0.92, roofX * 2, 1.68, 1.27, paint, 0.95);
        face(mesh, glass, 0.82, [left + 0.07, 0.73, z - 1.43], [x - roofX, 1.27, z - 0.92],
            [x + roofX, 1.27, z - 0.92], [left + width - 0.07, 0.73, z - 1.43]);
        face(mesh, glass, 0.71, [left + 0.07, 0.73, z + 1.35], [x - roofX, 1.27, z + 0.76],
            [x + roofX, 1.27, z + 0.76], [left + width - 0.07, 0.73, z + 1.35]);
        for (const side of [-1, 1]) {
            const flank = x + side * width * 0.48;
            const roofEdge = x + side * roofX;
            face(mesh, glass, 0.87, [flank, 0.73, z - 1.4], [roofEdge, 1.27, z - 0.92],
                [roofEdge, 1.27, z + 0.76], [flank, 0.73, z + 1.35]);
            line(mesh, [flank, 0.74, z - 0.12], [roofEdge, 1.27, z - 0.12], metal, 0.85);
            line(mesh, [flank, 0.70, z - 1.36], [x + side * 0.97, 0.84, z - 1.19], paint, 0.87);
            for (const axle of [-1.23, 1.22]) {
                crown(mesh, x + side * 0.8, 0.25, z + axle, 0.102, 0.25, 0.29, recess, 1);
                crown(mesh, x + side * 0.912, 0.27, z + axle, 0.018, 0.13, 0.13, metal, 0.87);
            }
            box(mesh, x + side * 0.55 - 0.13, 0.49, z - 1.95, 0.26, 0.13, 0.11, cream, metal, 0.82);
            box(mesh, x + side * 0.56 - 0.115, 0.47, z + 1.87, 0.23, 0.11, 0.11, clay, clay, 0.94);
        }
    }

    function reserveSidewalk(x, z, halfWidth, halfLength) {
        sidewalkObstacles[x < 0 ? 0 : 1].push({x: Math.abs(x), z, halfWidth, halfLength});
    }

    function streetLamp(side, z, index) {
        const x = side * (roadEdge + 0.53);
        const top = 4.75 + 0.2 * (index % 2);
        reserveSidewalk(x, z, 0.24, 0.24);
        box(city, x - 0.23, 0.12, z - 0.22, 0.46, 0.18, 0.44, concrete, plaster);
        box(city, x - 0.13, 0.29, z - 0.12, 0.26, top * 0.56, 0.24, concrete, metal);
        box(city, x - 0.087, top * 0.56 + 0.29, z - 0.084, 0.174, top * 0.39, 0.168, concrete, metal);
        box(city, x - 0.14, 1.18, z - 0.12, 0.28, 0.39, 0.24, concrete, metal);
        const neck = [
            [x, top - 0.85, z],
            [x - side * 0.19, top - 0.59, z],
            [x - side * 0.47, top - 0.4, z],
            [x - side * 0.8, top - 0.32, z],
            [x - side * 1.19, top - 0.33, z]
        ];
        for (let point = 1; point < neck.length; point++) line(city, neck[point - 1], neck[point], rail, 0.81);
        line(city, [x, top - 1.04, z], neck[2], concrete, 0.84);
        const fixture = x - side * 1.34;
        crown(city, fixture, top - 0.33, z, 0.37, 0.13, 0.215, metal, 0.91);
        box(city, fixture - 0.24, top - 0.43, z - 0.122, 0.48, 0.066, 0.244, lampLens);
        lamps.push([fixture, top - 0.405, z]);
    }

    function wire(from, to, sag, shade) {
        let last = from;
        const spans = 11;
        for (let i = 1; i <= spans; i++) {
            const t = i / spans;
            const point = [from[0] + (to[0] - from[0]) * t,
                from[1] + (to[1] - from[1]) * t - 4 * sag * t * (1 - t),
                from[2] + (to[2] - from[2]) * t];
            line(city, last, point, cable, shade);
            last = point;
        }
    }

    function powerPole(side, z, previous) {
        const x = side * (houseLine - 0.37);
        const y = 5.57;
        reserveSidewalk(x, z, 0.22, 0.24);
        tube(city, [x, 0.14, z], [x, y, z], 0.155, 0.097, concrete, 0.87);
        box(city, x - 0.69, y - 0.23, z - 0.09, 1.38, 0.14, 0.18, metal, concrete, 0.86);
        box(city, x - 0.17, 1.9, z - 0.18, 0.34, 0.57, 0.36, shadow, metal);
        for (const offset of [-0.56, 0, 0.56]) {
            const top = y + 0.04;
            tube(city, [x + offset, y - 0.15, z], [x + offset, top, z], 0.09, 0.067, rail, 0.84);
            if (previous !== null) wire([x + offset, top, previous], [x + offset, top, z], 0.53 + Math.abs(offset) * 0.25, 0.88);
        }
        if (previous !== null) wire([x, y - 0.85, previous], [x, y - 0.85, z], 0.83, 0.66);
        wire([x - side * 0.56, y + 0.04, z], [side * (houseLine + 0.44), y - 1.53, z + 1.3], 0.32, 0.77);
    }

    function cart(x, z, paint, lit) {
        reserveSidewalk(x, z, 0.79, 1.14);
        box(city, x - 0.45, 0.34, z - 0.8, 0.9, 0.56, 1.6, paint, wood);
        box(city, x - 0.53, 0.9, z - 0.87, 1.06, 0.1, 1.74, wood, canvasCloth);
        for (const side of [-1, 1]) {
            for (const end of [-1, 1]) {
                box(city, x + side * 0.45 - 0.037, 0.22, z + end * 0.7 - 0.04, 0.075, 1.77, 0.075, metal);
            }
            const wheelX = x + side * 0.54;
            const axle = [wheelX, 0.42, z + 0.34];
            for (let spoke = 0; spoke < 10; spoke++) {
                const rim = index => [wheelX, axle[1] + Math.sin(index * Math.PI / 5) * 0.31,
                    axle[2] + Math.cos(index * Math.PI / 5) * 0.31];
                line(city, rim(spoke), rim(spoke + 1), lit && spoke < 4 ? light : metal, 0.93, true);
                if (spoke % 2 === 0) line(city, axle, rim(spoke), rail, 0.71);
            }
            line(city, [wheelX, 0.57, z - 0.67], [wheelX, 0.57, z + 0.68], wood, 0.91);
            line(city, [x + side * 0.39, 0.8, z + 0.77], [x + side * 0.39, 0.84, z + 1.12], rail, 0.83);
        }
        for (let l = 0; l < 8; l++) {
            const start = z - 1 + l / 4;
            for (const side of [-1, 1]) {
                face(city, l % 2 ? canvasCloth : paint, side < 0 ? 1 : 0.72,
                    [x, 2.13, start], [x, 2.13, start + 0.25],
                    [x + side * 0.78, 1.78, start + 0.25], [x + side * 0.78, 1.78, start]);
                face(city, l % 2 ? canvasCloth : paint, 0.9, [x + side * 0.78, 1.78, start],
                    [x + side * 0.78, 1.78, start + 0.25], [x + side * 0.78, 1.63 - (l % 2) * 0.052, start + 0.125]);
            }
        }
        for (let item = 0; item < 3; item++) {
            basket(city, x - 0.21, 1, z - 0.51 + item * 0.47, 0.19, item !== 1);
        }
        tube(city, [x + 0.26, 1, z - 0.48], [x + 0.26, 1.25, z - 0.48], 0.15, 0.14, metal);
        crown(city, x + 0.26, 1.25, z - 0.48, 0.157, 0.07, 0.157, rail, 0.83);
        line(city, [x, 2.08, z + 0.23], [x, 1.72, z + 0.23], metal, 0.8);
        crown(city, x, 1.64, z + 0.23, 0.095, 0.12, 0.105, light, 0.91);
        if (lit) {
            const lip = x - Math.sign(x) * 0.78;
            foodStalls.push({side: Math.sign(x), z});
            line(city, [lip, 1.77, z - 0.45], [lip, 1.77, z + 0.64], light, 0.91, true);
            shopLights.push([lip, 1.64, z + 0.23, 1.18, 0.38], [lip, 0.19, z, 1.38, 0.16]);
        } else {
            shopLights.push([x, 1.64, z + 0.23, 0.48, 0.17]);
        }
        const trayX = x - Math.sign(x) * 0.47;
        box(city, trayX - 0.21, 0.76, z - 0.52, 0.43, 0.1, 1.02, wood, canvasCloth);
        basket(city, trayX, 0.87, z - 0.27, 0.17, true, lit ? 0.91 : 0);
        basket(city, trayX, 0.87, z + 0.21, 0.165);
        const crate = x + Math.sign(x) * 0.91;
        box(city, crate - 0.2, 0.17, z - 0.7, 0.4, 0.23, 0.44, wood, clay);
        basket(city, crate, 0.38, z - 0.5, 0.18);
    }

    function marketUmbrella(x, z, paint) {
        reserveSidewalk(x, z + 0.23, 0.57, 0.73);
        const pole = [x, 2.85, z];
        box(city, x - 0.055, 0.14, z - 0.055, 0.11, 2.61, 0.11, rail);
        for (let side = 0; side < 8; side++) {
            const a = side * Math.PI / 4;
            const b = (side + 1) * Math.PI / 4;
            const hem = angle => [x + 1.03 * Math.cos(angle), 2.24, z + 1.03 * Math.sin(angle)];
            const p = hem(a);
            const q = hem(b);
            face(city, side % 2 ? paint : cream, side < 4 ? 0.86 : 1, pole, p, q);
            line(city, p, q, paint, 1);
        }
        box(city, x - 0.48, 0.25, z + 0.26, 0.87, 0.52, 0.45, wood, ochre);
        for (let i = 0; i < 3; i++) {
            crown(city, x - 0.29 + 0.23 * i, 0.83, z + 0.52, 0.12, 0.13, 0.15,
                i % 2 ? leaf : light, 0.95);
        }
        basket(city, x + 0.6, 0.15, z - 0.32, 0.28);
        basket(city, x + 0.61, 0.15, z - 0.87, 0.21, false);
    }

    function person(mesh, x, z, shirt, hat, gait, baskets, rimLight = 0) {
        const y = 0.16;
        const phase = gait?.phase || 0;
        const stride = gait?.stride || 0;
        const direction = gait?.direction || 1;
        const hips = y + 0.83;
        const shoulders = y + 1.3;
        const tilt = Math.sin(phase) * stride * 0.14;
        tube(mesh, [x, hips - 0.21, z], [x, hips + 0.19, z], 0.205, 0.158, shirt);
        tube(mesh, [x, hips + 0.12, z], [x + tilt, shoulders, z + 0.038 * direction], 0.162, 0.2, shirt);
        tube(mesh, [x + tilt, shoulders - 0.015, z], [x + tilt, shoulders + 0.13, z], 0.063, 0.072, ochre);
        crown(mesh, x + tilt, shoulders + 0.19, z + 0.042 * direction, 0.127, 0.163, 0.128, ochre, 0.94);
        for (const side of [-1, 1]) {
            const step = phase + (side < 0 ? Math.PI : 0);
            const leg = x + side * 0.11;
            const footZ = z + Math.cos(step) * stride * direction;
            const lift = Math.max(0, Math.sin(step)) ** 2 * stride * 0.42;
            const knee = [leg + side * 0.028, y + 0.42 + lift * 0.35, (z + footZ) / 2 + (0.06 + lift * 0.25) * direction];
            const ankle = [leg + side * 0.022, y + 0.09 + lift, footZ];
            tube(mesh, [leg, hips, z], knee, 0.084, 0.062, glass, 0.98);
            tube(mesh, knee, ankle, 0.064, 0.045, glass, 0.86);
            tube(mesh, ankle, [ankle[0], ankle[1] - 0.02, ankle[2] + direction * 0.132], 0.055, 0.047, wood, 0.91);

            const shoulder = [x + side * 0.19 + tilt, shoulders - 0.07, z];
            const armSwing = baskets ? stride * 0.15 : Math.cos(step) * stride * 0.75;
            const elbow = [x + side * 0.24, shoulders - 0.31, z - armSwing * direction * 0.55];
            const hand = baskets && side > 0
                ? [x + 0.16, shoulders - 0.04, z + 0.31 * direction]
                : [x + side * 0.22, shoulders - 0.53, z - armSwing * direction];
            tube(mesh, shoulder, elbow, 0.063, 0.048, shirt, 0.93);
            tube(mesh, elbow, hand, 0.046, 0.03, ochre, 0.89);
        }

        if (hat === "non-la") {
            tube(mesh, [x + tilt, shoulders + 0.26, z], [x + tilt, shoulders + 0.54, z - 0.02],
                0.34, 0.018, canvasCloth, 0.99);
            tube(mesh, [x + tilt, shoulders + 0.25, z], [x + tilt, shoulders + 0.275, z],
                0.343, 0.345, wicker, 0.98);
        } else if (hat === "mu-coi") {
            tube(mesh, [x + tilt, shoulders + 0.25, z], [x + tilt, shoulders + 0.295, z],
                0.265, 0.24, leaf, 0.96);
            crown(mesh, x + tilt, shoulders + 0.31, z, 0.19, 0.15, 0.18, leaf, 0.98);
        } else {
            crown(mesh, x + tilt, shoulders + 0.31, z - 0.026 * direction, 0.141, 0.11, 0.137, wood, 0.96);
            if (shirt === cream) crown(mesh, x - 0.066, hips + 0.12, z - 0.18 * direction, 0.14, 0.23, 0.108, clay, 0.91);
        }

        if (baskets) {
            const center = [x + 0.12 + tilt, shoulders + 0.09, z];
            for (const side of [-1, 1]) {
                const flex = side * Math.sin(phase) * stride * 0.21;
                let end = center;
                for (let segment = 1; segment <= 3; segment++) {
                    const t = segment / 3;
                    const next = [center[0] + side * t * 0.32, center[1] + 0.06 * t - (0.25 - flex) * t * t,
                        z + side * t * 0.99];
                    line(mesh, end, next, wicker, 1.12, true);
                    end = next;
                }
                const loadZ = end[2] + Math.sin(phase - 0.48) * stride * 0.26;
                const bottom = end[1] - (side > 0 ? 0.99 : 0.88);
                for (const offset of [-0.27, 0.27]) {
                    line(mesh, end, [end[0] + offset, bottom + 0.25, loadZ - offset * 0.42], wood, 1.05, true);
                }
                basket(mesh, end[0], bottom, loadZ, side > 0 ? 0.34 : 0.31, true, rimLight);
            }
        }
    }

    function bankLayout(side, row) {
        const alleys = [];
        const lots = [];
        const start = -65 + (side < 0 ? 2 : 13.75);
        const blockLength = 29;
        for (let block = 0; start + block * blockLength < streetEnd; block++) {
            const alley = start + block * blockLength;
            const alleyWidth = 1.45 + scatter(block, side) * 0.62;
            const lotCount = (row ? 8 : 7) + ((block + row) % 2);
            const weights = Array.from({length: lotCount}, (_, index) =>
                0.8 + scatter(index + 13 * block, row + side * 4) * 0.4);
            const run = blockLength - alleyWidth;
            const unit = run / weights.reduce((sum, weight) => sum + weight, 0);
            alleys.push({z: alley, length: alleyWidth, block});
            let z = alley + alleyWidth;
            for (const [index, weight] of weights.entries()) {
                const seed = block * 13 + index + row * 193 + (side < 0 ? 10 : 47);
                const lotWidth = unit * weight;
                lots.push({z, length: lotWidth - 0.075, seed, index, block});
                z += lotWidth;
            }
        }
        return {alleys, lots};
    }

    function alleyEntrance(side, {z, length, block}) {
        const x = side < 0 ? -272 : houseLine - 0.29;
        const run = 272 - houseLine + 0.29;
        slab(city, x, z + 0.025, run, length - 0.05, 0.017, alleyPaving, 0.85);
        slab(city, side < 0 ? -houseLine - 1.85 : houseLine - 0.30, z, 2.15, length, 0.143, alleyPaving, 0.9);
        const gate = side * (houseLine + 0.21);
        for (let panel = 0; panel < 4; panel++) {
            const at = z + 0.21 + panel * (length - 0.44) / 4;
            line(city, [gate - 0.14, 0.156, at], [gate + 0.14, 0.156, at], concrete, 0.83);
        }
        wire([side * (houseLine + 0.28), 4.1, z - 0.09],
            [side * (houseLine + 0.43), 3.65, z + length + 0.12], 0.12, 0.86);
        if (block % 3 === 1) marketUmbrella(side * (houseLine - 0.43), z + length + 0.95, side < 0 ? clay : leaf);
        if (block % 2 === 0) basket(city, side * (houseLine + 0.93), 0.14, z + 0.34, 0.18);
    }

    function queueBlocks(lots, build) {
        for (let start = 0; start < lots.length;) {
            let end = start + 1;
            while (end < lots.length && lots[end].block === lots[start].block) end++;
            const group = lots.slice(start, end);
            const last = lots[end - 1];
            pendingLots.add({near: group[0].z - 10, far: last.z + last.length + 10, build: () => build(group)});
            start = end;
        }
    }

    function buildFrontage(side, lots) {
        for (let lot = 0; lot < lots.length; lot++) {
            const {z, length, seed, index, block} = lots[lot];
            const templeLot = side < 0 ? 2 : 4;
            const templeBlock = side < 0 ? 2 : 1;
            if (index === templeLot && block >= templeBlock && (block - templeBlock) % (side < 0 ? 2 : 3) === 0) {
                const count = block % 4 === templeBlock ? 3 : 2;
                const last = lots[lot + count - 1];
                temple(side, z, last.z + last.length - z, side < 0 || block % 2 === 0);
                lot += count - 1;
                continue;
            }
            const kind = [1, 0, 2, 1, 2, 0, 1][seed % 7];
            const palette = [plaster, ochre, clay, concrete, plaster, leaf, plaster];
            const setback = index % 4 === 2 ? 0.24 : 0;
            const levels = 2 + Math.floor(scatter(seed, 22) * (side > 0 ? 2.25 : 3));
            const nightMarket = block % 2 === (side > 0 ? 1 : 0);
            const closed = nightMarket && index === 0;
            house(side, z, length, levels, palette[seed % 7], kind, seed, setback, closed);
            const hasCart = index === 1 || (index === 5 && !nightMarket);
            if (hasCart) {
                const x = side * (houseLine - 0.66);
                const centerZ = z + length * 0.5;
                cart(x, centerZ, nightMarket ? clay : leaf, nightMarket);
                if (nightMarket) {
                    // This walk crosses the pool of light during its existing gait cycle.
                    const walker = people.find(w => Math.sign(w.x) === side && Math.abs(w.z - centerZ) < 5.7);
                    if (walker) {
                        walker.z = centerZ + 0.7;
                        walker.baskets = true;
                        walker.hat = "non-la";
                    }
                }
                const vendorX = x - side * 0.43;
                person(city, vendorX, centerZ - 1.31, ochre, "non-la", null, false);
                reserveSidewalk(vendorX, centerZ - 1.31, 0.29, 0.25);
            }
            if (index % 3 !== 2) {
                const potX = side * (houseLine - 0.49);
                const potZ = z + length - 0.22;
                reserveSidewalk(potX, potZ, 0.26, 0.26);
                tube(city, [potX, 0.14, potZ], [potX, 0.43, potZ], 0.18, 0.25, clay, 0.89);
                crown(city, potX, 0.59, potZ, 0.29, 0.4, 0.28, leaf, 0.93);
            }
            if (index % 4 === 2) {
                const stool = side * (houseLine - 0.72);
                reserveSidewalk(stool, z + 0.45, 0.18, 0.18);
                box(city, stool - 0.18, 0.33, z + 0.28, 0.36, 0.09, 0.35, clay, ochre);
                for (const leg of [-0.13, 0.13]) {
                    line(city, [stool + leg, 0.14, z + 0.36], [stool + leg, 0.34, z + 0.36], clay, 0.91);
                    line(city, [stool + leg, 0.14, z + 0.54], [stool + leg, 0.34, z + 0.54], clay, 0.91);
                }
            }
            if (index % 4 === 1 && !hasCart) {
                const bikeX = side * (houseLine - 0.42);
                parkedMotorbike(bikeX, z + length * 0.31, [zincBlue, clay, plaster, greenRoof][seed % 4], side * 0.36);
                if (seed % 3 === 0) {
                    parkedMotorbike(bikeX + side * 0.12, z + length * 0.71, clay, side * 0.49);
                }
            }
        }
    }

    function buildStreet() {
        for (let z = -59; z < streetEnd; z += 13) {
            slab(city, -275, z, 550, 13, -0.02, ground, 0.75);
            slab(city, -roadEdge, z, roadEdge * 2, 13, 0, road);
            for (const side of [-1, 1]) {
                const x = side < 0 ? -houseLine : roadEdge;
                const curbX = side < 0 ? -roadEdge - 0.19 : roadEdge;
                box(city, x, -0.015, z, sidewalkDepth, 0.15, 13, paving);
                slab(city, curbX, z, 0.19, 13, 0.15, curb);
                for (let tile = z + 0.7; tile < z + 13; tile += 1.65) {
                    line(city, [x, 0.146, tile], [x + houseLine - roadEdge, 0.146, tile], paving, 0.7);
                }
            }
        }

        for (const side of [-1, 1]) {
            const layout = bankLayout(side, 0);
            for (const alley of layout.alleys) alleyEntrance(side, alley);
            queueBlocks(layout.lots, lots => buildFrontage(side, lots));
            let previous = null;
            for (let i = 0; i * 10.1 < streetEnd + 43; i++) {
                const z = i * 10.1 - 45 + (side > 0 ? 7 : 0);
                streetLamp(side, z, i);
                powerPole(side, z + 2.4, previous);
                previous = z + 2.4;
            }
            for (let i = 0; i * 11.6 < streetEnd + 41; i++) {
                const z = i * 11.6 - 43 + (side > 0 ? 4.9 : 0);
                const x = side * (houseLine - 0.49);
                reserveSidewalk(x, z, 0.18, 0.17);
                tree(x, z, 1.04 + scatter(i, side) * 0.35);
            }
            for (let i = 0; i * 22.4 < streetEnd + 37; i++) {
                const z = i * 22.4 - 43 + (side < 0 ? 3.6 : 12.1);
                const car = [side * (roadEdge - 0.95), z, [zincBlue, plaster, clay, greenRoof][(i + (side > 0 ? 1 : 0)) % 4]];
                if (finale) cars.push(car);
                else parkedCar(city, ...car);
            }
        }

        for (let z = -32.5; z < streetEnd; z += 50.5) {
            wire([-houseLine + 0.37, 5.61, z], [houseLine - 0.37, 5.61, z + 7], 0.85, 0.71);
            wire([-houseLine + 0.37, 4.72, z], [houseLine - 0.37, 4.72, z + 7], 1.07, 0.61);
        }

        for (let z = -58; z < streetEnd; z += 3.5) {
            const crossing = ((z - 3) % 31 + 31) % 31;
            if (finale || (crossing > 2.55 && crossing < 29.5)) {
                slab(city, -0.135, z, 0.27, 1.5, 0.02, stripe, 0.9);
            }
            for (const side of [-1, 1]) {
                slab(city, side * (roadEdge - 0.25) - 0.085, z, 0.17, 0.73, 0.02, recess);
            }
        }
        if (!finale) {
            for (let z = 3; z < streetEnd; z += 31) {
                for (let x = -roadEdge + 0.58; x < roadEdge - 0.6; x += 0.87) {
                    slab(city, x, z, 0.43, 2.1, 0.025, curb, 0.72);
                }
            }
        }
        for (let i = 0; i * 5.7 < streetEnd + 43; i++) {
            const side = i % 2 ? 1 : -1;
            const styles = ["non-la", "bare", "mu-coi", "bare", "bare", "non-la"];
            people.push({
                x: side * (roadEdge + 1.45 + scatter(i, 2) * 0.22),
                z: i * 5.7 - 43 + scatter(i, 58) * 1.2,
                shirt: [clay, cream, leaf, ochre, canvasCloth, wood][i % 6],
                hat: styles[i % styles.length],
                baskets: i % 6 === 0 || i % 6 === 5
            });
        }
    }

    function buildBackRow(side, row, setback, lots) {
        for (const {z, length, seed} of lots) {
            const offset = setback + scatter(seed, 21) * 0.68;
            const depth = 3.22 + scatter(seed, 71) * 0.85;
            const x = side < 0 ? -offset - depth : offset;
            const paint = [concrete, plaster, leaf, ochre, clay][seed % 5];
            const roofPaint = roofPigment(seed + row);
            const y = 1.57 + Math.floor(scatter(seed, 12) * 3) * 1.42;
            box(city, x, 0, z, depth, y, length, paint, roofPaint, 0.83);
            const trim = 0.13;
            const brim = y + 0.19;
            if (seed % 4 === 1) {
                const ridge = [x + depth * 0.51, brim + 0.78];
                face(city, roofPaint, 0.91, [x, brim, z], [...ridge, z],
                    [...ridge, z + length], [x, brim, z + length]);
                face(city, roofPaint, 0.72, [x + depth, brim, z], [x + depth, brim, z + length],
                    [...ridge, z + length], [...ridge, z]);
                face(city, paint, 0.68, [x, y, z], [x + depth, y, z], [...ridge, z]);
                line(city, [...ridge, z], [...ridge, z + length], roofPaint, 0.91);
            } else {
                box(city, x, y, z, depth, 0.19, trim, paint, plaster, 0.73);
                box(city, x, y, z + length - trim, depth, 0.19, trim, paint, plaster, 0.73);
                box(city, x, y, z, trim, 0.19, length, paint, plaster, 0.73);
                if (seed % 3 === 0) roofTank(x + depth * 0.47, y + 0.13, z + length * 0.58);
                else box(city, x + depth * 0.16, y, z + length * 0.29, depth * 0.44, 0.43, length * 0.28, paint, metal, 0.75);
            }
            box(city, x + depth * 0.54, y * 0.56, z - 0.029, 0.48, 0.56, 0.028, seed % 3 ? glass : light);
        }
    }

    function extendNeighborhood() {
        const firstRow = houseLine + 6.85;
        const spacing = 4.1;
        const edge = width / (2 * scale);
        const required = Math.max(0, Math.ceil((edge - firstRow) / spacing) + 1);
        if (outerRows >= required) return;
        for (let row = outerRows; row < required; row++) {
            for (const side of [-1, 1]) {
                queueBlocks(bankLayout(side, row + 1).lots, lots => buildBackRow(side, row, firstRow + spacing * row, lots));
            }
        }
        outerRows = required;
    }

    function inJunction(x, z) {
        const {halfWidth, cornerRadius: radius, sidewalkWidth} = sideRoad;
        const dz = z - junctionZ;
        if (dz >= -halfWidth) return true;
        const dx = x - roadEdge;
        const north = -halfWidth - dz;
        if (north < 0 || dx < 0) return false;
        if (dx >= radius) return north <= sidewalkWidth;
        return north <= radius && (radius - dx) ** 2 + (radius - north) ** 2 >= (radius - sidewalkWidth) ** 2;
    }

    function onSideRoad(x, z, y = 0) {
        const shift = Math.min(1, Math.abs(x) / roadEdge) * y * (x > 0 ? 0.46 : 0.37);
        return z >= junctionZ + sideRoad.halfWidth || inJunction(Math.abs(x) + shift, z - y * 0.58 / incline);
    }

    function drawJunction(mesh, z) {
        const {halfWidth, cornerRadius: radius, sidewalkWidth} = sideRoad;
        const roadStart = z - halfWidth;
        const roadEnd = z + halfWidth;
        slab(mesh, -275, roadStart, 550, roadEnd - roadStart, 0.173, road, 1.06);
        const sidewalkEnd = roadEnd + sidewalkDepth;
        slab(mesh, -275, roadEnd, 550, sidewalkDepth, sidewalkTop, paving, 0.94);
        slab(mesh, -275, roadEnd, 550, 0.14, 0.193, curb, 0.89);

        const slabWidth = 2.65;
        const slabDepth = 1.72;
        const across = Math.ceil((width / (2 * scale) + slabWidth) / slabWidth);
        const seamEdge = (across + 1) * slabWidth;
        for (let row = 0; 0.16 + row * slabDepth < sidewalkDepth; row++) {
            const joint = roadEnd + 0.16 + row * slabDepth;
            line(mesh, [-seamEdge, 0.194, joint], [seamEdge, 0.194, joint], concrete, 0.53);
            for (let column = -across; column <= across; column++) {
                const x = (column + (row % 2) * 0.5) * slabWidth;
                line(mesh, [x, 0.194, joint], [x, 0.194, Math.min(joint + slabDepth, sidewalkEnd)], concrete, 0.52);
            }
        }

        for (const side of [-1, 1]) {
            const edge = roadEdge + radius;
            const bend = (angle, distance, height) => [side * (edge + distance * Math.cos(angle)), height,
                roadStart - radius + distance * Math.sin(angle)];
            const corner = [side * roadEdge, 0.174, roadStart];
            const inner = radius - sidewalkWidth;
            for (let i = 0; i < 40; i++) {
                const a = Math.PI - (Math.PI / 2) * i / 40;
                const b = Math.PI - (Math.PI / 2) * (i + 1) / 40;
                face(mesh, road, 1.06, corner, bend(a, radius, 0.174), bend(b, radius, 0.174));
                face(mesh, paving, 0.94, bend(a, inner, 0.188), bend(a, radius, 0.188),
                    bend(b, radius, 0.188), bend(b, inner, 0.188));
                face(mesh, curb, 0.89, bend(a, radius - 0.14, 0.193), bend(a, radius, 0.193),
                    bend(b, radius, 0.193), bend(b, radius - 0.14, 0.193));
            }
            const vergeStart = side < 0 ? -275 : edge;
            slab(mesh, vergeStart, roadStart - sidewalkWidth, 275 - edge, sidewalkWidth, 0.188, paving, 0.94);
            slab(mesh, vergeStart, roadStart - 0.14, 275 - edge, 0.14, 0.193, curb, 0.89);
            for (let x = 1.5; x < 272; x += 3.3) {
                slab(mesh, side < 0 ? -x - 1.28 : x, z - 0.088, 1.28, 0.176, 0.184, stripe, 0.83);
            }
            for (let x = edge + 0.72; x < 274; x += 1.58) {
                const seam = x * side;
                line(mesh, [seam, 0.192, roadStart - sidewalkWidth], [seam, 0.192, roadStart - 0.16], concrete, 0.65);
            }
        }
    }

    function updateRouteMesh() {
        if (!streetFooter || !width) return false;
        const rect = streetFooter.getBoundingClientRect();
        const stride = scrollStride();
        const pageTravel = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const groundZ = bounds => {
            const center = window.scrollY + bounds.top + bounds.height / 2 - height / 2;
            const anchor = Math.max(0, Math.min(pageTravel, center));
            return origin + anchor / stride + (center - anchor) / (scale * incline);
        };
        const z = groundZ(rect) - sideRoad.halfWidth - sidewalkDepth / 2 + sidewalkTop * 0.58 / incline;
        const crossings = [...document.querySelectorAll(".street-crossing")].map(element => {
            const bounds = element.getBoundingClientRect();
            return {z: groundZ(bounds), length: bounds.height / (scale * incline)};
        });
        if (Math.abs(z - junctionZ) < 0.045 && markings.length === crossings.length
            && markings.every((mark, i) => Math.abs(mark.z - crossings[i].z) < 0.045
                && Math.abs(mark.length - crossings[i].length) < 0.045)) return false;
        junctionZ = z;
        markings = crossings;
        routeMesh.length = 0;
        drawJunction(routeMesh, z);
        for (const crossing of crossings) {
            for (let x = -roadEdge + 0.27; x < roadEdge - 0.62; x += 0.86) {
                slab(routeMesh, x, crossing.z - crossing.length / 2, 0.42, crossing.length, 0.034, curb, 0.84);
            }
        }
        for (const car of cars) {
            if (car[1] > z - sideRoad.halfWidth - sideRoad.cornerRadius - 2.25
                || crossings.some(mark => Math.abs(car[1] - mark.z) < mark.length / 2 + 2.64)) continue;
            parkedCar(routeMesh, ...car);
        }
        if (gpu) gpu.setRouteMesh(routeMesh);
        return true;
    }

    function pixelsPerUnit() {
        const verge = Math.max(24, Math.min(112, width * 0.095));
        const roadWidth = Math.min(width - verge, 1000);
        return roadWidth / (2 * roadEdge);
    }

    // Orthographic banks share one ground plane. The slight outward angle
    // above ground reveals the facades without tapering the road or its markings.
    function camera(travel) {
        const range = height / (2 * scale * incline);
        minimumZ = travel - range - 4;
        maximumZ = travel + range + 17;

        return ([x, y, z]) => {
            const offset = z - travel;
            const bank = Math.max(-1, Math.min(1, x / roadEdge));
            const frontage = x > 0 ? 0.46 : 0.37;
            return [
                (width / 2 - (x + bank * y * frontage) * scale) / cellWidth,
                (height / 2 + (offset * incline - y * 0.58) * scale) / cellHeight,
                1 + (offset * 0.58 + y * incline) / 160
            ];
        };
    }

    function measureStreet() {
        for (const polygon of city) {
            const first = Math.floor(polygon.nearZ / chunkLength);
            const last = Math.floor(polygon.farZ / chunkLength);
            for (let chunk = first; chunk <= last; chunk++) {
                if (!blocks.has(chunk)) blocks.set(chunk, []);
                blocks.get(chunk).push(polygon);
            }
        }
        city.length = 0;
    }

    function visibleStreet() {
        const polygons = new Set();
        for (let chunk = Math.floor(minimumZ / chunkLength); chunk <= Math.floor(maximumZ / chunkLength); chunk++) {
            for (const polygon of blocks.get(chunk) || []) polygons.add(polygon);
        }
        return polygons;
    }

    function rasterize(mesh, paintCell) {
        for (const polygon of mesh) {
            if (polygon.farZ < minimumZ || polygon.nearZ > maximumZ) continue;
            const points = polygon.vertices.map(projection);
            if (points.length === 2) {
                const [a, b] = points;
                const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5));
                for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    paintCell(Math.floor(a[0] + (b[0] - a[0]) * t), Math.floor(a[1] + (b[1] - a[1]) * t),
                        a[2] + (b[2] - a[2]) * t + 0.000015, polygon);
                }
                continue;
            }

            const a = points[0];
            for (let i = 1; i < points.length - 1; i++) {
                const b = points[i];
                const c = points[i + 1];
                const area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
                if (Math.abs(area) < 0.0001) continue;
                const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
                const right = Math.min(columns - 1, Math.floor(Math.max(a[0], b[0], c[0])));
                const top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
                const bottom = Math.min(rows - 1, Math.floor(Math.max(a[1], b[1], c[1])));
                for (let y = top; y <= bottom; y++) {
                    for (let x = left; x <= right; x++) {
                        const dx = x + 0.5 - c[0];
                        const dy = y + 0.5 - c[1];
                        const u = ((b[1] - c[1]) * dx + (c[0] - b[0]) * dy) / area;
                        const v = ((c[1] - a[1]) * dx + (a[0] - c[0]) * dy) / area;
                        const w = 1 - u - v;
                        if (u >= 0 && v >= 0 && w >= 0) paintCell(x, y, a[2] * u + b[2] * v + c[2] * w, polygon);
                    }
                }
            }
        }
    }

    function writeCell(x, y, distance, {paint, shade, stroke}) {
        if (x < 0 || y < 0 || x >= columns || y >= rows) return -1;
        const index = y * columns + x;
        if (distance <= depth[index]) return -1;
        depth[index] = distance;
        const fog = 0.86 + 0.14 * y / rows;
        const streetZ = position + ((y + 0.5) * cellHeight - height / 2) / (scale * incline);
        const grain = scatter(Math.floor((width / 2 - (x + 0.5) * cellWidth) * 3 / scale), Math.floor(streetZ * 4));
        const variation = 0.89 + grain * 0.22;
        const strength = materials[paint - 1].strength * shade * fog * variation;
        const glyph = stroke || materials[paint - 1].glyphs.charCodeAt(Math.floor(grain * materials[paint - 1].glyphs.length));
        ink[index] = (paint * 16 + Math.max(1, Math.min(15, Math.round(strength * 15)))) * 128 + glyph;
        return index;
    }

    function writeJunctionCell(x, y, distance, polygon) {
        const roadX = Math.abs(width / 2 - (x + 0.5) * cellWidth) / scale;
        const vertical = ((y + 0.5) * cellHeight - height / 2) / scale;
        const roadZ = position + vertical / incline;
        const worldZ = position + (incline * vertical + 0.58 * (distance - 1) * 160) / (incline ** 2 + 0.58 ** 2);
        if (worldZ >= junctionZ + sideRoad.halfWidth || inJunction(roadX, roadZ)) return -1;
        return writeCell(x, y, distance, polygon);
    }

    function createPalette() {
        const styles = getComputedStyle(canvas);
        const hex = token => styles.getPropertyValue("--street-" + token).trim();
        const rgb = token => [1, 3, 5].map(offset => parseInt(hex(token).slice(offset, offset + 2), 16));
        const background = rgb("night");
        const blend = (from, to, amount) => from.map((value, i) => Math.round(value + (to[i] - value) * amount));
        const css = color => "rgb(" + color.join(",") + ")";
        const palette = [];
        for (const [index, surface] of materials.entries()) {
            const id = index + 1;
            const color = rgb(id === lampLens ? "cream" : surface.token);
            for (let level = 0; level < 16; level++) {
                const value = level / 15;
                const lit = id === light || id === lampLens;
                const intensity = Math.min(1, 0.12 + value * 0.96 + (lit ? 0.22 : 0));
                const foreground = blend(background, color, intensity);
                const fill = blend(background, color, value * 0.33);
                palette[id * 16 + level] = {glyphs: surface.glyphs, foreground, fill, color: css(foreground), wash: css(fill)};
            }
        }
        const glow = rgb("brass");
        return {palette, background: css(background), backgroundRGB: background.map(value => value / 255),
            glow: glow.join(","), glowRGB: glow.map(value => value / 255)};
    }

    function drawCell(target, index) {
        const paint = colors.palette[ink[index] >> 7];
        if (!paint) return;
        const x = index % columns;
        const y = Math.floor(index / columns);
        target.fillStyle = paint.wash;
        target.fillRect(x * cellWidth, y * cellHeight, cellWidth + 0.15, cellHeight + 0.15);
        target.fillStyle = paint.color;
        const glyph = String.fromCharCode(ink[index] & 127);
        target.fillText(glyph, (x + 0.5) * cellWidth, (y + 0.57) * cellHeight);
    }

    function resize() {
        const nextWidth = scene.clientWidth;
        const nextHeight = scene.clientHeight;
        if (!nextWidth || !nextHeight || (width === nextWidth && height === nextHeight)) return;
        width = nextWidth;
        height = nextHeight;
        scale = pixelsPerUnit();
        if (finale) {
            document.body.style.setProperty("--street-road-width", scale * roadEdge * 2 + "px");
            document.body.style.setProperty("--street-sidewalk-height", sidewalkDepth * scale * incline + "px");
        }
        extendNeighborhood();
        ratio = Math.min(window.devicePixelRatio || 1, 1.75);
        const size = gpu ? Math.max(width < 600 ? 4.9 : 5.85, width / 460) : Math.max(6.6, width / 224);
        columns = Math.ceil(width / (size * 0.64));
        rows = Math.ceil(height / size);
        cellWidth = width / columns;
        cellHeight = height / rows;
        if (!colors) colors = createPalette();
        if (gpu) {
            gpu.resize({width, height, columns, rows, ratio});
            gpu.recolor(colors);
            updateRouteMesh();
            renderStreet(scrollPosition());
            return;
        }
        for (const [surface, target] of [[canvas, context], [backdrop, backdropContext]]) {
            surface.width = Math.round(width * ratio);
            surface.height = Math.round(height * ratio);
            target.setTransform(ratio, 0, 0, ratio, 0, 0);
            target.font = Math.floor(cellHeight + 0.6) + "px Consolas, monospace";
            target.textAlign = "center";
            target.textBaseline = "middle";
        }

        staticDepth = new Float32Array(columns * rows);
        staticInk = new Uint32Array(columns * rows);
        depth = new Float32Array(staticDepth.length);
        ink = new Uint32Array(staticInk.length);
        updateRouteMesh();
        renderStreet(scrollPosition());
    }

    function renderStreet(travel) {
        if (!width) return;
        position = travel;
        projection = camera(travel);
        for (const block of pendingLots) {
            if (block.far < minimumZ || block.near > maximumZ) continue;
            block.build();
            pendingLots.delete(block);
        }
        if (city.length) measureStreet();
        const showJunction = junctionZ - 6 < maximumZ && junctionZ + 6 > minimumZ;
        if (!scene.hasAttribute("data-ready")) scene.dataset.ready = "true";
        if (gpu) {
            gpu.draw({travel, scale, incline, roadEdge, first: Math.floor(minimumZ / chunkLength),
                last: Math.floor(maximumZ / chunkLength), walkers: movingPeople(), lights: streetLights(),
                crossStreet: showJunction
                    ? [sideRoad.sidewalkWidth, junctionZ, sideRoad.halfWidth, sideRoad.cornerRadius] : [0, 0, 0, 0]});
            return;
        }
        staticDepth.fill(0);
        staticInk.fill(0);
        const personDepth = depth;
        const personInk = ink;
        depth = staticDepth;
        ink = staticInk;
        rasterize(visibleStreet(), showJunction ? writeJunctionCell : writeCell);
        rasterize(routeMesh, writeCell);

        backdropContext.fillStyle = colors.background;
        backdropContext.fillRect(0, 0, width, height);
        for (let index = 0; index < ink.length; index++) drawCell(backdropContext, index);
        for (const [px, py, radius, brightness] of streetLights()) {
            const glow = backdropContext.createRadialGradient(px, py, 0, px, py, radius);
            glow.addColorStop(0, "rgba(" + colors.glow + "," + brightness + ")");
            glow.addColorStop(0.55, "rgba(" + colors.glow + "," + brightness * 0.22 + ")");
            glow.addColorStop(1, "rgba(" + colors.glow + ",0)");
            backdropContext.fillStyle = glow;
            backdropContext.fillRect(px - radius, py - radius, radius * 2, radius * 2);
        }
        depth = personDepth;
        ink = personInk;
        drawPeople();
    }

    function streetLights() {
        const visible = [];
        const radius = Math.max(6, scale * 1.05);
        for (const [x, y, z] of lamps) {
            if (z < minimumZ || z > maximumZ || onSideRoad(x, z, y)) continue;
            const lamp = projection([x, y, z]);
            const foot = projection([x - Math.sign(x) * 0.31, 0, z]);
            visible.push([lamp[0] * cellWidth, lamp[1] * cellHeight, radius, 0.44],
                [foot[0] * cellWidth, foot[1] * cellHeight, radius * 1.72, 0.21]);
        }
        for (const [x, y, z, diameter, brightness] of shopLights) {
            if (z < minimumZ || z > maximumZ || onSideRoad(x, z, y)) continue;
            const lamp = projection([x, y, z]);
            visible.push([lamp[0] * cellWidth, lamp[1] * cellHeight, radius * diameter, brightness]);
        }
        return visible;
    }

    function sidewalkX(walker, z) {
        const side = Math.sign(walker.x);
        const center = Math.abs(walker.x);
        const clearance = walker.baskets ? 0.45 : 0.35;
        const reach = walker.baskets ? 1.18 : 0.5;
        const curb = roadEdge + clearance;
        const frontage = houseLine - clearance;
        let inner = curb;
        let outer = frontage;
        for (const obstacle of sidewalkObstacles[side < 0 ? 0 : 1]) {
            const distance = Math.abs(z - obstacle.z) - obstacle.halfLength - reach;
            if (distance >= 0.85) continue;
            const t = Math.max(0, 1 - Math.max(0, distance) / 0.85);
            const influence = t * t * (3 - 2 * t);
            if (obstacle.x < roadEdge + 1.2) {
                const edge = obstacle.x + obstacle.halfWidth + clearance;
                inner = Math.max(inner, curb + (edge - curb) * influence);
            } else {
                const edge = obstacle.x - obstacle.halfWidth - clearance;
                outer = Math.min(outer, frontage + (edge - frontage) * influence);
            }
        }
        return side * Math.max(inner, Math.min(outer, center));
    }

    function movingPeople() {
        const moving = [];
        for (const [index, walker] of people.entries()) {
            if (walker.z < minimumZ - 6 || walker.z > maximumZ + 6) continue;
            const speed = 0.19 + scatter(index, 62) * 0.06;
            const phase = elapsed * speed + index;
            const pace = Math.cos(phase);
            const gait = {phase: elapsed * 8.3 + index * 1.7, direction: Math.sign(pace),
                stride: Math.abs(pace) * (walker.baskets ? 0.26 : 0.31)};
            const z = walker.z + Math.sin(phase) * 4.4;
            const x = sidewalkX(walker, z);
            if (onSideRoad(x, z)) continue;
            let rimLight = 0;
            if (walker.baskets) {
                for (const stall of foodStalls) {
                    if (stall.side === Math.sign(x)) rimLight = Math.max(rimLight, 1 - Math.abs(stall.z - z) / 2.8);
                }
            }
            person(moving, x, z, walker.shirt,
                walker.hat, gait, walker.baskets, rimLight);
        }
        return moving;
    }

    function drawPeople() {
        if (!projection) return;
        depth.set(staticDepth);
        ink.set(staticInk);
        context.drawImage(backdrop, 0, 0, canvas.width / ratio, canvas.height / ratio);
        const touched = new Set();
        rasterize(movingPeople(), (x, y, distance, polygon) => {
            const index = writeCell(x, y, distance, polygon);
            if (index >= 0) touched.add(index);
        });
        for (const index of touched) drawCell(context, index);
    }

    function scrollStride() {
        const pageTravel = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        return Math.max(scale * incline, pageTravel / (streetEnd - origin - 60));
    }

    function scrollPosition() {
        return origin + Math.max(0, window.scrollY) / scrollStride();
    }

    function updateMotion() {
        cancelAnimationFrame(frameId);
        previousFrame = 0;
        renderStreet(scrollPosition());
        if (!document.hidden) frameId = requestAnimationFrame(animate);
    }

    function animate(now) {
        const delta = previousFrame ? now - previousFrame : 0;
        const current = scrollPosition();
        const difference = current - position;
        const moved = Math.abs(difference) > 0.002;
        const softerMotion = reducedMotion.matches;
        const interval = gpu ? (moved ? 15 : softerMotion ? 65 : 31) : (moved ? 48 : 100);
        if (delta >= interval || !previousFrame) {
            elapsed += Math.min(delta, 130) * (softerMotion ? 0.0004 : 0.001);
            previousFrame = now;
            if (gpu) {
                const ease = softerMotion || Math.abs(difference) > 1.7 ? 1 : 1 - Math.exp(-delta / 21);
                renderStreet(Math.abs(difference) < 0.01 ? current : position + difference * ease);
            } else if (moved) renderStreet(current);
            else drawPeople();
        }
        frameId = requestAnimationFrame(animate);
    }

    buildStreet();
    measureStreet();
    if (gpu) {
        gpu.load(blocks, materials);
        scene.dataset.renderer = "webgl";
    } else scene.dataset.renderer = "canvas";
    resize();
    reducedMotion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateMotion);
    window.addEventListener("pageshow", event => { if (event.persisted) updateMotion(); });
    new ResizeObserver(resize).observe(scene);
    if (finale) {
        const observer = new ResizeObserver(() => {
            if (updateRouteMesh()) renderStreet(scrollPosition());
        });
        observer.observe(finale.closest("main"));
    }
    if (!document.hidden) frameId = requestAnimationFrame(animate);
})();
