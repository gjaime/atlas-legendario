"""Check actual corpus pitfalls: ads, accents, multi-label evidence and ambiguity."""
import unittest

from leyendas_topics import apply_topic_review, classify_topics, clean_description, compile_taxonomy, load_taxonomy, source_digest


class TopicCorpus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rules = compile_taxonomy(load_taxonomy())

    def test_promotions_do_not_create_cult_or_crime_topics(self):
        text = 'Una entrevista con sus creadores.\n\nÚnete al culto no culto.\n\nApóyanos en Patreon: https://example.com\n\n#Crimen #Paranormal'
        result = classify_topics('Entrevista de aniversario', text, self.rules)
        self.assertEqual(result['topics'], [])
        self.assertNotIn('Patreon', result['description_clean'])

    def test_title_and_description_both_contribute_with_literal_evidence(self):
        result = classify_topics('Críptidos de Australia', 'El Yowie y los fantasmas del lago.', self.rules)
        self.assertIn('criptidos', result['topics'])
        self.assertIn('paranormal', result['topics'])
        self.assertTrue(any(e['match'] == 'Críptidos' and e['source'] == 'title' for e in result['topic_evidence']))
        self.assertTrue(any(e['match'] == 'fantasmas' and e['source'] == 'description' for e in result['topic_evidence']))

    def test_chapters_preserve_topics_without_intro_or_links(self):
        text = '00:00 Intro\n04:23 El Yowie\n21:07 El Bunyip\n\nSíguenos:\nhttps://example.com'
        clean = clean_description(text)
        self.assertNotIn('00:00', clean)
        self.assertIn('El Bunyip', clean)
        self.assertIn('criptidos', classify_topics('Episodio', text, self.rules)['topics'])

    def test_no_invented_classification_from_a_person_name(self):
        result = classify_topics('Entrevista con Ana', 'También puedes escucharnos en Spotify.', self.rules)
        self.assertEqual(result['topic_status'], 'unclassified')
        self.assertEqual(result['topics'], [])

    def test_crime_requires_explicit_subject_evidence(self):
        self.assertNotIn('asesinos', classify_topics('Una entrevista con Ted Bundy', '', self.rules)['topics'])
        self.assertIn('asesinos', classify_topics('El asesino de la ciudad', '', self.rules)['topics'])

    def test_plural_and_accent_rules(self):
        self.assertIn('religiones', classify_topics('Los Testigos de Jehová', '', self.rules)['topics'])
        self.assertIn('paranormal', classify_topics('Las Monjas Poseídas de Loudun', '', self.rules)['topics'])
        self.assertIn('ciencia', classify_topics('Sífilis - El Catarro del Amor', '', self.rules)['topics'])

    def test_summary_next_to_platform_promotion_is_preserved(self):
        description = 'El caso trata del secuestro de infantes.\nTambién puedes escucharnos en Spotify.'
        self.assertIn('secuestro de infantes', clean_description(description))
        self.assertNotIn('Spotify', clean_description(description))

    def test_sponsor_link_does_not_erase_mythology_summary(self):
        description = 'Cuenta la leyenda que la Diosa de la Luna creaba vida. En este episodio hablamos de mitología. Es posible que lo disfrutes con una cerveza Victoria. https://example.com'
        clean = clean_description(description)
        self.assertIn('Diosa de la Luna', clean)
        self.assertNotIn('cerveza', clean)
        self.assertNotIn('https://', clean)

    def test_other_podcast_ads_do_not_trigger_science(self):
        description = 'Escucha EXPERIMENTOS LEGENDARIOS. Disponible exclusivamente en Podimo.\nSuscríbanse en go.podimo.com/leyendas.\n\nLa trama central son asesinatos en las Galápagos.'
        result = classify_topics('El incidente de las Galápagos', description, self.rules)
        self.assertNotIn('EXPERIMENTOS', result['description_clean'])
        self.assertNotIn('ciencia', result['topics'])
        self.assertIn('asesinos', result['topics'])

    def test_military_nickname_is_not_witchcraft(self):
        result = classify_topics('Las Brujas de la Noche', 'Un regimiento de pilotos de la Segunda Guerra Mundial.', self.rules)
        self.assertNotIn('paranormal', result['topics'])
        self.assertIn('historia', result['topics'])

    def test_autism_spectrum_and_spiritual_manipulation_are_not_ghosts(self):
        self.assertNotIn('paranormal', classify_topics('El espectro autista', 'Neurodivergencia y autismo.', self.rules)['topics'])
        self.assertNotIn('paranormal', classify_topics('Testigos de Jehová', 'Gaslighting espiritual.', self.rules)['topics'])
        self.assertIn('paranormal', classify_topics('Los espíritus de la casa', '', self.rules)['topics'])

    def test_incidental_or_metaphorical_words_do_not_trigger_categories(self):
        self.assertNotIn('historia', classify_topics('La tragedia del Oceangate', 'Un control de PlayStation pirata.', self.rules)['topics'])
        self.assertNotIn('conspiraciones', classify_topics('Una investigación', 'La CIA investigó un encubrimiento.', self.rules)['topics'])
        self.assertNotIn('ciencia', classify_topics('Nasubi', 'Experimentos televisivos.', self.rules)['topics'])

    def test_excluding_one_phrase_does_not_hide_later_literal_occurrences(self):
        result = classify_topics('Las Brujas de la Noche', 'También se cuenta una historia de brujas y fantasmas.', self.rules)
        self.assertIn('paranormal', result['topics'])


