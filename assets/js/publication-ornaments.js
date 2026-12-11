export const ornamentState = {
    lamp: false,
    "music-box": false
};

const controls = new Map();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let musicMotion = { from: 0, to: 0, phase: 0, started: 0 };
let lampPullStarted = -Infinity;
let globeMotion = { from: 0.1, to: 0.1, started: 0, duration: 0 };
let globeTurning = false;
let audioContext;
let playback;

export function getMusicBoxMotion(now = performance.now()) {
    const elapsed = Math.max(0, now - musicMotion.started);
    const progress = reducedMotion.matches ? 1 : Math.min(1, elapsed / 540);
    const eased = progress ** 2 * (3 - 2 * progress);
    return {
        lid: musicMotion.from + (musicMotion.to - musicMotion.from) * eased,
        phase: musicMotion.phase + (musicMotion.to && !reducedMotion.matches ? elapsed * 0.0038 : 0),
        moving: !reducedMotion.matches && (musicMotion.to || (progress < 1 && musicMotion.from !== musicMotion.to))
    };
}

export function getLampPull(now = performance.now()) {
    const elapsed = Math.max(0, now - lampPullStarted);
    if (reducedMotion.matches || elapsed >= 620) return { drop: 0, sway: 0, moving: false };
    if (elapsed < 150) {
        const progress = elapsed / 150;
        return { drop: 19 * (1 - (1 - progress) ** 3), sway: -2 * progress, moving: true };
    }
    const release = (elapsed - 150) / 470;
    const spring = (1 - release) ** 2;
    return {
        drop: 19 * spring * Math.cos(release * 2.8 * Math.PI),
        sway: spring * (-2 * Math.cos(release * 3 * Math.PI) + 4 * Math.sin(release * 4 * Math.PI)),
        moving: true
    };
}

function updateOrnament(kind, value) {
    if (kind === "lamp") lampPullStarted = performance.now();
    if (kind === "music-box") {
        const now = performance.now();
        const { lid, phase } = getMusicBoxMotion(now);
        musicMotion = { from: lid, to: Number(value), phase: phase % (2 * Math.PI), started: now };
    }
    if (kind !== "globe") ornamentState[kind] = value;
    for (const [button, redraw] of controls.get(kind) || []) {
        if (kind === "lamp") button.setAttribute("aria-pressed", String(value));
        if (kind === "music-box") {
            const label = value ? "Stop Silent Night" : "Play Silent Night";
            button.setAttribute("aria-label", label);
            button.title = label;
        }
        redraw();
    }
}

export function getGlobeMotion(now = performance.now()) {
    const progress = globeMotion.duration ? Math.min(1, Math.max(0, now - globeMotion.started) / globeMotion.duration) : 1;
    const eased = 1 - (1 - progress) ** 3;
    const drift = globeTurning && !reducedMotion.matches ? (now - globeMotion.started) * 0.00024 : 0;
    return {
        angle: globeMotion.from + (globeMotion.to - globeMotion.from) * eased + drift,
        moving: progress < 1 || (globeTurning && !reducedMotion.matches)
    };
}

function spinGlobe(target, duration) {
    const now = performance.now();
    globeMotion = {
        from: getGlobeMotion(now).angle,
        to: target,
        started: now,
        duration: reducedMotion.matches ? 0 : duration
    };
    updateOrnament("globe");
}

function bindGlobe(button) {
    let drag;
    let suppressClick = false;
    const turn = amount => spinGlobe((globeTurning ? getGlobeMotion().angle : globeMotion.to) + amount, 330);

    button.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        const { angle } = getGlobeMotion();
        spinGlobe(angle, 0);
        drag = {
            id: event.pointerId,
            startX: event.clientX,
            startAngle: angle,
            lastX: event.clientX,
            lastTime: event.timeStamp,
            velocity: 0
        };
        button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", event => {
        if (drag?.id !== event.pointerId) return;
        const distance = event.clientX - drag.startX;
        if (!suppressClick && Math.abs(distance) < 4) return;
        suppressClick = true;
        const speed = (event.clientX - drag.lastX) / Math.max(8, event.timeStamp - drag.lastTime);
        drag.velocity = 0.45 * drag.velocity + 0.55 * speed;
        drag.lastX = event.clientX;
        drag.lastTime = event.timeStamp;
        spinGlobe(drag.startAngle + distance * 0.018, 55);
    });
    button.addEventListener("pointerup", event => {
        if (drag?.id !== event.pointerId) return;
        if (suppressClick && !reducedMotion.matches && event.timeStamp - drag.lastTime < 75) {
            const coast = Math.max(-1.1, Math.min(1.1, drag.velocity * 1.9));
            spinGlobe(globeMotion.to + coast, 480);
        }
        drag = undefined;
    });
    for (const name of ["pointercancel", "lostpointercapture"]) {
        button.addEventListener(name, () => { drag = undefined; });
    }
    button.addEventListener("click", event => {
        if (!suppressClick || event.detail === 0) turn(Math.PI / 5);
        suppressClick = false;
    });
    button.addEventListener("keydown", event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        turn((event.key === "ArrowLeft" ? -1 : 1) * Math.PI / 9);
    });
}

