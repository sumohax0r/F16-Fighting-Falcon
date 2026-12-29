#!/usr/bin/env python3
"""Build synchronous, packed vegetation maps and matching imagery exclusion masks.

Run python3 tools/scenery/forest.py /path/to/work with rasterio, numpy and Pillow.
WorldCover and canopy height are sampled at the same grid centers as imagery.py.
Both source datasets are CC BY 4.0. See ARTWORK.md for full credits.

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data
(2021) processed by ESA WorldCover consortium. https://doi.org/10.5281/zenodo.7254221
Meta and WRI (2026), CHMv2. Source imagery for CHM © 2016 Vantor.
https://registry.opendata.aws/dataforgood-fb-forestsv2/
https://creativecommons.org/licenses/by/4.0/
"""
import argparse
import base64
from itertools import groupby
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.windows import from_bounds

from imagery import SITES, SIZES, bounds

OUTPUT = Path(__file__).resolve().parents[2] / "dist" / "scenery" / "forest-maps.js"
SIZE = 256
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
HEIGHT = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/"


def land_cover(lat, lon, footprint, samples):
    """WorldCover 2021 v200. Each selected footprint lies inside one 3° tile."""
    tile = f"N{3 * int(lat // 3):02d}W{-3 * int(lon // 3):03d}"
    url = f"{WORLDCOVER}ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"
    with rasterio.open(url) as source:
        window = from_bounds(*footprint, source.transform)
        classes = source.read(1, window=window, out_shape=(samples, samples))
    if not classes.all():
        raise ValueError(f"Incomplete WorldCover footprint in {tile}")
    return classes


def canopy(footprint, samples):
    """Reproject WRI/Meta CHMv2 from Web Mercator, including cross-tile cells."""
    west, south, east, north = footprint
    sample = (np.arange(samples) + .5) / samples
    # CHMv2 tiles use zoom-10 quadkeys. Each 32768² tile has a 4096²
    # overview (~7 m on the ground here), finer than our 10–14 m footprint.
    x = (180 + west + sample * (east - west)) * 1024 / 360
    y = (1 - np.arcsinh(np.tan(np.radians(north + sample * (south - north)))) / np.pi) * 512
    grid = np.zeros((samples, samples), dtype=np.uint8)
    for tx in np.unique(x.astype(int)):
        for ty in np.unique(y.astype(int)):
            key = "".join(str(((tx >> i) & 1) + 2 * ((ty >> i) & 1)) for i in range(9, -1, -1))
            with rasterio.open(f"{HEIGHT}{key}.tif") as source:
                if source.width != 32768 or 8 not in source.overviews(1):
                    raise ValueError(f"Unknown CHMv2 tile layout in {key}")
                data = source.read(1, out_shape=(4096, 4096))
            cols = np.flatnonzero(x.astype(int) == tx)
            rows = np.flatnonzero(y.astype(int) == ty)
            src_x = ((x[cols] - tx) * 4096).astype(int)
            src_y = ((y[rows] - ty) * 4096).astype(int)
            grid[np.ix_(rows, cols)] = data[np.ix_(src_y, src_x)]
    grid[grid == 255] = 0
    return grid


def cells(grid):
    """Alder uses 4×4 samples per 40 m cell, Glacier 8×8 per 112 m cell."""
    scale = grid.shape[0] // SIZE
    return grid.reshape(SIZE, scale, SIZE, scale).transpose(0, 2, 1, 3).reshape(SIZE, SIZE, -1)


def pack(site, cover, height):
    # 0 exposed rock, ice or water, 1 built-up, 2 grass, 3 fields, 4 scrub.
    classes = np.zeros(256, dtype=np.uint8)
    classes[[50, 30, 90, 40, 20, 10, 95]] = [1, 2, 2, 3, 4, 5, 5]
    grouped = cells(classes[cover])
    land = np.stack([(grouped == value).sum(axis=2) for value in range(6)]).argmax(axis=0)

    # The upper quartile keeps the crowns above gaps in the understory.
    # Ignore isolated edge samples and suppress stale heights after clearing.
    quartile = grouped.shape[2] * 3 // 4
    h = np.partition(cells(height), quartile, axis=2)[:, :, quartile].clip(max=31)
    trees = land == 5
    land[trees & (h < 4)] = 4
    h[land < 5] = 0

    # WorldCover maps tree cover without species. These are artistic stand
    # types, inferred from the local canopy and biome for the fictional map.
    # Keep alpine stands evergreen. In Alder, short field-edge stands read
    # as broadleaf and intermediate stands as mixed forest.
    if site == "alder":
        edge = np.any((grouped == 2) | (grouped == 3), axis=2)
        land[trees & (h >= 4) & (h < 21)] = 7
        land[trees & (h >= 4) & ((h < 11) | (edge & (h < 18)))] = 6
    return (land.astype(np.uint8) << 5) | h


def encode(data):
    # Class zero never has tree height. Codes 1..31 can therefore count
    # additional copies of the previous pixel, e.g. across open fields.
    packed = bytearray()
    for value, run in groupby(data.tobytes()):
        packed.append(value)
        extra = len(list(run)) - 1
        while extra > 0:
            packed.append(min(31, extra) if extra > 1 else value)
            extra -= 31
    return base64.b64encode(packed).decode("ascii")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path, help="Directory for compile.py exclusion masks")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    args.work.mkdir(parents=True, exist_ok=True)
    records = []
    for site, (lat, lon) in SITES.items():
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY=3,
                           CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
            footprint = bounds(site)
            cover = land_cover(lat, lon, footprint, SIZES[site])
            height = canopy(footprint, SIZES[site])
        mask = 255 * np.isin(cover, [50, 70, 80]).astype(np.uint8)
        Image.fromarray(mask).save(args.work / f"{site}-mask.png")
        data = pack(site, cover, height)
        if not ((height[cover == 10] > 5).mean() > .5 > (height[cover != 10] > 5).mean()):
            raise ValueError(f"Canopy and land-cover surveys disagree in {site}")
        print(site, "cells per class", np.bincount((data >> 5).ravel()))
        records.append(f"export const {site.upper()} = decode('{encode(data)}')")
    header = f"""// Generated by tools/scenery/forest.py from ESA WorldCover and Meta/WRI CHMv2.
// Data CC BY 4.0, see ARTWORK.md. Bits 7..5 land class, bits 4..0 canopy metres.
export const N = {SIZE}
function decode(data) {{
  const bytes = atob(data), cells = new Uint8Array(N * N)
  let cursor = 0
  for (let i = 0; i < bytes.length; i++) {{
    const value = bytes.charCodeAt(i)
    if (value > 0 && value < 32) {{
      cells.fill(cells[cursor - 1], cursor, cursor + value)
      cursor += value
    }} else cells[cursor++] = value
  }}
  if (cursor !== cells.length) throw new Error('Invalid forest map size')
  return cells
}}
"""
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(header + "\n".join(records) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
