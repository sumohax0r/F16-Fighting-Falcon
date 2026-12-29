"""Extract north-up RGB material samples for the two scenery study areas.

    python3 tools/scenery/imagery.py --output /path/to/survey-cache

Tested with Rasterio 1.3.11 (GDAL 3.9.2), NumPy 1.26.4 and Pillow 11.3.0.
Read just the requested windows of the remote Cloud Optimized GeoTIFFs.
These intermediate rasters stay out of the game. compile.py uses the RGB
samples and land masks to derive the terrain material pages.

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


# Local agricultural and upland forest patterns from the Willamette Valley
# and the east side of Mount Rainier. The flight map itself is fictional.
SITES = {'alder': (45.226, -123.276), 'glacier': (46.812, -121.552)}
SIZES = {'alder': 1024, 'glacier': 2048}
METRES_PER_PIXEL = {'alder': 10, 'glacier': 14}
SOURCE = 'https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021'
HASHES = {
    'alder': '0a83834133861feacde7a144667446c3c86d058b3760c0fcb827a9f8a8424bb5',
    'glacier': '31e2f9257a777a1d69032e331668ce99f47b1b87e2c57758b574e1f9f3d83300',
}


def bounds(site):
    """West, south, east and north edges shared by color and vegetation."""
    lat, lon = SITES[site]
    radius = SIZES[site] * METRES_PER_PIXEL[site] / 2
    dx = radius / (111320 * math.cos(math.radians(lat)))
    dy = radius / 111132
    return lon - dx, lat - dy, lon + dx, lat + dy


def reflectance(name):
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds

    lat, lon = SITES[name]
    size = SIZES[name]
    row = f'N{math.floor(lat):02d}'
    tile = f'{row}W{math.ceil(-lon):03d}'
    url = f'{SOURCE}/{row}/ESA_WorldCover_10m_2021_v200_{tile}_S2RGBNIR.tif'
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY=3,
                       CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'):
        with rasterio.open(url) as src:
            if src.tags().get('product_tile') != tile or src.crs.to_epsg() != 4326:
                raise ValueError(f'Unexpected WorldCover source for {name}')
            # The RGBNIR product is stored B04, B03, B02, B08.
            data = src.read(window=from_bounds(*bounds(name), src.transform),
                            out_shape=(4, size, size), resampling=Resampling.cubic)[:3]
    digest = hashlib.sha256(data.astype('<u2').tobytes()).hexdigest()
    if digest != HASHES[name]:
        raise ValueError(f'{tile} samples changed. Check source and GDAL version. Got {digest}')
    return data


def color(data):
    from rasterio.fill import fillnodata

    # Clouds and snow leave scattered holes in the annual median. Fill
    # these before filtering so black edges cannot reach nearby rock.
    valid = np.all(data > 0, axis=0).astype('uint8')
    rgb = np.stack([fillnodata(band.astype('float32'), mask=valid,
                              max_search_distance=256, smoothing_iterations=3)
                    for band in data], axis=2)
    if rgb.min() <= 0:
        raise ValueError('Incomplete coverage after interpolation')
    # Mild haze correction, with a soft shoulder to preserve bright scree.
    rgb = np.maximum(14., rgb - [52, 52, 90])
    tone = (rgb / (rgb + 1700)) ** .51
    return Image.fromarray(np.rint(255 * tone).astype('uint8'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    output = parser.parse_args().output
    output.mkdir(exist_ok=True, parents=True)
    for site in SITES:
        color(reflectance(site)).save(output / f'{site}.png')
