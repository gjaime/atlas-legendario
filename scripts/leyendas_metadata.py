#!/usr/bin/env python3
"""Collect public YouTube metadata sidecars, then export an auditable catalog.

No media, cookies, captions or individual comments are downloaded.
Install dependency: python3 -m pip install yt-dlp
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import sqlite3
import sys
from zoneinfo import ZoneInfo
from atlas_paths import DATA_DIR
from leyendas_topics import apply_topic_review, classify_topics, compile_taxonomy, load_taxonomy, load_topic_reviews, pipeline_digest, reviews_digest, taxonomy_digest

ROOT = Path(__file__).resolve().parents[1]
STORE = ROOT / 'local-data/leyendas-legendarias'
PUBLIC = DATA_DIR
PLAYLIST = 'https://www.youtube.com/playlist?list=PLyyd3ce1KHvpnk4iG4TGiHHm-0_mXE68D'
TZ = ZoneInfo('America/Mexico_City')


def utcnow():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, data, compressed=False, compact=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    opener = gzip.open if compressed else open
    with opener(temporary, 'wt', encoding='utf-8') as stream:
        json.dump(data, stream, ensure_ascii=False, allow_nan=False,
                  separators=(',', ':') if compact else None)
        stream.write('\n')
    temporary.replace(path)


def read_json(path):
    opener = gzip.open if path.suffix == '.gz' else open
    with opener(path, 'rt', encoding='utf-8') as stream:
        return json.load(stream)


class Logger:
    def __init__(self, video_id):
        self.video_id = video_id
        self.messages = []

    def debug(self, message):
        pass

    def warning(self, message):
        self.messages.append(message)

    def error(self, message):
        self.messages.append(message)


def collect(args):
    import yt_dlp
    from yt_dlp.version import __version__
    inventory = STORE / 'playlist.json.gz'
    if not inventory.exists() or args.refresh_inventory:
        started = utcnow()
        with yt_dlp.YoutubeDL({'extract_flat': True, 'quiet': True,
                              'socket_timeout': 20, 'retries': 2}) as client:
            info = client.extract_info(PLAYLIST, download=False)
            data = client.sanitize_info(info)
        if inventory.exists():
            previous = read_json(inventory)
            stamp = re.sub(r'[^0-9A-Za-z]', '-', previous['queried_at'])
            archive = STORE / 'history' / 'playlist' / (stamp + '.json.gz')
            archive.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(inventory, archive)
        write_json(inventory, {'schema_version': 1, 'source_url': PLAYLIST,
                   'query_started_at': started, 'queried_at': utcnow(),
                   'yt_dlp_version': __version__, 'metadata': data}, True)
    entries = read_json(inventory)['metadata']['entries']
    ids = list(dict.fromkeys(e['id'] for e in entries if e.get('id')))
    pending = [i for i in ids if args.refresh or not (STORE / 'videos' / (i + '.json.gz')).exists()]
    if args.limit:
        pending = pending[:args.limit]
    print(f'Inventario: {len(entries)} entradas, {len(ids)} videos únicos, {len(pending)} por consultar.', flush=True)

    def fetch(video_id):
        started = utcnow()
        url = 'https://www.youtube.com/watch?v=' + video_id
        logger = Logger(video_id)
        try:
            with yt_dlp.YoutubeDL({'quiet': True, 'logger': logger,
                    'skip_download': True, 'noplaylist': True,
                    'ignore_no_formats_error': True, 'socket_timeout': 15,
                    'retries': 1, 'extractor_retries': 1,
                    'extractor_args': {'youtube': {'skip': ['dash', 'hls']}}}) as client:
                info = client.extract_info(url, download=False)
                if not info or info.get('id') != video_id:
                    raise ValueError('El extractor no devolvió el video esperado')
                data = client.sanitize_info(info)
            queried = utcnow()
            sidecar = {'schema_version': 1, 'source_url': url,
                       'query_started_at': started, 'queried_at': queried,
                       'queried_at_local': datetime.fromisoformat(queried).astimezone(TZ).isoformat(),
                       'timezone': str(TZ), 'yt_dlp_version': __version__,
                       'warnings': logger.messages, 'metadata': data}
            destination = STORE / 'videos' / (video_id + '.json.gz')
            if destination.exists():
                previous = read_json(destination)
                stamp = re.sub(r'[^0-9A-Za-z]', '-', previous['queried_at'])
                archive = STORE / 'history' / video_id / (stamp + '.json.gz')
                archive.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(destination, archive)
            write_json(destination, sidecar, True)
            return video_id, None
        except Exception as exc:
            failure = {'video_id': video_id, 'source_url': url,
                       'query_started_at': started, 'queried_at': utcnow(), 'error': str(exc)}
            write_json(STORE / 'errors' / (video_id + '.json'), failure)
            return video_id, str(exc)

    failures = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(fetch, i) for i in pending]
        for n, future in enumerate(as_completed(futures), 1):
            video_id, error = future.result()
            failures += bool(error)
            print(f'[{n}/{len(pending)}] {video_id}: {error or "OK"}', flush=True)
            if n % 25 == 0:
                export()
    report = export()
    return 0 if not failures and report['fully_extracted'] == report['unique_videos'] else 2


def classify(title):
    match = re.search(r'\bE\s*(\d+(?:\.\d+)?)\b', title, re.I)
    if not match:
        match = re.match(r'^\s*(\d+)\s*[:.\-]', title)
    if not match:
        match = re.search(r'\s[-–—]\s*(\d{1,4})(?=\s*(?:$|\())', title)
    number = (float(match[1]) if '.' in match[1] else int(match[1])) if match else None
    labels = []
    if 'desmuerto' in title.casefold():
        labels.append('desmuerto')
    if re.search(r'\bespecial\b|\bbonus\b|\bextra\b|\btrailer\b|\baniversario\b|\ben vivo\b|\bQ&A\b', title, re.I):
        labels.append('especial')
    kind = 'desmuerto' if 'desmuerto' in labels else ('episodio' if number is not None else ('especial' if labels else 'por_revisar'))
    return number, kind, labels


def extract_guests(title):
    """Use explicit title credits; never infer guests from the episode subject."""
    credits = re.findall(r'\((?:(?:en vivo|entrevista)\s+)?con\s*:?\s*([^()]+)\)', title, re.I)
    # A parenthetical phrase such as '(con consentimiento)' is not a credit.
    credits = [c.strip() for c in credits if c.strip() and (c.strip()[0].isupper() or c.strip().casefold().startswith('el chaparro'))]
    if not credits:
        interview = re.search(r'\bEntrevista con\s+(.+?)(?::|$)', title, re.I)
        bonus = re.search(r'^BONUS:.*\bcon\s+(.+)$', title, re.I)
        if interview or bonus:
            credits = [(interview or bonus)[1].strip()]
    aliases = {'Meny Saenz': 'Meny Sáenz', 'los Hermanos Ambriz': 'Hermanos Ambriz',
               'el Chaparro Salazar': 'Chaparro Salazar'}
    guests = []
    for credit in credits:
        # Keep collective names such as Pepe y Teo and La Cotorrisa intact.
        people = ['Marcos Duarte', 'Antonio Zacruz'] if credit == 'Marcos Duarte y Antonio Zacruz' else [credit]
        for person in people:
            name = aliases.get(person, person)
            if name not in guests:
                guests.append(name)
    return guests


def export():
    inventory = read_json(STORE / 'playlist.json.gz')
    taxonomy = load_taxonomy()
    topic_rules = compile_taxonomy(taxonomy)
    topic_reviews = load_topic_reviews()
    valid_topics = {topic['id'] for topic in taxonomy['topics']}
    rows = []
    for index, entry in enumerate(inventory['metadata']['entries'], 1):
        video_id = entry.get('id')
        if not video_id:
            continue
        path = STORE / 'videos' / (video_id + '.json.gz')
        sidecar = read_json(path) if path.exists() else None
        info = sidecar['metadata'] if sidecar else entry
        queried = sidecar['queried_at'] if sidecar else inventory['queried_at']
        title = info.get('title') or entry.get('title', '')
        number, kind, labels = classify(title)
        guests = extract_guests(title)
        published = None
        if info.get('timestamp') is not None:
            published = datetime.fromtimestamp(info['timestamp'], timezone.utc)
        elif info.get('upload_date'):
            published = datetime.strptime(info['upload_date'], '%Y%m%d').replace(tzinfo=timezone.utc)
        age = (datetime.fromisoformat(queried) - published).total_seconds() / 86400 if published else None
        # Future releases do not have an observed lifetime yet.
        rate = info.get('view_count') / max(1, age) if age is not None and age >= 0 and info.get('view_count') is not None else None
        row = {
            'video_id': video_id, 'youtube_url': 'https://www.youtube.com/watch?v=' + video_id,
            'playlist_position': index, 'episode_number': number, 'kind': kind, 'labels': labels,
            'title': title, 'description': info.get('description'),
            'guests': guests, 'guest_source': 'title' if guests else None,
            'published_at': published.isoformat() if published else None,
            'upload_date': info.get('upload_date'),
            'publication_year': published.astimezone(TZ).year if published else None,
            'duration_seconds': info.get('duration'), 'view_count': info.get('view_count'),
            'view_count_precision': 'extractor_reported' if sidecar else 'playlist_rounded',
            'like_count': info.get('like_count'), 'comment_count': info.get('comment_count'),
            'average_rating': info.get('average_rating'), 'channel_id': info.get('channel_id'),
            'channel': info.get('channel'), 'availability': info.get('availability'),
            'age_limit': info.get('age_limit'),
            'tags': info.get('tags'), 'categories': info.get('categories'),
            'chapters': info.get('chapters'), 'thumbnail': info.get('thumbnail'),
            'queried_at': queried, 'query_started_at': sidecar['query_started_at'] if sidecar else inventory['query_started_at'],
            'days_since_publication': round(age, 4) if age is not None else None,
            'views_per_day': round(rate, 4) if rate is not None else None,
            'likes_per_1000_views': round(info['like_count'] * 1000 / info['view_count'], 4) if info.get('like_count') is not None and info.get('view_count') else None,
            'metadata_status': 'extracted' if sidecar else 'inventory_only',
        }
        classification = classify_topics(title, info.get('description') or '', topic_rules)
        row.update(apply_topic_review(video_id, title, info.get('description') or '',
                                     classification, topic_reviews, valid_topics))
        rows.append(row)
    unique = {r['video_id']: r for r in rows}
    numbered = [r['episode_number'] for r in unique.values() if r['episode_number'] is not None]
    repeated_numbers = sorted({n for n in numbered if numbered.count(n) > 1})
    full = sum(r['metadata_status'] == 'extracted' for r in unique.values())
    guest_names = sorted({g for r in unique.values() for g in r['guests']}, key=str.casefold)
    guest_index = [{'name': g, 'episode_count': sum(g in r['guests'] for r in unique.values())} for g in guest_names]
    topic_index = [{k: topic[k] for k in ['id', 'label', 'description']} |
                   {'episode_count': sum(topic['id'] in r['topics'] for r in unique.values())}
                   for topic in taxonomy['topics']]
    corpus = []
    for row in unique.values():
        document = {k: row[k] for k in ['video_id', 'youtube_url', 'title', 'description',
                    'description_clean', 'topics', 'topic_evidence', 'topic_status',
                    'topic_review_status', 'topic_review_note', 'topic_review_model', 'queried_at']}
        document['text'] = row['title'] + '\n\n' + row['description_clean']
        document['source_sha256'] = hashlib.sha256((row['title'] + '\n\n' + (row['description'] or '')).encode()).hexdigest()
        document['taxonomy_version'] = taxonomy['version']
        corpus.append(json.dumps(document, ensure_ascii=False, separators=(',', ':')) + '\n')
    corpus_text = ''.join(corpus)
    (STORE / 'corpus.jsonl').write_text(corpus_text, encoding='utf-8')
    report = {'schema_version': 1, 'generated_at': utcnow(), 'timezone': str(TZ),
              'playlist_url': PLAYLIST, 'playlist_queried_at': inventory['queried_at'],
              'playlist_entries': len(rows), 'unique_videos': len(unique),
              'fully_extracted': full, 'inventory_only': len(unique) - full,
              'guest_names': len(guest_names), 'videos_with_guest_credit': sum(bool(r['guests']) for r in unique.values()),
              'corpus_documents': len(unique),
              'descriptions_present': sum(bool(r['description']) for r in unique.values()),
              'clean_descriptions_present': sum(bool(r['description_clean']) for r in unique.values()),
              'corpus_sha256': hashlib.sha256(corpus_text.encode()).hexdigest(),
              'taxonomy_version': taxonomy['version'], 'taxonomy_sha256': taxonomy_digest(),
              'topic_pipeline_sha256': pipeline_digest(),
              'topic_classified_videos': sum(bool(r['topics']) for r in unique.values()),
              'topic_unclassified_videos': sum(not r['topics'] for r in unique.values()),
              'topic_review_summary': dict(Counter(r['topic_review_status'] for r in unique.values())),
              'topic_audit': topic_reviews.get('audit', {}),
              'topic_reviews_sha256': reviews_digest(),
              'duplicate_video_ids': sorted({r['video_id'] for r in rows if sum(x['video_id'] == r['video_id'] for x in rows) > 1}),
              'missing_episode_numbers': sorted(set(range(1, int(max(numbered)) + 1)) - set(numbered)) if numbered else [],
              'repeated_episode_numbers': repeated_numbers,
              'missing_fields': {k: sum(r[k] is None for r in unique.values()) for k in ['published_at','view_count','like_count','comment_count','duration_seconds']},
              'classification': {k: sum(r['kind'] == k for r in unique.values()) for k in ['episodio','especial','desmuerto','por_revisar']},
              'query_range': {'first': min(r['query_started_at'] for r in rows), 'last': max(r['queried_at'] for r in rows)}}
    write_json(STORE / 'catalog.json', {'audit': report, 'guest_index': guest_index, 'topic_index': topic_index, 'episodes': rows})
    write_json(STORE / 'coverage.json', report)
    with open(STORE / 'catalog.csv', 'w', newline='', encoding='utf-8-sig') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]) if rows else [])
        writer.writeheader()
        for row in rows:
            writer.writerow({k: json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v for k, v in row.items()})
    # SQLite is a rebuildable convenience copy; sidecars remain the source of truth.
    with sqlite3.connect(STORE / 'catalog.sqlite') as db:
        db.execute('PRAGMA foreign_keys = ON')
        db.execute('CREATE TABLE IF NOT EXISTS audit (generated_at TEXT PRIMARY KEY, report_json TEXT NOT NULL)')
        db.execute('INSERT OR REPLACE INTO audit VALUES (?,?)', (report['generated_at'], json.dumps(report, ensure_ascii=False)))
        db.execute('CREATE TABLE IF NOT EXISTS videos (video_id TEXT PRIMARY KEY, youtube_url TEXT NOT NULL, queried_at TEXT NOT NULL, metadata_json TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS playlist_entries (position INTEGER PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(video_id))')
        db.execute('DELETE FROM playlist_entries')
        db.execute('DELETE FROM videos')
        db.executemany('INSERT INTO videos VALUES (?,?,?,?)', [(r['video_id'], r['youtube_url'], r['queried_at'], json.dumps(r, ensure_ascii=False)) for r in unique.values()])
        db.executemany('INSERT INTO playlist_entries VALUES (?,?)', [(r['playlist_position'], r['video_id']) for r in rows])
    public_fields = ['video_id','youtube_url','playlist_position','episode_number','kind','labels','title','guests','guest_source','topics','topic_status','topic_review_status','topic_review_note','topic_review_model','published_at','publication_year','duration_seconds','view_count','view_count_precision','like_count','comment_count','queried_at','likes_per_1000_views','metadata_status']
    public_rows = [{k: r[k] for k in public_fields} | {'topic_evidence': [
        {k: evidence[k] for k in ['topic', 'source', 'match']} |
        {'scope': evidence.get('scope', 'cleaned')} for evidence in r['topic_evidence']]}
        for r in rows]
    write_json(PUBLIC / 'catalog.json', {'audit': report, 'guest_index': guest_index, 'topic_index': topic_index, 'episodes': public_rows}, compact=True)
    print(f'Exportado: {full}/{len(unique)} videos con extracción completa.', flush=True)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['collect', 'export'])
    parser.add_argument('--workers', type=int, choices=range(1, 5), default=3)
    parser.add_argument('--limit', type=int)
    parser.add_argument('--refresh', action='store_true', help='Reconsultar videos y archivar automáticamente los sidecars anteriores')
    parser.add_argument('--refresh-inventory', action='store_true')
    args = parser.parse_args()
    if args.action == 'collect':
        return collect(args)
    export()
    return 0


if __name__ == '__main__':
    sys.exit(main())
