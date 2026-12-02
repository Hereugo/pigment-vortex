import { GUI } from "./vendor/lil-gui.esm.min.js"; // lil-gui 0.21.0
import { addPresetControls, palette } from "./presets.js";

const canvas = document.querySelector("canvas");
const controlPanel = document.querySelector("#controls");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const loopSeconds = 20;

const tuningDefaults = {
  goldEye: 1,
  goldRed: 1,
  blobSize: 1,
  seamBrightness: 1,
  twist: 1,
  motion: 1,
  eyeSize: 1,
  twistReach: 1,
  turbulence: 1,
  blobMerge: 0,
  seamWidth: 1,
  seamActivity: 1,
  grain: 1,
  gloss: 1,
  warmth: 0,
  shadowDepth: 1,
  goldThreshold: 0.43,
};

const vertexSource = `#version 300 es
  void main() {
    // A single oversized triangle covers the entire canvas.
    const vec2 corners[3] = vec2[3](
      vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0)
    );
    gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

function addLookControls(gui, settings) {
  gui.add(settings, "goldEye", 0, 2, 0.01).name("Gold near eye");
  gui.add(settings, "goldRed", 0, 2, 0.01).name("Gold in red patches");
  gui.add(settings, "blobSize", 0.6, 1.75, 0.01).name("Blob size");
  gui.add(settings, "seamBrightness", 0, 2, 0.01).name("Seam brightness");
  gui.add(settings, "twist", 0, 2, 0.01).name("Twist");
  gui.add(settings, "motion", 0, 2, 0.01).name("Motion strength");

  const vortex = gui.addFolder("Vortex");
  vortex.add(settings, "centerX", 5, 95, 1).name("Center X (%)");
  vortex.add(settings, "centerY", 5, 95, 1).name("Center Y (%)");
  vortex.add(settings, "eyeSize", 0.5, 1.8, 0.01).name("Eye size");
  vortex.add(settings, "twistReach", 0.5, 1.8, 0.01).name("Twist reach");
  vortex.add(settings, "turbulence", 0, 1.8, 0.01).name("Turbulence");

  const texture = gui.addFolder("Texture and finish");
  texture.add(settings, "blobMerge", -0.2, 0.22, 0.01).name("Blob merging");
  texture.add(settings, "seamActivity", 0, 2, 0.01).name("Seam activity");
  texture.add(settings, "seamWidth", 0.5, 2, 0.01).name("Seam width");
  texture.add(settings, "grain", 0, 1, 0.01).name("Fine grain");
  texture.add(settings, "gloss", 0, 2.5, 0.01).name("Gloss");

  const colors = gui.addFolder("Palette");
  colors.add(settings, "warmth", -0.18, 0.18, 0.01).name("Warm–cool balance");
  colors.add(settings, "shadowDepth", 0, 1.5, 0.01).name("Dark-pocket depth");

  const gold = gui.addFolder("Gold and bands");
  gold.add(settings, "goldThreshold", 0.15, 0.65, 0.01).name("Red threshold");
  gold.add(settings, "bandStyle", {
    "Off (O3)": 0,
    "Broken pockets": 1,
    "Fine seams": 2,
    Original: 3,
  }).name("Band style");

  for (const [key, label] of palette) {
    const folder = key === "yellow" ? gold : colors;
    const colorControl = folder.addColor(settings, key).name(label);
    const picker = colorControl.$input;
    picker.tabIndex = 0;
    picker.removeAttribute("aria-labelledby");
    picker.setAttribute("aria-label", `Choose ${label.toLowerCase()}`);
  }
}

async function start() {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl) throw new Error("This preview requires a browser with WebGL 2 enabled.");

  const response = await fetch("./marbling.frag");
  if (!response.ok) throw new Error("Could not load marbling.frag.");
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, await response.text());
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  gl.useProgram(program);

  const options = new URLSearchParams(location.search);
  const bandStyles = ["off", "pockets", "seams", "current"];
  const startingLook = {
    ...tuningDefaults,
    centerX: 46,
    centerY: 57,
    bandStyle: Math.max(0, bandStyles.indexOf(options.get("bands"))),
  };
  for (const [key, , color] of palette) startingLook[key] = color;

  const initialSettings = {
    ...startingLook,
    quality: options.get("resolution") === "4k" ? "4k" : "live",
  };

  const settings = { ...initialSettings };
  const playback = { playing: !motionPreference.matches, time: 0, speed: 1 };
  const resolution = gl.getUniformLocation(program, "u_resolution");
  const time = gl.getUniformLocation(program, "u_time");
  const bandStyle = gl.getUniformLocation(program, "u_band_style");
  const center = gl.getUniformLocation(program, "u_tuning.center");
  const paletteUniform = gl.getUniformLocation(program, "u_palette_offsets[0]");
  const tuningUniforms = Object.keys(tuningDefaults).map(key => [
    key,
    gl.getUniformLocation(program, `u_tuning.${key}`),
  ]);
  const paletteOffsets = new Float32Array(palette.length * 3);
  const [maxWidth, maxHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  let frameId;
  let previousTime;

  function applySettings() {
    gl.uniform1i(bandStyle, settings.bandStyle);
    gl.uniform2f(center,
      (settings.centerX - initialSettings.centerX) / 100,
      (initialSettings.centerY - settings.centerY) / 100
    );
    for (const [key, uniform] of tuningUniforms) {
      gl.uniform1f(uniform, settings[key] - tuningDefaults[key]);
    }
    for (const [index, [key, , original]] of palette.entries()) {
      const color = settings[key];
      paletteOffsets[3 * index] = ((color >> 16) - (original >> 16)) / 255;
      paletteOffsets[3 * index + 1] = (((color >> 8) & 255) - ((original >> 8) & 255)) / 255;
      paletteOffsets[3 * index + 2] = ((color & 255) - (original & 255)) / 255;
    }
    gl.uniform3fv(paletteUniform, paletteOffsets);
  }

  function draw() {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) return false;
    const fullResolution = settings.quality === "4k";
    const maxPixels = fullResolution ? 3840 * 2160 : 2560 * 1440;
    const budgetScale = Math.sqrt(maxPixels / (clientWidth * clientHeight));
    const qualityScale = fullResolution ? budgetScale : Math.min(budgetScale, Math.max(devicePixelRatio, 1.5));
    const scale = Math.min(qualityScale, maxWidth / clientWidth, maxHeight / clientHeight);
    const width = Math.max(1, Math.floor(clientWidth * scale));
    const height = Math.max(1, Math.floor(clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const { drawingBufferWidth, drawingBufferHeight } = gl;
    gl.viewport(0, 0, drawingBufferWidth, drawingBufferHeight);
    gl.uniform2f(resolution, drawingBufferWidth, drawingBufferHeight);
    gl.uniform1f(time, playback.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  function requestDraw() {
    if (frameId === undefined && !document.hidden) {
      frameId = requestAnimationFrame(renderFrame);
    }
  }

  function renderFrame(now) {
    frameId = undefined;
    if (playback.playing && previousTime !== undefined) {
      const step = (now - previousTime) / 1000 * playback.speed;
      playback.time = (playback.time + step) % loopSeconds;
    }
    previousTime = playback.playing ? now : undefined;
    draw();
    timeControl.updateDisplay();
    if (playback.playing) requestDraw();
  }

  function updatePlayback() {
    previousTime = undefined;
    if (document.hidden) {
      cancelAnimationFrame(frameId);
      frameId = undefined;
    }
    requestDraw();
  }

  const gui = new GUI({ container: controlPanel, title: "Shader controls", closeFolders: true });

  const screenshotButton = gui.add({ saveScreenshot }, "saveScreenshot").name("Save screenshot");
  const screenshotNotice = document.createElement("p");
  screenshotNotice.className = "screenshot-notice";
  screenshotNotice.setAttribute("role", "status");
  gui.$children.append(screenshotNotice);

  async function saveScreenshot() {
    screenshotButton.disable();
    screenshotNotice.textContent = "Preparing PNG…";
    try {
      // Capture immediately after drawing, before WebGL clears the buffer.
      if (gl.isContextLost() || !draw()) throw new Error("The shader is not ready to capture.");
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!png) throw new Error("PNG encoding failed.");

      const timestamp = new Date().toISOString().replaceAll(":", "-");
      const url = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = url;
      link.download = `pigment-vortex-${width}x${height}-${timestamp}.png`;
      link.hidden = true;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      screenshotNotice.textContent = "PNG download started.";
    } catch (error) {
      screenshotNotice.textContent = "Could not save the screenshot. Try again.";
      console.error(error);
    } finally {
      screenshotButton.enable();
    }
  }

  function applyLook(look) {
    Object.assign(settings, look);
    for (const controller of gui.controllersRecursive()) controller.updateDisplay();
    applySettings();
    requestDraw();
  }

  const presets = addPresetControls(gui.addFolder("Presets").open(), { startingLook, settings, applyLook });
  addLookControls(gui, settings);

  const transport = gui.addFolder("Playback");
  const playControl = transport.add(playback, "playing").name("Play").onChange(updatePlayback);
  const timeControl = transport.add(playback, "time", 0, loopSeconds, 0.01).decimals(2).name("Time (s)").onChange(() => {
    playback.playing = false;
    playControl.updateDisplay();
    updatePlayback();
  });
  transport.add(playback, "speed", 0.25, 2, 0.05).name("Speed");
  gui.addFolder("Render quality").add(settings, "quality", { Live: "live", "4K": "4k" }).name("Quality");

  const actions = {
    reset() {
      Object.assign(playback, { time: 0, speed: 1, playing: !motionPreference.matches });
      presets.reset();
      applyLook(initialSettings);
      updatePlayback();
    },
  };
  gui.add(actions, "reset").name("Reset to starting look");
  gui.onChange(({ object, property }) => {
    if (object === settings) {
      if (property !== "quality") presets.markEdited();
      applySettings();
      requestDraw();
    }
  });

  if (matchMedia("(max-width: 520px)").matches) gui.close();
  controlPanel.hidden = false;
  addEventListener("resize", requestDraw);
  document.addEventListener("visibilitychange", updatePlayback);
  motionPreference.addEventListener("change", () => {
    playback.playing = !motionPreference.matches;
    playControl.updateDisplay();
    updatePlayback();
  });
  applySettings();
  updatePlayback();
}

await start();
