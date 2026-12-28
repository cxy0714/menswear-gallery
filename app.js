(() => {
  const catalogue = window.MENSWEAR_CATALOG;
  const { covers, galleries } = window.MENSWEAR_PUBLIC_PHOTOS;
  const view = new URLSearchParams(location.search).get('view');
  const isSnapshot = view === 'favorites';
  const isPersonal = view === 'my-favorites';
  const isFavoritesView = isPersonal || isSnapshot;
  const snapshot = window.MENSWEAR_PUBLIC_FAVORITES;
  const snapshotFavorites = new Set(snapshot?.favorites ?? []);
  const store = new FavoriteStore();
  const element = (id) => document.getElementById(id);
  const formats = { Runway: '秀场', Lookbook: 'Lookbook', Campaign: '品牌广告', Presentation: '静态发布' };
  const cities = { Milan: '米兰', Paris: '巴黎', London: '伦敦', Dubai: '迪拜', 'Los Angeles': '洛杉矶' };
  const seriesKey = (series) => `series:${series.id}`;
  const photoKey = (path) => `photo:${path}`;
  const [brand, year, season, format, onlyFavorites] = ['brand', 'year', 'season', 'format', 'only-favorites'].map(element);
  const filters = [brand, year, season, format, onlyFavorites];
  const syncDialog = element('sync-dialog');
  const viewer = element('photos-dialog');
  const viewerFavorite = element('viewer-favorite');
  const list = element('series');
  const favoriteButtons = new Map();
  let visible = [];
  let visibleSeries = 0;
  let unavailablePhotos = 0;
  let active = 0;
  let favoriteRevision = 0;
  let renderAfterViewing = false;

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
  const brands = [...new Set(catalogue.map((series) => series.brand))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const years = [...new Set(catalogue.map((item) => item.season.slice(2)))].sort().reverse();
  for (const name of brands) brand.add(new Option(name, name));
  for (const value of years) year.add(new Option(`${value} 年`, value));
  for (const [value, label] of Object.entries(formats)) {
    if (catalogue.some((series) => series.format === value)) format.add(new Option(label, value));
  }
  element('intro-stats').textContent = `${years.at(-1)}–${years[0]}`;
  element('intro-brands').textContent = `Ralph Lauren · Zegna · STAFFONLY 等 ${brands.length} 个品牌`;
  if (isFavoritesView) {
    const title = isPersonal ? '我的收藏' : '收藏快照';
    const currentLink = element(isPersonal ? 'my-favorites-link' : 'snapshot-link');
    document.body.classList.add('favorites-view');
    document.title = `${title} · 四季男装搭配图集`;
    element('catalogue-title').textContent = title;
    element('intro').hidden = true;
    element('private-favorites-filter').hidden = true;
    currentLink.href = location.pathname;
    currentLink.textContent = '全部图集';
    element('gallery-home').href = `${location.pathname}#catalogue`;
  }
  if (isPersonal) {
    element('local-favorites-note').hidden = false;
    element('open-sync').hidden = false;
  }
  if (isSnapshot) {
    document.body.classList.add('snapshot-view');
    viewerFavorite.hidden = true;
    const summary = element('snapshot-summary');
    summary.hidden = false;
    summary.textContent = snapshot
      ? `截至 ${snapshot.asOf} · ${snapshotFavorites.size} 项收藏 · 每月更新`
      : '收藏快照暂不可用。';
  }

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

  function image(photo, loading = 'lazy') {
    const node = tag('img');
    node.alt = description(photo);
    node.loading = loading;
    node.decoding = 'async';
    node.referrerPolicy = 'no-referrer';
    node.src = photo.url;
    return node;
  }

  if (!isFavoritesView) {
    for (const [name, period, number] of [['Ralph Lauren', 'FW2026', 12], ['Zegna', 'FW2026', 5]]) {
      const series = seriesList.find((item) => item.brand === name && item.season === period && item.format === 'Runway');
      const photos = groups.get(series?.id)?.filter((photo) => photo.url) ?? [];
      const photo = photos.find((item) => item.number === number) ?? photos[0];
      if (photo) element('hero-photos').append(image(photo, 'eager'));
    }
  }

  function updateCount() {
    const viewCount = `${visibleSeries} 个系列 · ${visible.length} 张${isSnapshot ? '可看' : ''}照片`;
    const detail = isSnapshot
      ? (unavailablePhotos ? ` · ${unavailablePhotos} 项可查看系列来源` : '')
      : ` · ${store.count} 项收藏`;
    element('result').textContent = viewCount + detail;
  }

  function refreshFavorite(node, id, showLabel = false) {
    const saved = store.has(id);
    node.setAttribute('aria-pressed', String(saved));
    node.textContent = (saved ? '♥' : '♡') + (showLabel ? ' 收藏' : '');
  }

  function toggleFavorite(id) {
    store.set(id, !store.has(id));
    store.persist();
    favoriteRevision += 1;
    const node = favoriteButtons.get(id);
    if (node) refreshFavorite(node, id);
    if (viewer.open) refreshFavorite(viewerFavorite, id, true);
    if ((isPersonal || onlyFavorites.checked) && !viewer.open) {
      render();
      (isPersonal ? brand : onlyFavorites).focus({ preventScroll: true });
    } else {
      updateCount();
    }
    element('storage-status').hidden = !store.readOnly;
    scheduleSync();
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
    expanded.src = photo.url;
    element('photo-original').href = expanded.src;
    const source = element('photo-source');
    source.hidden = !photo.source;
    if (photo.source) source.href = photo.source;
    if (!isSnapshot) refreshFavorite(viewerFavorite, photo.id, true);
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
    frame.append(look);
    if (!isSnapshot) frame.append(favoriteButton(photo.id, description(photo)));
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
    if (!isSnapshot) {
      const seriesFavorite = favoriteButton(seriesKey(series), `${series.brand} ${dateLabel(series)} ${series.title ?? ''}`);
      seriesFavorite.classList.add('series-favorite');
      sources.append(seriesFavorite);
    }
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
    unavailablePhotos = 0;
    const content = document.createDocumentFragment();
    const hasFavorite = (id) => isSnapshot ? snapshotFavorites.has(id) : store.has(id);
    for (const series of seriesList) {
      if (brand.value && brand.value !== series.brand) continue;
      if (year.value && !series.season.endsWith(year.value)) continue;
      if (season.value && !series.season.startsWith(season.value)) continue;
      if (format.value && format.value !== series.format) continue;
      const savedOnly = (isFavoritesView || onlyFavorites.checked) && !hasFavorite(seriesKey(series));
      const matches = groups.get(series.id).filter((photo) => !savedOnly || hasFavorite(photo.id));
      if (savedOnly && !matches.length) continue;
      const photos = matches.filter((photo) => photo.url);
      if (isSnapshot) unavailablePhotos += matches.filter((photo) => !photo.url && hasFavorite(photo.id)).length;
      content.append(collection(series, photos));
      visibleSeries += 1;
    }
    if (!visibleSeries) {
      const message = isPersonal && !store.count
        ? '还没有收藏。回到全部图集，点照片或系列旁的爱心即可收藏。'
        : '当前筛选下没有系列。';
      content.append(tag('p', message, 'empty muted'));
    }
    list.replaceChildren(content);
    element('clear').hidden = !filters.some((filter) => filter.type === 'checkbox' ? filter.checked : filter.value);
    updateCount();
  }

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
    if (isPersonal || onlyFavorites.checked || renderAfterViewing) {
      renderAfterViewing = false;
      render();
      if (isPersonal || onlyFavorites.checked) (isPersonal ? brand : onlyFavorites).focus({ preventScroll: true });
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
  const tokenInput = element('gist-token');
  const sync = element('sync');
  const signOut = element('sync-signout');
  const tokenKey = 'menswear-gallery:favorites:token';
  let savedToken = '';
  let syncTimer;
  let syncing = false;
  try { savedToken = localStorage.getItem(tokenKey) || ''; }
  catch { /* The archive still works without browser storage. */ }

  function showConnection() {
    const connected = Boolean(savedToken);
    element('token-field').hidden = connected;
    element('token-help').hidden = connected;
    element('sync-intro').textContent = connected ? '已连接 GitHub。收藏会自动同步。' : '用 GitHub 令牌登录，图集会自动找到你的收藏。';
    signOut.hidden = !connected;
    sync.textContent = connected ? '同步收藏' : '登录并同步';
  }

  function saveToken(value) {
    savedToken = value;
    try {
      if (value) localStorage.setItem(tokenKey, value);
      else localStorage.removeItem(tokenKey);
      return true;
    } catch {
      return false;
    }
  }

  function scheduleSync() {
    if (isSnapshot || !savedToken) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncFavorites, 850);
  }

  async function syncFavorites(newToken = '') {
    if (syncing) return;
    const token = newToken || savedToken;
    if (!token) {
      syncStatus.textContent = '请输入有 gist 权限的 GitHub 令牌。';
      tokenInput.focus();
      return;
    }
    clearTimeout(syncTimer);
    const revision = favoriteRevision;
    syncing = true;
    sync.disabled = true;
    signOut.disabled = true;
    syncStatus.textContent = '正在同步收藏…';
    try {
      await store.sync(token);
      const remembered = !newToken || saveToken(newToken);
      syncStatus.textContent = `已同步 ${store.count} 项收藏。${remembered ? '' : '当前浏览器无法记住登录。'}`;
      if (viewer.open) {
        renderAfterViewing = true;
        updateCount();
      } else {
        render();
      }
    } catch (error) {
      if (!newToken && error.status === 401) {
        saveToken('');
        store.disconnect();
        syncStatus.textContent = '令牌已失效，请重新登录。';
      } else {
        syncStatus.textContent = error instanceof Error ? error.message : '同步失败。';
      }
    } finally {
      syncing = false;
      sync.disabled = false;
      signOut.disabled = false;
      showConnection();
      if (favoriteRevision !== revision) scheduleSync();
    }
  }

  element('open-sync').addEventListener('click', () => syncDialog.showModal());
  syncDialog.addEventListener('close', () => { tokenInput.value = ''; });
  element('sync-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const token = tokenInput.value.trim();
    tokenInput.value = '';
    void syncFavorites(token);
  });
  signOut.addEventListener('click', () => {
    const cleared = saveToken('');
    clearTimeout(syncTimer);
    store.disconnect();
    syncStatus.textContent = cleared ? '已退出收藏同步。' : '浏览器无法清除令牌，请清除本网站的存储。';
    showConnection();
    tokenInput.focus();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== tokenKey || (event.newValue ?? '') === savedToken) return;
    clearTimeout(syncTimer);
    savedToken = event.newValue ?? '';
    store.disconnect();
    showConnection();
    if (savedToken) scheduleSync();
    else syncStatus.textContent = '已退出收藏同步。';
  });
  showConnection();
  render();
  if (!isSnapshot && savedToken) void syncFavorites();
})();
