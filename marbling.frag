#version 300 es
precision highp float;

uniform vec2 u_resolution;
uniform float u_time; // Seconds. The animation repeats every 20 seconds.
uniform int u_band_style; // 0 keeps the gold in the pigment and skips the broad bands.

// Zero offsets give the tuned default look, including when the shader is used on its own.
struct Tuning {
    vec2 center;
    float goldEye;
    float goldRed;
    float blobSize;
    float seamBrightness;
    float twist;
    float motion;
    float eyeSize;
    float twistReach;
    float turbulence;
    float blobMerge;
    float seamWidth;
    float seamActivity;
    float grain;
    float gloss;
    float warmth;
    float shadowDepth;
    float goldThreshold;
};
uniform Tuning u_tuning;
uniform vec3 u_palette_offsets[11];
out vec4 fragColor;

const int BAND_OFF = 0;
const int BAND_POCKETS = 1;
const int BAND_SEAMS = 2;
const float TAU = 6.28318530718;

vec2 rotate(vec2 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

vec2 hash2(vec2 key) {
    vec3 p = fract(key.xyx * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.xx + p.yz) * p.zy);
}

struct NoiseSample {
    float value;
    vec2 gradient;
};

NoiseSample sampleNoise(vec2 p) {
    vec2 grid = floor(p);
    vec2 local = fract(p);
    vec2 t = local * local * (3.0 - 2.0 * local);
    vec2 slope = 6.0 * local * (1.0 - local);
    float bottomLeft = hash2(grid).x;
    float bottomRight = hash2(grid + vec2(1.0, 0.0)).x;
    float topLeft = hash2(grid + vec2(0.0, 1.0)).x;
    float topRight = hash2(grid + 1.0).x;
    float low = mix(bottomLeft, bottomRight, t.x);
    float high = mix(topLeft, topRight, t.x);
    vec2 gradient = slope * vec2(mix(bottomRight - bottomLeft, topRight - topLeft, t.y), high - low);
    return NoiseSample(mix(low, high, t.y), gradient);
}

float noise(vec2 p) {
    return sampleNoise(p).value;
}

struct Blobs {
    float density;
    float tone;
};

Blobs pigmentBlobs(vec2 p) {
    vec2 grid = floor(p);
    vec2 local = fract(p);
    float density = 0.0;
    float tint = 0.0;

    // The falloff ends before the next ring of grid sites. Neighboring
    // contributions add together, so pools can fuse into rounded lobes.
    for (int y = -1; y <= 1; ++y) {
        for (int x = -1; x <= 1; ++x) {
            vec2 offset = vec2(x, y);
            vec2 seed = hash2(grid + offset);
            vec2 delta = offset + 0.17 + 0.66 * seed - local;
            float radius = mix(0.65, 1.14, fract(dot(seed, vec2(5.43, 9.17))));
            float falloff = max(0.0, 1.0 - dot(delta, delta) / (radius * radius));
            float mass = falloff * falloff * falloff;
            density += mass;
            tint += mass * (fract(dot(seed, vec2(3.12, 4.51))) - 0.5);
        }
    }
    return Blobs(density, 0.5 + tint / max(density, 0.08));
}

float hairline(float contour, float width, vec2 coordinates, float widthScale) {
    // The local footprint keeps a stretched seam thin and a subpixel seam stable.
    float footprint = max(length(dFdx(coordinates)), length(dFdy(coordinates)));
    float pixel = max(fwidth(contour), max(0.00001, 0.24 * footprint));
    float halfWidth = min(width, 0.52 * pixel) * (1.0 + u_tuning.seamWidth) * widthScale;
    float aa = 0.60 * pixel;
    float edge = abs(contour);
    return smoothstep(-aa, aa, edge + halfWidth) - smoothstep(-aa, aa, edge - halfWidth);
}

