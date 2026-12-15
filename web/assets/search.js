/* Typo-tolerant word search. No network requests or third-party dependencies. */
(() => {
  'use strict';
  const normalize = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function createDocument(text, episodeNumber = null) {
    const normalized = normalize(`${text} ${episodeNumber == null ? '' : `E${episodeNumber} ${episodeNumber}`}`);
    return { words: [...new Set(normalized.split(/\s+/).filter(Boolean))], episodeNumber };
  }

  function prepareQuery(raw, knownEpisodeNumbers = null) {
    const number = String(raw).trim().match(/^(?:e\s*)?(\d+(?:[.,]\d+)?)$/i);
    const candidate = number ? Number(number[1].replace(',', '.')) : null;
    const numericEpisode = number && (/^e/i.test(String(raw).trim()) || !knownEpisodeNumbers || knownEpisodeNumbers.has(candidate));
    return {
      episodeNumber: numericEpisode ? candidate : null,
      words: [...new Set(normalize(raw).split(/\s+/).filter(Boolean))],
      cache: new Map()
    };
  }

  // Banded optimal-string-alignment distance; adjacent swaps cost one edit.
  function closeEnough(left, right, limit) {
    if (Math.abs(left.length - right.length) > limit) return false;
    let previous = Array(right.length + 1).fill(Infinity), beforePrevious = previous;
    for (let j = 0; j <= Math.min(right.length, limit); j++) previous[j] = j;
    for (let i = 1; i <= left.length; i++) {
      const current = Array(right.length + 1).fill(Infinity);
      current[0] = i;
      let minimum = current[0];
      for (let j = Math.max(1, i - limit); j <= Math.min(right.length, i + limit); j++) {
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1,
          previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
          current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
        }
        minimum = Math.min(minimum, current[j]);
      }
      if (minimum > limit) return false;
      beforePrevious = previous;
      previous = current;
    }
    return previous[right.length] <= limit;
  }

  function wordMatches(token, word) {
    if (/\d/.test(token)) return token === word;
    if (word.includes(token)) return true;
    const limit = token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0;
    return limit > 0 && !/\d/.test(word) && closeEnough(token, word, limit);
  }

  function matches(document, query) {
    if (query.episodeNumber !== null) return document.episodeNumber === query.episodeNumber;
    return query.words.every(token => {
      let cached = query.cache.get(token);
      if (!cached) { cached = new Map(); query.cache.set(token, cached); }
      return document.words.some(word => {
        if (!cached.has(word)) cached.set(word, wordMatches(token, word));
        return cached.get(word);
      });
    });
  }

  const api = Object.freeze({ createDocument, prepareQuery, matches });
  globalThis.AtlasSearch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
