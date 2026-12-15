(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  function track(eventName, parameters = {}) {
    window.dispatchEvent(new CustomEvent('atlas:interaction', { detail: { event: eventName, parameters } }));
    if (typeof window.gtag !== 'function' || !window.atlasAnalyticsId) return;
    try {
      window.gtag('event', eventName, { ...parameters, send_to: window.atlasAnalyticsId });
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
  let episodes = [], filtered = [], selected = null, groups = [], selectedTopic = 'all';
  const archivalGaps = [...document.querySelectorAll('[data-archive-gap]')];
  const officialByVideo = new Map();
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
  compactView.addEventListener('change', () => {
    if (!compactView.matches && dialog.open) dialog.close();
    document.querySelectorAll('.cell').forEach(button => {
      if (compactView.matches) button.setAttribute('aria-haspopup', 'dialog');
      else button.removeAttribute('aria-haspopup');
    });
  });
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
  function select(episode, openDetail = false) {
    if (openDetail) track('atlas_select_episode', { video_id: episode.video_id, episode_number: episode.episode_number, ...selectionMetrics() });
    selected = episode.video_id;
    document.querySelectorAll('.cell').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === selected)));
    const panel = $('detail');
    panel.replaceChildren(node('span', `${label(episode)} / ${kindNames[episode.kind]}`, 'eyebrow'), node('h3', episode.title));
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
    const link = node('a', 'Escuchar en YouTube ↗', 'watch');
    link.href = episode.youtube_url;
    link.dataset.videoId = episode.video_id;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    panel.append(list, link, node('p', `Cifras consultadas: ${instant.format(new Date(episode.queried_at))} (Ciudad de México).`, 'audit'));
    const official = officialByVideo.get(episode.video_id);
    if (official) {
      const section = node('section', null, 'official-notes');
      const officialLink = node('a', 'Shownotes y fuentes en la web oficial ↗', 'official-page');
      officialLink.href = official.page_url;
      officialLink.target = '_blank'; officialLink.rel = 'noopener noreferrer';
      section.append(officialLink);
      const bibliography = node('details');
      bibliography.append(node('summary', `Fuentes y material de LL (${official.sources.length} referencias · ${official.shownotes.length} shownotes)`));
      const sources = node('ul');
      official.sources.forEach(source => {
        const item = node('li');
        if (source.url) {
          const link = node('a', source.title + ' ↗');
          link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
          item.append(link);
        } else item.textContent = source.title;
        sources.append(item);
      });
      bibliography.append(sources);
      const notes = node('ul');
      official.shownotes.forEach(note => {
        const item = node('li'), link = node('a', (note.label || 'Material oficial') + ' ↗');
        link.href = note.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        item.append(link); notes.append(item);
      });
      bibliography.append(notes, node('p', `Publicados por Leyendas Legendarias. Consulta: ${instant.format(new Date(official.queried_at))}.`, 'audit'));
      section.append(bibliography); panel.append(section);
    }
    const tags = node('div', null, 'episode-topics');
    (episode.topics ?? []).forEach(id => tags.append(node('span', topicsById.get(id)?.label ?? id, 'topic-label')));
    if (tags.childNodes.length) panel.append(tags);
    else panel.append(node('p', 'Tema pendiente de clasificación.'));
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
      panel.append(evidence);
    }
    if (episode.topic_review_status === 'uncertain') panel.append(node('p', 'Clasificación temática pendiente de revisión.', 'review-pending'));
    if (episode.metadata_status !== 'extracted') panel.append(node('p', 'Metadatos individuales pendientes; las vistas del inventario están redondeadas.', 'audit'));
    if (episode.kind === 'por_revisar') panel.append(node('p', 'Este título requiere revisión para asignar una categoría.'));
    if (episode.kind === 'especial') panel.append(node('p', 'Este especial conserva sus cifras y se muestra en tono neutro; no participa en la escala de color.'));
    if (document.body.classList.contains('embedded')) {
      if (openDetail || panel.classList.contains('embedded-detail')) {
        panel.classList.add('embedded-detail');
        const row = [...document.querySelectorAll('.cell')].find(button => button.dataset.id === selected)?.closest('.year-row');
        if (row) row.insertBefore(panel, row.querySelector('.year-cells'));
        if (openDetail) panel.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (dialog.open || (openDetail && compactView.matches)) {
      $('dialog-detail').replaceChildren(...Array.from(panel.childNodes, child => child.cloneNode(true)));
      if (!dialog.open) {
        hideTooltip();
        document.body.classList.add('episode-open');
        dialog.showModal();
      }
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
        button.tabIndex = -1;
        button.style.setProperty('--cell-color', `rgb(${rgb.join(',')})`);
        const title = `${episode.title}. ${metricNames[metric]}: ${value(metricValue, true)}. ${episode.published_at ? date.format(new Date(episode.published_at)) : 'Fecha no disponible'}.`;
        button.setAttribute('aria-label', title);
        button.setAttribute('aria-pressed', String(selected === episode.video_id));
        if (compactView.matches) button.setAttribute('aria-haspopup', 'dialog');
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
    if (!link || !link.matches('.watch, #episode-table a, .official-links a')) return;
    const url = new URL(link.href);
    if (url.hostname !== 'www.youtube.com') return;
    track('atlas_youtube_click', {
      video_id: link.dataset.videoId ?? 'official_channel',
      link_location: link.closest('#episode-table') ? 'table' : link.closest('#episode-dialog') ? 'dialog' : link.closest('.official-links') ? 'official_links' : 'detail',
      link_url: link.href
    });
  }
  document.addEventListener('click', trackYouTubeClick);
  document.addEventListener('auxclick', trackYouTubeClick);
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
      button.addEventListener('click', () => {
        selectedTopic = topic.id;
        $('topic-menu').querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        render();
        track('atlas_filter_change', { filter_name: 'topic', filter_value: selectedTopic, ...selectionMetrics() });
      });
      $('topic-menu').append(button);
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
  }).catch(() => {
    $('heatmap').setAttribute('aria-busy', 'false');
    $('load-error').hidden = false;
    $('updated').textContent = 'Archivo temporalmente no disponible.';
  });
})();
