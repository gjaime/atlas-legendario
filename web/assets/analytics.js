(() => {
  'use strict';
  // Opt-in only: the receiving site chooses its own GA4 property.
  const id = document.body.dataset.analyticsId;
  if (!/^G-[A-Z0-9]+$/.test(id || '')) return;
  window.atlasAnalyticsId = id;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  if (window.dataLayer.some(command => command?.[0] === 'config' && command[1] === id)) return;
  window.gtag('js', new Date());
  window.gtag('config', id);
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
  document.head.append(script);
})();
