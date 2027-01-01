# Original menu art

The transparent title lettering was made with ImageGen. The original is [falcon-logo.png](tools/art/falcon-logo.png). The full-res game opening and mobile variants are rendered in the browser using [the first-frame capture](tests/cover.html) with [the live camera](dist/portrait.js). The loadout bay uses a [modeled shell](dist/hangar-shell.js) and [real-time lighting and reflections](dist/hangar.js). The browser loads both when opening Loadout. Sortie maps are plotted from the actual terrain grid.

[Original concept art](tools/art/original-cover.png) is retained for reference outside the release.

## Updating the opening frame

Run `npm run build` before deploying the game. If the title camera, renderer, imported scene modules, relief grid, granite texture or capture page changed, the build launches local Chrome or Chromium with an isolated profile. The browser uses the live title camera, default loadout and highest detail setting at time zero. It writes three WebPs directly from WebGL at 3840 × 2160, 1920 × 1440 and 1080 × 2160. The logo and loading meter remain separate interface elements. The capture page also works in a browser that can serve both `tests/` and `dist/` locally.

The build checks the complete set before replacing the loader art. Commit the three `dist/title-*.webp` files and `tools/title-frames.json` together. The manifest records only content hashes. A current build skips browser startup. `npm pack` runs the same check and refresh automatically.

- `npm run title:check` checks for stale art without changing files. The normal test suite also fails when the images are stale.
- `npm run title:refresh` forces a fresh capture, for example after a browser rendering update.
- For a nonstandard browser installation, point `CHROME_BIN` at its executable. The capture requires WebGL 2 and a local loopback socket. Players do not need the capture tools.

## Prompt

Use case: photorealistic-natural. Asset type: full-bleed background plate for the main menu of an original flight game, a premium, exhilarating aviation photograph. Create a wide 16:9 landscape image, 2560x1440. No typography, no interface, no titles or graphic overlays.
A single very large and incredibly realistic F-16C Fighting Falcon fighter jet airborne, seen up close from another aircraft just above it, stunning front three-quarter view looking back along the plane, its nose pointing toward the lower LEFT, tail toward upper RIGHT. It is banking, dramatically diagonal, revealing the upper surfaces. Perfectly composed with the F-16 biased toward the RIGHT of frame. Its dark conical nose tip is at approximately x=42% y=62%, the gleaming amber tinted bubble cockpit near x=61% y=43%, the single vertical tail at x=83% y=23%. The far wing extends left into the middle distance. The near wing with its wingtip missile sweeps out of frame on right. Hero aircraft dominates entire right 63% of the photo. Show an accurate military graphite-gray two-tone livery, dark grey radome, subtle panel lines, finely detailed fasteners, maintenance stencilling, pilot in flight helmet and oxygen mask under canopy, underwing fuel tanks, gear retracted, shadow in the single ventral chin intake. A few delicate wisps of wing vapor. Sharp telephoto air-to-air photography.
Below is an awe-inspiring, very deep blue cold ocean fjord on the mountainous North Pacific coast, hazy craggy layers of snow-striped ridgelines in perspective, wisps of flying clouds for altitude, crisp blue high sky with dramatic billowing cumulus cloud tops. Low warm late afternoon light hits the canopy, nose and upper fuselage from high right with a spectacular golden glint and thin warm edge of light. Natural cinematic film grade with rich contrast between warm sunlit white billows in the upper right and deep blue-slate shadowed peaks to the left, subtle motion blur on the ground. The left third remains relatively dark, moody, soft and quiet in shadow as negative space for future menu. Precise believable photography, epic scale, no explosions, no firing, no additional planes, no visible UI or watermarks.

## Terrain sources

