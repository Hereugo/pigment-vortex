// Palette entries follow the order of u_palette_offsets in marbling.frag.
export const palette = [
  ["black", "Near black", 0x06040d],
  ["deepBlue", "Deep blue", 0x111067],
  ["cobalt", "Cobalt", 0x163ae2],
  ["turquoise", "Turquoise", 0x00bcf1],
  ["cyan", "Cyan", 0x1bedf8],
  ["violet", "Violet", 0x681ca0],
  ["magenta", "Magenta", 0xe01079],
  ["scarlet", "Scarlet", 0xf71621],
  ["orange", "Orange", 0xff6912],
  ["yellow", "Gold color", 0xfbe12d],
  ["lightGreen", "Lime (bands)", 0xb4f151],
];

// Each first row is black through cyan. The second row is violet through lime.
const presetPalettes = {
  Glacier: [
    0x020914, 0x09254a, 0x125e86, 0x48c1d9, 0xd2f7ff,
    0x283b75, 0x4d6ca8, 0x87a9d8, 0xc0d7ec, 0xf5fff8, 0xacdfef,
  ],
  Malachite: [
    0x020e0c, 0x07382b, 0x0b5c42, 0x1c9a6e, 0x8bf5b5,
    0x244522, 0x5b7427, 0x8ebf39, 0xdfeb86, 0xf7fcb6, 0x79e8aa,
  ],
  "Copper Patina": [
    0x0a1413, 0x153630, 0x2d685d, 0x6baf99, 0xb4e2c7,
    0x512d32, 0xa45234, 0xc97544, 0xf5ad72, 0xffe0a2, 0x95e4a6,
  ],
  Ember: [
    0x080406, 0x22121b, 0x4d202c, 0x7f2930, 0xf96943,
    0x55202b, 0x951b26, 0xf04420, 0xff9853, 0xffe8a3, 0xffcf88,
  ],
  Ultraviolet: [
    0x090318, 0x211054, 0x5031bb, 0x815cf4, 0xd8bdff,
    0x461969, 0x9e249d, 0xf646c2, 0xff94d8, 0xffdeef, 0xbaa7ff,
  ],
  "Obsidian & Gold": [
    0x050504, 0x17191b, 0x353236, 0x615337, 0xf6cf78,
    0x24232b, 0x655027, 0xb98d45, 0xffd780, 0xfff0c1, 0xd6bd83,
  ],
  "Graphite & Pearl": [
    0x090a0d, 0x1b2025, 0x3e454d, 0x78838b, 0xf0f0ee,
    0x39383f, 0x777278, 0xc2b7b6, 0xe8e0db, 0xfffbf3, 0xcdd4da,
  ],
  "Acid Lime": [
    0x0a0719, 0x201152, 0x4626a6, 0x694cd1, 0xebffba,
    0x3d2462, 0x858f19, 0xbded24, 0xefff72, 0xfaffdf, 0xd5ff4d,
  ],
  "Rose Quartz": [
    0x211824, 0x342f50, 0x655983, 0xa48ab4, 0xfce2ed,
    0x6d3e61, 0xb76092, 0xe28eac, 0xffd1c2, 0xffeed3, 0xe7d2f6,
  ],
  "Saffron & Indigo": [
    0x0b0917, 0x1f1a4d, 0x3e4bb9, 0x7270e6, 0xacaeff,
    0x4d305c, 0xa04e37, 0xdf831e, 0xf5ac30, 0xfff498, 0xc3d6fd,
  ],
  "Balatro-inspired": [
    0x142027, 0x281e24, 0x9f353b, 0xe96156, 0xffad98,
    0x292e37, 0x114068, 0x168ac9, 0x52c8ee, 0xc3eeff, 0x7487aa,
  ],
};

const presetTuning = {
  "Balatro-inspired": {
    // Let broad, glossy coral folds wrap around a centered blue eye.
    centerX: 50,
    centerY: 51,
    twist: 1.45,
    twistReach: 1.65,
    eyeSize: 0.92,
    motion: 0.77,
    turbulence: 0.46,
    blobSize: 1.75,
    seamBrightness: 0.12,
    seamActivity: 0.5,
    grain: 0.12,
    gloss: 2.4,
    warmth: -0.05,
    shadowDepth: 1.05,
    goldEye: 0,
    goldRed: 0,
    bandStyle: 0,
  },
};

