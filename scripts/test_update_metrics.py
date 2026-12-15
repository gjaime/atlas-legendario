import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from update_metrics import atomic_json, job_lock, refresh_catalog, save_sqlite

OLD = '2026-12-13T12:00:00+00:00'
NEW = '2026-12-14T12:00:00+00:00'


def catalog():
    return {'audit': {'query_range': {'first': OLD, 'last': OLD},
                      'missing_fields': {'view_count': 0, 'like_count': 0, 'comment_count': 0}},
            'episodes': [{'video_id': name, 'title': 'Reviewed title', 'topics': ['asesinos'],
                          'topic_review_status': 'editorial', 'view_count': 100, 'like_count': 10,
                          'comment_count': 2, 'queried_at': OLD} for name in ['a', 'b']]}


class DailyRefresh(unittest.TestCase):
    def test_partial_failure_preserves_old_counters_and_timestamp(self):
        original = catalog()
        fresh, snapshot = refresh_catalog(original, {'a': {'view_count': 120, 'like_count': 12,
                                         'comment_count': 3, 'queried_at': NEW}}, NEW, NEW, 'yt-dlp', .5)
        self.assertEqual(fresh['episodes'][1], original['episodes'][1])
        self.assertEqual(fresh['episodes'][0]['likes_per_1000_views'], 100)
        self.assertEqual(snapshot['failed_ids'], ['b'])
        self.assertEqual(original['episodes'][0]['view_count'], 100)

    def test_mass_failure_never_changes_catalog(self):
        original = catalog()
        with self.assertRaises(ValueError):
            refresh_catalog(original, {}, NEW, NEW, 'yt-dlp')
        self.assertEqual(original, catalog())

    def test_hidden_likes_are_null_not_zero_and_lower_views_are_preserved(self):
        observation = {'view_count': 90, 'like_count': None, 'comment_count': 0, 'queried_at': NEW}
        fresh, snapshot = refresh_catalog(catalog(), {'a': observation, 'b': observation}, NEW, NEW, 'youtube-api')
        self.assertEqual(fresh['episodes'][0]['view_count'], 90)
        self.assertIsNone(fresh['episodes'][0]['likes_per_1000_views'])
        self.assertEqual(fresh['audit']['missing_fields']['like_count'], 2)
        self.assertEqual(fresh['episodes'][0]['topics'], ['asesinos'])
        self.assertEqual(fresh['episodes'][0]['topic_review_status'], 'editorial')
        self.assertEqual(snapshot['observations'][0]['like_count'], None)

    def test_invalid_observations_and_duplicates_are_rejected(self):
        for observation in [{'view_count': -1, 'queried_at': NEW}, {'view_count': True, 'queried_at': NEW},
                            {'view_count': 1, 'queried_at': '2026-12-14'}]:
            with self.assertRaises(ValueError):
                refresh_catalog(catalog(), {'a': observation, 'b': observation}, NEW, NEW, 'yt-dlp')
        duplicate = catalog();duplicate['episodes'][1]['video_id'] = 'a'
        with self.assertRaises(ValueError):
            refresh_catalog(duplicate, {}, NEW, NEW, 'yt-dlp')

    def test_snapshot_whitelists_public_counter_fields(self):
        observation = {'view_count': 120, 'queried_at': NEW, 'api_key': 'secret', 'formats': ['private-url']}
        _, snapshot = refresh_catalog(catalog(), {'a': observation, 'b': observation}, NEW, NEW, 'youtube-api')
        self.assertNotIn('secret', json.dumps(snapshot))
        self.assertNotIn('private-url', json.dumps(snapshot))

    def test_atomic_export_and_sqlite_history(self):
        observation = {'view_count': 120, 'queried_at': NEW}
        _, snapshot = refresh_catalog(catalog(), {'a': observation, 'b': observation}, NEW, NEW, 'yt-dlp')
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            atomic_json(root / 'catalog.json', snapshot)
            self.assertEqual(json.loads((root / 'catalog.json').read_text()), snapshot)
            save_sqlite(root / 'metrics.sqlite', snapshot)
            import sqlite3
            with sqlite3.connect(root / 'metrics.sqlite') as db:
                self.assertEqual(db.execute('SELECT count(*) FROM observations').fetchone()[0], 2)
            with job_lock(root / 'job.lock'):
                with self.assertRaises(BlockingIOError):
                    with job_lock(root / 'job.lock'):
                        pass


if __name__ == '__main__':
    unittest.main()
