// Lay type along the carving itself. A fine curve can cross the nominal rows of
// the font without changing from a continuous moulding into a cloud of dots.
function engraving(ctx, size) {
    ctx.font = `600 ${size}px Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const advance = ctx.measureText("-").width;
    function stroke(path, length, color) {
        const steps = Math.max(2, Math.ceil(length / advance * 2));
        let last = path(0);
        let run = advance;
        ctx.fillStyle = color;
        for (let i = 1; i <= steps; i++) {
            const point = path(i / steps);
            const dx = point[0] - last[0];
            const dy = point[1] - last[1];
            run += Math.hypot(dx, dy);
            if (run >= advance) {
                const glyph = Math.abs(dy) < Math.abs(dx) * 0.34 ? "-" :
                    Math.abs(dx) < Math.abs(dy) * 0.45 ? "|" : dx * dy > 0 ? "\\" : "/";
                ctx.fillText(glyph, point[0], point[1]);
                run %= advance;
            }
            last = point;
        }
    }
    return {
        stroke,
        line(x, y, u, v, color) {
            stroke(t => [x + (u - x) * t, y + (v - y) * t], Math.hypot(u - x, v - y), color);
        },
        mark(x, y, glyph, color) {
            ctx.fillStyle = color;
            ctx.fillText(glyph, x, y);
        }
    };
}

function pilaster(ink, w, h, p) {
    const mid = w / 2;
    const cap = Math.min(w * 0.78, h * 0.25);
    const foot = Math.min(w * 0.48, h * 0.16);
    const slim = w < 30;
    const fillet = (y, half, color) => ink.line(mid - half * w, y, mid + half * w, y, color);

    // Abacus above and attic base below. The base has two rolls with a recessed scotia.
    for (const [level, half, color] of [[0.06, .48, p.taupe], [.12,.48,p.cognac],
        [.18,.43,p.walnut],[.77,.32,p.cognac],[.85,.35,p.taupe],[.94,.34,p.walnut]]) {
        fillet(level * cap, half, color);
    }
    for (const [level, half, color] of [[0,.31,p.walnut],[.11,.34,p.taupe],[.20,.36,p.cognac],
        [.32,.32,p.walnut],[.48,.36,p.cognac],[.58,.41,p.taupe],[.69,.43,p.walnut],
        [.81,.46,p.cognac],[.97,.47,p.walnut]]) fillet(h - foot + level * foot, half, color);

    // Each flute ends in a round arch. The bright lip is consistently to the left.
    const count = slim ? 1 : 5;
    const pitch = w * 0.54 / count;
    const top = cap + Math.min(7, w * .07);
    const bottom = h - foot - 4;
    for (let i = 0; i < count; i++) {
        const cx = mid + (i - (count - 1) / 2) * pitch;
        const r = pitch * .32;
        ink.line(cx - r, top, cx - r, bottom, i < count / 2 ? p.cognac : p.walnut);
        ink.line(cx + r, top, cx + r, bottom, p.ink);
        ink.stroke(t => [cx - r * Math.cos(Math.PI * t), top - r * Math.sin(Math.PI * t)], r * Math.PI, p.taupe);
    }
    if (slim) return;

    // Ionic volutes spring from one cushion and turn inward on opposite sides.
    const cy = cap * .44;
    for (const side of [-1, 1]) {
        const cx = mid + side * w * .30;
        const volute = t => {
            const a = t * Math.PI * 2.45;
            const r = w * .146 * (1 - .90 * t);
            return [cx + side * Math.sin(a) * r, cy - Math.cos(a) * r];
        };
        ink.stroke(volute, w * .77, p.brass);
        ink.mark(cx, cy, "o", p.cognac);
        ink.line(mid, cy - w * .146, cx, cy - w * .146, p.taupe);
        ink.line(cx + side * w * .09, cy + w * .085, mid + side * w * .28, cap * .74, p.walnut);
    }
    for (let i = -1; i <= 1; i++) {
        const x = mid + i * w * .105;
        ink.stroke(t => [x - Math.cos(t * Math.PI) * w * .038,
            cap * (.51 + .14 * Math.sin(t * Math.PI))], w * .23, p.cognac);
    }
}

function shell(ink, x, y, radius, depth, p) {
    // A fan cut into the walnut frieze. The scallops and ribs share a hinge.
    const tip = a => [x + radius * Math.sin(a), y - depth * Math.cos(a)];
    for (let k = -4; k <= 4; k++) {
        const a = k * .30;
        const [u, v] = tip(a);
        ink.line(x + (u - x) * .17, y - depth * .13, u, v, k <= 0 ? p.brass : p.cognac);
        if (k < 4) {
            ink.stroke(t => {
                const [sx, sy] = tip(a + .30 * t);
                return [sx, sy - depth * .13 * Math.sin(Math.PI * t)];
            }, radius * .4, p.taupe);
        }
    }
    ink.line(x - radius * .17, y + 1, x + radius * .17, y + 1, p.cognac);
}

function horizontalMember(ink, w, h, crown, joints, p) {
    const rule = (level, color) => ink.line(1, h * level, w - 1, h * level, color);
    for (const [level, color] of [[.06,p.taupe],[.14,p.cognac],[.24,p.walnut],
        [.76,p.walnut],[.83,p.cognac],[.93,p.taupe]]) rule(level, color);
    const breaks = [0, ...joints, w];
    for (let i = 1; i < breaks.length; i++) {
        const left = breaks[i - 1] + 8;
        const right = breaks[i] - 8;
        const span = right - left;
        if (span < 42) continue;
        const middle = (right + left) / 2;
        const inset = Math.min(h * .14, span * .035);
        // Mitred ends make each recessed field terminate at its supporting post.
        for (const [end, sign] of [[left, 1],[right,-1]]) {
            ink.line(end, h * .49, end + sign * inset, h * .32, p.cognac);
            ink.line(end, h * .5, end + sign * inset, h * .69, p.walnut);
        }
        ink.line(left + inset, h * .32, right - inset, h * .32, p.walnut);
        ink.line(left + inset, h * .69, right - inset, h * .69, p.cognac);
        if (crown && span > 120) {
            if (Math.abs(middle - w / 2) < 3) {
                shell(ink, middle, h * .67, Math.min(34, h * .65), h * .38, p);
            }
            // Paired laurel sprigs at the ends; leave the middle of the rail quiet.
            const length = Math.min(span * .27, h * 1.65);
            for (const [end, sign] of [[left,1],[right,-1]]) {
                const root = end + sign * (inset + 5);
                const stem = t => [root + sign * length * t, h * (.56 - .095 * Math.sin(t * Math.PI))];
                ink.stroke(stem, length, p.taupe);
                for (let leaf = 1; leaf <= 5; leaf++) {
                    const fraction = leaf / 6.5;
                    const [x,y] = stem(fraction);
                    const lift = (leaf % 2 ? -1 : 1) * h * (.085 - fraction * .03);
                    ink.stroke(t => [x + sign * length * .15 * t,
                        y + lift * (t + .42 * Math.sin(t * Math.PI))], length * .2, p.cognac);
                }
            }
        }
    }
    for (const x of joints) {
        const r = Math.min(4.5, h * .14);
        for (const side of [-1,1]) {
            ink.line(x - r, h * .5, x, h * .5 + side * r, p.taupe);
            ink.line(x, h * .5 + side * r, x + r, h * .5, p.cognac);
        }
    }
}

export function drawWoodwork(canvas, w, h, surface, p) {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    const ink = engraving(ctx, w < 30 ? 3 : 3.8);
    if (surface === "column") {
        pilaster(ink, w, h, p);
    } else {
        const shelf = canvas.closest(".library-shelf") || canvas.closest(".library-bookcase").querySelector(".library-shelf");
        const origin = canvas.getBoundingClientRect().left;
        const joints = Array.from(shelf.querySelectorAll(".library-column"), post => {
            const rect = post.getBoundingClientRect();
            return rect.left + rect.width / 2 - origin;
        });
        horizontalMember(ink, w, h, surface === "crown", joints, p);
    }
}
