// The golden shell, cut eyelids, iris and pupil are all sampled on the same type grid.
const gold = ["#23180b", "#714b21", "#aa7936", "#d0a54b", "#f2cd72", "#fff1a5"];
const width = 32;
const height = 32;

function drawEye(context, open, gazeX, gazeY) {
    context.clearRect(0, 0, width, height);
    for (let row = -13; row <= 13; row++) {
        const y = row / 13;
        for (let col = -16; col <= 16; col++) {
            const x = col / 16;
            const radius = x * x + y * y;
            if (radius > 1) continue;
            const relief = Math.sqrt(1 - radius) - x * 0.48 - y * 0.75;
            let tone = Math.max(1, Math.min(5, Math.round(2.2 + relief * 1.8)));
            if (radius > 0.87) tone = y < 0 ? 4 : 1;
            let glyph = ".:ox8@"[tone];
            const arch = Math.cos(x * Math.PI / 2) ** 1.6;
            const crease = y - 0.16 * arch + 0.04;
            const lid = Math.abs(y + 0.045) - (0.025 + arch * 0.42);
            if (!open && (Math.abs(crease) < 0.067 || Math.abs(crease - 0.20) < 0.048)) {
                tone = 0;
                glyph = "@";
            } else if (open && lid < 0) {
                const u = (x - gazeX) / 0.33;
                const v = (y + 0.045 - gazeY) / 0.36;
                const iris = u * u + v * v;
                if (iris > 1 || iris < 0.20) continue;
                tone = iris > 0.85 ? 2 : Math.max(2, Math.min(5, Math.round(3.9 - u - v)));
                glyph = iris > 0.85 ? (u < 0 ? "(" : ")") : "oxO8@@"[tone];
            } else if (open && lid < 0.23) {
                tone = lid < 0.075 ? 0 : lid < 0.16 ? 5 : 1;
                glyph = lid < 0.075 ? "@" : "=";
            }
            context.fillStyle = gold[tone];
            context.fillText(glyph, width / 2 + x * 14.8, height / 2 + y * 14.2);
        }
    }
}

export function bindArtEye(onChange) {
    const button = document.querySelector("[data-art-eye]");
    if (!button) return;
    const canvas = button.querySelector("canvas");
    const revealHint = button.title;
    const context = canvas.getContext("2d");
    const scale = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.scale(scale, scale);
    context.font = "bold 2.1px Consolas, monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    let open = false;
    let activeTransition;
    let revision = 0;
    let gx = 0, gy = 0, tx = 0, ty = 0, frame;
    function paint() {
        frame = undefined;
        gx += (tx - gx) * 0.32;
        gy += (ty - gy) * 0.32;
        drawEye(context, open, gx, gy);
        if (open && Math.abs(gx - tx) + Math.abs(gy - ty) > 0.004) frame = requestAnimationFrame(paint);
    }
    function look(event) {
        if (!open || event.pointerType === "touch") return;
        const rect = button.getBoundingClientRect();
        const dx = event.clientX - rect.left - rect.width / 2;
        const dy = event.clientY - rect.top - rect.height / 2;
        const distance = Math.max(72, Math.hypot(dx, dy));
        tx = dx / distance * 0.22;
        ty = dy / distance * 0.13;
        if (frame === undefined) frame = requestAnimationFrame(paint);
    }
    button.addEventListener("click", () => {
        open = !open;
        const target = open;
        const change = ++revision;
        const root = document.documentElement;
        activeTransition?.skipTransition();
        button.setAttribute("aria-pressed", String(open));
        button.title = open ? "Return to reading view" : revealHint;
        if (open) window.addEventListener("pointermove", look, { passive: true });
        else window.removeEventListener("pointermove", look);
        cancelAnimationFrame(frame);
        gx = gy = tx = ty = 0;
        const apply = () => {
            if (change !== revision) return;
            document.body.classList.toggle("art-revealed", target);
            paint();
            onChange?.(target);
        };
        if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
            apply();
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
        root.style.setProperty("--eye-x", x + "px");
        root.style.setProperty("--eye-y", y + "px");
        root.style.setProperty("--eye-radius", radius + "px");
        root.classList.add("art-wipe");
        const transition = document.startViewTransition(apply);
        activeTransition = transition;
        // A second click can cancel the old snapshot before it is ready.
        transition.ready.catch(() => {});
        transition.finished.finally(() => {
            if (activeTransition !== transition) return;
            activeTransition = undefined;
            root.classList.remove("art-wipe");
        });
    });
    paint();
    button.hidden = false;
}
