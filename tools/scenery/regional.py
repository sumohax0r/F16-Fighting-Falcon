"""Extract four regional RGB surfaces and matching WorldCover masks.

    python3 tools/scenery/regional.py --output /path/to/survey-cache

Requires Rasterio 1.3.11 (GDAL 3.9.2), NumPy and Pillow. Crop web-hosted
GeoTIFFs by window. Inputs are only needed to rebuild the scenery atlas.

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data
(2021) processed by ESA WorldCover consortium. CC BY 4.0.
https://creativecommons.org/licenses/by/4.0/
https://registry.opendata.aws/esa-worldcover-vito-composites/
Zanaga et al. (2022), https://doi.org/10.5281/zenodo.7254221
"""
import argparse
import hashlib
import math
from pathlib import Path

import numpy as np
from PIL import Image

from imagery import SOURCE, color


SITES = {
    'forest': (47.685, -123.755),   # Olympic Peninsula, Washington
    'tropical': (19.71, -155.19),   # Hilo uplands, Hawai‘i
    'desert': (36.17, -115.55),     # Red Rock Canyon, Nevada
    'alpine': (48.68, -113.71),     # Glacier National Park, Montana
}
SIZE = 1024
METRES_PER_PIXEL = 22
# Pin both the resampled RGB data and the corresponding classification.
HASHES = {
    'forest': '0a494fc20052af4eb4345f093fa85449541cd88153835d545d03c52dbdc2a5bb',
    'tropical': 'c26a57a33cfa6f514d1fe166e98d0c89d73880ee9b00bb0b1f77abc5b1bf3a13',
    'desert': 'ebce3830442590cf5666de895b15d24a8cf64b3a4a05d5a1dacdda608cb224b7',
    'alpine': 'a1d73e9757c356453fb6c4ae23649b0e8bc03f705a58e6203fbf76cce64f0ce1',
}


def bounds(name):
    lat, lon = SITES[name]
    radius = SIZE * METRES_PER_PIXEL / 2
    dx = radius / (111320 * math.cos(math.radians(lat)))
    dy = radius / 111132
    return lon - dx, lat - dy, lon + dx, lat + dy


def extract(name, output):
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds
    from forest import land_cover

    # Each selected area fits within a single degree of latitude/longitude.
    lat, lon = SITES[name]
    row = f'N{math.floor(lat):02d}'
    tile = f'{row}W{math.ceil(-lon):03d}'
    url = f'{SOURCE}/{row}/ESA_WorldCover_10m_2021_v200_{tile}_S2RGBNIR.tif'
    footprint = bounds(name)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY=3,
                       CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'):
        with rasterio.open(url) as src:
            if src.tags().get('product_tile') != tile or src.crs.to_epsg() != 4326:
                raise ValueError(f'Unexpected WorldCover source for {name}')
            rgb = src.read(window=from_bounds(*footprint, src.transform),
                           out_shape=(4, SIZE, SIZE), resampling=Resampling.cubic)[:3]
        classes = land_cover(lat, lon, footprint, SIZE)
    digest = hashlib.sha256(rgb.astype('<u2').tobytes() + classes.tobytes()).hexdigest()
    if digest != HASHES[name]:
        raise ValueError(f'{tile} samples changed. Check sources and GDAL version. Got {digest}')
    # The game supplies its own buildings, snow cover and water.
    exclude = np.isin(classes, (50, 70, 80))
    color(rgb).save(output / f'{name}.png')
    Image.fromarray(exclude.astype('uint8') * 255).save(output / f'{name}-mask.png')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    output = parser.parse_args().output
    output.mkdir(exist_ok=True, parents=True)
    for site in SITES:
        extract(site, output)