const storagePrefix = "pigment-vortex.preset.v1:";
const original = "Original";
const edited = "";

function readSavedPresets() {
  const saved = new Map();
  const storage = window.localStorage;
  for (const key of Object.keys(storage).sort()) {
    if (!key.startsWith(storagePrefix)) continue;

    let entry;
    try {
      entry = JSON.parse(storage.getItem(key));
    } catch (error) {
      if (error instanceof SyntaxError) continue;
      throw error;
    }

    if (typeof entry?.name === "string" && entry.name.trim() && entry.look && typeof entry.look === "object") {
      saved.set(key, entry);
    }
  }
  return saved;
}

export function addPresetControls(folder, { startingLook, settings, applyLook }) {
  const builtIn = new Map([[original, {}]]);
  for (const [name, colors] of Object.entries(presetPalettes)) {
    const colorSettings = Object.fromEntries(palette.map(([key], index) => [key, colors[index]]));
    builtIn.set(name, { ...colorSettings, ...presetTuning[name] });
  }

  const lookKeys = Object.keys(startingLook);
  const selection = { look: original, name: "" };
  let saved = new Map();

  folder.domElement.classList.add("preset-folder");
  const picker = folder.add(selection, "look", [original]).name("Look").onChange(key => {
    const preset = builtIn.get(key) ?? saved.get(key)?.look;
    if (!preset) return;

    const look = { ...startingLook };
    for (const property of lookKeys) {
      const value = preset[property];
      if (Number.isFinite(value)) look[property] = value;
    }
    notice.textContent = "";
    applyLook(look);
  });
  const nameInput = folder.add(selection, "name").name("Preset name");
  nameInput.$input.maxLength = 32;
  nameInput.$input.placeholder = "Name this look";
  nameInput.$input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) savePreset();
  });
  folder.add({ save: savePreset }, "save").name("Save preset");

  const notice = document.createElement("p");
  notice.className = "preset-notice";
  notice.setAttribute("role", "status");
  folder.$children.append(notice);

  function updateOptions() {
    if (selection.look !== edited && !builtIn.has(selection.look) && !saved.has(selection.look)) {
      selection.look = edited;
    }
    const choices = { "Unsaved edits": edited };
    for (const name of builtIn.keys()) choices[name] = name;
    for (const [key, entry] of saved) choices[`Saved: ${entry.name}`] = key;
    picker.options(choices);
    picker.$select.options[0].disabled = true;
  }

  function refreshSavedPresets() {
    try {
      saved = readSavedPresets();
    } catch {
      notice.textContent = "Saved presets are unavailable. Check your browser’s site storage settings.";
    }
    updateOptions();
  }

  function savePreset() {
    const name = selection.name.trim().normalize("NFC");
    if (!name) {
      notice.textContent = "Enter a preset name.";
      nameInput.$input.focus();
      return;
    }

    const key = `${storagePrefix}${name.toLowerCase()}`;
    const look = Object.fromEntries(lookKeys.map(property => [property, settings[property]]));
    const entry = { name, look };
    try {
      if (localStorage.getItem(key) !== null) {
        notice.textContent = "That name is already saved. Choose a different name.";
        nameInput.$input.focus();
        return;
      }
      localStorage.setItem(key, JSON.stringify(entry));
    } catch {
      notice.textContent = "Could not save this preset. Check your browser’s site storage settings.";
      return;
    }

    saved.set(key, entry);
    selection.look = key;
    selection.name = "";
    nameInput.updateDisplay();
    updateOptions();
    notice.textContent = `Saved “${name}” in this browser.`;
  }

  refreshSavedPresets();
  addEventListener("storage", event => {
    if (event.key === null || event.key.startsWith(storagePrefix)) refreshSavedPresets();
  });

  return {
    markEdited() {
      selection.look = edited;
      notice.textContent = "";
      picker.updateDisplay();
    },
    reset() {
      selection.look = original;
      selection.name = "";
      notice.textContent = "";
    },
  };
}
