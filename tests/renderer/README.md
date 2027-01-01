# F-16 Fighting Falcon rendering measurements

## Matched scene testing

Run `python3 tests/renderer/serve.py` from the project directory. Use one tab at a time.
The [mobile pass](http://127.0.0.1:8442/tests/renderer/scenery.html?suite=mobile&tier=0)
covers cockpit rain, the pass, the airfield, the river bend, Port Alder and open water.
The [extended pass](http://127.0.0.1:8442/tests/renderer/scenery.html?suite=extended&tier=4)
also includes city, offshore, cloud, storm and afterburner views. Use `tier=0` through
`tier=4` for Ultra Low through Ultra. Append `&scene=wet` to isolate cockpit rain.

Both suites lock adaptive resolution, use the current viewport and pixel ratio, wait for
streamed scenery and report the drawing buffer dimensions. Keep those dimensions fixed
between comparisons. Look in `window.sceneryResults` for per-frame intervals, optional
GPU timer samples and average draw submission time, draw calls and triangles per frame.
The draw timer includes any driver waits. A phone-size desktop run uses the desktop GPU.
Use the device itself to judge sustained performance and heat.

## Decision

Target custom WebGPU for future geometry and lighting work. Keep Three.js r180 with WebGL2 in the live game and as the compatibility path. Require a complete flight with the same effects to beat WebGL2 on target devices before switching. Do not transfer frames between graphics APIs during a flight. Keep the simulation in JavaScript for now.

The original tests observed a 60 Hz requestAnimationFrame limit. Later measurements showed callback intervals as short as 8.3 ms. The 3D menu is capped at 120 FPS, including during orbit. Flight follows the display by default, with optional 60, 120 and 240 FPS limits. The benchmarks below used the 60 FPS setting. No budget laptop, Android device or iPhone was measured. Shader compilers, power state, GPU clock rate, thermal limits and browser overhead all affect these numbers. Figures below describe this build and machine.

## Five-profile comparison

Start `python3 tests/renderer/serve.py` and open the [1080p flight test](http://127.0.0.1:8442/tests/scenes.html?profile=1&width=1920&tier=4&motion=1&pace&gate&frames=1200). Choose Traverse, then Perf. Repeat with `tier=0` through `tier=4` for Ultra Low through Ultra at the same output size. The report names the preset and logs the actual scenery width. The benchmark holds effects fixed so it measures each preset in isolation. It leaves adaptive scenery and cloud resolution enabled unless you add `&fixed&adaptive=0`. The older quality parameter still accepts 0, 1 and 2 for Low, Medium and High.

## Historical three-profile measurements

Run one tab and one renderer at a time. Verify no game or engine previews are running in another browser. Start `python3 tests/renderer/serve.py`, then choose Traverse and Perf on the [Balanced](http://127.0.0.1:8442/tests/scenes.html?profile=1&width=1780&quality=1&motion=1&pace&gate&frames=1200) or [High](http://127.0.0.1:8442/tests/scenes.html?profile=1&width=2560&quality=2&motion=1&pace&gate&frames=1200) test. Reload between presets. The HUD, target sensor, mission tracking and changing bank are active. The path follows Glacier Pursuit for 20 simulation seconds, using a scripted pilot and the production renderer. Audio, real input, the full simulation and HTML overlays are excluded. GPU timers are asynchronous and include this WebGL context only.

After 45 warmups, the last 1,200 frames per preset gave the following results. A frame over 20 ms is counted even if the next one was early.

| Output | Mean FPS | Frames >20 ms | Frame p95 | GPU median / p95 | Full-size scenery frames |
| --- | ---: | ---: | ---: | ---: | ---: |
| Balanced 1780 × 1001 | 60.00 | 0 | 16.80 ms | 7.01 / 9.37 ms | 1200 |
| High 2560 × 1440 | 58.16 | 91 | 25.00 ms | 11.78 / 17.74 ms | 440 |

The adaptive scenery rectangle reached 1613 pixels wide on High. Aircraft, cockpit, instruments and HUD stay at output resolution. Choose the flight limit, adaptive scenery and adaptive clouds separately in Settings. For the test page omit `gate` to uncap, add `fixed` to stop viewport changes while retaining temporal cloud reconstruction, or add `nohud` for just the 3D view in Traverse. An earlier High run with the HUD at a different logical scale averaged 55.92 FPS. A single run cannot establish a universal 60 FPS lock.

### What changed

Before optimization, on a shorter 180-frame fixed-viewport daylight pass, median GPU time rose from 13.26 ms in the previous release to 16.98 ms. JavaScript submission stayed near 2 ms. The larger changes were in detailed rock shading, the denser terrain and the longer cloud volume. In diagnostic mode (`&isolate&fixed`, 450 frames per scene), two control slots and seven shader omissions rotate within one WebGL context. On Pass light, control medians were 14.82 and 14.74 ms. Skipping reflected banks gave 14.76, contact sun shadows 14.56, the volume trace 13.81, and replacing terrain surface shading with the relief sample 10.97. In Sky the trace omission dropped the median from 14.47/14.30 to 10.16 ms. These are costs of the whole effects in diagnostic shaders, not additive costs or exact deltas against older code. Full-build comparisons varied substantially, even on repeated controls.

The updated shaders skip negligible granite projections, regions with no cloud density, resolved shadows and distant detail. The forest uploads changed tile ranges. The targeting camera selects its own sector indices without repacking the pilot's buffers. The 2D HUD uses a thin dark underprint in place of per-mark blur. There is no floating-point HDR scene buffer. The water retains terrain reflections. Similar approaches are discussed in [Apple’s GPU guidance](https://developer.apple.com/videos/play/wwdc2020/10632/), [AMD’s reflection traversal guide](https://gpuopen.com/manuals/fidelityfx_sdk/techniques/stochastic-screen-space-reflections/) and [Epic’s adaptive resolution documentation](https://dev.epicgames.com/documentation/unreal-engine/dynamic-resolution-in-unreal-engine?lang=en-US). These are custom implementations.

### Blood and Rust

The [forest benchmark](culling/README.md) now uses the expanded forest. It checks all 26,165 ordered hits from 181,044 box tests across 180 recorded frames. Median High times in microseconds per frame, one variant open at a time, were as follows.

| Test | Typed JavaScript | Resident Wasm | Copy-in Wasm |
| --- | ---: | ---: | ---: |
| Blood 0.0.23 A | 7.45 | 4.05 | 6.89 |
| Rust | 7.45 | 3.71 | 6.30 |
| Blood 0.0.23 B | 7.32 | 4.01 | 6.73 |

Blood saved about 0.0034 ms for this CPU kernel with resident data. No whole game or Bones engine port was measured. See the [local build notes](culling/README.md#blood-variant) for the LLVM layout adjustment and the difference in bounds checks.

### WebGPU prototype

The [dense view](dense.md) matched candidate IDs and pixel coverage. Median wall time in ms, including queue completion, over 64 measured frames after 12 warmups at 1280 × 720 follows. The runs used identical visibility inputs with alternating API order.

| Candidates | Visible | WebGL2 A / B | WebGPU indirect A / B |
| ---: | ---: | ---: | ---: |
| 32,768 | 5,833 | 2.0 / 1.8 | 1.5 / 1.3 |
| 131,072 | 23,610 | 3.2 / 5.8 | 1.7 / 2.9 |
| 524,288 | 94,187 | 10.9 / 10.6 | 4.30 / 3.40 |

At maximum density JS culling and submission took 7.1 / 7.5 ms compared with under 0.1 ms with GPU visibility. GPU times alone were similar. The [combined WebGPU prototype](http://127.0.0.1:8442/tests/renderer/integrated.html?long) measured 7.60 / 9.76 ms GPU median / p95 at 1440p over 240 frames. Its 4K trial measured 8.00 / 12.32 ms over 64 frames. It includes 354,792 mountain triangles, 280,898 aircraft triangles, synthetic rocks and two-dispatch cloud reconstruction. It has simplified materials, a static jet, no cockpit, no gameplay, no HUD and no equivalent full forest, lighting or water. The result cannot predict complete flight FPS.

In two earlier 1860 × 1046 [cloud trials](http://127.0.0.1:8442/tests/renderer/reprojection.html?gpu&strata), adaptive WebGL2 and the new stratified WebGPU compute path took 3.26 / 2.33 vs 4.65 / 3.60 ms above a storm and 4.94 / 2.66 vs 4.65 / 2.56 ms in fair weather. WebGPU gave higher last-frame mean color errors. Both paths need whole-game testing before a migration.

## Earlier cloud and geometry tests

### Cloud changes in the game

Clouds use absorption-weighted positions to reproject the previous frame, including the movement of the air. In steady flight one new ray per 2 × 2 cell rotates through four positions. One small pass writes color and a distance moment at the same time. One reconstruction pass resolves the larger cloud buffer. The history loses weight when coverage or brightness changes, and camera cuts, pauses and lightning invalidate it. The jet and instruments draw separately. Higher detail textures still shape the nearby clouds. Beyond 23.5 km, three lookups whose weights have reached zero are skipped. The separate light shaft pass can be omitted above 5.7 km or in full storms.

This follows the reduced-resolution reconstruction approach in [Epic’s volumetric cloud guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/volumetric-cloud-component-in-unreal-engine) and the motion estimation and interleaving described in [Bitsquid’s engineering notes](https://bitsquid.blogspot.com/2016/07/volumetric-clouds.html). The four-frame pattern is a F-16 Fighting Falcon choice to refresh faster during a bank. The current WebGL2 renderer traces all four cloud layers and their distant coverage against terrain depth before reconstruction. The earlier WebGPU prototype renders only the original low layer, so its image and timing comparisons predate this change. More elaborate distance fields such as [Guerrilla’s Nubis³](https://www.guerrilla-games.com/read/nubis-cubed) would need additional volume data and a way to keep it aligned with the weather.

Adaptive clouds is on by default. It can also reduce the cloud viewport under sustained frame pressure without allocating new render targets. Brief stalls are ignored. The full sampler remains available by disabling Adaptive clouds. Native resolution is opt-in, limited by screen density, 3,840 pixels on the long side and 8.29 million pixels in total. Adaptive scenery has since replaced the old full-canvas reduction in Performance and Balanced.

### GPU time for the cloud layer

Two runs per row. Each number is the median GPU time in ms from 80 timed frame pairs following 16 warmup pairs. Both paths use the production Three.js shaders, independent histories, matching movement, weather and output dimensions. They alternate order and wait for completion separately to prevent the driver combining both timers. The test excludes terrain, the final sky composite and variable viewport scaling. The second draw is included in the adaptive timing.

| Cloud buffer | View | Full, 1 draw | Adaptive, 2 draws | Last-frame mean absolute RGBA difference /255 |
| --- | --- | ---: | ---: | ---: |
| 590 × 331 | Storm | 3.72 / 3.77 | 1.64 / 1.64 | 1.09 |
| 590 × 331 | Fair | 2.88 / 2.89 | 1.20 / 1.20 | 4.21 |
| 1130 × 635 | Storm | 4.94 / 4.78 | 2.02 / 1.97 | 0.69 |
| 1130 × 635 | Fair | 5.35 / 4.79 | 1.73 / 1.73 | 2.30 |
| 1860 × 1046 | Storm | 6.92 / 6.80 | 2.42 / 2.35 | 0.55 |
| 1860 × 1046 | Fair | 14.04 / 8.67 | 4.19 / 2.67 | 1.52 |

The highest preset saved about 65–70% of the isolated cloud time. Submission was at or below 0.1 ms median for both paths, near the browser clock resolution. The last-frame error is a sanity check only. Thin edges can look softer or grainier in rapid motion, especially on the lowest preset. With full tracing, skipping distant lookups alone changed the high storm pass from 9.18 to 6.43 ms and the high fair pass from 8.13 to 8.25 ms. The mean absolute difference rounded to 0.000 in those last-frame readbacks.

### Full flight rendering

The test scenes run the production renderer, including the aircraft, terrain and weather. They use fixed 16 ms simulation increments and omit the outer game loop, audio and HTML overlays. Each 4K run measures 240 frame intervals following 15 warmups. Each pair was run once in each order. Variation was substantial, so both runs are shown.

| High detail, 3840 × 2160 | Fixed FPS | Adaptive FPS | Adaptive p95 interval |
| --- | ---: | ---: | ---: |
| Above storm, Clear top | 46.6 / 32.5 | 46.6 / 60.0 | 33.4 / 16.8 ms |
| Fair, Sky | 33.3 / 33.3 | 48.5 / 60.0 | 33.4 / 16.8 ms |

Final 2560 × 1440 High detail adaptive captures reached 60.0 FPS in Sky, Clear top, Squall and Profile over 90 measured frames each, with p95 frame intervals of 16.8–17.0 ms. The rapid roll test also reached 60.0 FPS. A separate interactive 1280 × 720 storm flight showed 60 FPS in the overlay. These short tests do not establish sustained 4K60 or 120 Hz operation.

### Startup

The three 2172 × 724 sky plates total 638,458 bytes in WebP at quality 96, down from 5,208,958 in PNG. Compression is lossy. The PNG masters are in tools/sky. The shared 64³ RGBA noise texture is generated in a worker with a synchronous fallback. Every one of its 1,048,576 bytes matched the reference generator. Seven fresh Node 26 isolates gave median first-call times of 84.67 ms for the reference and 25.89 ms for the new code. The new worker took 31.91 ms including startup and transfer in Node. Browser loading and GPU upload are separate costs.

## Renderer alternatives

The airfield test freezes 424,410 triangles from the game jet, airfield and added light markers. It uses identical transforms, an untextured diffuse shader, no MSAA, a 24-bit depth buffer and no scene culling. The marker stress case replaces one instanced draw with 1,536 individual draws. A 320 × 180 preview check found a maximum mean channel difference of 0.007 out of 255 across these paths. This comparison measures geometry throughput only.

The table shows median batch wall ms per frame in forward / reverse test order. Each case has 16 warmups and 80 timed frames in groups of eight with GPU timers off. Batch completion uses a one-pixel GL readback or WebGPU queue completion. The two sync mechanisms have different overhead. These batched timings do not include display presentation, and cannot be converted to game FPS.

| Path | 720p 105 draws | 720p 1,640 draws | 1440p 105 draws | 4K 105 draws |
| --- | ---: | ---: | ---: | ---: |
| Three r180 WebGL2 | 0.650 / 1.175 | 2.150 / 1.825 | 1.162 / 1.262 | 0.762 / 0.813 |
| Direct WebGL2 | 0.987 / 1.050 | 1.750 / 1.613 | 1.162 / 0.713 | 1.362 / 0.700 |
| PlayCanvas 2.25 WebGL2 | 1.137 / 1.050 | 1.950 / 2.037 | 1.263 / 1.137 | 1.362 / 1.275 |
| Direct WebGPU | 0.475 / 0.475 | 0.912 / 0.950 | 0.463 / 0.488 | 0.638 / 0.600 |
| WebGPU render bundle | 0.412 / 0.375 | 0.950 / 0.863 | 0.475 / 0.688 | 1.025 / 0.650 |

The stress case favored WebGPU. For 1,640 draws, median JS submission cost fell from 0.925 / 0.963 ms in Three.js to 0.162 / 0.150 ms in raw WebGPU and 0.013 / 0.012 ms with a static bundle. F-16 Fighting Falcon’s actual flights sampled around 130–247 draws. Batching within an engine is still valuable.

The isolated high-detail cloud shader revealed the other side of this decision. Alternating each backend per frame, 80 measured frames after 16 warmups, 1860 × 1046, 73 primary steps, identical volume, no terrain or history, GPU timers in ms.

| View | WebGL2 GLSL | Custom WebGPU WGSL |
| --- | ---: | ---: |
| Above storm | 6.45 / 6.44 | 14.02 / 14.29 |
| Fair | 8.21 / 8.21 | 14.16 / 13.89 |

The readback mean absolute error rounded to 0.000 out of 255. The WGSL port used a fragment shader. This leaves room to test a compute implementation. The compute results above supersede this early fragment-only comparison. These results apply to the tested ports, browser and machine. Different drivers and code generation may change the outcome.

The browser forest test verified 201,034 box predicates over 180 frames. High detail took 7.60 µs per frame in typed-array JavaScript, 3.80 µs in Rust/Wasm with resident data and 6.45 µs with packed inputs copied each frame. Saving 0.0038 ms in this kernel does not justify moving flight logic. Terrain generation, tile management and uploads were excluded.

### Other candidates reviewed

- [PlayCanvas](https://developer.playcanvas.com/en/user-manual/graphics/) offers WebGPU and WebGL2. Its WebGL2 path showed no consistent advantage in this test. Its WebGPU path remains unmeasured.
- [WAMR3D](https://github.com/aymen94/wamr3d) targets Rust/Wasm scene processing. Its published separate-mesh workload is much larger than F-16 Fighting Falcon’s batched scene. [null3D](https://github.com/null3d-engine/null3d/blob/main/docs/getting-started/hosting.md) needs cross-origin isolation for its shared-memory thread model. Check the final hosting headers before relying on that path.
- [DriftEngine](https://driftengine.dev/) has an interesting compute-based indirect lighting approach. Its own object benchmarks do not establish a gain in F-16 Fighting Falcon’s volumetric passes. [Bones](https://github.com/spacemandev-git/bones-games-engine) and [Bevy](https://bevy.org/examples-webgpu/) are reasonable greenfield candidates if native targets become important. Those five engines were reviewed, not run.
- F-16 Fighting Falcon relies on custom [Three.js ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial.html) shaders. Switching to a WebGPU renderer entails real porting work. For a future WebGPU path, start with bundles and [indexed indirect draws](https://www.w3.org/TR/webgpu/#dom-gpurendercommandsmixin-drawindexedindirect). Treat multi-draw as a capability to verify on each target. [WebGPU working group discussion](https://github.com/gpuweb/gpuweb/issues/5175). For near-term lighting, prioritize cached shadows and temporal anti-aliasing. Keep hardware ray tracing out of the baseline.

## Repeat locally

From the project directory use an isolated npm installation for the optional PlayCanvas adapter.

```sh
runtime=$(mktemp -d)
npm install --prefix "$runtime" --ignore-scripts --no-audit --no-fund playcanvas@2.25.0
python3 tests/renderer/serve.py "$runtime/node_modules/playcanvas/build/playcanvas.min.mjs"
```

Open the [geometry bench](http://127.0.0.1:8442/) and run both orders. The links there open the [production cloud comparison](http://127.0.0.1:8442/tests/renderer/reprojection.html) and [isolated cloud APIs](http://127.0.0.1:8442/tests/renderer/clouds.html). The cloud API page also offers an untrimmed sampling comparison. For [4K High](http://127.0.0.1:8442/tests/scenes.html?profile=1&width=3840&quality=2&long=1&adaptive=1), choose a scene, press Perf and reset the scene between runs. Change adaptive=1 to adaptive=0 for the control. Use width=2560 and remove long=1 for the 90-frame test. Regenerate the [forest fixtures](culling/README.md) before running the culling test. Run `node tests/renderer/noise/compare.mjs` to check cloud generation. None of these benchmark files or third-party runtimes are served by the published game.

### Exhaust animation rate

For the [exhaust comparison](http://127.0.0.1:8442/tests/scenes.html?profile=1&width=1780&quality=1&motion=1&pace&gate&frames=800&exhaust=1), select Exhaust and then Perf. The diagnostic changes only the chamber clock for the production inspection scene, interleaving four animation rates. Each rate gets 200 samples in a single browser context. The browser targets 60 FPS here. The GPU timers include the entire rendered frame.

| Flame speed | Median GPU ms, run 1 | Median GPU ms, run 2 | p95 GPU ms, run 2 |
| --- | ---: | ---: | ---: |
| 1.35× | 9.58 | 8.99 | 9.74 |
| 2.70× | 9.61 | 9.13 | 9.68 |
| 5.40× | 9.63 | 9.23 | 9.69 |
| 10.80× | 9.57 | 9.04 | 9.72 |

At 1780 × 1001 Balanced, full resolution, the runs averaged 56.37 and 60.00 FPS. The first run had 147 GPU samples over 16.67 ms across all four rates. The second had none. The small differences between rates changed direction between runs. These timings preceded the final nozzle aperture adjustment. The physical 240 Hz motion and Windows GPU timings still need a device check.

## Matched scenery flights

Run `python3 tests/renderer/serve.py` and open [scenery flights](http://127.0.0.1:8442/tests/renderer/scenery.html) in one visible tab. Keep the viewport and display scale fixed. The page uses the game's flight renderer at Ultra. Each of the five routes has 96 warm-up frames followed by 180 measured frames. Use `?reverse` for the return run or `?scene=glacier&clean` for one unobstructed capture. Scene IDs are `glacier`, `alder`, `ridge`, `farms` and `bend`.

For a separate [high-altitude horizon check](http://127.0.0.1:8442/tests/renderer/scenery.html?scene=horizon), use a 1918 × 932 viewport at 1× display scale. This recreates a 52,838 ft chase view and scans two strips either side of the jet for the bright one-pixel arc at the scenery cutoff. It reports the count in `window.horizonResult`. The pixel readback runs only on this route and never in the timed benchmark.

Compare the same harness against each release's dist directory. Set a 1920 × 1080 CSS viewport and device pixel ratio 1 for the review workload. Shader compilation, menu and startup costs are excluded. The renderer uses standard temporal cloud interleaving. Head shake, motion blur, dynamic resolution changes and HUD overlays are disabled. The flight poses are scripted to keep input, weather and frame order identical. The WebGL timer is optional. Check `window.sceneryResults` for raw animation-frame intervals, GPU timer samples, drawing-buffer width and texture residency.
