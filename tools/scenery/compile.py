"""Compile the two satellite surveys into the flight renderer's WebP pages.

    python3 tools/scenery/imagery.py --output /path/to/survey-cache
    python3 tools/scenery/forest.py /path/to/survey-cache
    python3 tools/scenery/compile.py /path/to/survey-cache

Uses NumPy and Pillow with WebP support. For each study area imagery.py
provides <name>.png (RGB) and forest.py provides <name>-mask.png (0 for
land, 255 for excluded surfaces). The 1024² and 2048² surveys both keep
their native sample spacing at the finest of three levels.
The output is *modulation* for the material shader, not a lit ground color.
Contains modified Copernicus Sentinel data (2021), processed by the ESA
WorldCover consortium. CC BY 4.0. See imagery.py for sources and credits.
"""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from imagery import SITES, SIZES


OUT = Path(__file__).resolve().parents[2] / 'dist' / 'scenery' / 'v1'
LEVELS = 3


def read(path, mode):
    with Image.open(path) as image:
        if image.width != image.height or image.width not in (1024, 2048):
            raise ValueError(f'Expected a square 1024 or 2048 px survey in {path}')
        return np.asarray(image.convert(mode), dtype=np.float32) / 255


def blur(field, radius):
    """Linear filter of scalar or RGB unit-range fields at survey scale."""
    image = Image.fromarray(np.rint(field * 255).astype('uint8'))
    return np.asarray(image.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32) / 255


def material(rgb, mask):
    if rgb.shape[:2] != mask.shape:
        raise ValueError('The exclusion mask must match the imagery dimensions')
    # The flight map has its own water, streets and snow distribution. Fill
    # excluded pixels with local land color so their high-contrast outlines
    # don't print through the game terrain. Fade broad voids to the mean.
    # Expand masks by one sample for mixed shoreline and rooftop pixels.
    mask = np.asarray(Image.fromarray(mask).filter(ImageFilter.MaxFilter(3)))
    valid = mask < .5
    if valid.mean() < .35:
        raise ValueError('Too little unmasked land in survey')
    mean = rgb[valid].mean(axis=0, dtype=np.float64).astype(np.float32)
    coverage = 1 - mask
    neighbors = rgb * coverage[..., None]
    # Broad first to keep glacial patches from acquiring a dark outline.
    fill = mean
    for radius in (64, 12):
        fill = (blur(neighbors, radius) + .18 * fill) / (blur(coverage, radius)[..., None] + .18)
    keep = (coverage * blur(coverage, 2))[..., None]
    rgb = rgb * keep + fill * (1 - keep)

    # Suppress the original solar exposure at hill scale. Retain the
    # smaller variations of talus, vegetation and cultivated patches.
    light = .22 * rgb[..., 0] + .70 * rgb[..., 1] + .08 * rgb[..., 2]
    large = blur(light, 38)
    small = blur(light, 2)
    detail = (light - large + .55 * (light - small)) / (.15 + large)
    detail += .35 * (large - large.mean())
    detail -= detail[valid].mean()
    # Keep scalar gains in float32 across NumPy's promotion rule changes.
    relief = .275 * np.tanh(detail / max(.12, np.float32(1.9) * detail[valid].std()))

    # Center chroma separately so overcast mountain scenes and sunny
    # agricultural surveys apply a similar tint to the game's albedo.
    hue = (rgb - light[..., None]) / (.17 + light[..., None])
    hue -= hue[valid].mean(axis=0, dtype=np.float64)
    # White-balancing a predominantly green scene can push sunlit
    # clearings towards magenta. Keep the golden tones of those clearings.
    hue[..., 2] = .6 * hue[..., 2] - 1.12 * hue[..., 0]
    tint = .145 * np.tanh(hue / max(.09, np.float32(2.1) * hue[valid].std()))
    modulation = relief[..., None] + tint
    # In the widest voids, restore some land grain from a different
    # quadrant of this same survey, excluding all masked donor sites.
    weight = blur(mask, 5) * blur(coverage[::-1, ::-1].copy(), 5)
    modulation += .62 * weight[..., None] * (modulation[::-1, ::-1] - modulation)
    modulation -= modulation.mean(axis=(0, 1), dtype=np.float64)
    return Image.fromarray(np.clip(np.rint(128 + 255 * modulation), 0, 255).astype('uint8'))


def pages(image, directory):
    # Filter the entire region *before* cutting pages. Each gutter contains
    # its neighbor's samples and only the outer survey border is clamped.
    # Relative UV margins stay at 1/64 of the page interior at both sizes.
    tile = image.width >> (LEVELS - 1)
    border = tile // 64
    edge = tile + 2 * border
    apron = ((border, border), (border, border), (0, 0))
    directory.mkdir(parents=True, exist_ok=True)
    for level in range(LEVELS):
        count = 1 << level
        overview = image.resize((tile * count,) * 2, Image.Resampling.LANCZOS)
        sheet = Image.fromarray(np.pad(np.asarray(overview), apron, mode='edge'))
        for z in range(count):
            for x in range(count):
                u, v = x * tile, z * tile
                page = sheet.crop((u, v, u + edge, v + edge))
                path = directory / f'{level}-{x}-{z}.webp'
                page.save(path, quality=89, method=6)
                yield path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output', type=Path, default=OUT)
    parser.add_argument('--site', choices=SITES, help='Build a single survey')
    args = parser.parse_args()
    for site in ([args.site] if args.site else SITES):
        rgb = read(args.source / f'{site}.png', 'RGB')
        mask = read(args.source / f'{site}-mask.png', 'L')
        if rgb.shape[0] != SIZES[site]:
            raise ValueError(f'Stale {site} survey. Rebuild imagery and masks before compiling.')
        files = list(pages(material(rgb, mask), args.output / site))
        total = sum(path.stat().st_size for path in files)
        print(f'{site}  {len(files)} pages  {total:,} bytes')


if __name__ == '__main__':
    main()
