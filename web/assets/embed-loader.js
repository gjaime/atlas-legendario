(() => {
  'use strict';
  window.addEventListener('message', event => {
    const frame = [...document.querySelectorAll('iframe[data-atlas]')].find(element =>
      element.contentWindow === event.source && new URL(element.src, location.href).origin === event.origin);
    if (!frame || !event.data || typeof event.data !== 'object') return;
    if (event.data.type === 'atlas:resize' && Number.isFinite(event.data.height) && event.data.height > 0 && event.data.height < 1000000) {
      frame.style.height = Math.ceil(event.data.height) + 4 + 'px';
    }
    if (event.data.type === 'atlas:interaction') {
      frame.dispatchEvent(new CustomEvent('atlas:interaction', { detail: event.data, bubbles: true }));
    }
  });
})();