void main() {
    float shortSide = min(u_resolution.x, u_resolution.y);
    // UVs put the eye 46% from the left and 57% down, independent of aspect.
    vec2 center = vec2(0.46, 0.43) + u_tuning.center;
    vec2 p = (gl_FragCoord.xy - u_resolution * center) / shortSide;
    float radius = length(p);
    float innerFlow = 1.0 - smoothstep(0.04, 0.85, radius);
    float phase = TAU * (mod(u_time, 20.0) / 20.0);
    vec2 cycle = vec2(cos(phase), sin(phase));
    vec2 travelingWave = rotate(cycle, -8.0 * radius);

    // Nearby layers shear past each other. The motion is a traveling wave
    // through the material coordinates, with no accumulated rotation.
    float shear = (0.013 + 0.162 * innerFlow) * travelingWave.y;
    shear += (0.010 + 0.042 * innerFlow) * dot(travelingWave, p / (radius + 0.08));
    float motion = 1.0 + u_tuning.motion;
    float twist = 3.28 * (1.0 + u_tuning.twist);
    float twistDecay = 3.78 / (1.0 + u_tuning.twistReach);
    vec2 flow = rotate(p, twist * exp(-twistDecay * radius) + shear * motion);
    const float currentFrequency = 4.2;
    const float currentDisplacement = 0.132;
    NoiseSample currentX = sampleNoise(flow * currentFrequency + vec2(8.7, 2.3) + cycle * (0.13 * motion));
    NoiseSample currentY = sampleNoise(flow * currentFrequency + vec2(-3.8, 11.6) - cycle * (0.11 * motion));
    vec2 currents = vec2(currentX.value, currentY.value) - 0.5;
    vec2 eddies = vec2(
        noise(flow * 12.0 + currents + vec2(17.2, 5.1)),
        noise(flow * 12.0 - currents + vec2(3.1, 21.3))
    ) - 0.5;
    float warp = smoothstep(0.015, 0.18, radius) * (1.0 + u_tuning.turbulence);
    vec2 material = flow + warp * (currentDisplacement * currents + 0.029 * eddies);
    float r = length(material);

    // Uneven radial strata establish the flow. Pigment breaks inside them
    // at the scale of the cells, so the strata never become flat ribbons.
    float wash = noise(material * 6.4 + 0.82 * eddies + vec2(9.2, 12.4));
    float billows = noise(rotate(material, 0.74) * vec2(13.2, 9.8) + 0.95 * currents + vec2(8.1, 14.0));
    float folds = noise(material * 24.0 + 1.28 * eddies + vec2(5.7, 2.3));
    float basins = noise(material * 7.2 + 1.03 * eddies + vec2(21.3, 4.4));
    float strata = noise(vec2(r * 10.1 + 0.58 * wash, 7.3)
                       + material.yx * vec2(3.0, 6.8) + 0.39 * currents);
    vec2 fray = vec2(folds, noise(material * 32.0 + vec2(14.1, 2.6))) - 0.5;
    float blobScale = 1.0 / (1.0 + u_tuning.blobSize);
    vec2 pocketUV = rotate(material, 0.34) * vec2(43.0, 56.0) * blobScale + 0.95 * fray;
    vec2 laceUV = rotate(material, -0.47) * vec2(87.0, 107.0) * blobScale + 1.42 * fray + vec2(5.3, 12.4);
    vec2 grainUV = material * vec2(172.0, 192.0) * blobScale + 1.12 * fray + vec2(17.4, 5.3);
    Blobs pockets = pigmentBlobs(pocketUV);
    Blobs lace = pigmentBlobs(laceUV);
    Blobs grains = pigmentBlobs(grainUV);

    // The inverse warp packs pigment together where its gradient is positive.
    // The traveling shear changes that pressure locally as each fold passes.
    float compression = warp * currentDisplacement * currentFrequency
                      * (currentX.gradient.x + currentY.gradient.y);
    float shearOffset = dot(currents, vec2(5.8, -5.8)) + 2.1 * (eddies.x - eddies.y);
    vec2 seamWave = rotate(travelingWave, shearOffset);
    float pressure = 0.46 * compression + (0.34 + 0.35 * innerFlow) * seamWave.x;
    float seamActivity = (1.0 + u_tuning.seamActivity) * min(1.0, motion);
    float pocketStrain = seamActivity * clamp(pressure, -1.0, 1.0);
    float laceStrain = seamActivity * clamp(pressure + (0.17 + 0.22 * folds) * seamWave.y, -1.0, 1.0);

    // Vary the contours in material space. Fill and seam share the same
    // boundary, including when a narrow gap opens or two lobes meet.
    float pocketShape = pockets.density - mix(0.51, 0.69, strata) + u_tuning.blobMerge + 0.16 * pocketStrain;
    float laceShape = lace.density - mix(0.54, 0.70, wash) + u_tuning.blobMerge + 0.21 * laceStrain;
    float grainShape = grains.density - 0.62;
    float grainVisibility = smoothstep(355.0, 735.0, shortSide) * (1.0 + u_tuning.grain);
    float crown = smoothstep(-0.09, 0.39, pocketShape);
    float laceFill = smoothstep(-0.06, 0.31, laceShape);
    float poolDepth = 0.64 * crown + 0.36 * laceFill - 0.42;
    float pocketTone = mix(0.5, pockets.tone, crown);
    float laceTone = mix(0.5, lace.tone, laceFill);
    float grainTone = mix(0.5, grains.tone, grainVisibility * smoothstep(-0.04, 0.32, grainShape));

    float eyeSize = 1.0 + u_tuning.eyeSize;
    float coreShape = r + 0.064 * (wash - 0.5) + 0.031 * (billows - 0.5);
    float core = 1.0 - smoothstep(0.029 * eyeSize, 0.176 * eyeSize, coreShape);
    float eye = 1.0 - smoothstep(0.012 * eyeSize, 0.083 * eyeSize, r + 0.026 * (folds - 0.5));
    float outerLight = smoothstep(0.29, 0.78, r);
    float dyeFront = 0.49 * strata + 0.32 * wash + 0.19 * billows + 0.28 * core - 0.54 + u_tuning.warmth;
    float dye = dyeFront + 0.20 * (pocketTone - 0.5) + 0.13 * (laceTone - 0.5)
              + 0.10 * (folds - 0.5) + 0.050 * (grainTone - 0.5) + 0.070 * poolDepth;
    float thickness = 0.40 * basins + 0.27 * pocketTone + 0.20 * laceTone + 0.13 * billows;
    float transmission = 0.38 * wash + 0.29 * pocketTone + 0.19 * laceTone
                       + 0.14 * folds + 0.14 * outerLight + 0.12 * poolDepth;

    // The palette order also defines the color pickers in preview.js.
    vec3 black = vec3(6.0, 4.0, 13.0) / 255.0 + u_palette_offsets[0];
    vec3 deepBlue = vec3(17.0, 16.0, 103.0) / 255.0 + u_palette_offsets[1];
    vec3 cobalt = vec3(22.0, 58.0, 226.0) / 255.0 + u_palette_offsets[2];
    vec3 turquoise = vec3(0.0, 188.0, 241.0) / 255.0 + u_palette_offsets[3];
    vec3 cyan = vec3(27.0, 237.0, 248.0) / 255.0 + u_palette_offsets[4];
    vec3 violet = vec3(104.0, 28.0, 160.0) / 255.0 + u_palette_offsets[5];
    vec3 magenta = vec3(224.0, 16.0, 121.0) / 255.0 + u_palette_offsets[6];
    vec3 scarlet = vec3(247.0, 22.0, 33.0) / 255.0 + u_palette_offsets[7];
    vec3 orange = vec3(255.0, 105.0, 18.0) / 255.0 + u_palette_offsets[8];
    vec3 yellow = vec3(251.0, 225.0, 45.0) / 255.0 + u_palette_offsets[9];
    vec3 lightGreen = vec3(180.0, 241.0, 81.0) / 255.0 + u_palette_offsets[10];

    vec3 cool = mix(deepBlue, cobalt, smoothstep(0.21, 0.49, transmission));
    cool = mix(cool, turquoise, smoothstep(0.44, 0.71, transmission));
    cool = mix(cool, cyan, 0.81 * smoothstep(0.61, 0.88, transmission + 0.09 * strata));
    float blush = smoothstep(0.36, 0.69, 0.45 * billows + 0.31 * pocketTone + 0.24 * folds);
    vec3 warm = mix(violet, magenta, 0.20 + 0.80 * blush);
    float redInk = smoothstep(0.073, 0.28, dye + 0.081 * (laceTone - 0.5) + 0.099 * core);
    warm = mix(warm, scarlet, redInk);
    float embers = smoothstep(0.62, 0.84, 0.51 * folds + 0.27 * grainTone + 0.22 * billows);
    warm = mix(warm, orange, embers * redInk * (0.29 + 0.60 * core));
    vec3 color = mix(cool, violet, smoothstep(-0.059, 0.001, dye));
    color = mix(color, warm, smoothstep(-0.013, 0.051, dye));
    color = mix(color, mix(scarlet, orange, 0.39 * embers), 0.66 * eye);
    float ink = (1.0 - smoothstep(0.23, 0.40, thickness)) * (0.96 - 0.69 * eye);
    color = mix(color, black, min(1.0, ink * (1.0 + u_tuning.shadowDepth)));

    float polish = smoothstep(0.30, 0.79, 0.61 * folds + 0.39 * thickness);
    float pocketEdge = hairline(pocketShape, 0.045 + 0.032 * folds, pocketUV, 1.0 + 0.28 * pocketStrain);
    float laceEdge = hairline(laceShape, 0.043 + 0.036 * polish, laceUV, 1.0 + 0.32 * laceStrain);

    float film = 0.0;
    vec3 filmTint = vec3(0.0);
    if (u_band_style != BAND_OFF) {
        // The contact between pigment fields colors the stretched skin.
        float tension = noise(material * vec2(4.1, 5.3) + 0.85 * currents + vec2(5.3, 1.9));
        float pull = dot(p, vec2(0.71, 0.70)) / (radius + 0.077);
        float shoulder = smoothstep(0.12, 0.26, r) * (1.0 - smoothstep(0.42, 0.59, r));
        float confluence = shoulder * smoothstep(0.16, 0.75, pull);
        float stress = 0.64 * tension + 0.21 * wash + 0.15 * folds + 0.34 * confluence;
        float contact = 1.0 - smoothstep(0.010, 0.043 + 0.55 * fwidth(dyeFront), abs(dyeFront));
        film = contact * smoothstep(0.60, 0.83, stress) * (0.40 + 0.60 * confluence);
        film *= 0.61 + 0.39 * laceTone;
        filmTint = mix(lightGreen, yellow, smoothstep(-0.031, 0.012, dyeFront));
        filmTint = mix(filmTint, orange, 0.55 * smoothstep(0.012, 0.039, dyeFront));

        if (u_band_style == BAND_POCKETS) {
            // The underlying yellow shows in clumps where the pigment cells part.
            float pulledFront = dyeFront + 0.055 * (crown - 0.5) - 0.028 * (laceFill - 0.5);
            float width = mix(0.032, 0.073, 0.64 * folds + 0.36 * wash);
            float overlap = 1.0 - smoothstep(0.25 * width, width + 0.55 * fwidth(pulledFront), abs(pulledFront));
            float exposed = smoothstep(-0.12, 0.27, laceShape + 0.18 * (folds - 0.5));
            float pressure = smoothstep(0.55, 0.79, stress) * (0.30 + 0.70 * confluence);
            film = overlap * exposed * pressure;
            filmTint = mix(lightGreen, yellow, smoothstep(-0.036, 0.020, pulledFront));
            filmTint = mix(filmTint, orange, 0.57 * smoothstep(0.010, 0.062, pulledFront));
        } else if (u_band_style == BAND_SEAMS) {
            film = min(1.0, 1.40 * film) * max(0.92 * pocketEdge, laceEdge);
        }

        color = mix(color, filmTint, film);
    }

    // A soft clear coat sits over the backlit pigment, with the brighter
    // contrasts supplied by the membranes rather than full-surface gloss.
    float relief = 0.022 * basins + 0.012 * billows + 0.0025 * crown;
    vec2 slope = shortSide * vec2(dFdx(relief), dFdy(relief));
    vec3 normal = normalize(vec3(-slope, 1.0));
    float facing = max(0.0, dot(normal, normalize(vec3(-0.41, 0.36, 1.0))));
    float gloss = (0.058 * pow(facing, 9.0) + 0.14 * pow(facing, 32.0)) * polish;
    vec3 sheen = mix(vec3(0.41, 0.64, 0.99), vec3(1.0, 0.68, 0.66), redInk);
    color = mix(color, sheen, gloss * (1.0 + u_tuning.gloss));

    float recessedRim = 1.0 - smoothstep(0.024, 0.16, abs(pocketShape));
    vec3 rimTint = mix(deepBlue, violet, smoothstep(-0.02, 0.17, dye));
    color = mix(color, rimTint, recessedRim * (0.09 + 0.14 * transmission));
    float grainEdge = hairline(grainShape, 0.047, grainUV, 1.0) * grainVisibility;
    float seamStrain = mix(pocketStrain, laceStrain, 0.58);
    vec3 coolSeam = mix(cobalt, cyan, clamp(0.58 + 0.42 * polish + 0.35 * seamStrain, 0.0, 1.0));
    vec3 warmSeam = mix(magenta, mix(orange, yellow, embers), 0.44 + 0.56 * folds);
    float hotSeams = smoothstep(0.073, 0.24, dye) * (0.26 + 0.74 * core);
    vec3 seam = mix(coolSeam, warmSeam, hotSeams);
    seam = mix(seam, filmTint, 0.63 * film);
    float connected = 1.0 - (1.0 - 0.79 * pocketEdge) * (1.0 - 0.74 * laceEdge) * (1.0 - 0.36 * grainEdge);
    float cyanGain = 1.0 + 0.40 * seamStrain * (1.0 - hotSeams);
    float seamAmount = connected * (0.65 + 0.35 * polish) * (1.0 + u_tuning.seamBrightness) * cyanGain;
    color = mix(color, seam, min(1.0, seamAmount));

    // Gold collects around the eye and wherever the scarlet pigment is dense.
    // The existing pools and seams give the deposits their shape.
    float nearEye = 1.0 - smoothstep(0.14 * eyeSize, 0.29 * eyeSize, coreShape);
    float denseScarlet = smoothstep(0.43, 0.88, redInk - u_tuning.goldThreshold);
    float warmFold = smoothstep(0.008, 0.14, dyeFront);
    float goldDye = 0.46 * folds + 0.28 * billows + 0.26 * laceTone;
    float gold = max(nearEye, 0.95 * denseScarlet) * (1.0 - eye) * warmFold;
    gold *= smoothstep(0.49, 0.69, goldDye);
    float goldPool = smoothstep(0.025, 0.36, laceShape) * smoothstep(0.45, 0.68, laceTone);
    float goldSeam = max(0.71 * pocketEdge, laceEdge);
    vec3 goldTint = mix(orange, yellow, 0.55 + 0.45 * smoothstep(0.54, 0.73, goldDye));
    float goldStrength = 1.0 + mix(u_tuning.goldRed, u_tuning.goldEye, nearEye);
    color = mix(color, goldTint, min(1.0, gold * max(goldPool, goldSeam) * goldStrength));

    fragColor = vec4(color, 1.0);
}
