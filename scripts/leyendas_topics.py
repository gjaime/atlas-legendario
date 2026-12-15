"""Reproducible topic suggestions, with evidence and no network or model calls."""
import hashlib
import json
from pathlib import Path
import re
import unicodedata

TAXONOMY_PATH = Path(__file__).with_name('leyendas_topics.json')
REVIEWS_PATH = Path(__file__).with_name('leyendas_topic_reviews.json')
PROMO_MARKERS = (
    'tambien puedes escucharnos', 'apoyanos', 'visita nuestra pagina',
    'siguenos', 'patreon', 'spotify', 'apple podcasts', 'amazon music',
    'google podcasts', 'boletos', 'ticketmaster', 'boletia', 'merch',
    'la maldita trinidad', 'nuevo orden legendario', 'suscribete',
    'culto no culto', 'un podcast de comedia donde', 'cada semana exploramos',
    'envianos tus historias', 'envia tus historias', 'sucesos@',
    'experimentos legendarios', 'podimo', 'suscribanse',
    'descuento', 'meses gratis', 'dias gratis', 'cerveza victoria',
)


def normalize(text):
    return ''.join(c for c in unicodedata.normalize('NFKD', text.casefold())
                   if not unicodedata.combining(c))


def clean_description(description):
    """Remove promotional sentences without discarding adjacent episode prose."""
    kept = []
    for paragraph in re.split(r'\n\s*\n', description or ''):
        for line in paragraph.splitlines():
            line = line.strip()
            if not line or line.startswith(('#', '@')):
                continue
            line = re.sub(r'^\d{1,2}:\d{2}(?::\d{2})?\s*[-|–—:]?\s*', '', line)
            if re.match(r'^(intro|bienvenida|anuncios|agradecimientos|boletos)\b', normalize(line)):
                continue
            sentences = []
            for sentence in re.split(r'(?<=[.!?])\s+', line):
                if any(marker in normalize(sentence) for marker in PROMO_MARKERS):
                    continue
                sentence = re.sub(r'https?://\S+|www\.\S+|\b(?:facebook|instagram|twitter|tiktok)\.com/\S+', '', sentence, flags=re.I).strip()
                if sentence:
                    sentences.append(sentence)
            line = ' '.join(sentences).strip()
            if line and line not in kept:
                kept.append(line)
    return '\n'.join(kept)


def load_taxonomy():
    return json.loads(TAXONOMY_PATH.read_text(encoding='utf-8'))


def taxonomy_digest():
    return hashlib.sha256(TAXONOMY_PATH.read_bytes()).hexdigest()


def pipeline_digest():
    return hashlib.sha256(Path(__file__).read_bytes()).hexdigest()


def source_digest(title, description):
    return hashlib.sha256((title + '\n\n' + (description or '')).encode()).hexdigest()


def load_topic_reviews():
    if not REVIEWS_PATH.exists():
        return {'audit': {}, 'records': {}}
    return json.loads(REVIEWS_PATH.read_text(encoding='utf-8'))


def reviews_digest():
    return hashlib.sha256(REVIEWS_PATH.read_bytes()).hexdigest() if REVIEWS_PATH.exists() else None


def apply_topic_review(video_id, title, description, classification, reviews, valid_topics):
    """Apply auditable decisions only to the exact text actually reviewed."""
    result = dict(classification)
    result['topic_review_status'] = 'not_reviewed'
    result['topic_review_note'] = None
    result['topic_review_model'] = None
    review = reviews.get('records', {}).get(video_id)
    if not review:
        return result
    result['topic_review_model'] = review.get('model') or reviews.get('audit', {}).get('model')
    if review.get('source_sha256') != source_digest(title, description):
        result['topic_review_status'] = 'stale'
        return result
    editorial = review.get('editorial')
    if editorial:
        topics = editorial.get('topics', [])
        if (not set(topics) <= valid_topics or not editorial.get('reason')
                or editorial.get('reviewer') != 'project_owner'
                or not editorial.get('reviewed_at')):
            result['topic_review_status'] = 'invalid_evidence'
            return result
        result.update(topics=list(topics), topic_review_status='editorial',
                      topic_review_model='human-editorial',
                      topic_review_note=editorial['reason'],
                      topic_status='reviewed' if topics else 'unclassified')
        # Model quotes remain in the registry; they do not substantiate owner decisions.
        result['topic_evidence'] = []
        return result
    topics = review.get('topics', [])
    evidence = review.get('evidence', [])
    sources = {'title': title, 'description': description or ''}
    supported = set()
    for item in evidence:
        quote = item.get('quote', '')
        if item.get('topic') not in valid_topics or not quote or quote not in sources.get(item.get('source'), ''):
            result['topic_review_status'] = 'invalid_evidence'
            return result
        supported.add(item['topic'])
    if not set(topics) <= valid_topics or not set(topics) <= supported:
        result['topic_review_status'] = 'invalid_evidence'
        return result
    result['topics'] = list(topics)
    result['topic_evidence'] = [{'topic': item['topic'], 'source': item['source'],
                                 'scope': 'original', 'match': item['quote'],
                                 'excerpt': item['quote']} for item in evidence]
    result['topic_review_status'] = review['status']
    result['topic_review_note'] = review.get('reason')
    result['topic_status'] = ('unclassified' if not topics else
                              'needs_review' if review['status'] == 'uncertain' else 'reviewed')
    return result


def compile_taxonomy(taxonomy):
    compiled = []
    for topic in taxonomy['topics']:
        patterns = []
        for term in topic['terms']:
            stem = term.endswith('*')
            expression = re.escape(normalize(term.rstrip('*')))
            patterns.append(re.compile(r'(?<!\w)' + expression + (r'\w*' if stem else '') + r'(?!\w)'))
        ignored = [re.compile(r'(?<!\w)' + re.escape(normalize(phrase)) + r'(?!\w)')
                   for phrase in topic.get('ignore_phrases', [])]
        compiled.append((topic['id'], patterns, ignored))
    return compiled


def normalize_with_positions(text):
    normalized, positions = [], []
    for index, character in enumerate(text):
        folded = normalize(character)
        normalized.append(folded)
        positions.extend([index] * len(folded))
    return ''.join(normalized), positions


def classify_topics(title, description, rules):
    cleaned = clean_description(description)
    sources = [(name, text, *normalize_with_positions(text))
               for name, text in [('title', title), ('description', cleaned)]]
    topics, evidence = [], []
    for topic_id, patterns, ignored in rules:
        found = []
        for source, original, folded, positions in sources:
            ignored_spans = [(m.start(), m.end()) for pattern in ignored for m in pattern.finditer(folded)]
            for pattern in patterns:
                match = next((candidate for candidate in pattern.finditer(folded)
                              if not any(start <= candidate.start() and candidate.end() <= end
                                         for start, end in ignored_spans)), None)
                if not match:
                    continue
                start, end = positions[match.start()], positions[match.end() - 1] + 1
                found.append({'topic': topic_id, 'source': source,
                              'match': original[start:end],
                              'excerpt': original[max(0, start - 50):min(len(original), end + 100)]})
                if len(found) == 2:
                    break
            if len(found) == 2:
                break
        if found:
            topics.append(topic_id)
            evidence.extend(found)
    return {'topics': topics, 'topic_evidence': evidence, 'description_clean': cleaned,
            'topic_status': 'automatic' if topics else 'unclassified'}
