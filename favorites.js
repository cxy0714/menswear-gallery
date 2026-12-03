(() => {
  const storageKey = 'menswear-gallery:favorites:v1';
  const filePrefix = 'menswear-gallery-';
  const markerName = 'menswear-gallery-info.json';
  const marker = { content: JSON.stringify({ version: 1, purpose: 'menswear-gallery' }) };
  const description = 'Menswear Gallery 收藏';
  const validItem = (id) => typeof id === 'string' && /^(series|photo):.{1,420}$/u.test(id);
  const validGist = (id) => typeof id === 'string' && /^[a-f0-9]{5,64}$/i.test(id);
  const isRecordFile = (name) => /^menswear-gallery-[a-f0-9]{24}\.json$/i.test(name);
  const deviceId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');

  function recordMap(records) {
    return new Map(Object.entries(records ?? {}).filter(([id, record]) => validItem(id)
      && record && typeof record.saved === 'boolean' && Number.isSafeInteger(record.time) && record.time > 0
      && typeof record.device === 'string' && /^[a-f0-9]{24}$/i.test(record.device)));
  }

  function readSaved() {
    try { return JSON.parse(localStorage.getItem(storageKey) || '{}'); }
    catch { return {}; }
  }

  function merged(...sources) {
    const result = new Map();
    for (const source of sources) {
      for (const [id, entry] of source) {
        const old = result.get(id);
        if (!old || entry.time > old.time || (entry.time === old.time && entry.device > old.device)) {
          result.set(id, entry);
        }
      }
    }
    return result;
  }

  async function request(path, token, method = 'GET', body) {
    const response = await fetch(`https://api.github.com/gists${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const error = new Error(`GitHub 同步失败（${response.status}）。请检查令牌及其 gist 权限。`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async function findGalleryId(token, previousId) {
    let legacyId;
    for (let page = 1; ; page += 1) {
      const gists = await request(`?per_page=100&page=${page}`, token);
      const eligible = gists.filter((gist) => gist.public === false && validGist(gist.id));
      const marked = eligible.find((gist) => gist.files?.[markerName]);
      if (marked) return marked.id;
      const legacy = eligible.find((gist) => (gist.id === previousId || gist.description === description)
        && Object.keys(gist.files ?? {}).some(isRecordFile));
      legacyId ??= legacy?.id;
      if (gists.length < 100) return legacyId;
    }
  }

  function readRecords(file) {
    if (file.truncated || typeof file.content !== 'string') throw new Error('Gist 收藏文件未完整返回，请稍后重试。');
    const data = JSON.parse(file.content);
    if (data.version !== 1) throw new Error('Gist 收藏文件版本不受支持。');
    return recordMap(data.records);
  }

  function cloudRecords(gist) {
    if (gist.public !== false) throw new Error('收藏需要保存在未公开列出的 Gist 中。');
    const sources = [];
    for (const [name, file] of Object.entries(gist.files ?? {})) {
      if (!isRecordFile(name)) continue;
      sources.push(readRecords(file));
    }
    return merged(...sources);
  }

  class FavoriteStore {
    constructor() {
      this.readOnly = false;
      const data = readSaved();
      this.device = /^[a-f0-9]{24}$/i.test(data?.device) ? data.device : deviceId();
      this.id = validGist(data?.id) ? data.id : '';
      this.local = recordMap(data?.local);
      this.cloud = recordMap(data?.cloud);
      this.items = merged(this.cloud, this.local);
      this.connection = null;
    }

    persist() {
      try {
        const saved = readSaved();
        this.local = merged(recordMap(saved?.local), this.local);
        if (saved?.id === this.id) this.cloud = merged(recordMap(saved?.cloud), this.cloud);
        this.items = merged(this.cloud, this.local);
        localStorage.setItem(storageKey, JSON.stringify({
          device: this.device, id: this.id, local: Object.fromEntries(this.local), cloud: Object.fromEntries(this.cloud),
        }));
        this.readOnly = false;
      } catch {
        this.readOnly = true;
      }
    }

    has(id) { return this.items.get(id)?.saved === true; }

    set(id, saved) {
      if (!validItem(id)) return;
      const time = Math.max(Date.now(), (this.items.get(id)?.time ?? 0) + 1);
      const entry = { saved, time, device: this.device };
      this.local.set(id, entry);
      this.items.set(id, entry);
    }

    get count() {
      let count = 0;
      for (const entry of this.items.values()) if (entry.saved) count += 1;
      return count;
    }

    disconnect() { this.connection = null; }

    sync(token) {
      const update = () => this.syncGist(token);
      return navigator.locks ? navigator.locks.request(storageKey, update) : update();
    }

    async syncGist(token) {
      if (!token) throw new Error('请输入有 gist 权限的 GitHub 令牌。');
      const id = this.connection?.token === token ? this.connection.id : await findGalleryId(token, this.id);
      const filename = `${filePrefix}${this.device}.json`;
      const path = id ? `/${id}` : '';
      let gist = id ? await request(path, token) : null;
      let cloud = gist ? cloudRecords(gist) : new Map();
      const deviceFile = gist?.files?.[filename];
      if (deviceFile) this.local = merged(readRecords(deviceFile), this.local);
      const files = {};
      if (!gist?.files?.[markerName]) files[markerName] = marker;
      if (this.local.size) {
        const content = JSON.stringify({ version: 1, records: Object.fromEntries(this.local) });
        if (deviceFile?.content !== content) files[filename] = { content };
      }
      if (Object.keys(files).length) {
        gist = id ? await request(path, token, 'PATCH', { files })
          : await request('', token, 'POST', { description, public: false, files });
        cloud = cloudRecords(gist);
      }
      if (!validGist(gist?.id)) throw new Error('GitHub 返回了无法识别的收藏 Gist。');
      this.cloud = cloud;
      this.id = gist.id;
      this.connection = { id: gist.id, token };
      this.items = merged(this.cloud, this.local);
      this.persist();
    }
  }

  window.FavoriteStore = FavoriteStore;
})();
