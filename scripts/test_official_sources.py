import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from sync_official_sources import normalize, safe_url, youtube_id

class OfficialSources(unittest.TestCase):
    def test_exact_video_match_and_field_whitelist(self):
        raw = {'episode': '406', 'title': '<b>A title</b>', 'youtube': 'https://youtu.be/2WqgtAaqNXo',
               'script': 'FULL-SCRIPT-DO-NOT-COPY', 'description': 'FULL-DESCRIPTION', 'released': True,
               'sources': [{'title': 'A book', 'url': ''}],
               'shownote': [{'description': 'A figure', 'image': 'https://example.org/figure.jpg'}]}
        result = normalize(raw, {'2WqgtAaqNXo'}, '2026-12-14T12:00:00+00:00')
        self.assertEqual(result['page_url'], 'https://www.leyendaslegendarias.com/episodios/406')
        self.assertIsNone(result['sources'][0]['url'])
        self.assertEqual(result['official_title'], 'A title')
        self.assertNotIn('FULL-SCRIPT', json.dumps(result))
        self.assertNotIn('FULL-DESCRIPTION', json.dumps(result))
        self.assertIsNone(normalize(raw, set(), 'now'))
        self.assertIsNone(normalize(raw | {'released': False}, {'2WqgtAaqNXo'}, 'now'))

    def test_conflicting_episode_number_does_not_overwrite_identity(self):
        raw = {'episode': '296', 'youtube': 'https://youtu.be/2WqgtAaqNXo', 'title': 'Conflicting official entry'}
        self.assertIsNone(normalize(raw, {'2WqgtAaqNXo'}, 'now', {'2WqgtAaqNXo': 297}))
        self.assertIsNotNone(normalize(raw | {'episode': '297'}, {'2WqgtAaqNXo'}, 'now', {'2WqgtAaqNXo': 297}))

    def test_links_require_safe_http_urls_and_real_youtube_hosts(self):
        self.assertIsNone(safe_url('javascript:alert(1)'))
        self.assertIsNone(safe_url('https://user:pass@example.org/'))
        self.assertIsNone(youtube_id('https://youtube.com.evil.test/watch?v=2WqgtAaqNXo'))
        self.assertEqual(youtube_id('https://www.youtube.com/watch?v=2WqgtAaqNXo'), '2WqgtAaqNXo')
        self.assertEqual(youtube_id('https://www.youtube.com/embed/2WqgtAaqNXo'), '2WqgtAaqNXo')

if __name__ == '__main__':
    unittest.main()
