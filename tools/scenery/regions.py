"""Pack the four background terrain materials into two device-sized atlases.

    python3 tools/scenery/regional.py --output /path/to/regional-cache
    python3 tools/scenery/regions.py /path/to/regional-cache

Use the aligned RGB imagery and exclusion masks from regional.py. Contains
modified Copernicus Sentinel data (2021), processed by the ESA WorldCover
consortium. CC BY 4.0. See regional.py for source information.
"""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

from compile import OUT, material, read


# Row order follows texture coordinates, with flipY disabled.
QUADRANTS = ('forest', 'tropical', 'desert', 'alpine')


def survey(cache, name):
    rgb = read(cache / f'{name}.png', 'RGB')
    mask = read(cache / f'{name}-mask.png', 'L')
    if rgb.shape[:2] != (1024, 1024):
        raise ValueError(f'Expected a 1024 px survey for {name}')
    return material(rgb, mask)


def atlas(surveys, size):
    sheet = Image.new('RGB', (size * 2, size * 2))
    # The shader mirrors over the inner 99.5% of each quadrant. Clamp
    # the edge samples in the margin and ease their contrast to reduce
    # bleed between regions under coarse mip filtering.
    margin = round(size * .0025)
    coord = np.arange(size).clip(margin, size - 1 - margin)
    distance = np.minimum(coord, size - 1 - coord) - margin
    t = np.minimum.outer(distance, distance).astype(np.float32)
    t = np.minimum(t / (size * .012), 1)
    weight = (.55 + .45 * t * t * (3 - 2 * t))[..., None]
    for i, survey_image in enumerate(surveys):
        # Filter each source before packing. A single sheet resize would
        # introduce foreign colors through the Lanczos kernel at the join.
        image = survey_image.resize((size, size), Image.Resampling.LANCZOS)
        pixels = np.asarray(image, dtype=np.float32)[np.ix_(coord, coord)]
        tile = np.rint(128 + weight * (pixels - 128)).astype('uint8')
        sheet.paste(Image.fromarray(tile), (i % 2 * size, i // 2 * size))
    return sheet


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output', type=Path, default=OUT)
    args = parser.parse_args()
    surveys = [survey(args.source, name) for name in QUADRANTS]
    args.output.mkdir(parents=True, exist_ok=True)
    for name, size in [('regions', 1024), ('regions-small', 512)]:
        path = args.output / f'{name}.webp'
        atlas(surveys, size).save(path, quality=75, method=6)
        print(f'{name}  {2 * size}²  {path.stat().st_size:,} bytes')


if __name__ == '__main__':
    main()