function stopMusicBox() {
    if (!playback) return;
    const { output, notes } = playback;
    playback = undefined;
    output.disconnect();
    for (const note of notes) note.stop();
    updateOrnament("music-box", false);
}

function playMusicBox() {
    if (playback) {
        stopMusicBox();
        return;
    }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audioContext ??= new Audio();
    const context = audioContext;
    const output = context.createGain();
    output.gain.value = 0.44;
    output.connect(context.destination);
    const notes = [];

    // Franz Xaver Gruber's melody, played by a pair of resonant tines.
    const melody = [
        [79, 3], [81, 1], [79, 2], [76, 6],
        [79, 3], [81, 1], [79, 2], [76, 6],
        [86, 4], [86, 2], [83, 6], [84, 4], [84, 2], [79, 6],
        [81, 4], [81, 2], [84, 3], [83, 1], [81, 2], [79, 3], [81, 1], [79, 2], [76, 6],
        [81, 4], [81, 2], [84, 3], [83, 1], [81, 2], [79, 3], [81, 1], [79, 2], [76, 6],
        [86, 4], [86, 2], [89, 3], [86, 1], [83, 2], [84, 6], [88, 6],
        [84, 2], [79, 2], [76, 2], [79, 3], [77, 1], [74, 2], [72, 9]
    ];
    let time = context.currentTime + 0.04;
    let finalTine;
    for (const [pitch, beats] of melody) {
        const frequency = 440 * 2 ** ((pitch - 69) / 12);
        for (const [ratio, volume, decay] of [[1, 0.24, 1.22], [2.77, 0.033, 0.36]]) {
            const tine = context.createOscillator();
            const envelope = context.createGain();
            tine.frequency.value = frequency * ratio;
            envelope.gain.setValueAtTime(0.0001, time);
            envelope.gain.exponentialRampToValueAtTime(volume, time + 0.009);
            envelope.gain.exponentialRampToValueAtTime(0.0001, time + decay);
            tine.connect(envelope);
            envelope.connect(output);
            tine.start(time);
            tine.stop(time + decay);
            notes.push(tine);
            if (ratio === 1) finalTine = tine;
        }
        time += beats * 0.265;
    }

    playback = { output, notes };
    updateOrnament("music-box", true);
    finalTine.onended = () => {
        if (playback?.output !== output) return;
        output.disconnect();
        playback = undefined;
        updateOrnament("music-box", false);
    };
    context.resume().catch(() => {
        if (playback?.output === output) stopMusicBox();
    });
}

export function setOrnamentDisplay(open) {
    const now = performance.now();
    const angle = getGlobeMotion(now).angle;
    globeMotion = { from: angle, to: angle, started: now, duration: 0 };
    globeTurning = open;
    updateOrnament("globe");
    if (ornamentState.lamp !== open) updateOrnament("lamp", open);
    if (open && !playback) playMusicBox();
    if (!open && playback) stopMusicBox();
}

export function registerOrnament(button, redraw) {
    if (!button) return;
    const kind = button.dataset.ornamentControl;
    if (!controls.has(kind)) controls.set(kind, []);
    controls.get(kind).push([button, redraw]);
    if (kind === "globe") bindGlobe(button);
    if (kind === "lamp") button.addEventListener("click", () => updateOrnament(kind, !ornamentState[kind]));
    if (kind === "music-box") button.addEventListener("click", playMusicBox);
}

