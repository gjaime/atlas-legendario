(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  function track(eventName, parameters = {}) {
    window.dispatchEvent(new CustomEvent('atlas:interaction', { detail: { event: eventName, parameters } }));
    const analyticsId = window.atlasAnalyticsId || window.krakenAnalyticsId;
    if (typeof window.gtag !== 'function' || !analyticsId) return;
    try {
      window.gtag('event', eventName, { ...parameters, send_to: analyticsId });
    } catch (_) { /* Measurement must never interrupt the explorer. */ }
  }
  const selectionMetrics = () => ({ result_count: filtered.length, topic: selectedTopic, metric: $('metric').value });
  const number = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mexico_City' });
  const instant = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' });
  const monthNumber = new Intl.DateTimeFormat('en', { month: 'numeric', timeZone: 'America/Mexico_City' });
  const monthNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre','Sin fecha'];
  const monthLabels = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic','S/f'];
  const episodeMonth = episode => episode.published_at ? Number(monthNumber.format(new Date(episode.published_at))) - 1 : 12;
  const metricNames = { view_count: 'Vistas totales', likes_per_1000_views: 'Likes por cada mil vistas', like_count: 'Likes totales' };
  const kindNames = { episodio: 'Episodio numerado', especial: 'Especial', desmuerto: 'Desmuerto', por_revisar: 'Por clasificar' };
  const titleOrder = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  const tableSort = { key: 'published_at', direction: 1 };
  let episodes = [], filtered = [], selected = null, groups = [], selectedTopic = 'all', latest = [], latestStart = 0;
  const archivalGaps = [...document.querySelectorAll('[data-archive-gap]')];
  const officialByVideo = new Map();
  const notesByVideo = new Map();
  const topicsById = new Map();
  const searchIndex = new Map();
  const gapSearchIndex = new Map(archivalGaps.map(note => {
    const gap = note.dataset;
    return [gap.gapId, AtlasSearch.createDocument(`E${gap.number} ${gap.title} ${gap.guests} episodio perdido lost media retirado`, Number(gap.number))];
  }));
  const knownEpisodeNumbers = new Set(archivalGaps.map(note => Number(note.dataset.number)));
  const compactView = window.matchMedia('(max-width: 1200px)');
  const touchView = window.matchMedia('(hover: none)');
  const dialog = $('episode-dialog');
  $('close-episode').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => document.body.classList.remove('episode-open'));
  dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
  // The retro display always shows the episode as a pop-up window; the modern one only on small screens.
  const detailInDialog = () => compactView.matches || display.mode === 'retro';
  function syncPopupHints() {
    document.querySelectorAll('.cell').forEach(button => {
      if (detailInDialog()) button.setAttribute('aria-haspopup', 'dialog');
      else button.removeAttribute('aria-haspopup');
    });
  }
  compactView.addEventListener('change', () => {
    if (!detailInDialog() && dialog.open) dialog.close();
    syncPopupHints();
    renderLatest();
  });
  // Display: the same data drawn as the modern atlas or as an 8-bit text-mode screen.
  const DISPLAYS = ['moderna', 'retro'], MONITORS = ['ll', 'verde', 'ambar'];
  const pixelsUrl = document.body.dataset.pixelsUrl || 'img/px/';
  const thumbsUrl = document.body.dataset.thumbsUrl || 'img/thumbs/';
  const display = { mode: document.body.dataset.displayDefault === 'retro' ? 'retro' : 'moderna', monitor: 'll' };
  try { Object.assign(display, JSON.parse(localStorage.getItem('atlas-display') || '{}')); } catch (_) { /* Private mode: keep defaults. */ }
  const displayParams = new URLSearchParams(location.search);
  if (DISPLAYS.includes(displayParams.get('pantalla'))) display.mode = displayParams.get('pantalla');
  if (MONITORS.includes(displayParams.get('monitor'))) display.monitor = displayParams.get('monitor');
  if (!DISPLAYS.includes(display.mode)) display.mode = 'moderna';
  if (!MONITORS.includes(display.monitor)) display.monitor = 'll';
  function applyDisplay(persist) {
    document.body.classList.toggle('retro', display.mode === 'retro');
    MONITORS.forEach(monitor => document.body.classList.toggle(`monitor-${monitor}`, display.mode === 'retro' && display.monitor === monitor));
    document.querySelectorAll('#display-mode button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.display === display.mode)));
    document.querySelectorAll('button[data-monitor]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.monitor === display.monitor)));
    if (persist) {
      try { localStorage.setItem('atlas-display', JSON.stringify({ mode: display.mode, monitor: display.monitor })); } catch (_) { /* Not persisted. */ }
    }
  }
  applyDisplay(false);
  function changeDisplay(change) {
    const modeChanged = change.mode && change.mode !== display.mode;
    Object.assign(display, change);
    applyDisplay(true);
    if (modeChanged) {
      if (dialog.open) dialog.close();
      if (episodes.length) render();
      renderLatest();
    }
    track('atlas_display_change', { display: display.mode, monitor: display.monitor });
  }
  document.querySelectorAll('button[data-display], button[data-monitor]').forEach(button => button.addEventListener('click', () => {
    changeDisplay(button.dataset.display ? { mode: button.dataset.display } : { monitor: button.dataset.monitor });
  }));
  const value = (n, precise = false) => n == null ? 'Sin dato' : (precise ? decimal : number).format(n);
  const thousands = n => n == null ? 'Sin dato' : n > 0 && n < 1000 ? '<1K' : `${number.format(n / 1000)}K`;
  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  const tooltip = node('div', null, 'episode-tooltip');
  tooltip.id = 'episode-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  document.body.append(tooltip);
  let tooltipTarget = null, hideTimer;
  function hideTooltip() {
    clearTimeout(hideTimer);
    tooltip.hidden = true;
    tooltipTarget?.removeAttribute('aria-describedby');
    tooltipTarget = null;
  }
  function positionTooltip() {
    if (!tooltipTarget || tooltip.hidden) return;
    const anchor = tooltipTarget.getBoundingClientRect();
    const boundary = tooltipTarget.closest('.heatmap-scroll')?.getBoundingClientRect();
    if (anchor.bottom < 0 || anchor.top > innerHeight || anchor.right < Math.max(0, boundary?.left ?? 0) || anchor.left > Math.min(innerWidth, boundary?.right ?? innerWidth)) {
      hideTooltip();
      return;
    }
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(anchor.left + anchor.width / 2 - box.width / 2, innerWidth - box.width - 12));
    const top = anchor.top >= box.height + 20 ? anchor.top - box.height - 10 : Math.min(anchor.bottom + 10, innerHeight - box.height - 12);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(12, top)}px`;
  }
  function showTooltip(button, episode) {
    hideTooltip();
    if (dialog.open || touchView.matches) return;
    tooltipTarget = button;
    const metric = $('metric').value;
    tooltip.replaceChildren(node('span', `${label(episode)} · ${kindNames[episode.kind]}`, 'tooltip-kicker'), node('strong', episode.title, 'tooltip-title'));
    tooltip.append(node('p', `${episode.published_at ? date.format(new Date(episode.published_at)) : 'Fecha no disponible'} · ${duration(episode.duration_seconds)}`, 'tooltip-meta'));
    if (episode.guests?.length) tooltip.append(node('p', `Con: ${episode.guests.join(', ')}`, 'tooltip-meta'));
    if (episode.topics?.length) tooltip.append(node('p', `Temas: ${episode.topics.map(id => topicsById.get(id)?.label ?? id).join(' · ')}`, 'tooltip-meta'));
    tooltip.append(node('p', `${metricNames[metric]}: ${value(episode[metric], true)}`, 'tooltip-metric'));
    if (metric !== 'view_count') tooltip.append(node('p', `Vistas totales: ${value(episode.view_count)}`, 'tooltip-meta'));
    if (episode.kind === 'especial') tooltip.append(node('p', 'ESP: no participa en la escala de color.', 'tooltip-meta'));
    tooltip.hidden = false;
    button.setAttribute('aria-describedby', tooltip.id);
    positionTooltip();
  }
  function scheduleTooltipHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!tooltip.matches(':hover') && !tooltipTarget?.matches(':hover, :focus')) hideTooltip();
    }, 120);
  }
  tooltip.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  tooltip.addEventListener('pointerleave', scheduleTooltipHide);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hideTooltip();
  });
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.cell, .episode-tooltip')) hideTooltip();
  });
  window.addEventListener('resize', hideTooltip);
  window.addEventListener('scroll', positionTooltip, true);
  function label(episode) {
    if (episode.episode_number != null) return `E${episode.episode_number}`;
    return episode.kind === 'desmuerto' ? 'DM' : episode.kind === 'especial' ? 'ESP' : '·';
  }
  function duration(seconds) {
    if (seconds == null) return 'Sin dato';
    return `${Math.floor(seconds / 3600)} h ${Math.floor(seconds % 3600 / 60)} min`;
  }
  // Image errors do not bubble; one capturing listener also covers the dialog's cloned figures.
  document.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement && event.target.matches('.pixel-thumb img, .episode-thumb img, .latest-card img')) event.target.closest('figure, .latest-thumb')?.remove();
  }, true);
  function externalLink(text, url, className) {
    const link = node('a', text, className);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }
  function clock(total) {
    const pad = n => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60), rest = total % 60;
    return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
  }
  function episodePicture(episode) {
    const retro = display.mode === 'retro';
    // Retro: 8-level grayscale coloured by the monitor's SVG filter. Modern: colour WebP.
    // Both are built by scripts/atlas_pixels.py and served by the site; a missing one is hidden.
    const figure = node('figure', null, retro ? 'pixel-thumb' : 'episode-thumb');
    const picture = node('img', null, retro ? 'px' : null);
    picture.src = retro ? `${pixelsUrl}${encodeURIComponent(episode.video_id)}.png` : `${thumbsUrl}${encodeURIComponent(episode.video_id)}.webp`;
    picture.alt = '';
    picture.width = retro ? 120 : 320;
    picture.height = retro ? 68 : 180;
    picture.decoding = 'async';
    figure.append(picture);
    if (retro) figure.append(node('figcaption', 'MINIATUR.PCX · 120×68 px · 8 tonos'));
    return figure;
  }
  function episodePanels(episode, official, notes) {
    const sections = [];
    if (notes?.chapters?.length) {
      const section = node('section', null, 'ficha-chapters');
      const list = node('ol');
      notes.chapters.forEach(([start, title]) => {
        const item = node('li');
        const link = externalLink('', `${episode.youtube_url}&t=${start}s`, 'chapter-link');
        link.dataset.videoId = episode.video_id;
        link.append(node('span', clock(start), 'chapter-time'), document.createTextNode(` ${title}`));
        item.append(link);
        list.append(item);
      });
      section.append(node('h4', 'Capítulos'), list);
      sections.push(section);
    }
    if (official?.shownotes?.length) {
      const section = node('section', null, 'ficha-shownotes');
      const list = node('ul');
      official.shownotes.forEach(note => {
        const item = node('li');
        item.append(externalLink(note.label || 'Material oficial', note.url));
        list.append(item);
      });
      section.append(node('h4', 'Shownotes'), list, node('p', 'Imágenes en la ficha oficial de LL.', 'audit'));
      sections.push(section);
    }
    if (official?.sources?.length) {
      const section = node('section', null, 'ficha-sources');
      const list = node('ul');
      official.sources.forEach(source => {
        const item = node('li');
        if (source.url) item.append(externalLink(source.title, source.url));
        else item.textContent = source.title;
        list.append(item);
      });
      section.append(node('h4', 'Fuentes'), list, node('p', `Publicadas por Leyendas Legendarias. Consulta: ${instant.format(new Date(official.queried_at))}.`, 'audit'));
      sections.push(section);
    }
    if (!sections.length) return null;
    // Modern: a collapsed block under the figures. Retro: three open panels, as in a text-mode window.
    const panels = node('details', null, 'ficha-panels');
    panels.open = display.mode === 'retro';
    panels.append(node('summary', sections.map(section => section.querySelector('h4').textContent).join(', ')));
    const grid = node('div', null, 'ficha-panel-grid');
    grid.append(...sections);
    panels.append(grid);
    return panels;
  }
  function select(episode, openDetail = false) {
    if (openDetail) track('atlas_select_episode', { video_id: episode.video_id, episode_number: episode.episode_number, ...selectionMetrics() });
    selected = episode.video_id;
    const retro = display.mode === 'retro';
    document.querySelectorAll('.cell').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === selected)));
    const official = officialByVideo.get(episode.video_id);
    const notes = notesByVideo.get(episode.video_id);
    const panel = $('detail');
    panel.replaceChildren(node('span', `${label(episode)} / ${kindNames[episode.kind]}`, 'eyebrow'), node('h3', episode.title), episodePicture(episode));
    const main = node('div', null, 'ficha-main');
    const tags = node('div', null, 'episode-topics');
    (episode.topics ?? []).forEach(id => tags.append(node('span', topicsById.get(id)?.label ?? id, 'topic-label')));
    main.append(tags.childNodes.length ? tags : node('p', 'Tema pendiente de clasificación.', 'audit'));
    const list = node('dl');
    const items = [
      ['Invitados', episode.guests?.length ? episode.guests.join(', ') : 'Sin identificar en el título'],
      ['Publicación', episode.published_at ? date.format(new Date(episode.published_at)) : 'Sin dato'],
      ['Duración', duration(episode.duration_seconds)],
      ['Visualizaciones', `${episode.view_count_precision === 'playlist_rounded' ? '≈ ' : ''}${value(episode.view_count)}`],
      ['Likes', value(episode.like_count)],
      ['Likes / mil vistas', value(episode.likes_per_1000_views, true)],
      ['Comentarios', value(episode.comment_count)]
    ];
    items.forEach(([name, content]) => {
      const row = node('div');
      row.append(node('dt', name), node('dd', content));
      list.append(row);
    });
    main.append(list);
    if (notes?.summary) main.append(node('p', notes.summary, 'episode-summary'));
    const actions = node('div', null, 'ficha-actions');
    const watch = externalLink(retro ? '[Enter] Ver en YouTube ↗' : 'Escuchar en YouTube ↗', episode.youtube_url, 'watch');
    watch.dataset.videoId = episode.video_id;
    actions.append(watch);
    if (official) actions.append(externalLink(retro ? '[F2] Ficha oficial en leyendaslegendarias.com ↗' : 'Ficha oficial en leyendaslegendarias.com ↗', official.page_url, 'official-page'));
    main.append(actions);
    panel.append(main);
    const panels = episodePanels(episode, official, notes);
    if (panels) panel.append(panels);
    const foot = node('div', null, 'ficha-foot');
    foot.append(node('p', `Cifras consultadas: ${instant.format(new Date(episode.queried_at))} (Ciudad de México).`, 'audit'));
    if (episode.topic_evidence?.length || episode.topic_review_note) {
      const evidence = node('details', null, 'topic-evidence');
      evidence.append(node('summary', 'Por qué aparece en estos temas'));
      const evidenceList = node('ul');
      (episode.topic_evidence ?? []).forEach(item => evidenceList.append(node('li', `${topicsById.get(item.topic)?.label ?? item.topic}: «${item.match}» en ${item.source === 'title' ? 'el título' : 'la descripción'}.`)));
      const reviewStatus = episode.topic_review_status;
      const reviewer = episode.topic_review_model?.startsWith('gemini') ? 'Gemini' : episode.topic_review_model?.startsWith('gpt-') ? 'Codex' : 'IA';
      const reviewLabel = reviewStatus === 'editorial' ? 'Clasificación revisada y aprobada por el responsable del proyecto.' : ['confirmed','corrected'].includes(reviewStatus) ? `Revisión temática asistida por ${reviewer}, basada en el título y la descripción.` : reviewStatus === 'uncertain' ? 'Caso ambiguo pendiente de revisión editorial.' : reviewStatus === 'stale' ? 'El texto cambió desde la auditoría; etiquetas recalculadas automáticamente.' : 'Coincidencias de texto; clasificación automática pendiente de revisión editorial.';
      evidence.append(evidenceList, node('p', reviewLabel));
      if (episode.topic_review_note) evidence.append(node('p', episode.topic_review_note));
      foot.append(evidence);
    }
    if (episode.topic_review_status === 'uncertain') foot.append(node('p', 'Clasificación temática pendiente de revisión.', 'review-pending'));
    if (episode.metadata_status !== 'extracted') foot.append(node('p', 'Metadatos individuales pendientes; las vistas del inventario están redondeadas.', 'audit'));
    if (episode.kind === 'por_revisar') foot.append(node('p', 'Este título requiere revisión para asignar una categoría.'));
    if (episode.kind === 'especial') foot.append(node('p', 'Este especial conserva sus cifras y se muestra en tono neutro; no participa en la escala de color.'));
    panel.append(foot);
    if (document.body.classList.contains('embedded') && !retro) {
      if (openDetail || panel.classList.contains('embedded-detail')) {
        panel.classList.add('embedded-detail');
        const row = [...document.querySelectorAll('.cell')].find(button => button.dataset.id === selected)?.closest('.year-row');
        if (row) row.insertBefore(panel, row.querySelector('.year-cells'));
        if (openDetail) panel.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (dialog.open || (openDetail && detailInDialog())) {
      $('dialog-heading').textContent = retro ? `${label(episode)} · ${kindNames[episode.kind]}` : 'Episodio seleccionado';
      $('dialog-detail').replaceChildren(...Array.from(panel.childNodes, child => child.cloneNode(true)));
      if (!dialog.open) {
        hideTooltip();
        document.body.classList.add('episode-open');
        dialog.showModal();
        // Retro: Enter opens YouTube, as the window's key bar says.
        if (retro) dialog.querySelector('.watch')?.focus({ preventScroll: true });
      }
    } else if (openDetail && !panel.matches(':hover')) {
      const box = panel.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }
  function render() {
    hideTooltip();
    const query = AtlasSearch.prepareQuery($('search').value, knownEpisodeNumbers), metric = $('metric').value, guest = $('guest').value;
    filtered = episodes.filter(e => (selectedTopic === 'all' || (selectedTopic === 'unclassified' ? !e.topics?.length : e.topics?.includes(selectedTopic))) &&
      (guest === 'all' || (guest === 'uncredited' ? !e.guests?.length : e.guests?.includes(guest))) &&
      AtlasSearch.matches(searchIndex.get(e.video_id), query));
    const visibleGaps = archivalGaps.filter(note => {
      const gap = note.dataset;
      const matches = (selectedTopic === 'all' || gap.topics.split(' ').includes(selectedTopic)) &&
        (guest === 'all' || gap.guests.split('; ').includes(guest)) &&
        AtlasSearch.matches(gapSearchIndex.get(gap.gapId), query);
      note.hidden = !matches;
      return matches;
    });
    document.querySelector('.archive-notes').hidden = visibleGaps.length === 0;
    const values = filtered.filter(e => e.kind !== 'especial').map(e => e[metric]).filter(n => n != null && n >= 0);
    const min = values.length ? Math.min(...values) : 0, max = values.length ? Math.max(...values) : 0;
    const range = max - min;
    $('legend-min').textContent = values.length ? value(min, true) : 'Sin referencia';
    $('legend-max').textContent = values.length ? value(max, true) : 'Sin referencia';
    $('scale-note').textContent = values.length ? 'La escala usa los resultados con datos, excluyendo los especiales ESP; estos se muestran en tono neutro.' : 'No hay episodios de referencia con esta métrica en la selección. Los especiales ESP conservan su tono neutro.';
    $('results').textContent = `${number.format(filtered.length)} historias${visibleGaps.length ? ` · ${visibleGaps.length} hueco histórico (sin métricas)` : ''} · ${metricNames[metric]}${selectedTopic === 'all' ? '' : ` · ${selectedTopic === 'unclassified' ? 'Sin clasificar' : topicsById.get(selectedTopic)?.label}`}${guest === 'all' ? '' : ` · ${guest === 'uncredited' ? 'Sin invitado identificado' : guest}`}`;
    const years = [...new Set([...filtered.map(e => e.publication_year), ...visibleGaps.map(note => Number(note.dataset.year))])].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
    const map = $('heatmap');
    const fragment = document.createDocumentFragment();
    const monthCount = filtered.some(e => !e.published_at) ? 13 : 12;
    map.style.setProperty('--month-count', monthCount);
    const header = node('div', null, 'month-header');
    header.setAttribute('aria-hidden', 'true');
    header.append(node('span', 'Año', 'calendar-year-label'));
    const monthHeadings = node('div', null, 'month-labels');
    monthLabels.slice(0, monthCount).forEach((name, i) => {
      const heading = node('abbr', name);
      heading.title = monthNames[i];
      monthHeadings.append(heading);
    });
    header.append(monthHeadings);
    if (filtered.length || visibleGaps.length) fragment.append(header);
    const calendarGroups = [];
    groups = [];
    years.forEach((year, yearIndex) => {
      const entries = filtered.filter(e => e.publication_year === year);
      const row = node('section', null, 'year-row');
      const heading = node('h3', year ?? 'S/f', 'year-title');
      heading.id = `year-${year ?? 'unknown'}`;
      const yearGaps = visibleGaps.filter(note => Number(note.dataset.year) === year);
      heading.append(node('small', `${entries.length} ep.${yearGaps.length ? ` + ${yearGaps.length} hueco` : ''}`));
      row.setAttribute('aria-labelledby', heading.id);
      const cells = node('div', null, 'year-cells');
      const monthButtons = Array.from({ length: monthCount }, () => []);
      calendarGroups.push(monthButtons);
      const monthCells = Array.from({ length: monthCount }, (_, month) => {
        const bucket = node('div', null, 'month-group');
        bucket.dataset.month = String(month + 1);
        bucket.setAttribute('role', 'group');
        bucket.setAttribute('aria-label', `${monthNames[month]} · ${year ?? 'Año desconocido'}`);
        const monthLabel = node('span', monthNames[month], 'month-inline-label');
        monthLabel.setAttribute('aria-hidden', 'true');
        bucket.append(monthLabel);
        cells.append(bucket);
        return bucket;
      });
      const buttons = [];
      entries.forEach(episode => {
        const month = episodeMonth(episode);
        const position = monthButtons[month].length;
        const metricValue = episode[metric];
        const excluded = episode.kind === 'especial';
        const t = excluded || metricValue == null ? 0 : range ? Math.max(0, Math.min(1, (Math.max(0, metricValue) - min) / range)) : .65;
        // Purple → gold, with a warm intermediate stop to keep luminance rising.
        const stops = [[73, 36, 117], [164, 100, 157], [255, 216, 61]];
        const segment = t <= .5 ? 0 : 1;
        const weight = segment === 0 ? t * 2 : (t - .5) * 2;
        const rgb = stops[segment].map((channel, i) => Math.round(channel + (stops[segment + 1][i] - channel) * weight));
        const linear = rgb.map(n => n / 255 <= .04045 ? n / 255 / 12.92 : ((n / 255 + .055) / 1.055) ** 2.4);
        const luminance = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
        const button = node('button', label(episode), `cell${episode.kind !== 'episodio' || episode.labels.length ? ' special' : ''}${excluded ? ' metric-excluded' : ''}${metricValue == null ? ' missing' : !excluded && luminance > .179 ? ' bright' : ''}`);
        button.type = 'button';
        button.dataset.id = episode.video_id;
        button.dataset.month = String(month + 1);
        // Density level for the retro display (░ ▒ ▓ █); the modern display uses --cell-color.
        button.dataset.level = excluded ? 'esp' : metricValue == null ? 'na' : String(Math.min(3, Math.floor(t * 4)));
        button.tabIndex = -1;
        button.style.setProperty('--cell-color', `rgb(${rgb.join(',')})`);
        const title = `${episode.title}. ${metricNames[metric]}: ${value(metricValue, true)}. ${episode.published_at ? date.format(new Date(episode.published_at)) : 'Fecha no disponible'}.`;
        button.setAttribute('aria-label', title);
        button.setAttribute('aria-pressed', String(selected === episode.video_id));
        if (detailInDialog()) button.setAttribute('aria-haspopup', 'dialog');
        button.addEventListener('pointerenter', event => {
          if (event.pointerType !== 'touch') showTooltip(button, episode);
        });
        button.addEventListener('pointerleave', scheduleTooltipHide);
        button.addEventListener('focus', () => showTooltip(button, episode));
        button.addEventListener('blur', scheduleTooltipHide);
        button.addEventListener('click', () => {
          map.querySelectorAll('.cell').forEach(b => b.tabIndex = -1);
          button.tabIndex = 0;
          select(episode, true);
          showTooltip(button, episode);
        });
        button.addEventListener('keydown', event => {
          let target = null;
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            const direction = event.key === 'ArrowRight' ? 1 : -1;
            let nextYear = yearIndex, nextMonth = month + direction;
            while (nextYear >= 0 && nextYear < calendarGroups.length) {
              if (nextMonth < 0) { nextYear--; nextMonth = monthCount - 1; }
              if (nextMonth >= monthCount) { nextYear++; nextMonth = 0; }
              const bucket = calendarGroups[nextYear]?.[nextMonth];
              if (bucket?.length) { target = bucket[Math.min(position, bucket.length - 1)]; break; }
              nextMonth += direction;
            }
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const direction = event.key === 'ArrowDown' ? 1 : -1;
            target = monthButtons[month][position + direction];
            for (let nextYear = yearIndex + direction; !target && nextYear >= 0 && nextYear < calendarGroups.length; nextYear += direction) {
              const bucket = calendarGroups[nextYear][month];
              if (bucket.length) target = direction > 0 ? bucket[0] : bucket.at(-1);
            }
          }
          if (event.key === 'Home') target = event.ctrlKey ? groups[0]?.[0] : buttons[0];
          if (event.key === 'End') target = event.ctrlKey ? groups.at(-1)?.at(-1) : buttons.at(-1);
          if (['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','End'].includes(event.key)) event.preventDefault();
          if (target) {
            map.querySelectorAll('.cell').forEach(b => b.tabIndex = -1);
            target.tabIndex = 0;
            target.focus();
          }
        });
        buttons.push(button);
        monthButtons[month].push(button);
        monthCells[month].append(button);
      });
      yearGaps.forEach(note => {
        const gap = note.dataset;
        const bucket = monthCells[Number(gap.month) - 1];
        const link = node('a', `E${gap.number} ↗`, 'archive-gap');
        link.href = `#${note.id}`;
        link.title = `E${gap.number}: ${gap.title} · Retirado del canal oficial. Ver ficha histórica.`;
        link.setAttribute('aria-label', link.title);
        link.addEventListener('click', () => {
          note.focus();
          track('atlas_gap_view', { episode_number: Number(gap.number) });
        });
        const next = [...bucket.querySelectorAll('.cell')].find(button => {
          const episode = entries.find(e => e.video_id === button.dataset.id);
          return episode?.published_at?.slice(0, 10) > gap.date;
        });
        bucket.insertBefore(link, next ?? null);
      });
      monthCells.forEach((bucket, month) => {
        if (!monthButtons[month].length && !bucket.querySelector('.archive-gap')) {
          const empty = node('span', '—', 'month-empty');
          empty.setAttribute('aria-label', 'Sin episodios en esta selección');
          bucket.append(empty);
        }
      });
      groups.push(buttons);
      row.append(heading, cells);
      fragment.append(row);
    });
    if (!filtered.length && !visibleGaps.length) fragment.append(node('p', 'No encontramos historias con esos filtros.', 'empty'));
    // An embedded detail may live inside a year row; retain it before replacing the map.
    document.querySelector('.atlas-layout').append($('detail'));
    map.replaceChildren(fragment);
    const active = [...map.querySelectorAll('.cell')].find(b => b.dataset.id === selected) || map.querySelector('.cell');
    if (active) active.tabIndex = 0;
    const current = filtered.find(e => e.video_id === selected);
    if (current) select(current);
    else {
      selected = null;
      $('detail').replaceChildren(node('span', 'TU PRÓXIMA HISTORIA', 'eyebrow'), node('h3', 'Hay mucho por descubrir.'), node('p', 'Selecciona un episodio del mapa para ver sus cifras y escucharlo en YouTube.'));
    }
    if ($('episode-list').open) renderTable();
    else $('episode-table').replaceChildren();
    $('download').disabled = filtered.length === 0;
  }
  function sortedEpisodes() {
    return [...filtered].sort((a, b) => {
      const left = a[tableSort.key], right = b[tableSort.key];
      // Missing values stay last in both directions, including hidden likes.
      if (left == null || right == null) return left == null ? (right == null ? 0 : 1) : -1;
      const comparison = typeof left === 'number' ? left - right : titleOrder.compare(left, right);
      return comparison * tableSort.direction || a.playlist_position - b.playlist_position;
    });
  }
  function renderTable() {
    const table = document.createDocumentFragment();
    sortedEpisodes().forEach(e => {
      const row = node('tr');
      row.dataset.id = e.video_id;
      row.setAttribute('role', 'row');
      const title = node('td');
      const link = node('a', e.title);
      link.href = e.youtube_url;
      link.dataset.videoId = e.video_id;
      link.target = '_blank'; link.rel = 'noopener noreferrer';
      title.append(link);
      const contents = [node('td', label(e)), title, node('td', e.published_at ? date.format(new Date(e.published_at)) : 'Sin dato'), node('td', `${e.view_count_precision === 'playlist_rounded' ? '≈ ' : ''}${thousands(e.view_count)}`), node('td', thousands(e.like_count))];
      contents.forEach((cell, index) => {
        cell.dataset.label = ['Episodio','Título','Publicación','Vistas','Likes'][index];
        cell.setAttribute('role', 'cell');
      });
      row.append(...contents);
      table.append(row);
    });
    $('episode-table').replaceChildren(table);
  }
  $('episode-list').addEventListener('toggle', () => {
    if ($('episode-list').open) renderTable();
    else $('episode-table').replaceChildren();
  });
  document.querySelectorAll('.sort-column').forEach(button => {
    button.addEventListener('click', () => {
      tableSort.direction = tableSort.key === button.dataset.sort ? -tableSort.direction : 1;
      tableSort.key = button.dataset.sort;
      document.querySelectorAll('.sort-column').forEach(header => {
        const active = header.dataset.sort === tableSort.key;
        header.closest('th').setAttribute('aria-sort', active ? (tableSort.direction === 1 ? 'ascending' : 'descending') : 'none');
        header.querySelector('span').textContent = active ? (tableSort.direction === 1 ? '↑' : '↓') : '↕';
      });
      renderTable();
      $('table-sort-status').textContent = `Tabla ordenada por ${button.childNodes[0].textContent.trim()}, ${tableSort.direction === 1 ? 'ascendente' : 'descendente'}. Los datos ausentes aparecen al final.`;
    });
  });
  $('download').addEventListener('click', () => {
    const columns = ['video_id','episode_number','kind','title','guests','guest_source','topics','topic_status','topic_review_status','topic_review_model','youtube_url','published_at','publication_year','duration_seconds','view_count','view_count_precision','like_count','comment_count','likes_per_1000_views','queried_at'];
    const quote = v => {
      let text = String(v ?? '');
      // Prevent spreadsheet formula evaluation of user-visible source strings.
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const csv = [columns.join(','), ...sortedEpisodes().map(e => columns.map(k => quote(e[k])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = node('a'); link.href = url; link.download = 'atlas-legendario.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    track('atlas_csv_download', { ...selectionMetrics(), sort_column: tableSort.key, sort_direction: tableSort.direction === 1 ? 'ascending' : 'descending' });
  });
  let searchTimer;
  $('search').addEventListener('input', () => {
    render();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => track('atlas_search', {
      query_length: $('search').value.trim().length,
      ...selectionMetrics()
    }), 600);
  });
  ['metric','guest'].forEach(id => $(id).addEventListener('change', () => {
    render();
    track('atlas_filter_change', { filter_name: id, filter_value: $(id).value, ...selectionMetrics() });
  }));
  function trackYouTubeClick(event) {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = event.target.closest('a');
    if (!link || !link.matches('.watch, .chapter-link, #episode-table a, .official-links a')) return;
    const url = new URL(link.href);
    if (url.hostname !== 'www.youtube.com') return;
    track('atlas_youtube_click', {
      video_id: link.dataset.videoId ?? 'official_channel',
      link_location: link.closest('#episode-table') ? 'table' : link.matches('.chapter-link') ? 'chapters' : link.closest('#episode-dialog') ? 'dialog' : link.closest('.official-links') ? 'official_links' : 'detail',
      link_url: link.href
    });
  }
  document.addEventListener('click', trackYouTubeClick);
  document.addEventListener('auxclick', trackYouTubeClick);
  // Latest episodes: newest numbered stories, a few at a time; a card opens the episode.
  const latestSize = () => matchMedia('(max-width: 720px)').matches ? 1 : 3;
  function renderLatest() {
    const section = document.querySelector('.latest');
    if (!section || !latest.length) return;
    const size = latestSize();
    latestStart = Math.max(0, Math.min(latestStart, latest.length - size));
    const views = latest.map(e => e.view_count ?? 0), top = Math.max(...views, 1);
    const cards = latest.slice(latestStart, latestStart + size).map(episode => {
      const item = node('li');
      const card = node('button', null, 'latest-card');
      card.type = 'button';
      card.setAttribute('aria-haspopup', detailInDialog() ? 'dialog' : 'false');
      if (display.mode !== 'retro') {
        const thumb = node('span', null, 'latest-thumb');
        const picture = node('img');
        picture.src = `${thumbsUrl}${encodeURIComponent(episode.video_id)}.webp`;
        picture.alt = ''; picture.width = 320; picture.height = 180; picture.loading = 'lazy'; picture.decoding = 'async';
        thumb.append(picture);
        card.append(thumb);
      }
      const head = node('span', null, 'latest-meta');
      head.append(node('span', label(episode), 'latest-num'), node('span', episode.published_at ? date.format(new Date(episode.published_at)) : 'Sin fecha'));
      const bar = node('span', null, 'latest-bar');
      bar.style.setProperty('--share', String((episode.view_count ?? 0) / top));
      const metric = node('span', null, 'latest-views');
      metric.append(node('span', 'Vistas'), bar, node('span', value(episode.view_count)));
      card.append(head, node('span', episode.title, 'latest-title'), metric);
      card.addEventListener('click', () => {
        select(episode, true);
        track('atlas_latest_open', { video_id: episode.video_id, position: latest.indexOf(episode) + 1 });
      });
      item.append(card);
      return item;
    });
    $('latest-list').replaceChildren(...cards);
    $('latest-position').textContent = `${latestStart + 1}–${Math.min(latest.length, latestStart + size)} de ${latest.length}`;
    $('latest-prev').disabled = latestStart === 0;
    $('latest-next').disabled = latestStart + size >= latest.length;
    section.hidden = false;
  }
  $('latest-prev').addEventListener('click', () => { latestStart -= latestSize(); renderLatest(); });
  $('latest-next').addEventListener('click', () => { latestStart += latestSize(); renderLatest(); });

  function setTopic(id) {
    selectedTopic = id;
    $('topic-menu').querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.topic === id)));
    $('topic-select').value = id;
    render();
    track('atlas_filter_change', { filter_name: 'topic', filter_value: selectedTopic, ...selectionMetrics() });
  }
  $('topic-select').addEventListener('change', () => setTopic($('topic-select').value));

  // Retro menu bar: every entry moves to a real control of the page.
  const menuActions = {
    archivo: () => { $('episode-list').open = true; $('episode-list').querySelector('summary').focus(); $('episode-list').scrollIntoView({ block: 'start' }); },
    buscar: () => $('search').focus(),
    temas: () => $('topic-select').focus(),
    invitados: () => $('guest').focus()
  };
  document.querySelectorAll('[data-menu]').forEach(button => button.addEventListener('click', () => menuActions[button.dataset.menu]()));
  document.addEventListener('keydown', event => {
    if (display.mode !== 'retro' || event.altKey || event.ctrlKey || event.metaKey) return;
    const typing = event.target.closest?.('input, select, textarea');
    if (event.key === '/' && !typing && !dialog.open) {
      event.preventDefault();
      $('search').focus();
    } else if (event.key === 'F7') {
      event.preventDefault();
      changeDisplay({ monitor: MONITORS[(MONITORS.indexOf(display.monitor) + 1) % MONITORS.length] });
    } else if (event.key === 'F2' && dialog.open) {
      const official = dialog.querySelector('.official-page');
      if (official) { event.preventDefault(); official.click(); }
    }
  });

  // Boot screen: once per session, only when the page opens in retro and not as an embed or deep link.
  const boot = $('boot');
  const bootLines = [['Memoria base', '640K OK'], ['Leyendo playlist oficial', 'videos'], ['Episodios numerados', 'numbered'], ['Especiales · Desmuerto', 'special'], ['Cargando TEMAS.DAT', 'topics'], ['Cargando SHOWNOTES.DAT', 'sources'], ['Buscando huecos en el archivo', 'gaps']];
  function bootValue(key, data) {
    if (!data) return key === '640K OK' ? key : '…';
    const count = kind => episodes.filter(e => e.kind === kind).length;
    return { videos: `${number.format(episodes.length)} videos`, numbered: number.format(count('episodio')), special: `${count('especial')} · ${count('desmuerto')}`,
      topics: `${(data.topic_index ?? []).length} temas`, sources: `${number.format(officialByVideo.size)} fichas`,
      gaps: archivalGaps.length ? archivalGaps.map(note => `E${note.dataset.number} RETIRADO`).join(' · ') : 'ninguno' }[key] ?? key;
  }
  function fillBoot(data) {
    $('boot-lines').replaceChildren(...bootLines.map(([name, key], index) => {
      const line = node('li');
      line.style.setProperty('--i', index);
      const result = node('strong', bootValue(key, data));
      if (key === 'gaps' && data && archivalGaps.length) result.className = 'boot-alert';
      line.append(node('span', name), node('span', null, 'boot-leader'), result);
      return line;
    }));
  }
  let bootSeen = false;
  try { bootSeen = sessionStorage.getItem('atlas-boot') === '1'; } catch (_) { /* Show it. */ }
  if (display.mode === 'retro' && !bootSeen && !document.body.classList.contains('embedded') && !new URLSearchParams(location.search).has('episode') && boot.showModal) {
    fillBoot(null);
    boot.showModal();
    boot.addEventListener('close', () => {
      try { sessionStorage.setItem('atlas-boot', '1'); } catch (_) { /* Not persisted. */ }
      $('search').focus({ preventScroll: true });
    }, { once: true });
  }
  $('boot-enter').addEventListener('click', () => boot.close());

  const notesRequest = fetch(document.body.dataset.notesUrl || 'data/episode-notes.json')
    .then(response => response.ok ? response.json() : { by_video_id: {} })
    .catch(() => ({ by_video_id: {} }));
  const officialRequest = fetch(document.body.dataset.sourcesUrl || 'data/official-sources.json', { cache: 'no-store' })
    .then(response => response.ok ? response.json() : { by_video_id: {} })
    .catch(() => ({ by_video_id: {} }));
  fetch(document.body.dataset.catalogUrl || 'data/catalog.json', { cache: 'no-store' }).then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }).then(async data => {
    const official = await officialRequest;
    Object.entries(official.by_video_id ?? {}).forEach(([id, record]) => officialByVideo.set(id, record));
    const unique = new Map(data.episodes.map(e => [e.video_id, e]));
    episodes = [...unique.values()].sort((a,b) => (a.published_at ?? '9999').localeCompare(b.published_at ?? '9999') || b.playlist_position - a.playlist_position);
    (data.topic_index ?? []).forEach(topic => topicsById.set(topic.id, topic));
    episodes.forEach(e => {
      if (e.episode_number != null) knownEpisodeNumbers.add(e.episode_number);
      const official = officialByVideo.get(e.video_id);
      const references = (official?.sources ?? []).map(source => source.title).join(' ');
      const notes = (official?.shownotes ?? []).map(note => note.label).join(' ');
      searchIndex.set(e.video_id, AtlasSearch.createDocument(`${e.title} ${e.episode_number ?? ''} ${(e.guests ?? []).join(' ')} ${(e.topics ?? []).map(id => topicsById.get(id)?.label ?? id).join(' ')} ${official?.official_title ?? ''} ${references} ${notes}`, e.episode_number));
    });
    const initialEpisode = new URLSearchParams(location.search).get('episode');
    if (initialEpisode && /^\d+(?:\.\d+)?$/.test(initialEpisode)) $('search').value = initialEpisode;

    const menuTopics = [{ id: 'all', label: 'Todos', episode_count: episodes.length }, ...(data.topic_index ?? []),
      { id: 'unclassified', label: 'Sin clasificar', episode_count: episodes.filter(e => !e.topics?.length).length }];
    menuTopics.forEach(topic => {
      const button = node('button', `${topic.label} (${number.format(topic.episode_count)})`, 'topic-button');
      button.type = 'button';
      button.dataset.topic = topic.id;
      button.setAttribute('aria-pressed', String(topic.id === selectedTopic));
      if (topic.description) button.title = topic.description;
      button.addEventListener('click', () => setTopic(topic.id));
      $('topic-menu').append(button);
      const option = node('option', topic.id === 'all' ? `<Todos> (${number.format(topic.episode_count)})` : `${topic.label} (${number.format(topic.episode_count)})`);
      option.value = topic.id;
      $('topic-select').append(option);
    });
    const guestIndex = [...(data.guest_index ?? [])].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    guestIndex.forEach(guest => {
      const option = node('option', `${guest.name} (${guest.episode_count})`);
      option.value = guest.name;
      $('guest').append(option);
    });
    $('guest').setAttribute('aria-describedby', 'guest-note');
    $('guest-note').textContent = `${guestIndex.length} nombres o colectivos acreditados en los títulos. Los conteos del desplegable corresponden a todo el archivo; puede haber participaciones sin identificar.`;
    $('stat-count').textContent = number.format(episodes.length);
    $('stat-views').textContent = number.format(episodes.reduce((n,e) => n + (e.view_count ?? 0), 0));
    $('stat-hours').textContent = number.format(episodes.reduce((n,e) => n + (e.duration_seconds ?? 0), 0) / 3600);
    $('stat-years').textContent = number.format(new Set(episodes.map(e => e.publication_year).filter(y => y != null)).size);
    $('updated').textContent = `Última consulta: ${instant.format(new Date(data.audit.query_range.last))} · Ciudad de México`;
    $('coverage').textContent = `Cobertura: ${data.audit.fully_extracted} de ${data.audit.unique_videos} videos con extracción individual. ${data.audit.inventory_only ? 'Los restantes conservan la información del inventario y pueden tener vistas redondeadas. ' : ''}Cada episodio conserva su fecha y hora de consulta. Los contadores se obtuvieron en momentos distintos; no son cifras en tiempo real.`;
    if (data.audit.metrics_update) {
      const refresh = data.audit.metrics_update;
      $('coverage').textContent += ` Métricas actualizadas: ${refresh.updated_videos} de ${episodes.length}; ${refresh.failed_ids.length} conservan la consulta anterior.`;
    }
    $('heatmap').setAttribute('aria-busy', 'false');
    render();
    const now = Date.now();
    latest = episodes.filter(e => e.kind === 'episodio' && e.published_at && Date.parse(e.published_at) <= now).slice(-9).reverse();
    renderLatest();
    if (boot.open) fillBoot(data);
    notesRequest.then(notes => {
      Object.entries(notes.by_video_id ?? {}).forEach(([id, entry]) => notesByVideo.set(id, entry));
      const current = episodes.find(e => e.video_id === selected);
      // Refresh the open episode only when it is not being read in the dialog.
      if (current && !dialog.open) select(current);
    });
  }).catch(() => {
    $('heatmap').setAttribute('aria-busy', 'false');
    $('load-error').hidden = false;
    $('updated').textContent = 'Archivo temporalmente no disponible.';
  });
})();
