function grain(x, y) {
    const seed = Math.imul(x + 43, 374761393) + Math.imul(y + 83, 668265263);
    return ((Math.imul(seed ^ (seed >>> 13), 1274126177) ^ (seed >>> 16)) >>> 0) / 4294967295;
}

function bevel(mask, width, height, radius) {
    const relief = new Float32Array(width * height);
    for (let i = 0; i < relief.length; i++) relief[i] = mask[i * 4 + 3] < 128 ? 0 : radius;

    // Measure the distance inside the silhouette to form the raised letter's edge.
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const i = y * width + x;
            relief[i] = Math.min(relief[i], relief[i - 1] + 1, relief[i - width] + 1,
                relief[i - width - 1] + Math.SQRT2, relief[i - width + 1] + Math.SQRT2);
        }
    }
    for (let y = height - 2; y > 0; y--) {
        for (let x = width - 2; x > 0; x--) {
            const i = y * width + x;
            relief[i] = Math.min(relief[i], relief[i + 1] + 1, relief[i + width] + 1,
                relief[i + width + 1] + Math.SQRT2, relief[i + width - 1] + Math.SQRT2);
        }
    }
    return relief;
}

function shadeFace(mask, width, height, ratio) {
    const relief = bevel(mask, width, height, ratio * 0.78);
    const face = new ImageData(width, height);
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const i = y * width + x;
            const pixel = i * 4;
            const coverage = mask[pixel + 3];
            if (!coverage) continue;

            const dx = (relief[i + 1] - relief[i - 1]) * 0.51;
            const dy = (relief[i + width] - relief[i - width]) * 0.51;
            const light = (0.76 + dx * 0.41 + dy * 0.5) / Math.hypot(dx, dy, 1);
            const fine = grain(x, y);
            const mottling = grain(Math.floor(x / 4), Math.floor(y / 4));
            const pore = fine < 0.052 ? -43 : 0;
            const tone = 162 + (light - 0.76) * 112 + (fine - 0.5) * 43 + (mottling - 0.5) * 30 + pore;
            face.data[pixel] = tone + 6;
            face.data[pixel + 1] = tone + 3;
            face.data[pixel + 2] = tone - 3;
            face.data[pixel + 3] = coverage;
        }
    }
    return face;
}

function mountLettering(element) {
    const copy = element.querySelector(".street-concrete-copy");
    const canvas = document.createElement("canvas");
    const mask = document.createElement("canvas");
    const maskContext = mask.getContext("2d", {willReadFrequently: true});
    const context = canvas.getContext("2d");
    if (!maskContext || !context) return;

    canvas.className = "street-concrete-canvas";
    canvas.setAttribute("aria-hidden", "true");
    element.append(canvas);

    function render() {
        const bounds = copy.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const css = getComputedStyle(copy);
        const ratio = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
        const padding = 5 * ratio;
        const width = Math.ceil(bounds.width * ratio + padding * 2);
        const height = Math.ceil(bounds.height * ratio + padding * 2);
        canvas.width = mask.width = width;
        canvas.height = mask.height = height;
        canvas.style.width = width / ratio + "px";
        canvas.style.height = height / ratio + "px";

        const label = copy.textContent.trim().replace(/\s+/g, " ").toUpperCase();
        maskContext.font = css.fontWeight + " " + parseFloat(css.fontSize) * ratio + "px " + css.fontFamily;
        maskContext.letterSpacing = (parseFloat(css.letterSpacing) || 0) * ratio + "px";
        maskContext.textAlign = "center";
        const {fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent} = maskContext.measureText(label);
        const baseline = padding + (bounds.height * ratio + ascent - descent) / 2;
        maskContext.fillText(label, padding + bounds.width * ratio / 2, baseline);
        const bitmap = maskContext.getImageData(0, 0, width, height);

        maskContext.globalCompositeOperation = "source-in";
        maskContext.fillStyle = "#55524c";
        maskContext.fillRect(0, 0, width, height);
        context.shadowColor = "#000";
        context.shadowBlur = 2.3 * ratio;
        context.shadowOffsetX = 1.35 * ratio;
        context.shadowOffsetY = 2.5 * ratio;
        context.drawImage(mask, ratio * 0.55, ratio * 0.94);
        context.shadowColor = "transparent";
        for (let layer = Math.ceil(ratio * 1.85); layer > 0; layer--) {
            context.drawImage(mask, layer * 0.5, layer);
        }

        maskContext.putImageData(shadeFace(bitmap.data, width, height, ratio), 0, 0);
        context.drawImage(mask, 0, 0);
        element.setAttribute("data-concrete-rendered", "");
    }

    new ResizeObserver(render).observe(copy);
    window.addEventListener("resize", render);
    document.fonts.ready.then(render);
}

const approaching = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
        if (isIntersecting) {
            approaching.unobserve(target);
            mountLettering(target);
        }
    }
}, {rootMargin: "200px"});
document.querySelectorAll("[data-concrete-lettering]").forEach(element => approaching.observe(element));
