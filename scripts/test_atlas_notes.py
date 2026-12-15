import unittest

from atlas_notes import chapters, notes, summary

DESCRIPTION = """Aprovecha la promoción exclusiva y obtén 4 meses gratis: https://example.com/legendarias

En este episodio de Leyendas Legendarias nos sumergimos en la historia oculta, controladora y llena de contradicciones de una organización.

Además, exploramos las reglas más extremas de la organización y cómo operaron durante casi cincuenta años en México.

00:00:00 Intro
00:02:43 Historia de la organización
01:10:57 La organización en México

También puedes escucharnos en Spotify.

Apóyanos en Patreon:
https://www.patreon.com/leyendaspodcast
"""


class NotesTest(unittest.TestCase):
    def test_summary_skips_sponsor_and_stops_before_chapters(self):
        text = summary(DESCRIPTION)
        self.assertTrue(text.startswith('En este episodio'))
        self.assertIn('cincuenta años', text)
        self.assertNotIn('promoción', text)
        self.assertNotIn('Intro', text)

    def test_chapters_in_seconds(self):
        self.assertEqual(chapters(DESCRIPTION), [[0, 'Intro'], [163, 'Historia de la organización'], [4257, 'La organización en México']])

    def test_bracketed_timestamps(self):
        self.assertEqual(chapters('[00:00] Intro\n\n[06:11] El primer registro'), [[0, 'Intro'], [371, 'El primer registro']])

    def test_single_timestamp_is_not_a_chapter_list(self):
        self.assertEqual(chapters('Grabado el 12:30 en vivo'), [])

    def test_long_summary_ends_on_a_sentence(self):
        long = ('Una frase completa sobre el caso que se narra con detalle. ' * 20).strip()
        text = summary(long)
        self.assertLessEqual(len(text), 600)
        self.assertTrue(text.endswith('.'))

    def test_empty_description_has_no_notes(self):
        self.assertEqual(notes(None), {})


if __name__ == '__main__':
    unittest.main()
