(() => {
  const storageKey = 'menswear-gallery:favorites:v1';
  const filePrefix = 'menswear-gallery-';
  const validItem = (id) => typeof id === 'string' && /^(series|photo):.{1,420}$/u.test(id);
  const validGist = (id) => /^[a-f0-9]{5,64}$/i.test(id);
  const deviceId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');

  function gistId(input) {
    const trimmed = input.trim();
    if (!trimmed || validGist(trimmed)) return trimmed;
    let url;
    try { url = new URL(trimmed); }
    catch { throw new Error('请输入 gist.github.com 的 Gist 链接或 ID。'); }
    const id = url.pathname.split('/').filter(Boolean).at(-1);
    if (url.origin !== 'https://gist.github.com' || !validGist(id)) throw new Error('请输入 gist.github.com 的 Gist 链接或 ID。');
    return id;
  }

  function recordMap(records) {
    return new Map(Object.entries(records ?? {}).filter(([id, record]) => validItem(id)
      && record && typeof record.saved === 'boolean' && Number.isSafeInteger(record.time) && record.time > 0
      && typeof record.device === 'string' && /^[a-f0-9]{24}$/i.test(record.device)));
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
    if (!response.ok) throw new Error(`GitHub 同步失败（${response.status}）。请检查 Gist ID 和令牌权限。`);
    return response.json();
  }

  function cloudRecords(gist) {
    if (gist.public) throw new Error('请选择未公开列出的 Gist。');
    const sources = [];
    for (const [name, file] of Object.entries(gist.files ?? {})) {
      if (!/^menswear-gallery-[a-f0-9]{24}\.json$/i.test(name)) continue;
      if (file.truncated || typeof file.content !== 'string') throw new Error('Gist 收藏文件未完整返回，请稍后重试。');
      const data = JSON.parse(file.content);
      if (data.version !== 1) throw new Error('Gist 收藏文件版本不受支持。');
      sources.push(recordMap(data.records));
    }
    return merged(...sources);
  }

  class FavoriteStore {
    constructor() {
      this.readOnly = false;
      let data;
      try {
        data = JSON.parse(localStorage.getItem(storageKey) || '{}');
      } catch {
        data = {};
      }
      this.device = /^[a-f0-9]{24}$/i.test(data?.device) ? data.device : deviceId();
      this.id = validGist(data?.id) ? data.id : '';
      this.local = recordMap(data?.local);
      this.cloud = recordMap(data?.cloud);
      this.items = merged(this.cloud, this.local);
    }

    persist() {
      try {
        localStorage.setItem(storageKey, JSON.stringify({
          device: this.device, id: this.id, local: Object.fromEntries(this.local), cloud: Object.fromEntries(this.cloud),
        }));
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

    export() {
      return { version: 1, favorites: [...this.items.keys()].filter((id) => this.has(id)) };
    }

    import(data, known) {
      if (!Array.isArray(data?.favorites) && !Array.isArray(data?.photos)) throw new Error('请选择之前导出的收藏 JSON 文件。');
      const ids = data.favorites ?? data.photos.map((path) => {
        try { return typeof path === 'string' ? 'photo:' + decodeURIComponent(path) : ''; }
        catch { return ''; }
      });
      let added = 0;
      for (const id of ids) {
        if (!known.has(id) || this.has(id)) continue;
        this.set(id, true);
        added += 1;
      }
      this.persist();
      return added;
    }

    async sync(input, token) {
      if (!token.trim()) throw new Error('请输入有 Gist 写权限的 GitHub 令牌。');
      const id = gistId(input);
      const filename = `${filePrefix}${this.device}.json`;
      const path = id ? `/${id}` : '';
      const content = JSON.stringify({ version: 1, records: Object.fromEntries(this.local) });
      const files = { [filename]: { content } };
      let gist;
      if (!id) {
        gist = await request('', token, 'POST', { description: 'Menswear Gallery 收藏', public: false, files });
      } else {
        gist = await request(path, token);
        cloudRecords(gist);
        if (this.local.size && gist.files?.[filename]?.content !== content) gist = await request(path, token, 'PATCH', { files });
      }
      if (!validGist(gist.id)) throw new Error('GitHub 返回了无法识别的 Gist ID。');
      this.cloud = cloudRecords(gist);
      this.id = gist.id;
      this.items = merged(this.cloud, this.local);
      this.persist();
      return this.id;
    }
  }

  window.FavoriteStore = FavoriteStore;
})();
