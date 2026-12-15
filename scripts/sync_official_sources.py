#!/usr/bin/env python3
"""Import public bibliography and shownote links from LL's own website API."""
import argparse
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from update_metrics import atomic_json

ROOT = Path(__file__).resolve().parents[1]
API = 'https://api.leyendaslegendarias.com/wp-json/wp/v2'


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts = []
    def handle_data(self, data):
        self.parts.append(data)


def plain(value, limit=512):
    parser = PlainText(); parser.feed(str(value or ''))
    return unescape(' '.join(' '.join(parser.parts).split()))[:limit]


def safe_url(value):
    if not isinstance(value, str):
        return None
    parsed = urlparse(value.strip())
    if parsed.scheme.lower() not in ['http', 'https'] or not parsed.netloc or parsed.username or parsed.password:
        return None
    return value.strip()


def youtube_id(value):
    url = safe_url(value)
    if not url:
        return None
    parsed = urlparse(url)
    if parsed.hostname in ['youtu.be', 'www.youtu.be']:
        candidate = parsed.path.strip('/').split('/')[0]
    elif parsed.hostname in ['youtube.com', 'www.youtube.com', 'm.youtube.com']:
        candidate = parse_qs(parsed.query).get('v', [None])[0]
        if candidate is None and parsed.path.startswith(('/embed/', '/shorts/')):
            candidate = parsed.path.split('/')[2]
    else:
        return None
    return candidate if candidate and re.fullmatch(r'[A-Za-z0-9_-]{11}', candidate) else None


def normalize(record, catalog_ids, queried, episode_numbers=None):
    if not isinstance(record, dict) or record.get('released') is False:
        return None
    video_id = youtube_id(record.get('youtube'))
    episode = str(record.get('episode', ''))
    if video_id not in catalog_ids or not re.fullmatch(r'\d+(?:\.\d+)?', episode):
        return None
    expected = (episode_numbers or {}).get(video_id)
    if expected is not None and float(expected) != float(episode):
        return None
    return {
        'video_id': video_id,
        'official_episode_number': episode,
        'official_title': plain(record.get('title')),
        'page_url': 'https://www.leyendaslegendarias.com/episodios/' + episode,
        'api_url': API + '/episode/' + episode,
        'queried_at': queried,
        'sources': [{'title': plain(source.get('title')), 'url': safe_url(source.get('url'))}
                    for source in (record.get('sources') or []) if isinstance(source, dict) and plain(source.get('title'))],
        'shownotes': [{'label': plain(note.get('description'), 256), 'url': safe_url(note.get('image'))}
                     for note in (record.get('shownote') or []) if isinstance(note, dict) and safe_url(note.get('image'))],
        'platforms': {name: safe_url(record.get(name)) for name in ['spotify', 'apple', 'amazon', 'deezer']
                      if safe_url(record.get(name))},
    }


def fetch_json(url):
    request = Request(url, headers={'User-Agent': 'Atlas-Legendario/0.1 (+https://github.com/gjaime/atlas-legendario)'})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, default=ROOT / 'web/data/catalog.json')
    parser.add_argument('--output', type=Path, default=ROOT / 'web/data/official-sources.json')
    parser.add_argument('--max-pages', type=int, default=100)
    parser.add_argument('--episode', type=int, help='Import one official episode for a targeted refresh')
    args = parser.parse_args()
    if args.max_pages < 1:
        parser.error('--max-pages must be positive')
    catalog_rows = json.loads(args.catalog.read_text())['episodes']
    ids = {row['video_id'] for row in catalog_rows}
    numbers = {str(row['episode_number']) for row in catalog_rows if row.get('episode_number') is not None}
    episode_numbers = {row['video_id']: row.get('episode_number') for row in catalog_rows}
    prior = json.loads(args.output.read_text()) if args.output.exists() else {'schema_version': 1, 'by_video_id': {}}
    records = prior['by_video_id']
    imported, updated_ids, seen, complete, detail_errors = 0, set(), set(), False, []
    pages = [API + '/episode/' + str(args.episode)] if args.episode else [API + '/episodes?page=' + str(page) for page in range(1, args.max_pages + 1)]
    for index, url in enumerate(pages):
        payload = fetch_json(url)
        if not isinstance(payload, list):
            raise ValueError('Unexpected official API response; prior file retained')
        if not payload:
            complete = not args.episode
            break
        fingerprint = tuple(str(row.get('id')) for row in payload if isinstance(row, dict))
        if fingerprint in seen:
            raise ValueError('Official API repeated a page; prior file retained')
        seen.add(fingerprint)
        queried = datetime.now(timezone.utc).isoformat()
        for raw in payload:
            number = str(raw.get('episode', ''))
            if not args.episode and number in numbers and raw.get('released') is not False:
                try:
                    detail = fetch_json(API + '/episode/' + number)
                except (HTTPError, URLError, TimeoutError):
                    detail_errors.append(number)
                    continue
                time.sleep(.15)
                if not isinstance(detail, list) or len(detail) != 1:
                    continue
                raw = detail[0]
            row = normalize(raw, ids, queried, episode_numbers)
            if row:
                records[row['video_id']] = row
                updated_ids.add(row['video_id'])
                imported = len(updated_ids)
        print(f'Página {index + 1}: {imported} correspondencias por ID de YouTube', flush=True)
        if index + 1 < len(pages):
            time.sleep(.25)
    output = {'schema_version': 1, 'source': API,
              'last_sync_at': datetime.now(timezone.utc).isoformat(),
              'complete_inventory': complete or prior.get('complete_inventory', False),
              'last_full_sync_at': datetime.now(timezone.utc).isoformat() if complete else prior.get('last_full_sync_at', prior.get('last_sync_at') if prior.get('complete_inventory') else None),
              'updated_records': imported, 'detail_errors': detail_errors,
              'by_video_id': records}
    if not imported and not records:
        raise ValueError('No verified YouTube ID matches; prior file retained')
    atomic_json(args.output, output)
    print(f'Fuentes oficiales: {len(records)} videos enlazados; {imported} actualizados.', flush=True)


if __name__ == '__main__':
    main()
