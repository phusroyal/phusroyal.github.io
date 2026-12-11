const screenVertex = `#version 300 es
void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const worldVertex = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec2 pigment;
uniform vec2 viewport;
uniform float travel, scale, incline, roadEdge;
flat out vec2 surface;
out vec2 projectedGround;
out float groundZ;
out vec3 worldPoint;
void main() {
    vec3 p = position;
    p.z -= travel;
    float frontage = p.x > 0.0 ? 0.46 : 0.37;
    vec2 screen = vec2(-(p.x + clamp(p.x / roadEdge, -1.0, 1.0) * p.y * frontage), p.y * 0.58 - p.z * incline);
    gl_Position = vec4(screen * scale * 2.0 / viewport, -(p.z * 0.58 + p.y * incline) / 160.0, 1.0);
    surface = pigment;
    projectedGround = vec2(-screen.x, position.z - p.y * 0.58 / incline);
    groundZ = position.z;
    worldPoint = position;
}`;

const worldFragment = `#version 300 es
precision highp float;
precision highp int;
flat in vec2 surface;
in vec2 projectedGround;
in float groundZ;
in vec3 worldPoint;
uniform vec4 crossStreet;
uniform float roadEdge;
out vec4 cell;
void main() {
    if (crossStreet.z > 0.0) {
        float x = abs(projectedGround.x);
        float z = projectedGround.y - crossStreet.y;
        float walkway = crossStreet.x;
        if (z >= -crossStreet.z || groundZ >= crossStreet.y + crossStreet.z) discard;
        float radius = crossStreet.w;
        vec2 corner = vec2(x - roadEdge, -crossStreet.z - z);
        if (corner.y >= 0.0 && corner.x >= radius && corner.y <= walkway) discard;
        if (all(greaterThanEqual(corner, vec2(0.0))) && all(lessThanEqual(corner, vec2(radius)))
                && length(vec2(radius) - corner) >= radius - walkway) discard;
    }
    // Sample the surface grain in street coordinates, before camera travel.
    ivec3 p = ivec3(floor(worldPoint * vec3(3.0, 4.0, 4.0)));
    uint h = uint(p.x) * 1973u ^ uint(p.z) * 9277u ^ uint(p.y) * 7919u;
    h = (h ^ (h >> 11u)) * 2246822519u;
    cell = vec4(floor(surface.x), clamp(surface.y, 0.0, 1.0) * 255.0,
        round(fract(surface.x) * 128.0), float((h >> 8u) & 255u)) / 255.0;
}`;

const inkFragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D street, palette, symbols, atlas;
uniform vec2 resolution;
uniform vec3 background;
out vec4 pixel;
void main() {
    ivec2 grid = textureSize(street, 0);
    vec2 location = gl_FragCoord.xy / resolution * vec2(grid);
    ivec2 cell = clamp(ivec2(location), ivec2(0), grid - 1);
    vec4 ink = texelFetch(street, cell, 0);
    int material = int(round(ink.x * 255.0));
    if (material == 0) {
        pixel = vec4(background, 1.0);
        return;
    }
    int grain = int(round(ink.a * 255.0));
    float variation = 0.9 + ink.a * 0.2;
    int light = clamp(int(round(ink.y * variation * 15.0)), 1, 15);
    vec4 choices = texelFetch(symbols, ivec2(0, material), 0);
    int stroke = int(round(ink.b * 255.0));
    int code = (stroke > 0 ? stroke : int(round(choices[grain & 3] * 255.0))) - 32;
    vec2 part = fract(location);
    vec2 glyph = vec2(float(code % 16), float(code / 16)) + vec2(part.x, 1.0 - part.y);
    float mask = texture(atlas, glyph / vec2(16.0, 6.0)).a;
    vec3 glyphColor = texelFetch(palette, ivec2(light, material), 0).rgb;
    vec3 wash = texelFetch(palette, ivec2(light + 16, material), 0).rgb;
    pixel = vec4(mix(wash, glyphColor, mask), 1.0);
}`;

const glowVertex = `#version 300 es
layout(location = 0) in vec2 position;
layout(location = 1) in vec2 offset;
layout(location = 2) in float strength;
uniform vec2 viewport;
out vec2 relative;
out float brightness;
void main() {
    gl_Position = vec4(position / viewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
    relative = offset;
    brightness = strength;
}`;

const glowFragment = `#version 300 es
precision highp float;
uniform vec3 tint;
in vec2 relative;
in float brightness;
out vec4 pixel;
void main() {
    float falloff = max(0.0, 1.0 - length(relative));
    pixel = vec4(tint, brightness * falloff * falloff);
}`;

function makeProgram(gl, vertex, fragment, uniforms) {
    const program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
        return shader;
    });
    gl.linkProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return {program, uniforms: Object.fromEntries(uniforms.map(name => [name, gl.getUniformLocation(program, name)]))};
}

function glyphAtlas() {
    const atlas = document.createElement("canvas");
    atlas.width = 16 * 18;
    atlas.height = 6 * 24;
    const context = atlas.getContext("2d");
    context.font = "22px Consolas, monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#fff";
    for (let glyph = 0; glyph < 95; glyph++) {
        context.fillText(String.fromCharCode(32 + glyph), (glyph % 16 + 0.5) * 18, (Math.floor(glyph / 16) + 0.57) * 24);
    }
    return atlas;
}

function packMesh(polygons, materials) {
    let triangles = 0;
    let lines = 0;
    for (const {vertices} of polygons) {
        if (vertices.length === 2) lines += 2;
        else triangles += (vertices.length - 2) * 3;
    }

    const data = new Float32Array((triangles + lines) * 5);
    let triangleAt = 0;
    let lineAt = triangles * 5;
    const write = (at, vertex, paint, brightness, lift = 0) => {
        data[at] = vertex[0];
        data[at + 1] = vertex[1] + lift;
        data[at + 2] = vertex[2];
        data[at + 3] = paint;
        data[at + 4] = brightness;
        return at + 5;
    };
    for (const {vertices, paint, shade, stroke = 0} of polygons) {
        const brightness = shade * materials[paint - 1].strength;
        if (vertices.length === 2) {
            for (const vertex of vertices) lineAt = write(lineAt, vertex, paint + stroke / 128, brightness, 0.012);
            continue;
        }
        for (let i = 1; i < vertices.length - 1; i++) {
            triangleAt = write(triangleAt, vertices[0], paint, brightness);
            triangleAt = write(triangleAt, vertices[i], paint, brightness);
            triangleAt = write(triangleAt, vertices[i + 1], paint, brightness);
        }
    }
    return {data, triangles, lines};
}

export function createStreetRenderer(canvas) {
    const gl = canvas.getContext("webgl2", {alpha: false, antialias: false, depth: false});
    if (!gl) return null;
    // The geometry pass stores exact glyph codes in 8-bit colour channels.
    gl.disable(gl.DITHER);
    const world = makeProgram(gl, worldVertex, worldFragment, ["viewport", "travel", "scale", "incline", "roadEdge", "crossStreet"]);
    const ink = makeProgram(gl, screenVertex, inkFragment, ["street", "palette", "symbols", "atlas", "resolution", "background"]);
    const glow = makeProgram(gl, glowVertex, glowFragment, ["viewport", "tint"]);
    const chunks = new Map();
    const framebuffer = gl.createFramebuffer();
    const depth = gl.createRenderbuffer();
    const atlas = makeTexture(gl.LINEAR);
    const street = makeTexture(gl.NEAREST);
    const symbols = makeTexture(gl.NEAREST);
    const palette = makeTexture(gl.NEAREST);
    const pedestrians = gl.createBuffer();
    const routeBuffer = gl.createBuffer();
    const glowBuffer = gl.createBuffer();
    const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    let blocks, materials, colors, width, height, columns, rows, routeMesh;

    function makeTexture(filter) {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, parameter, filter);
        for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
        return texture;
    }

    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glyphAtlas());

    function load(streetBlocks, pigments) {
        blocks = streetBlocks;
        materials = pigments;
        const table = new Uint8Array((pigments.length + 1) * 4);
        for (const [index, {glyphs}] of pigments.entries()) {
            for (let slot = 0; slot < 4; slot++) table[(index + 1) * 4 + slot] = glyphs.charCodeAt(slot % glyphs.length);
        }
        gl.bindTexture(gl.TEXTURE_2D, symbols);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, pigments.length + 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, table);
    }

    function recolor(nextColors) {
        colors = nextColors;
        const table = new Uint8Array((materials.length + 1) * 32 * 4);
        for (let index = 1; index <= materials.length; index++) {
            for (let level = 0; level < 16; level++) {
                const {foreground, fill} = colors.palette[index * 16 + level];
                table.set(foreground, (index * 32 + level) * 4);
                table.set(fill, (index * 32 + level + 16) * 4);
            }
        }
        gl.bindTexture(gl.TEXTURE_2D, palette);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 32, materials.length + 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, table);
    }

    function resize(size) {
        ({width, height, columns, rows} = size);
        canvas.width = Math.round(width * size.ratio);
        canvas.height = Math.round(height * size.ratio);
        gl.bindTexture(gl.TEXTURE_2D, street);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, columns, rows);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, street, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }

    function setRouteMesh(polygons) {
        const mesh = packMesh(polygons, materials);
        gl.bindBuffer(gl.ARRAY_BUFFER, routeBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
        routeMesh = {buffer: routeBuffer, triangles: mesh.triangles, lines: mesh.lines};
    }

    function drawMesh({buffer, triangles, lines}) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
        gl.drawArrays(gl.TRIANGLES, 0, triangles);
        if (lines) gl.drawArrays(gl.LINES, triangles, lines);
    }

    function drawBlock(id) {
        const polygons = blocks.get(id);
        if (!polygons) return;
        let chunk = chunks.get(id);
        if (!chunk || chunk.count !== polygons.length) {
            const mesh = packMesh(polygons, materials);
            const buffer = chunk ? chunk.buffer : gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
            chunk = {buffer, triangles: mesh.triangles, lines: mesh.lines, count: polygons.length};
            chunks.set(id, chunk);
        }
        drawMesh(chunk);
    }

    function drawGlows(lights) {
        const vertices = [];
        for (const [x, y, radius, brightness] of lights) {
            for (let i = 0; i < corners.length; i += 2) {
                const dx = corners[i];
                const dy = corners[i + 1];
                vertices.push(x + dx * radius, y + dy * radius, dx, dy, brightness);
            }
        }
        gl.useProgram(glow.program);
        gl.uniform2f(glow.uniforms.viewport, width, height);
        gl.uniform3fv(glow.uniforms.tint, colors.glowRGB);
        gl.bindBuffer(gl.ARRAY_BUFFER, glowBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
        for (let input = 0; input < 3; input++) {
            gl.enableVertexAttribArray(input);
            gl.vertexAttribPointer(input, input === 2 ? 1 : 2, gl.FLOAT, false, 20, input * 8);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 5);
        gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(2);
    }

    function draw({travel, scale, incline, roadEdge, first, last, walkers, lights, crossStreet}) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.viewport(0, 0, columns, rows);
        gl.clearColor(0, 0, 0, 1);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(world.program);
        gl.uniform2f(world.uniforms.viewport, width, height);
        gl.uniform1f(world.uniforms.travel, travel);
        gl.uniform1f(world.uniforms.scale, scale);
        gl.uniform1f(world.uniforms.incline, incline);
        gl.uniform1f(world.uniforms.roadEdge, roadEdge);
        gl.uniform4fv(world.uniforms.crossStreet, crossStreet);
        for (let id = first; id <= last; id++) drawBlock(id);
        gl.uniform4f(world.uniforms.crossStreet, 0, 0, 0, 0);
        if (routeMesh) drawMesh(routeMesh);
        if (walkers.length) {
            const mesh = packMesh(walkers, materials);
            gl.bindBuffer(gl.ARRAY_BUFFER, pedestrians);
            gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.DYNAMIC_DRAW);
            drawMesh({...mesh, buffer: pedestrians});
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(ink.program);
        for (const [unit, [name, texture]] of Object.entries([["street", street], ["palette", palette], ["symbols", symbols], ["atlas", atlas]])) {
            gl.activeTexture(gl.TEXTURE0 + Number(unit));
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(ink.uniforms[name], Number(unit));
        }
        gl.uniform2f(ink.uniforms.resolution, canvas.width, canvas.height);
        gl.uniform3fv(ink.uniforms.background, colors.backgroundRGB);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (lights.length) drawGlows(lights);
    }

    return {load, resize, recolor, setRouteMesh, draw};
}

