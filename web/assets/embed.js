(() => {
  'use strict';
  if (new URLSearchParams(location.search).get('embed') !== '1') return;
  document.body.classList.add('embedded');
  if (window.parent === window || !document.referrer) return;
  let parentOrigin;
  try { parentOrigin = new URL(document.referrer).origin; } catch (_) { return; }
  if (!/^https?:\/\//.test(parentOrigin)) return;
  let lastHeight = 0;
  function resize() {
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height === lastHeight) return;
    lastHeight = height;
    window.parent.postMessage({ type: 'atlas:resize', height }, parentOrigin);
  }
  new ResizeObserver(resize).observe(document.body);
  window.addEventListener('atlas:interaction', event => {
    window.parent.postMessage({ type: 'atlas:interaction', ...event.detail }, parentOrigin);
  });
  resize();
})();