The relief grid uses a 25 m game spacing. [Survey samples](tools/fjord-dem.py) cover the Olympic Mountains, Mount Rainier, the Teton Range, Grand Canyon and the coast of Kauai. The generator blends selected sections into the original synthetic island. [Western waterways](tools/fjord-water.h) retain an adapted Mississippi reach. Port Alder’s floodplain uses hand-shaped meanders, chutes, gravel shelves and cutoff lakes. Planforms were informed by Sentinel-2 views of the Mississippi, Connecticut and Brahmaputra and [NASA imagery of the Paraná](https://science.nasa.gov/earth/earth-observatory/the-braided-parana-149225/). The [western uplands](tools/alder-uplands.h) reuse the Teton relief. [Other inlets](tools/fjord-inlets.h) follow the coast and tributary gullies. The [data credits](THIRD_PARTY_NOTICES.md#project-assets-and-external-resources) identify both sources.

To rebuild from the repository root, install NumPy and Pillow for Python 3 and use a C++17 compiler with zlib. The first command downloads and checks pinned survey files. Players only download the processed height grid.

```sh
python3 tools/fjord-dem.py /tmp/fjord-dem
c++ -O3 -ffast-math -std=c++17 tools/fjord.cpp -lz -o /tmp/build-fjord
/tmp/build-fjord dist/fjord.bin tools/pass.csv /tmp/fjord-dem/ranges.bin
node tools/urban-relief.mjs
```

Check the byte count in `dist/assets.js` after regeneration and run `npm run build` to refresh the loading screens. Compiler math and random distributions can affect the exact output.

## Flight textures

The [flight renderer](dist/atmosphere.js) generates four cloud layers from the [weather field](dist/cloud-noise.js) and clips them against terrain. The three sky studies below remain available as artwork references. The flight asset manifest excludes them.

## Distant sky

Created with the built-in ImageGen tool and saved as [tools/sky/sky.png](tools/sky/sky.png).

Use case: photorealistic-natural. Asset type: an exceptionally realistic seamless spherical 360° equirectangular SKY panorama for distant background and reflections in a 3D flight game. Ultra-wide landscape 3:1, output 3072 x 1024. It is CRITICAL that this is ALL SKY in every pixel. No ground, no water, no landscapes, no horizon objects. Imagine a flying camera at 9,000 feet over a deep alpine valley, seeing an enormous stretch of blue sky and towering summer sunlit cumulus formations all along the distant horizon, pure blue dome of sky above. Capture the atmosphere of real aerial photography on a perfectly clear day. The upper 55% is clean and saturated rich medium deep blue sky with just a little fine, feathery wind-swept white high cirrus, getting lighter towards bottom. Very distant scattered majestic cauliflower clusters of cumulonimbus rising from blue haze at the bottom edge, with tall sunlit billows rising into the lower third, undulating heights with big gaps of clear sky between them. They are beautiful bright white with creamy sunlit tops and a few silver linings, sculpted craggy detail, three dimensional shadows in contrasting blue slate neutral gray, cool blue shade on their billowing undersides. Daylight comes from a low sun hidden off camera on the right. The brightest gleam on the clouds should be around 65% from left. The theoretical horizon is at 84% of the way down. Natural sunlight and subtle aerial haze, 8K ultra detailed photographic raw tonal range, sharp details in cloud highlights and textured blue-gray shadows. Match left to right for seamless panorama. NO visible sun disk, no sunset, no flares, no contrails, no aircraft of any kind, no buildings, no mountains, no land, no text or overlays, no drawn effect, no borders.

## Cumulus horizon detail

Created with ImageGen for the far cloud layer in [tools/sky/towers.png](tools/sky/towers.png).

Use case: photorealistic-natural. An ultra realistic RAW aerial photograph of THE SKY ONLY, for a cinematic flight game. Aspect 3:1 super wide horizontal panorama, 3072 x 1024. Only sky. No mountains, no land, no ground, no sun disk, no airplanes or contrails, no lettering, no water in the shot. Captured above the clouds looking LEVEL with a 70mm lens, clear vivid medium deep blue overhead sky occupying the upper third, a sculpted massive group of towering sunlit cumulus congestus fully visible from base to top in the middle of the frame. Fractal boiling lobes and intricate tiny curled shadow details, creamy sunlit edges, dramatic blue slate shadow on their underside and left sides, wispy peeled off tendrils. Hard bright afternoon light shining from off-frame RIGHT. Cool shadows and white sunlit tops. A monumental cloud tower 66% from the left, several much smaller billowing towers to its left with gaps of blue, and a very thin veil of haze right at the bottom of the image. These need to look exactly like an in-flight photograph, telephoto sharp, NOT an illustration or soft wispy painting. The left 9% and right 9% of the frame should be empty clear sky blue from top to bottom for blending. No repetition, no artifacts, no blown-out highlights.

## Northerly cloud towers

Created with ImageGen for the far cloud layer in [tools/sky/anvil.png](tools/sky/anvil.png).

Photorealistic natural aerial photography asset for a flight game. Extremely wide panoramic 3:1 horizontal sky only, 3072 x 1024. Isolated mass of very dense white towering cumulus congestus clouds with wild, fluffy sunlit sculptural detail and wisps against rich pure clean deep blue sky, with NO land, water, sun disk, horizon features or aircraft. A telephoto image from another airplane at cruising height. The giant cluster occupies the frame from x=0.12 to x=0.86, its highest expanded anvil and billowing cauliflower tower near x=0.36 with fluffy updrafts tapering away to the RIGHT. Realistic scale. Dramatic sunlight from the LEFT, silver lined white billows in the sunlight and blue-gray darker undersides. Keep the tips inside the frame and the base of clouds at 84% down. The entire LEFT edge and entire RIGHT edge have to be empty blue sky at least the outer 10 percent on either side, without even wisps near the left and right edges. Ultra-detailed like RAW national geographic photography, no paintings. Beautiful sharp detail around cloud shapes, believable atmospheric colour, unobstructed clear sky.

## Glacial rock

Created with ImageGen as a repeating cliff albedo surface in [dist/granite.png](dist/granite.png).

Use case: photorealistic-natural. Asset type: seamless photographic rock diffuse texture for a 3D flight simulator. Generate a square, very high-resolution 2048 x 2048 PBR albedo texture of rugged coastal alpine granite mountain cliffs. Fill EVERY pixel edge-to-edge with real-looking dark cold gray massive granitic cliff stone. This is an orthographic camera, perpendicular to the vertical rock wall from about 500 metres away. The wall covers approximately 250 m across in world space. Should read as a true large scale vertical mountainside with long sweeping geological joints and layered erosion scars, steep slightly diagonal weathered fissures and smaller branching cracks, broken shelves of broad flat granite slabs, fine highlights where the rock has flaked, cool dark grey to warmer taupe colour variations. Very fine, intricate, tack sharp detail at every scale, with the main erosion streaks running roughly top to bottom. Even soft overcast lighting, minimal cast shadows. Moderate contrast. No giant unique features, no dominant patterns. For infinite tiling match all four edges. Natural continuous broad wall of a glacial fjord. Not a loose rubble pile, NO distant scenery, NO sky, NO snow, NO horizon, NO ground, crystals, boulders, hills, mountains in the distance, water, moss, vegetation, lichen, dirt, buildings, animals, people, text, bevel, framing, multiple panels or overlays. Just the photographic rock surface.

## Mission photography and city review

Story Mode uses the flight renderer. The shot list in [story-shots.js](tools/story-shots.js) stages the campaign aircraft, props, weather and terrain for the camera. These are still frames. The game loads the selected chapter's images when needed. The reader embeds the same WebPs and voice clips for offline use.

- After changing the models, run `node tools/mission-light.mjs` to bake ambient shading. Use `--check` to verify the stored lighting. The first active mission requests this file once.
- Run `node tools/story-frames.mjs --proof alder-night summit-night solana-night` to capture matching night approaches. Omit the suffix for day and use `-low` or `-wide` to review street alignment, neighbourhoods, shorelines and the transitions to forest. The proof folder stays outside the shipped game.
- Run `node tools/story-frames.mjs --review convoy launcher buoy cutter tug station gate rescue airlift kite interceptor` to inspect the model finishes. Also check the actual story shots and a distance transition. Check for missing wheels, glass, contact shadows, hulls, wakes and aircraft markings. Both review modes accept a chapter number such as `10` and `10-end`.
- Run `node tools/story-frames.mjs` for all 32 campaign shots, or add just the shot names that changed. Production captures use the flight camera at 3840 × 2160 before reduction to 2560 × 1440. Check the frames in the story menu and after-flight archive. Use `node tools/story-frames.mjs --check` to validate dimensions and WebP containers.
- Run `node tools/story-frames.mjs --sorties` to capture all seven independent mission previews, or append a shot name such as `sortie-21`. Run it with `--sorties --check` to verify the exported frames. The menu requests only the selected mission image.
- To regenerate the offline campaign brief, use `node tools/story-reader.mjs "The Ninth Channel.html"` with your preferred output path. The standalone reader does not ship in the game.

## Glacier Pass and Port Alder

The flight map remains fictional. Alpine colour variation comes from a 28.672 km square east of Mount Rainier. Port Alder uses a 10.24 km square of the Willamette Valley. Both use 2021 Sentinel-2 median composites and ESA WorldCover land classes. Canopy heights come from WRI and Meta CHMv2. See the [source credits and CC BY 4.0 license](dist/scenery/NOTICE.txt).

Beyond the two local surveys, four 22 m samples provide regional land colours. Olympic forest, Hilo, Red Rock Canyon and Glacier National Park contribute the temperate, tropical, dry and alpine quadrants of the two atlas sizes. Water, buildings and snow are excluded before grading. The same ESA WorldCover and Sentinel-2 credits apply. The terrain shader blends the atlas with higher resolution pages as they arrive.

The city survey records the slope, water and difference from the town elevation in each hectare of the ungraded map. The common street plan reads these values before placing homes and grading roads so server, clients and chart agree on parcel locations. Rebuild the survey after changing the map and run `node tools/urban-relief.mjs --check` to verify it.

These are material inputs. Sunlight, cloud shadows, road surfaces, snow, rivers and destruction still follow the flight map. The 256 × 256 canopy grids share each site's coordinates with ground shading and tree placement. The shader and placement code restore moisture-loving trees in sheltered river valleys. Species and leaf colour are artistic interpretations.

Rebuild from the repository root with Python, NumPy, Pillow with WebP support, and Rasterio. The imagery, forest and regional extractors read open GeoTIFF windows over the network. Store intermediates in an empty directory outside the release.

```sh
python3 tools/scenery/imagery.py --output /tmp/falcon-surveys
python3 tools/scenery/forest.py /tmp/falcon-surveys
python3 tools/scenery/compile.py /tmp/falcon-surveys
python3 tools/scenery/regional.py --output /tmp/falcon-regions
python3 tools/scenery/regions.py /tmp/falcon-regions
npm run build
```

For a subsequent change to the raster data, give the output directory and the streaming URLs a new revision together. Preserve attribution with standalone builds.
