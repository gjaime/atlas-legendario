#!/usr/bin/env python3
"""Refresh public YouTube counters, retaining failed observations and daily history."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
from copy import deepcopy
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
TZ = ZoneInfo('America/Mexico_City')
COUNTERS = ('view_count', 'like_count', 'comment_count')


def utcnow():
    return datetime.now(timezone.utc).isoformat()


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile('w', dir=path.parent, delete=False, encoding='utf-8') as stream:
            temporary = Path(stream.name)
            json.dump(data, stream, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        temporary.chmod(0o644)
        temporary.replace(path)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()


@contextmanager
def job_lock(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('a') as stream:
        fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            yield
        finally:
            fcntl.flock(stream, fcntl.LOCK_UN)


class QuietLogger:
    def debug(self, message):
        pass
    def warning(self, message):
        pass
    def error(self, message):
        pass


def fetch_ytdlp(video_id):
    import yt_dlp
    from yt_dlp.version import __version__
    with yt_dlp.YoutubeDL({
        'quiet': True, 'logger': QuietLogger(), 'skip_download': True, 'noplaylist': True,
        'ignore_no_formats_error': True, 'socket_timeout': 20, 'retries': 2,
        'extractor_retries': 1,
        'extractor_args': {'youtube': {'skip': ['dash', 'hls']}},
    }) as client:
        info = client.extract_info('https://www.youtube.com/watch?v=' + video_id, download=False)
    if not info or info.get('id') != video_id:
        raise ValueError('Video ID mismatch')
    return {key: info.get(key) for key in COUNTERS} | {'queried_at': utcnow(), 'extractor_version': __version__}


def fetch_api(video_ids, key):
    # API key is an HTTP header, never part of a logged URL or public snapshot.
    from urllib.parse import urlencode
    result = {}
    for offset in range(0, len(video_ids), 50):
        batch = video_ids[offset:offset + 50]
        url = 'https://www.googleapis.com/youtube/v3/videos?' + urlencode({'part': 'statistics', 'id': ','.join(batch)})
        request = urllib.request.Request(url, headers={'X-goog-api-key': key, 'User-Agent': 'Atlas-Legendario/0.1'})
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.load(response)
        queried = utcnow()
        for video in payload.get('items', []):
            stats = video.get('statistics', {})
            result[video['id']] = {
                'view_count': int(stats['viewCount']) if 'viewCount' in stats else None,
                'like_count': int(stats['likeCount']) if 'likeCount' in stats else None,
                'comment_count': int(stats['commentCount']) if 'commentCount' in stats else None,
                'queried_at': queried,
            }
    return result


def valid_observation(observation):
    if not isinstance(observation, dict) or type(observation.get('view_count')) is not int:
        return False
    if any(value is not None and (type(value) is not int or value < 0)
           for value in (observation.get(key) for key in COUNTERS)):
        return False
    try:
        stamp = datetime.fromisoformat(observation['queried_at'])
        return stamp.utcoffset() is not None
    except (KeyError, ValueError, TypeError):
        return False


def refresh_catalog(catalog, observations, started, finished, backend, minimum_success=0.98):
    updated = deepcopy(catalog)
    episodes = updated['episodes']
    ids = [episode['video_id'] for episode in episodes]
    if not ids or len(ids) != len(set(ids)):
        raise ValueError('Catalog must contain nonempty, unique video IDs')
    good = {video_id: observations[video_id] for video_id in ids
            if valid_observation(observations.get(video_id))}
    if not good or len(good) / len(ids) < minimum_success:
        raise ValueError(f'Insufficient fresh observations: {len(good)}/{len(ids)}; catalog unchanged')
    audit = updated['audit']
    audit.setdefault('original_query_range', deepcopy(audit['query_range']))
    for episode in episodes:
        observation = good.get(episode['video_id'])
        if observation is None:
            continue  # Retain its counters AND original timestamp.
        episode.update({key: observation.get(key) for key in COUNTERS})
        episode['queried_at'] = observation['queried_at']
        episode['view_count_precision'] = 'extractor_reported' if backend == 'yt-dlp' else 'api_reported'
        views, likes = episode['view_count'], episode['like_count']
        episode['likes_per_1000_views'] = round(likes * 1000 / views, 4) if likes is not None and views else None
    failed = sorted(set(ids) - set(good))
    report = {'backend': backend, 'started_at': started, 'finished_at': finished,
              'updated_videos': len(good), 'failed_ids': failed}
    audit['metrics_update'] = report
    audit['query_range'] = {'first': min(e['queried_at'] for e in episodes),
                            'last': max(e['queried_at'] for e in episodes)}
    audit['generated_at'] = finished
    for key in COUNTERS:
        audit['missing_fields'][key] = sum(e.get(key) is None for e in episodes)
    snapshot = {'schema_version': 1, **report, 'observations': [
        {'video_id': video_id, **{key: good[video_id].get(key) for key in COUNTERS},
         'queried_at': good[video_id]['queried_at']} for video_id in sorted(good)]}
    return updated, snapshot


def save_sqlite(path, snapshot):
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE IF NOT EXISTS observations (run_at TEXT, video_id TEXT, queried_at TEXT, view_count INTEGER, like_count INTEGER, comment_count INTEGER, PRIMARY KEY(run_at,video_id))')
        db.executemany('INSERT OR REPLACE INTO observations VALUES (?,?,?,?,?,?)', [
            (snapshot['finished_at'], row['video_id'], row['queried_at'], row['view_count'], row['like_count'], row['comment_count'])
            for row in snapshot['observations']])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, default=ROOT / 'web/data/catalog.json')
    parser.add_argument('--history-dir', type=Path, default=ROOT / 'web/data/history')
    parser.add_argument('--state-dir', type=Path, default=ROOT / 'var')
    parser.add_argument('--backend', choices=['auto', 'yt-dlp', 'youtube-api'], default='auto')
    parser.add_argument('--workers', type=int, choices=range(1, 5), default=2)
    parser.add_argument('--minimum-success', type=float, default=0.98)
    args = parser.parse_args()
    if not 0 < args.minimum_success <= 1:
        parser.error('--minimum-success must be in (0,1]')
    key = os.environ.get('YOUTUBE_API_KEY')
    backend = ('youtube-api' if key else 'yt-dlp') if args.backend == 'auto' else args.backend
    if backend == 'youtube-api' and not key:
        parser.error('Set YOUTUBE_API_KEY for the youtube-api backend')
    with job_lock(args.state_dir / 'update.lock'):
        catalog = json.loads(args.catalog.read_text(encoding='utf-8'))
        ids = list(dict.fromkeys(e['video_id'] for e in catalog['episodes']))
        started, observations, failures = utcnow(), {}, []
        if backend == 'youtube-api':
            observations = fetch_api(ids, key)
        else:
            # Detect an IP-wide refusal before making hundreds of doomed requests.
            probe = ids[:3]
            for video_id in probe:
                try:
                    observations[video_id] = fetch_ytdlp(video_id)
                except Exception:
                    failures.append(video_id)
            if probe and not observations:
                raise RuntimeError('YouTube refused the initial public-video probes; catalog unchanged. Use YOUTUBE_API_KEY or a different authorized runner.')
            with ThreadPoolExecutor(max_workers=args.workers) as pool:
                pending = {pool.submit(fetch_ytdlp, video_id): video_id for video_id in ids[len(probe):]}
                for future in as_completed(pending):
                    video_id = pending[future]
                    try:
                        observations[video_id] = future.result()
                    except Exception:
                        failures.append(video_id)
                    if (len(observations) + len(failures)) % 25 == 0:
                        print(f'Consultados: {len(observations) + len(failures)}/{len(ids)}; errores: {len(failures)}', flush=True)
        finished = utcnow()
        atomic_json(args.state_dir / 'last-attempt.json', {'started_at': started, 'finished_at': finished,
                    'backend': backend, 'successful': len(observations), 'requested': len(ids)})
        updated, snapshot = refresh_catalog(catalog, observations, started, finished, backend, args.minimum_success)
        save_sqlite(args.state_dir / 'metrics.sqlite', snapshot)
        day = datetime.fromisoformat(finished).astimezone(TZ).date().isoformat()
        atomic_json(args.history_dir / (day + '.json'), snapshot)
        atomic_json(args.catalog, updated)
        print(json.dumps({key: snapshot[key] for key in ['backend', 'updated_videos', 'failed_ids', 'finished_at']}), flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
