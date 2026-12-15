const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
// Same test in kraken-lab (Hugo static/) and in the standalone repository (web/).
const modulePath = ['../static/js/leyendas-search.js', '../web/assets/search.js']
  .map(file => path.join(__dirname, file)).find(file => fs.existsSync(file));
const { createDocument, prepareQuery, matches } = require(modulePath);
const match = (text, query, number = null) => matches(createDocument(text, number), prepareQuery(query));

test('typos: insertion, deletion, substitution and adjacent swaps', () => {
  assert.ok(match('Los Testigos de Jehová', 'testgios jehoba', 406));
  assert.ok(match('Las Poquianchis', 'poquanchiz'));
  assert.ok(match('Paco Stanley', 'paco stnaley', 29));
  assert.ok(match('Paco Stanley', 'paco stanly', 29));
  assert.ok(match('Richard Ramirez', 'richarrd ramirez'));
});
test('accents, punctuation and word order are normalized', () => {
  assert.ok(match('José Antonio Badía', 'badia jose'));
  assert.ok(match('Jehová: su historia', '  JEHOVA historia  '));
  assert.ok(match('Hombre-polilla', 'hombre polilla'));
});
test('short prefixes still work without fuzzy matches on tiny words', () => {
  assert.ok(match('Paranormal', 'para'));
  assert.ok(match('Paco Stanley', 'pac'));
  assert.equal(match('Paco Stanley', 'paz'), false);
});
test('every query word must match; unrelated searches stay empty', () => {
  assert.equal(match('Paco Stanley', 'paco fantasma'), false);
  assert.equal(match('Los Testigos de Jehová', 'astronautaxyz'), false);
  assert.equal(match('Paco Stanley', 'paco qqqqqq'), false);
});
test('episode numbers are exact, including fractional episodes', () => {
  assert.ok(match('E29: Paco Stanley', '29', 29));
  assert.ok(match('Paco Stanley', 'E 29', 29));
  assert.equal(match('E129: Otra historia', '29', 129), false);
  assert.equal(match('Historia de 29 personas', '29', 5), false);
  assert.ok(match('Monstruos mexicanos', 'E4.5', 4.5));
  assert.ok(match('Monstruos mexicanos', '4,5', 4.5));
  assert.equal(match('E45: Otra historia', '4.5', 45), false);
});
test('numbers in mixed queries are never fuzzy matched', () => {
  assert.ok(match('Paco Stanley', 'paco 29', 29));
  assert.equal(match('Paco Stanley', 'paco 129', 29), false);
});
test('public source titles and guest names tolerate typos', () => {
  assert.ok(match('Apocalypse Delayed James Penton', 'james pneton'));
  assert.ok(match('Con Javier Ibarreche', 'javier ibareche'));
});
test('empty search returns every document; shared query caches stay document-independent', () => {
  const query = prepareQuery('paco stnaley');
  assert.ok(matches(createDocument('Paco Stanley'), query));
  assert.equal(matches(createDocument('Historia paranormal'), query), false);
  assert.ok(match('Historia cualquiera', ''));
});

test('non-episode numbers still find numeric subjects such as Red 764', () => {
  const known = new Set([4.5, 29, 406]);
  const document = createDocument('El peligro de la Red 764', null);
  assert.ok(matches(document, prepareQuery('764', known)));
  assert.equal(matches(document, prepareQuery('E764', known)), false);
  assert.equal(matches(createDocument('Un tema con 29 personas', 5), prepareQuery('29', known)), false);
});
