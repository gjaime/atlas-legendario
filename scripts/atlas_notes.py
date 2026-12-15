#!/usr/bin/env python3
"""Build episode-notes.json: a short summary and the chapters of every episode.

Both come from the public YouTube description: the opening paragraphs, without
sponsor blocks or channel promotion, and the timestamp lines YouTube itself uses
for chapters. The page loads this file only when it shows an episode.

  python3 scripts/atlas_notes.py                   # from the private metadata store
  python3 scripts/atlas_notes.py --fetch-missing   # also ask YouTube (yt-dlp) for new videos
"""
import argparse
import gzip
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from atlas_paths import DATA_DIR, ROOT

STORE = Path(os.environ.get('ATLAS_STORE', ROOT / 'local-data/leyendas-legendarias'))
OUTPUT = DATA_DIR / 'episode-notes.json'
SUMMARY_LIMIT = 600
TIMESTAMP = re.compile(r'^\s*\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?\s*[-–—:|]?\s*(.+?)\s*$')
URL = re.compile(r'https?://|www\.|\.com/', re.IGNORECASE)
# Channel promotion closes the editorial part of every description.
STOP = re.compile(r'^(también puedes escuchar|apóyanos|suscríbete|síguenos|visita nuestra|escúchanos|#)', re.IGNORECASE)
SPONSOR = re.compile(r'®|™|promoci[oó]n|patrocin|c[oó]digo|descuento|gratis|obt[eé]n|encuentra looks', re.IGNORECASE)


def seconds(stamp):
    total = 0
    for part in stamp.split(':'):
        total = total * 60 + int(part)
    return total


def chapters(text):
    found = []
    for line in text.splitlines():
        match = TIMESTAMP.match(line)
        if match and not URL.search(match.group(2)):
            found.append([seconds(match.group(1)), match.group(2)])
    found.sort(key=lambda item: item[0])
    # One stray time is not a chapter list.
    return found if len(found) >= 2 else []


def summary(text):
    kept = []
    for paragraph in re.split(r'\n\s*\n', text.strip()):
        paragraph = ' '.join(paragraph.split())
        if not paragraph:
            continue
        if STOP.match(paragraph) or TIMESTAMP.match(paragraph):
            break
        if URL.search(paragraph) or SPONSOR.search(paragraph) or len(paragraph) < 80:
            continue
        kept.append(paragraph)
        if len(kept) == 2:
            break
    result = ' '.join(kept)
    if len(result) <= SUMMARY_LIMIT:
        return result
    cut = result[:SUMMARY_LIMIT]
    end = max(cut.rfind('. '), cut.rfind('? '), cut.rfind('! '))
    return cut[:end + 1] if end > SUMMARY_LIMIT // 2 else cut.rsplit(' ', 1)[0] + '…'


def notes(description):
    text = description or ''
    entry = {'summary': summary(text), 'chapters': chapters(text)}
    return {key: value for key, value in entry.items() if value}


def from_store(video_id):
    path = STORE / 'videos' / f'{video_id}.json.gz'
    if not path.exists():
        return None
    with gzip.open(path, 'rt', encoding='utf-8') as stream:
        return json.load(stream)['metadata'].get('description')


def from_youtube(video_id):
    import yt_dlp
    with yt_dlp.YoutubeDL({'quiet': True, 'skip_download': True, 'noplaylist': True,
                           'ignore_no_formats_error': True, 'socket_timeout': 20}) as client:
        info = client.extract_info('https://www.youtube.com/watch?v=' + video_id, download=False)
    return info.get('description') if info and info.get('id') == video_id else None


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--fetch-missing', action='store_true', help='Fetch descriptions not in the store from YouTube')
    args = parser.parse_args()
    catalog = json.loads((DATA_DIR / 'catalog.json').read_text(encoding='utf-8'))
    previous = json.loads(OUTPUT.read_text(encoding='utf-8'))['by_video_id'] if OUTPUT.exists() else {}
    result, missing = {}, []
    for episode in catalog['episodes']:
        video_id = episode['video_id']
        description = from_store(video_id)
        if description is None and args.fetch_missing and video_id not in previous:
            try:
                description = from_youtube(video_id)
            except Exception as error:  # A failed video keeps no notes; the page hides the section.
                print(f'  {video_id}: {error}')
        if description is None:
            if video_id in previous:
                result[video_id] = previous[video_id]
            else:
                missing.append(video_id)
            continue
        entry = notes(description)
        if entry:
            result[video_id] = entry
    document = {'schema_version': 1, 'generated_at': datetime.now(timezone.utc).isoformat(),
                'source': 'Descripciones públicas de YouTube de Leyendas Legendarias',
                'by_video_id': result}
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    with_chapters = sum('chapters' in entry for entry in result.values())
    print(f'{len(result)} episodes with notes ({with_chapters} with chapters); {len(missing)} without description.')


if __name__ == '__main__':
    main()
