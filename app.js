(() => {
  const catalogue = window.MENSWEAR_CATALOG;
  const store = new FavoriteStore();
  const element = (id) => document.getElementById(id);
  const formats = { Runway: '秀场', Lookbook: 'Lookbook', Campaign: '品牌广告', Presentation: '静态发布' };
  const seriesKey = (series) => `series:${series.id}`;
  const photoKey = (photo) => `photo:${photo[0]}`;
  const known = new Set(catalogue.flatMap((series) => [seriesKey(series), ...series.photos.map(photoKey)]));
  const localPhotos = new Map();
  const activeUrls = [];
  const filters = ['search', 'region', 'year', 'season', 'format', 'only-favorites'].map(element);
  const [search, region, year, season, format, onlyFavorites] = filters;
  const syncDialog = element('sync-dialog');
  const photosDialog = element('photos-dialog');
  const list = element('series');
  let visibleSeries = 0;

  const years = [...new Set(catalogue.map((item) => item.season.slice(2)))].sort().reverse();
  for (const value of years) year.add(new Option(`${value} 年`, value));
  for (const [value, label] of Object.entries(formats)) {
    if (catalogue.some((series) => series.format === value)) format.add(new Option(label, value));
  }
  element('intro-stats').textContent = `${years.at(-1)}–${years[0]} · ${catalogue.length} 个系列`;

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

  function button(title, action, style) {
    const item = tag('button', title, style);
    item.type = 'button';
    item.addEventListener('click', action);
    return item;
  }

  function updateCount() {
    element('result').textContent = `${visibleSeries} 个系列 · ${store.export().favorites.length} 项收藏`;
  }

  function favoriteButton(id, label) {
    const refresh = (item) => {
      const saved = store.has(id);
      item.setAttribute('aria-pressed', String(saved));
      item.textContent = saved ? '♥' : '♡';
    };
    const item = button('', () => {
      store.set(id, !store.has(id));
      store.persist();
      refresh(item);
      if (onlyFavorites.checked && !photosDialog.open) {
        render();
        onlyFavorites.focus();
      } else {
        updateCount();
      }
      element('storage-status').hidden = !store.readOnly;
    }, 'favorite');
    item.setAttribute('aria-label', `收藏 ${label}`);
    refresh(item);
    return item;
  }

  function showPhotos(series) {
    const images = document.createDocumentFragment();
    const saved = onlyFavorites.checked && !store.has(seriesKey(series));
    element('photo-title').textContent = [series.brand, series.title, series.season].filter(Boolean).join(' · ');
    for (const photo of series.photos) {
      const file = localPhotos.get(photo[0]);
      const id = photoKey(photo);
      if (!file || (saved && !store.has(id))) continue;
      const url = URL.createObjectURL(file);
      activeUrls.push(url);
      const label = `${photo[2] ? '细节' : '照片'} ${String(photo[1]).padStart(2, '0')}`;
      const frame = tag('article', '', 'photo-card');
      const image = tag('img');
      image.src = url;
      image.alt = `${series.brand} ${label}`;
      image.loading = 'lazy';
      const original = link(url, '查看原图');
      original.replaceChildren(image);
      original.setAttribute('aria-label', `查看原图 ${label}`);
      const caption = tag('div', '', 'photo-caption');
      caption.append(tag('span', label), favoriteButton(id, label));
      frame.append(original, caption);
      images.append(frame);
    }
    element('photos').replaceChildren(images);
    photosDialog.showModal();
  }

  function card(series) {
    const box = tag('article', '', 'series-card');
    const seasonLabel = series.season.startsWith('FW') ? '秋冬' : '春夏';
    const metadata = [series.season.slice(2) + ' ' + seasonLabel, formats[series.format], series.city];
    const footer = tag('div', '', 'series-footer');
    const actions = tag('div', '', 'series-actions');
    for (const [index, source] of series.sources.entries()) {
      actions.append(link(source, index ? `来源 ${index + 1}` : '查看来源'));
    }
    if (series.photos.some((photo) => localPhotos.has(photo[0]))) {
      actions.append(button('看本地照片', () => showPhotos(series)));
    }
    footer.append(actions, favoriteButton(seriesKey(series), [series.brand, series.title, series.season].filter(Boolean).join(' ')));
    box.append(tag('p', metadata.filter(Boolean).join(' · '), 'muted'), tag('h3', series.brand));
    if (series.title) box.append(tag('p', series.title, 'series-title'));
    box.append(footer);
    return box;
  }

  function render() {
    const words = search.value.toLowerCase().trim().split(/\s+/u).filter(Boolean);
    const pending = document.createDocumentFragment();
    let count = 0;
    for (const series of catalogue) {
      if (region.value && region.value !== series.region) continue;
      if (year.value && !series.season.endsWith(year.value)) continue;
      if (season.value && !series.season.startsWith(season.value)) continue;
      if (format.value && format.value !== series.format) continue;
      if (onlyFavorites.checked && !store.has(seriesKey(series)) && !series.photos.some((photo) => store.has(photoKey(photo)))) continue;
      const fields = [series.brand, series.title, series.city].join(' ').toLowerCase();
      if (!words.every((word) => fields.includes(word))) continue;
      pending.append(card(series));
      count += 1;
    }
    if (!count) pending.append(tag('p', '当前筛选下没有系列。', 'muted'));
    list.replaceChildren(pending);
    visibleSeries = count;
    updateCount();
  }

  element('archive').addEventListener('change', (event) => {
    localPhotos.clear();
    for (const file of event.target.files) {
      const relative = file.webkitRelativePath.split('/').slice(1).join('/');
      if (known.has(`photo:${relative}`)) localPhotos.set(relative, file);
    }
    element('archive-status').textContent = localPhotos.size ? `已加载 ${localPhotos.size} 张本地照片` : '请选择 runway_reference 目录。';
    render();
  });

  element('see-china').addEventListener('click', () => {
    region.value = 'china';
    render();
    element('catalogue').scrollIntoView();
  });
  search.addEventListener('input', render);
  for (const filter of filters.slice(1)) filter.addEventListener('change', render);
  for (const item of document.querySelectorAll('[data-close]')) {
    item.addEventListener('click', () => element(item.dataset.close).close());
  }
  photosDialog.addEventListener('close', () => {
    for (const url of activeUrls.splice(0)) URL.revokeObjectURL(url);
    element('photos').replaceChildren();
    render();
  });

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
