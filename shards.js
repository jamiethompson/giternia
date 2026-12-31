import { apply, describe, encodeWorld, nameKey, parseWorld } from './world.js';

export const characterPath = (name) => 'characters/' + nameKey(name) + '.json';
const axis = (n) => Math.floor((n + 8) / 16);
const region = (x, y) => 'regions/' + x + '_' + y + '.json';
export const regionPath = ({ i, j }) => region(axis(i), axis(j));

export function splitWorld(world) {
  const { characters, tiles, ...meta } = parseWorld(world);
  const files = new Map([['world.json', { ...meta, version: 2 }]]);
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) files.set(region(x, y), []);
  for (const p of characters) files.set(characterPath(p.name), p);
  for (const tile of tiles) files.get(regionPath(tile)).push(tile);
  return files;
}

export class Shards {
  files = new Map();
  constructor(current, request) {
    this.current = current;
    this.request = request;
  }
  url(path) {
    const url = new URL(this.current.contentsUrl);
    url.pathname = url.pathname.replace(/world\.json$/, path);
    url.searchParams.set('ref', this.current.branch);
    return url;
  }
  snapshot() {
    if (!this.dirty) return;
    const characters = [],
      tiles = [];
    for (const [path, { value }] of this.files) {
      if (path.startsWith('characters/')) characters.push(value);
      if (path.startsWith('regions/')) tiles.push(...value);
    }
    this.dirty = false;
    this.current.snapshot = {
      data: parseWorld({ ...this.files.get('world.json').value, version: 1, characters, tiles }),
    };
  }
  store(path, value, sha, etag) {
    if (!sha) throw Error('Missing file revision');
    if (path.startsWith('characters/')) {
      const [p] = parseWorld({ version: 1, characters: [value] }).characters;
      if (characterPath(p.name) !== path) throw Error('Wrong character');
      value = p;
    } else if (path.startsWith('regions/')) {
      parseWorld({ version: 1, tiles: value });
      if (value.some((t) => regionPath(t) !== path)) throw Error('Wrong region');
    } else if (value.version !== 2) throw Error('Unsupported world');
    if (this.files.get(path)?.sha !== sha) this.dirty = true;
    this.files.set(path, { value, sha, etag, time: Date.now() });
  }
  async read(path, interval, force = false) {
    const cached = this.files.get(path);
    if (!force && cached && Date.now() - cached.time < interval) return;
    const res = await this.request(this.current, this.url(path), { etag: force ? null : cached?.etag });
    if (res.status === 304) {
      cached.time = Date.now();
      return;
    }
    const file = await res.json();
    const value = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0))));
    this.store(path, value, file.sha, res.headers.get('etag'));
  }
  async poll(focus, manual) {
    const pace = this.current.token ? 1 : 15;
    const check = (path, ms) => this.read(path, manual ? 0 : ms * pace);
    await check('world.json', 300000);
    if (manual || !this.rosterTime || Date.now() - this.rosterTime >= 60000 * pace) {
      const res = await this.request(this.current, this.url('characters'), { etag: this.rosterTag });
      if (res.status !== 304) {
        const entries = await res.json();
        for (const f of entries) {
          if (!/^characters\/[A-Z ]{1,24}\.json$/.test(f.path)) continue;
          if (this.files.get(f.path)?.sha !== f.sha) await this.read(f.path, 0);
        }
        this.rosterTag = res.headers.get('etag');
      }
      this.rosterTime = Date.now();
    }
    const centers = focus();
    const distance = (x, y) =>
      Math.min(...centers.map(({ i, j }) => Math.max(Math.abs(axis(i) - x), Math.abs(axis(j) - y))));
    for (let x = -2; x <= 2; x++)
      for (let y = -2; y <= 2; y++) {
        const d = distance(x, y);
        if (d <= 1) await check(region(x, y), d ? 30000 : 10000);
      }
    for (const [path, { value: p }] of this.files) {
      if (path.startsWith('characters/') && distance(axis(p.i), axis(p.j)) <= 1) await check(path, 3000);
    }
    this.snapshot();
  }
  async save(events) {
    const groups = new Map();
    for (const event of events) {
      const path = ['join', 'move'].includes(event.kind) ? characterPath(event.person.name) : regionPath(event);
      if (!groups.has(path)) groups.set(path, []);
      groups.get(path).push(event);
    }
    for (const [path, group] of groups) {
      await this.write(path, group);
      this.current.pending.acknowledge(group);
      this.dirty = true;
      this.snapshot();
      this.current.persist();
    }
  }
  async write(path, events) {
    const current = this.current;
    const person = path.startsWith('characters/');
    if (!person && !this.files.has(path)) await this.read(path, 0);
    for (let attempt = 0; attempt < 3; attempt++) {
      const old = this.files.get(path);
      const state = apply({ characters: person && old ? [old.value] : [], tiles: person ? [] : old.value }, events);
      const value = person ? state.characters[0] : state.tiles;
      if (JSON.stringify(value) === JSON.stringify(old?.value)) return;
      const wait = current.lastWrite + 1100 - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        current.lastWrite = Date.now();
        const url = this.url(path);
        url.search = '';
        const res = await this.request(current, url, {
          method: 'PUT',
          body: {
            branch: current.branch,
            message: describe(events),
            sha: old?.sha,
            content: encodeWorld(value),
          },
        });
        this.store(path, value, (await res.json()).content.sha, null);
        return;
      } catch (e) {
        if (attempt === 2 || !(e.status === 409 || (!old && e.status === 422))) throw e;
        await new Promise((resolve) => setTimeout(resolve, 1000 + Math.random() * 400));
        try {
          await this.read(path, 0, true);
        } catch (err) {
          if (old || err.status !== 404) throw err;
        }
      }
    }
  }
}
