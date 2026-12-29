# Third-party notices

The components below retain their own licenses. Keep the linked license files with copies of the corresponding assets, including when distributing the game from `dist/` alone.

## Renderer

The two browser modules match the published [Three.js r180 release](https://github.com/mrdoob/three.js/tree/r180). The game ships `three.module.min.js` as `dist/three.module.js` and `three.core.min.js` as `dist/three.core.min.js`. Copyright © 2010–2025 three.js authors. [MIT license](dist/three-LICENSE.txt).

- The core module includes [Mapbox Earcut 3.0.1](https://github.com/mrdoob/three.js/blob/r180/src/extras/lib/earcut.js) for polygon triangulation. Copyright © 2024 Mapbox. [ISC license](dist/earcut-LICENSE.txt).
- The [Three.js tone-mapping shader](https://github.com/mrdoob/three.js/blob/r180/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js) adapts the ACES fit from [ltc_code](https://github.com/selfshadow/ltc_code/blob/master/webgl/shaders/ltc/ltc_blit.fs). See Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt, [*Real-Time Polygonal-Light Shading with Linearly Transformed Cosines*](https://eheitzresearch.wordpress.com/415-2/), ACM Transactions on Graphics 35(4), 2016. [Copyright and redistribution terms](dist/ltc-LICENSE.txt).
- The same shader credits [Filament](https://github.com/google/filament/pull/7236) as the basis for its GLSL adaptation of AgX. The upstream [tone mapper](https://github.com/google/filament/blob/main/filament/src/ToneMapper.cpp) is copyright © 2021 The Android Open Source Project. [Apache License 2.0](dist/filament-LICENSE.txt).

## Web fonts

The Latin WOFF2 files in `dist/fonts/` use the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). Each family’s file includes its copyright notice and full terms.

| Family | Bundled weights | License and attribution |
| --- | --- | --- |
| [Barlow](https://github.com/google/fonts/tree/main/ofl/barlow) | 400, 500, 600, 700 | [Barlow Project Authors](dist/fonts/barlow-LICENSE.txt) |
| [Barlow Condensed](https://github.com/google/fonts/tree/main/ofl/barlowcondensed) | 500, 600, 700, 800 | [Barlow Project Authors](dist/fonts/barlow-condensed-LICENSE.txt) |
| [Chakra Petch](https://github.com/google/fonts/tree/main/ofl/chakrapetch) | 700 italic | [Chakra Petch Project Authors](dist/fonts/chakra-petch-LICENSE.txt) |
| [IBM Plex Mono](https://github.com/google/fonts/tree/main/ofl/ibmplexmono) | 400, 500 | [IBM Corp., reserved font name “Plex”](dist/fonts/ibm-plex-mono-LICENSE.txt) |
| [Rajdhani](https://github.com/google/fonts/tree/main/ofl/rajdhani) | 700 | [Indian Type Foundry](dist/fonts/rajdhani-LICENSE.txt) |

## Project assets and external resources

[Artwork notes](ARTWORK.md) document the generated title lettering, concept studies, rock texture and rendered menu images. The [terrain generator](tools/fjord.cpp) combines procedural terrain with modified public-domain elevation data from the U.S. Geological Survey [3D Elevation Program](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services) and waterways adapted from [Natural Earth 1:10m rivers and lake centerlines](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/). Coastlines and waterways have been rescaled, repositioned and joined to create a fictional landscape.

The voices in The Ninth Channel, Free Flight, Switchback, Night Shift, Breakwater, Double or Nothing, Whitewater, Dead Air and the earlier Final Approach were generated with OpenAI Sound from original dialogue, edited, filtered and mixed for the game. The two music cues, *First Light* and *Slipstream*, and the six sound effects in `dist/sfx/` were prepared from the project’s local audio sources.

Server operators supply any [GeoIP country databases](server/regions.md) separately. The optional [PlayCanvas benchmark](tests/renderer/README.md) requires a separate engine install.

## Satellite imagery and forest measurements

The [scenery attribution](dist/scenery/NOTICE.txt) covers the derived WebP pages and forest data in `dist/scenery/`. The sources are ESA WorldCover, Copernicus Sentinel-2 and Meta/WRI CHMv2, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [artwork notes](ARTWORK.md) describe processing and reproduction.
