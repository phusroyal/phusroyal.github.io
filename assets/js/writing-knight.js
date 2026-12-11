// The standard-bearer is seen from the waist up behind the parapet.
// Two source rows per character preserve the profile of the original pennant.
const figure = [
    "  |\\_",
    "  |###%+---...           _.-~.",
    "  |########%xxooooo++~~''     '~-.",
    "  |#%xo+~~''",
    "  |",
    "  |",
    "  |",
    "  |",
    "  |",
    "  |",
    "  |",
    "  |             .---.",
    "  |            /#####\\",
    "  |           |#######|",
    "  |           |#######|",
    "  o)          |#######|",
    " (#)          |#######|",
    "  #)       .--%#######%--.",
    "  \\#\\   .-x###############%\\",
    "   \\#xx%####################\\",
    "  | %########################\\",
    "  |  \\%#######################)",
    "  |    %######################|",
    "  |    %#####################/",
    "  |   /#####################/",
    "  |  /#####################/",
    "  | /#####################/"
];

const columns = Math.max(...figure.map(line => line.length));

export function placeKnight(center, baseline, leftEdge, rightEdge, height) {
    const pitch = Math.min(height / figure.length, (rightEdge - leftEdge) * 1.48 / columns);
    const step = pitch * .5;
    const top = baseline - figure.length * pitch;
    const left = Math.max(leftEdge, Math.min(center - 18 * step, rightEdge - columns * step));
    return {
        occlude(ctx) {
            ctx.fillStyle = "#100f0e";
            figure.forEach((line, row) => {
                for (const match of line.matchAll(/\S+/g)) {
                    ctx.fillRect(left + match.index * step, top + row * pitch, match[0].length * step, pitch + .15);
                }
            });
        },
        draw(ctx, exposed) {
            ctx.save();
            ctx.globalAlpha = 1;
            ctx.font = "bold " + pitch * 1.05 + 'px Consolas, monospace';
            figure.forEach((line, row) => {
                for (let col = 0; col < line.length; col++) {
                    const glyph = line[col];
                    const x = left + (col + .5) * step;
                    const y = top + (row + .5) * pitch;
                    if (glyph === " " || !exposed(x, y)) continue;
                    ctx.fillStyle = glyph === "#" ? "#292928" : "#4d4a43";
                    ctx.fillText(glyph, x, y);
                }
            });
            ctx.restore();
        }
    };
}
