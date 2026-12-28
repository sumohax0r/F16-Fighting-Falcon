"""Prepare USGS 3DEP 1 arc-second elevation samples for fjord.cpp.

Requires Python 3, Pillow and NumPy. Tiles are public domain USGS data
(https://www.usgs.gov/3dep-product-news). Horizontal and vertical scales,
shore heights and positions are fictional. Keep source TIFFs in the cache
for repeat builds. The National Map updates current tiles periodically,
so verify every download and reject silent changes.
"""
import hashlib
import math
from pathlib import Path
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageFilter

surveys = {
    'n23w160': ('20260324', '91388f1e234143ff2199e68499b70157250ceec012f944eae647d9df5b5eb537'),
    'n22w160': ('20260324', '66b47a44a7212ecdb181e2a397bfc2c15b0d1feb189c428eb0c2e8942edccb5e'),
    'n37w113': ('20261027', 'f67b382a763b27940f72554421f351c8c9fe3d7b4872acc4264dfc508bab2cb7'),
    'n44w111': ('20250122', 'ec3e6b490cdd5035af94952a0d6b4415c42b15da6a85ebeae75edaeb51c9afe5'),
    'n47w122': ('20250813', '4aa4673c9cfc33139c020462c06700c5b7fb2bfd7e4c2cbb39c2287a5a98df3e'),
    'n48w124': ('20261021', '3e2352cb163261c22cb3cdf727151856a93b7d37802a3f2919d3ac9ea41b5f20'),
}
cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True, parents=True)


def read(tile):
    revision, expected = surveys[tile]
    path = cache / (tile + '.tif')
    if not path.exists():
        url = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/historical/'
        urllib.request.urlretrieve(f'{url}{tile}/USGS_1_{tile}_{revision}.tif', path.with_suffix('.part'))
        path.with_suffix('.part').replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f'Unexpected USGS tile revision or incomplete file at {path}')
    with Image.open(path) as im:
        assert im.size == (3612, 3612)
        return np.asarray(im)


def sample(out, tile, lat, lon, scale, rx, rz):
    # Each degree tile has six cells of overlap on each edge. Sample
    # pixel centres in the local tangent plane at 25 m game spacing.
    a = read(tile)
    if tile == 'n23w160':
        a = np.maximum(0, np.vstack((a[:3606], read('n22w160')[6:])))
    u = (lon + int(tile[4:])) * 3600 + 5.5
    v = (int(tile[1:3]) - lat) * 3600 + 5.5
    step = .025 * 3600 / (111.2 * scale)
    x = u + np.arange(-40*rx, 40*rx+1) * step / math.cos(math.radians(lat))
    z = v + np.arange(-40*rz, 40*rz+1)[:, None] * step
    assert x.min() >= 0 and z.min() >= 0 and x.max() < a.shape[1]-1 and z.max() < a.shape[0]-1
    i, j = x.astype(int), z.astype(int)
    def row(r):
        return a[r, i] * (1-(x-i)) + a[r, i+1] * (x-i)
    h = row(j)*(1-(z-j)) + row(j+1)*(z-j)
    if tile == 'n23w160':
        # Surveyed sea cells are zero or nodata. Submerge them with a
        # shallow shelf following the actual Kauai coast.
        mask = Image.fromarray(np.uint8((h > 0)*255))
        shelf = np.asarray(mask.filter(ImageFilter.GaussianBlur(17))) / 255.
        h = np.where(h > 0, h, -4 - 92*np.maximum(0, 1-2*shelf)**2)
    assert np.isfinite(h).all() and h.min() >= -100
    h.round().astype('<i2').tofile(out)


with (cache / 'ranges.bin').open('wb') as out:
    sample(out, 'n48w124', 47.80, -123.65, 1, 14, 15)   # Olympic Mountains
    sample(out, 'n47w122', 46.853, -121.758, 1.18, 21, 17)  # Mount Rainier
    sample(out, 'n44w111', 43.74, -110.81, .92, 13, 12)  # Teton Range
    sample(out, 'n37w113', 36.15, -112.25, .9, 20, 14)   # Grand Canyon
    sample(out, 'n23w160', 22.07, -159.52, .47, 15, 13)  # Kauai
