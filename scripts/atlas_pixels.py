#!/usr/bin/env python3
"""Build the episode images of the Atlas: 8-bit (retro) and colour WebP (modern).

Each episode thumbnail becomes a 120x68 grayscale PNG with exactly eight levels
(0, 36, 73 ... 255). The page colours it per monitor with an SVG
feComponentTransfer filter, so one file serves the LL, green and amber screens.
The modern display gets a 320x180 colour WebP of the same thumbnail.
YouTube thumbnails are cached under local-data/ (outside git) and only fetched
when missing; the visitor's browser never contacts YouTube for them.

  python3 scripts/atlas_pixels.py            # build missing images
  python3 scripts/atlas_pixels.py --force    # rebuild every image
"""
import argparse
import json
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from PIL import Image, ImageEnhance, ImageOps, ImageStat

from atlas_paths import DATA_DIR, ROOT, STANDALONE

LEVELS = 8
THUMB_SIZE = (120, 68)
IMG_DIR = ROOT / ('web/img' if STANDALONE else 'static/img/leyendas-legendarias')
OUT_DIR = IMG_DIR / 'px'
COLOR_DIR = IMG_DIR / 'thumbs'
COLOR_SIZE = (320, 180)
CACHE = ROOT / 'local-data/leyendas-legendarias/thumbs'
THUMB_URL = 'https://i.ytimg.com/vi/{}/hqdefault.jpg'


def levels(gray, size):
    """Resize and posterize to eight evenly spaced gray values."""
    small = ImageOps.autocontrast(gray, cutoff=1).resize(size, Image.LANCZOS)
    small = ImageEnhance.Contrast(small).enhance(1.1)
    step = 255 / (LEVELS - 1)
    return small.point(lambda v: round(min(LEVELS - 1, v * LEVELS // 256) * step))


def source(video_id, fetch=True):
    """Cached 16:9 thumbnail in colour, or None when offline and not cached."""
    cached = CACHE / f'{video_id}.jpg'
    if not cached.exists():
        if not fetch:
            return None
        request = Request(THUMB_URL.format(video_id), headers={'User-Agent': 'atlas-legendario/1.0'})
        with urlopen(request, timeout=20) as response:
            cached.write_bytes(response.read())
        time.sleep(0.15)
    image = Image.open(cached).convert('RGB')
    # hqdefault is 4:3 with letterbox bars around 16:9 videos.
    return image.crop((0, 45, 480, 315)) if image.size == (480, 360) else image


def thumbnail(image):
    return levels(ImageEnhance.Sharpness(image.convert('L')).enhance(1.4), THUMB_SIZE)


def trim_bars(image, dark=20, limit=0.4):
    """Drop the black letterbox rows of videos wider than 16:9 (at most 40% of the height)."""
    gray = image.convert('L')
    width, height = gray.size
    # Row means, not maxima: JPEG noise leaves stray bright pixels inside the bars.
    rows = [ImageStat.Stat(gray.crop((0, y, width, y + 1))).mean[0] for y in range(height)]
    top = next((y for y, mean in enumerate(rows) if mean > dark), 0)
    bottom = height - next((y for y, mean in enumerate(reversed(rows)) if mean > dark), 0)
    # A real letterbox is symmetric; a dark sky or floor on one side is artwork.
    if top < 4 or abs(top - (height - bottom)) > 4 or top + height - bottom > height * limit:
        return image
    return image.crop((0, top, width, bottom))


def color(image):
    return ImageOps.fit(trim_bars(image), COLOR_SIZE, Image.LANCZOS)


def brand(source, size):
    image = Image.open(source).convert('RGBA')
    flat = Image.new('RGBA', image.size, (0, 0, 0, 255))
    flat.alpha_composite(image)
    return levels(flat.convert('L'), size)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--force', action='store_true', help='Rebuild images that already exist')
    parser.add_argument('--offline', action='store_true', help='Use cached thumbnails only')
    args = parser.parse_args()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    COLOR_DIR.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, filename, size in [('emblema', 'emblema.png', (64, 64)), ('logo', 'logo.webp', (133, 33))]:
        target = OUT_DIR / f'{name}.png'
        if args.force or not target.exists():
            brand(IMG_DIR / filename, size).save(target, optimize=True)
    catalog = json.loads((DATA_DIR / 'catalog.json').read_text())
    built, failed = 0, []
    for episode in catalog['episodes']:
        target = OUT_DIR / f"{episode['video_id']}.png"
        target_color = COLOR_DIR / f"{episode['video_id']}.webp"
        if target.exists() and target_color.exists() and not args.force:
            continue
        try:
            image = source(episode['video_id'], fetch=not args.offline)
        except (HTTPError, URLError, OSError) as error:
            failed.append(f"{episode['video_id']}: {error}")
            continue
        if image is None:
            failed.append(f"{episode['video_id']}: not cached")
            continue
        thumbnail(image).save(target, optimize=True)
        color(image).save(target_color, 'WEBP', quality=72, method=6)
        built += 1
    print(f'{built} episodes built in {OUT_DIR.relative_to(ROOT)} and {COLOR_DIR.relative_to(ROOT)}; {len(failed)} failed.')
    for line in failed:
        print('  ' + line)
    # The page hides the picture of an episode without image, so a failure is not fatal.


if __name__ == '__main__':
    main()
