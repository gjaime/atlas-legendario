"""Real title exceptions found in the official playlist, without network access."""
import unittest

from leyendas_metadata import classify, extract_guests


class ClassificationExceptions(unittest.TestCase):
    def test_fractional_episode_is_not_collapsed_into_episode_four(self):
        title = 'Monstruos Mexicanos: El Alicante, La Bruja sin Ojos y El Coco - E4.5 (con Nicolás Carmona)'
        self.assertEqual(classify(title)[0], 4.5)

    def test_event_date_and_part_are_not_episode_number(self):
        title = '9/11: La Verdad Incómoda: Burocracia, Mentiras y Negocio Redondo Pt. 3 - 395'
        self.assertEqual(classify(title)[0], 395)

    def test_guest_after_bare_number(self):
        self.assertEqual(classify('Joseph DeAngelo: El Golden State Killer - 391 (con: Meny Saenz)')[0], 391)

    def test_number_in_subject_is_not_episode_number(self):
        title = 'El Peligro Oculto en las Redes de Tus Hijos: ¿Qué es la Red 764? - Guía de Ciberseguridad'
        self.assertEqual(classify(title), (None, 'por_revisar', []))

    def test_alternate_version_retains_number_and_special_label(self):
        number, kind, labels = classify('E37 (Realidad Alterna): Elizabeth Báthory (en vivo con Bubu Romo)')
        self.assertEqual((number, kind), (37, 'episodio'))
        self.assertIn('especial', labels)

    def test_desmuerto_bonus_retains_both_labels(self):
        number, kind, labels = classify('BONUS: La Fundación SCP (segmento del Desmuerto FM)')
        self.assertEqual((number, kind), (None, 'desmuerto'))
        self.assertEqual(set(labels), {'desmuerto', 'especial'})


class GuestCredits(unittest.TestCase):
    def test_subject_is_not_guest(self):
        self.assertEqual(extract_guests('Armin Meiwes: El Caníbal (con consentimiento) de Rotenburg (con Lalo Gama) - E379'), ['Lalo Gama'])
        self.assertEqual(extract_guests('Armin Meiwes: El Caníbal (con consentimiento) de Rotenburg'), [])

    def test_accent_variants_share_one_index_entry(self):
        self.assertEqual(extract_guests('E330: Anton LaVey (con Meny Sáenz)'), extract_guests('E380: Francisco Franco (con Meny Saenz)'))

    def test_interviews_without_parentheses(self):
        self.assertEqual(extract_guests('E357: Entrevista con Patricio Abusleme: Autor del caso OVNI del Cabo Valdés'), ['Patricio Abusleme'])
        self.assertEqual(extract_guests('E356: Entrevista con los Hermanos Ambriz: Creadores de Frankelda'), ['Hermanos Ambriz'])

    def test_collectives_are_preserved_and_explicit_people_split(self):
        self.assertEqual(extract_guests('E28 (con Pepe y Teo)'), ['Pepe y Teo'])
        self.assertEqual(extract_guests('E48 (con Marcos Duarte y Antonio Zacruz)'), ['Marcos Duarte', 'Antonio Zacruz'])

    def test_live_and_bonus_credits(self):
        self.assertEqual(extract_guests('E35 (Realidad Alterna): El Exorcismo (en vivo con Ana Tamez)'), ['Ana Tamez'])
        self.assertEqual(extract_guests('BONUS: Supersticiones con Herejes Podcast'), ['Herejes Podcast'])

    def test_no_credit_does_not_mean_no_guest(self):
        self.assertEqual(extract_guests('E406: Los Testigos de Jehová'), [])


if __name__ == '__main__':
    unittest.main()
