# Pigment Vortex

An **AI-assisted WebGL2 background shader** inspired by the layered paint pours and light-box work of [Emre Namyeter](https://pgartgallery.com/en/artists/5953/).

![Landscape preview: cyan seams curl through blue and magenta pigment around a scarlet eye with gold flecks.](previews/landscape.webp)

Rounded pigment pools stretch and merge as the vortex moves. Fine cyan seams brighten where the flow compresses them, and gold gathers in the densest red patches. The animation loops every 20 seconds at 1× speed.

## Previews

<a href="previews/portrait.webp"><img src="previews/portrait.webp" alt="The shader filling a portrait viewport." width="175"></a>
<a href="previews/shader-controls.webp"><img src="previews/shader-controls.webp" alt="The shader with the lil-gui panel open to its texture and seam controls." width="565"></a>

Portrait view and the live tuning panel. All preview images are renders of the shader.

## Run locally

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [localhost:8765](http://127.0.0.1:8765/) in a WebGL2 browser. Use **Shader controls** to tune the pigment, vortex, and seams, pause or scrub the loop, and switch between Live and 4K rendering. No build step is required.

Under **Presets**, choose the original palette or one of the built-in looks. Enter a name and click **Save preset** to keep your current palette, vortex, texture, and band settings in this browser. Saved looks are available in the **Look** menu after reload. Switching looks keeps your playback and render quality settings.

Click **Save screenshot** to download an artwork-only PNG at the current render resolution. Scrub **Playback → Time (s)** to capture a specific frame.

## Inspiration and AI use

The visual reference was a photograph of a circular illuminated artwork. Namyeter's use of layered, swirled paint and controlled light informed the colors, cellular texture, and sense of depth. [Pi Artworks describes his process](https://www.piartworks.com/exhibitions/26-emre-namyeter-now-i-see-or-do-i/).

The **Balatro-inspired** preset takes its glossy coral folds, dark gaps, and blue center from the [main menu of LocalThunk’s Balatro](https://balatrowiki.org/w/Main_menu).

**OpenAI GPT-6.2 Sol**, used through [OpenCode](https://opencode.ai/), helped analyze the reference, draft the shader brief, implement the GLSL and browser controls, and iterate on the look and motion. Human direction guided the palette, texture, and selection of the final variant. The shader runs procedurally on the GPU.

## Tools

| Tool | Use |
| --- | --- |
| WebGL2 and GLSL ES 3.00 | Render the real-time pigment shader |
| HTML, CSS, JavaScript, and [lil-gui](https://lil-gui.georgealways.com/) 0.21.0 | Full-screen preview and live controls ([lil-gui license](vendor/lil-gui.LICENSE.md)) |
| Chrome, Playwright, and `cwebp` | Render and verify the preview, capture frames, and encode the images |
| Python `http.server`, Git, and GitHub CLI | Serve locally and publish the repository |
