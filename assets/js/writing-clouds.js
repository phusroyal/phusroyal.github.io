import { clamp, textCanvas } from "./writing-gatehouse.js";

// Coordinates describe a whole formation. Rounded bodies use a center and
// two radii. A wisp also has a slope and a bend along the wind direction.
const cumulus = { bodies: [
    [-.70, .20, .25, .20], [-.42, .34, .39, .38], [.14, .47, .39, .57],
    [.50, .30, .30, .33], [.74, .16, .19, .17], [-.08, .20, .35, .29]
] };
const cirrus = { wisps: [
    [-.12, .46, .84, .075, .19, .48], [.24, .29, .66, .067, .28, .32],
    [-.48, .63, .42, .046, .13, .32], [.50, .16, .37, .045, .18, .16]
] };
const floccus = { bodies: [
    [-.81, .22, .12, .13], [-.51, .40, .15, .20], [-.31, .48, .14, .25],
    [.08, .31, .18, .26], [.29, .37, .15, .27], [.71, .14, .18, .11]
] };
const anvil = {
    bodies: [[-.51, .28, .36, .28], [-.28, .47, .32, .47], [-.03, .41, .26, .37], [.17, .30, .24, .23]],
    wisps: [[.18, .72, .76, .13, .08, .06], [.64, .75, .32, .052, .08, .04]]
};
const rolls = { wisps: [
    [-.17, .60, .75, .12, -.16, .13], [-.02, .38, .85, .105, -.14, .16],
    [.27, .15, .55, .077, -.11, .13]
] };

const banks = [
    { x: .59, base: .145, width: 1.18, height: .114, spacing: 1.61, speed: .022, strength: 1, forms: [cumulus, anvil, floccus, cirrus] },
    { x: .48, base: .353, width: 1.13, height: .080, spacing: 1.53, speed: .016, strength: .78, forms: [cirrus, floccus, rolls, anvil] },
    { x: .58, base: .500, width: 1.15, height: .066, spacing: 1.46, speed: .012, strength: .76, forms: [floccus, rolls, cumulus, cirrus] },
    { x: .12, base: .617, width: 1.30, height: .035, spacing: 1.68, speed: .009, strength: .38, forms: [rolls, cirrus, floccus] }
];

const smooth = value => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
};

// The same ink scale shades clear air, the cool undersides and sunlit crowns.
const stops = [[56, 134, 174], [101, 162, 191], [152, 184, 201], [185, 203, 212], [215, 220, 218], [241, 234, 215]];
const inks = Array.from({ length: 96 }, (_, i) => {
    const value = i / 95 * (stops.length - 1);
    const k = Math.min(Math.floor(value), stops.length - 2);
    const rgb = stops[k].map((c, j) => Math.round(c + (stops[k + 1][j] - c) * (value - k)));
    return "rgb(" + rgb.join(",") + ")";
});

function sliceBank(x, seconds, bank, aspect) {
    const relative = x - bank.x - seconds * bank.speed;
    const instance = Math.round(relative / bank.spacing);
    const u = 2 * (relative - instance * bank.spacing) / bank.width;
    if (Math.abs(u) > 1) return null;
    const form = bank.forms[((instance % bank.forms.length) + bank.forms.length) % bank.forms.length];
    const phase = instance * 2.43 + bank.base * 16;
    const h = bank.height * aspect * (1 + .10 * Math.sin(instance * 3.8));
    const base = bank.base + h * .14 * Math.sin(instance * 1.8);
    const slices = [];
    function add(parts, filament) {
        for (const [i, part] of parts.entries()) {
            const [x0, lift, rx, ry, slope, bend] = part;
            const breath = seconds * .093 + i * 1.75 + phase;
            const dx = (u - x0 - .033 * Math.sin(breath)) / rx;
            if (Math.abs(dx) >= 1) continue;
            const span = 1 - dx * dx;
            const radius = h * ry * (1 + .15 * Math.cos(breath * .84));
            let center = base - h * (lift + .05 * Math.sin(breath));
            let half = radius * Math.sqrt(span);
            if (filament) {
                center -= h * (dx * slope + dx * dx * bend + .10 * Math.sin(3 * dx + breath));
                half = radius * span;
            }
            const top = center - half;
            const bottom = center + half * (filament ? .85 : .55);
            const softness = Math.max(.002, Math.min(half * .49, .010));
            slices.push({ top, bottom, softness, depth: bottom - top, glint: .04 * (1 - dx), filament });
        }
    }
    if (form.bodies) add(form.bodies, false);
    if (form.wisps) add(form.wisps, true);
    return { base, slices, halo: .095 * bank.strength * smooth(1 - u * u), strength: bank.strength, h };
}

export function createCloudSky(width, height, step) {
    const ctx = textCanvas("writing-vista", width, height);
    const pitch = step * 1.4;
    const aspect = clamp(width / height / .21, .58, 1.08);
    const columns = [], rows = [];
    const glyphs = "ixsoaO0%#@";
    ctx.font = "600 " + step * 1.72 + 'px Consolas, "Liberation Mono", monospace';
    ctx.textAlign = "left";
    const advance = ctx.measureText("0").width;
    ctx.scale(step / advance, 1);

    // Keep every mark on its original cell as the weather passes through it.
    function addCell(x, y, dither) {
        const col = Math.floor(x / step), row = Math.floor(y / pitch);
        if (!columns[col]) columns[col] = { u: x / width };
        if (!rows[row]) rows[row] = { y, v: y / height, haze: smooth(y / height / .78), cells: [] };
        rows[row].cells.push({ col, dither });
    }

    function paint(seconds) {
        for (const column of columns) {
            column.air = Math.cos(3.2 * (column.u - seconds * .014));
            column.banks = banks.map(bank => sliceBank(column.u, seconds, bank, aspect)).filter(Boolean);
        }
        ctx.clearRect(0, 0, width * advance / step, height);
        for (const { y, v, haze, cells } of rows) {
            const light = Math.sin(v * 5.2 - seconds * .027);
            let run = "", start = 0, lastInk = -1;
            for (const { col, dither } of cells) {
                const column = columns[col];
                let tone = .073 + haze * .49 + column.air * light * (.025 + .048 * haze);
                for (const p of column.banks) {
                    const below = v - p.base;
                    if (below > .17 || below < -1.6 * p.h) continue;
                    tone += p.halo * smooth((below + .18 * p.h) / (.35 * p.h)) * smooth(1 - Math.max(0, below) / .16);
                    for (const s of p.slices) {
                        if (v <= s.top || v >= s.bottom) continue;
                        const cover = smooth((v - s.top) / s.softness) * smooth((s.bottom - v) / s.softness);
                        const lit = 1 - smooth((v - s.top) / s.depth);
                        const pearl = .63 + s.glint + .31 * lit;
                        tone += (pearl - tone) * cover * p.strength * (s.filament ? .78 : .96);
                    }
                }
                const value = clamp(tone, 0, 1);
                const ink = Math.round(value * (inks.length - 1));
                // Batch adjacent glyphs with the same ink into one monospace run.
                if (ink !== lastInk || col !== start + run.length) {
                    if (run) ctx.fillText(run, start * advance, y);
                    start = col;
                    lastInk = ink;
                    ctx.fillStyle = inks[ink];
                    run = "";
                }
                run += glyphs[Math.min(glyphs.length - 1, Math.floor(1.7 + 7.2 * value + dither * 1.1))];
            }
            if (run) ctx.fillText(run, start * advance, y);
        }
    }
    return { canvas: ctx.canvas, addCell, paint };
}