class ReviewSafety(unittest.TestCase):
    def test_editorial_decision_takes_precedence_without_inventing_model_evidence(self):
        self.review['editorial'] = {'reviewer': 'project_owner',
            'reviewed_at': '2026-12-13T21:10:00+00:00', 'topics': ['paranormal'],
            'reason': 'Decisión aprobada por el responsable.'}
        result = self.apply(self.review)
        self.assertEqual(result['topics'], ['paranormal'])
        self.assertEqual(result['topic_review_status'], 'editorial')
        self.assertEqual(result['topic_review_model'], 'human-editorial')
        self.assertEqual(result['topic_evidence'], [])

    def test_editorial_decision_expires_when_source_changes(self):
        self.review['editorial'] = {'reviewer': 'project_owner',
            'reviewed_at': '2026-12-13T21:10:00+00:00', 'topics': [],
            'reason': 'Sin etiquetas.'}
        self.review['source_sha256'] = 'different'
        self.assertEqual(self.apply(self.review)['topic_review_status'], 'stale')

    def setUp(self):
        self.base = {'topics': ['paranormal'], 'topic_status': 'automatic',
                     'topic_evidence': [], 'description_clean': 'Resumen'}
        self.title = 'Los Testigos de Jehová'
        self.description = 'Reglas y prácticas de la organización religiosa.'
        self.review = {'source_sha256': source_digest(self.title, self.description),
                       'topics': ['religiones'], 'status': 'corrected',
                       'reason': 'Tema religioso, sin fenómenos sobrenaturales.',
                       'evidence': [{'topic': 'religiones', 'source': 'title', 'quote': self.title}]}

    def apply(self, record):
        return apply_topic_review('video', self.title, self.description, self.base,
                                  {'records': {'video': record}}, {'religiones', 'paranormal'})

    def test_literal_supported_review_replaces_topics(self):
        result = self.apply(self.review)
        self.assertEqual(result['topics'], ['religiones'])
        self.assertEqual(result['topic_review_status'], 'corrected')
        self.assertEqual(result['topic_evidence'][0]['scope'], 'original')
        self.assertEqual(self.base['topics'], ['paranormal'])

    def test_changed_source_text_invalidates_old_review(self):
        result = self.apply(self.review | {'source_sha256': 'outdated'})
        self.assertEqual(result['topic_review_status'], 'stale')
        self.assertEqual(result['topics'], self.base['topics'])

    def test_invented_quotes_are_never_applied(self):
        record = self.review | {'evidence': [{'topic': 'religiones', 'source': 'description', 'quote': 'Texto que no existe'}]}
        self.assertEqual(self.apply(record)['topic_review_status'], 'invalid_evidence')

    def test_every_recommended_topic_requires_support(self):
        self.assertEqual(self.apply(self.review | {'topics': ['religiones', 'paranormal']})['topic_review_status'], 'invalid_evidence')

    def test_unknown_taxonomy_ids_are_rejected(self):
        self.assertEqual(self.apply(self.review | {'topics': ['inventada']})['topic_review_status'], 'invalid_evidence')

    def test_reviewer_identity_is_not_attributed_to_another_provider(self):
        result = self.apply(self.review | {'model': 'gpt-6.3-astra'})
        self.assertEqual(result['topic_review_model'], 'gpt-6.3-astra')
        self.assertEqual(result['topic_status'], 'reviewed')

    def test_uncertain_and_unreviewed_statuses_stay_explicit(self):
        self.assertEqual(self.apply(self.review | {'status': 'uncertain'})['topic_status'], 'needs_review')
        result = apply_topic_review('new', self.title, self.description, self.base, {'records': {}}, {'paranormal'})
        self.assertEqual(result['topic_review_status'], 'not_reviewed')


if __name__ == '__main__':
    unittest.main()
