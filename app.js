(() => {
  const catalogue = window.MENSWEAR_CATALOG;
  const { covers, galleries } = window.MENSWEAR_PUBLIC_PHOTOS;
  const store = new FavoriteStore();
  const element = (id) => document.getElementById(id);
  const formats = { Runway: '秀场', Lookbook: 'Lookbook', Campaign: '品牌广告', Presentation: '静态发布' };
  const cities = { Milan: '米兰', Paris: '巴黎', London: '伦敦', Dubai: '迪拜', 'Los Angeles': '洛杉矶' };
  const seriesKey = (series) => `series:${series.id}`;
  const photoKey = (path) => `photo:${path}`;
  const localPaths = new Set(catalogue.flatMap((series) => series.photos.map(([path]) => path)));
  const localPhotos = new Map();
  const [brand, year, season, format, onlyFavorites] = ['brand', 'year', 'season', 'format', 'only-favorites'].map(element);
  const filters = [brand, year, season, format, onlyFavorites];
  const syncDialog = element('sync-dialog');
  const viewer = element('photos-dialog');
  const viewerFavorite = element('viewer-favorite');
  const list = element('series');
  const favoriteButtons = new Map();
  let visible = [];
  let visibleSeries = 0;
  let active = 0;

  const seriesList = [...catalogue].sort((a, b) => b.season.slice(2).localeCompare(a.season.slice(2))
    || a.season.slice(0, 2).localeCompare(b.season.slice(0, 2))
    || a.brand.localeCompare(b.brand, 'zh-CN'));
  const groups = new Map(seriesList.map((series) => {
    const gallery = galleries[series.id];
    const cover = covers[series.id];
    const published = new Map(gallery?.photos.filter((photo) => photo.path).map((photo) => [photo.path, photo]));
    const source = gallery?.source ?? series.sources[0];
    const records = series.photos.map(([path, number, detail]) => ({
      id: photoKey(path), path, number, detail, url: published.get(path)?.url, source, series,
    }));
    for (const photo of gallery?.photos ?? []) {
      if (!photo.path) records.push({ ...photo, id: photoKey(`online/${series.id}/${photo.id}`), source, series });
    }
    if (!gallery && cover) {
      records.push({ id: photoKey(`online-cover/${series.id}`), url: cover.url, source: cover.source, series });
    }
    return [series.id, records];
  }));
  const known = new Set([...Array.from(groups.values()).flatMap((photos) => photos.map((photo) => photo.id)), ...catalogue.map(seriesKey)]);
  const brands = [...new Set(catalogue.map((series) => series.brand))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const years = [...new Set(catalogue.map((item) => item.season.slice(2)))].sort().reverse();
  for (const name of brands) brand.add(new Option(name, name));
  for (const value of years) year.add(new Option(`${value} 年`, value));
  for (const [value, label] of Object.entries(formats)) {
    if (catalogue.some((series) => series.format === value)) format.add(new Option(label, value));
  }
  element('intro-stats').textContent = `${years.at(-1)}–${years[0]}`;
  element('intro-brands').textContent = `Ralph Lauren · Zegna · STAFFONLY 等 ${brands.length} 个品牌`;

  function tag(name, text, className) {
    const node = document.createElement(name);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(url, title) {
    const anchor = tag('a', title);
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    return anchor;
  }

  function button(title, action, className) {
    const node = tag('button', title, className);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function dateLabel(series) {
    return `${series.season.slice(2)} ${series.season.startsWith('FW') ? '秋冬' : '春夏'}`;
  }

  function photoLabel(photo) {
    if (!photo.number) return '发布图';
    const prefix = !photo.path || photo.detail || photo.series.format === 'Campaign' ? '照片' : 'Look';
    return `${prefix} ${String(photo.number).padStart(2, '0')}`;
  }

  function description(photo) {
    return [photo.series.brand, dateLabel(photo.series), photo.series.title, photoLabel(photo), photo.detail && '局部／细节'].filter(Boolean).join(' · ');
  }

  function imageFor(photo) {
    return localPhotos.get(photo.path) ?? photo.url;
  }

  function image(photo, loading = 'lazy') {
    const node = tag('img');
    node.alt = description(photo);
    node.loading = loading;
    node.decoding = 'async';
    node.referrerPolicy = 'no-referrer';
    node.src = imageFor(photo);
    return node;
  }

  for (const [name, period, number] of [['Ralph Lauren', 'FW2026', 12], ['Zegna', 'FW2026', 5]]) {
    const series = seriesList.find((item) => item.brand === name && item.season === period && item.format === 'Runway');
    const photos = groups.get(series?.id)?.filter(imageFor) ?? [];
    const photo = photos.find((item) => item.number === number) ?? photos[0];
    if (photo) element('hero-photos').append(image(photo, 'eager'));
  }

  function updateCount() {
    element('result').textContent = `${visibleSeries} 个系列 · ${visible.length} 张照片 · ${store.export().favorites.length} 项收藏`;
  }

  function refreshFavorite(node, id, showLabel = false) {
    const saved = store.has(id);
    node.setAttribute('aria-pressed', String(saved));
    node.textContent = (saved ? '♥' : '♡') + (showLabel ? ' 收藏' : '');
  }

  function toggleFavorite(id) {
    store.set(id, !store.has(id));
    store.persist();
    const node = favoriteButtons.get(id);
    if (node) refreshFavorite(node, id);
    if (viewer.open) refreshFavorite(viewerFavorite, id, true);
    if (onlyFavorites.checked && !viewer.open) {
      render();
      onlyFavorites.focus();
    } else {
      updateCount();
    }
    element('storage-status').hidden = !store.readOnly;
  }

  function favoriteButton(id, label) {
    const node = button('', () => toggleFavorite(id), 'favorite');
    node.setAttribute('aria-label', `收藏 ${label}`);
    favoriteButtons.set(id, node);
    refreshFavorite(node, id);
    return node;
  }

  function viewAt(index) {
    const photo = visible[index];
    if (!photo) return;
    active = index;
    const title = description(photo);
    const expanded = element('large-photo');
    element('photo-title').textContent = title;
    expanded.alt = title;
    expanded.referrerPolicy = 'no-referrer';
    expanded.src = imageFor(photo);
    element('photo-original').href = expanded.src;
    const source = element('photo-source');
    source.hidden = !photo.source;
    if (photo.source) source.href = photo.source;
    refreshFavorite(viewerFavorite, photo.id, true);
    element('prev').disabled = index === 0;
    element('next').disabled = index === visible.length - 1;
  }

  function photoCard(photo, index) {
    const frame = tag('article', '', 'photo-card');
    const label = tag('span', photoLabel(photo), 'look-caption');
    if (photo.detail) label.append(tag('span', '局部／细节', 'detail-label'));
    const look = button('', () => {
      viewAt(index);
      viewer.showModal();
    }, 'look');
    look.setAttribute('aria-label', `放大 ${description(photo)}`);
    look.append(image(photo), label);
    frame.append(look, favoriteButton(photo.id, description(photo)));
    return frame;
  }

  function collection(series, photos) {
    const box = tag('section', '', photos.length ? 'collection' : 'collection collection--links');
    const heading = tag('header', '', 'collection-head');
    const title = tag('div');
    title.append(tag('h3', series.brand));
    const meta = [dateLabel(series), formats[series.format], cities[series.city] ?? series.city, series.title];
    title.append(tag('p', meta.filter(Boolean).join(' · '), 'muted'));
    const sources = tag('div', '', 'collection-actions');
    for (const [index, source] of series.sources.entries()) {
      sources.append(link(source, index ? `来源 ${index + 1}` : '查看来源'));
    }
    const seriesFavorite = favoriteButton(seriesKey(series), `${series.brand} ${dateLabel(series)} ${series.title ?? ''}`);
    seriesFavorite.classList.add('series-favorite');
    sources.append(seriesFavorite);
    heading.append(title, sources);
    box.append(heading);

    if (photos.length) {
      const grid = tag('div', '', series.format === 'Campaign' ? 'grid grid--campaign' : 'grid');
      for (const photo of photos) {
        grid.append(photoCard(photo, visible.length));
        visible.push(photo);
      }
      box.append(grid);
    }
    return box;
  }

  function render() {
    favoriteButtons.clear();
    visible = [];
    visibleSeries = 0;
    const content = document.createDocumentFragment();
    for (const series of seriesList) {
      if (brand.value && brand.value !== series.brand) continue;
      if (year.value && !series.season.endsWith(year.value)) continue;
      if (season.value && !series.season.startsWith(season.value)) continue;
      if (format.value && format.value !== series.format) continue;
      const savedOnly = onlyFavorites.checked && !store.has(seriesKey(series));
      const photos = groups.get(series.id).filter((photo) => (!savedOnly || store.has(photo.id)) && imageFor(photo));
      if (savedOnly && !photos.length && !groups.get(series.id).some((photo) => store.has(photo.id))) continue;
      content.append(collection(series, photos));
      visibleSeries += 1;
    }
    if (!visibleSeries) content.append(tag('p', '当前筛选下没有系列。', 'empty muted'));
    list.replaceChildren(content);
    element('clear').hidden = !filters.some((filter) => filter.type === 'checkbox' ? filter.checked : filter.value);
    updateCount();
  }

  element('archive').addEventListener('change', (event) => {
    for (const url of localPhotos.values()) URL.revokeObjectURL(url);
    localPhotos.clear();
    for (const file of event.target.files) {
      const relative = file.webkitRelativePath.split('/').slice(1).join('/');
      if (localPaths.has(relative)) localPhotos.set(relative, URL.createObjectURL(file));
    }
    element('archive-status').textContent = localPhotos.size ? `已加载 ${localPhotos.size} 张本地照片` : '请选择 runway_reference 目录。';
    render();
  });

  for (const filter of filters) filter.addEventListener('change', render);
  element('clear').addEventListener('click', () => {
    for (const filter of filters) {
      if (filter.type === 'checkbox') filter.checked = false;
      else filter.value = '';
    }
    render();
    brand.focus();
  });
  for (const item of document.querySelectorAll('[data-close]')) {
    item.addEventListener('click', () => element(item.dataset.close).close());
  }
  viewer.addEventListener('close', () => {
    element('large-photo').removeAttribute('src');
    if (onlyFavorites.checked) {
      render();
      onlyFavorites.focus();
    }
  });
  viewer.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    viewAt(active + (event.key === 'ArrowRight' ? 1 : -1));
  });
  viewerFavorite.addEventListener('click', () => toggleFavorite(visible[active].id));
  element('prev').addEventListener('click', () => viewAt(active - 1));
  element('next').addEventListener('click', () => viewAt(active + 1));

  const syncStatus = element('sync-status');
  const gistLink = element('gist-link');
  const gistInput = element('gist-id');
  const token = element('gist-token');
  const sync = element('sync');

  function setGistLink(id) {
    gistInput.value = id;
    gistLink.hidden = !id;
    if (id) gistLink.href = `https://gist.github.com/${id}`;
  }
  setGistLink(store.id);
  element('open-sync').addEventListener('click', () => syncDialog.showModal());
  syncDialog.addEventListener('close', () => { token.value = ''; });
  sync.addEventListener('click', async () => {
    const secret = token.value;
    token.value = '';
    sync.disabled = true;
    syncStatus.textContent = '正在同步收藏…';
    try {
      setGistLink(await store.sync(gistInput.value, secret));
      syncStatus.textContent = `已同步 ${store.export().favorites.length} 项收藏。`;
      render();
    } catch (error) {
      syncStatus.textContent = error instanceof Error ? error.message : '同步失败。';
    } finally {
      sync.disabled = false;
    }
  });

  element('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(store.export(), null, 2)], { type: 'application/json' }));
    const item = tag('a');
    item.href = url;
    item.download = 'menswear-favorites.json';
    item.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  element('import').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const count = store.import(JSON.parse(await file.text()), known);
      syncStatus.textContent = `已导入 ${count} 项收藏。`;
      render();
    } catch (error) {
      syncStatus.textContent = error.message;
    } finally {
      event.target.value = '';
    }
  });
  render();
})();
