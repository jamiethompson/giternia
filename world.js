import { inWorld, tools, keyOf } from './land.js';

export function nameInput(text) {
  return text.replace(/[^a-zA-Z ]/g, '').toUpperCase();
}

export function nameKey(name) {
  return nameInput(name).trim().replace(/ +/g, ' ');
}

export function validName(value) {
  return typeof value === 'string' && value.length <= 24 && /^[A-Z]+(?: [A-Z]+)*$/.test(value);
}

// The queue holds one destination per person and one final edit per tile.
// A request takes a snapshot. Only acknowledge entries unchanged since that snapshot.
function eventKey({ kind, person, i, j }) {
  return kind === 'join' || kind === 'move' ? 'person:' + nameKey(person.name) : 'tile:' + keyOf(i, j);
}
export class Batch {
  #entries = new Map();
  #started;
  #latest;

  get length() {
    return this.#entries.size;
  }
  get events() {
    return [...this.#entries.values()];
  }

  add(event, now = Date.now()) {
    if (!this.length) this.#started = now;
    this.#latest = now;
    this.#entries.set(eventKey(event), event);
  }

  dueAt(lastWrite) {
    // Flush after a pause or at a fixed deadline, even during continuous play.
    const due = Math.min(this.#latest + 1200, this.#started + 6000);
    return Math.max(due, lastWrite + 5000);
  }

  acknowledge(events) {
    for (const event of events) {
      const key = eventKey(event);
      if (this.#entries.get(key) === event) this.#entries.delete(key);
    }
    if (this.length) this.#started = this.#latest;
  }
}

function check(condition) {
  if (!condition) throw new Error('Invalid world file');
}

// A color-only world is the original square. Retain its color and any other fields.
export function parseWorld(value) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  const { characters = [], tiles = [] } = value;
  check(Array.isArray(characters) && Array.isArray(tiles));
  check(/^#[\da-f]{6}$/i.test(value.color) || value.version === 1);
  check(value.version === undefined || value.version === 1);
  const names = new Set();
  const normalized = characters.map((entry) => {
    check(
      entry &&
        typeof entry.name === 'string' &&
        /^[a-zA-Z ]+$/.test(entry.name) &&
        Number.isInteger(entry.look) &&
        inWorld(entry.i, entry.j),
    );
    const key = nameKey(entry.name);
    check(validName(key) && !names.has(key));
    names.add(key);
    return { ...entry, name: key };
  });
  for (const tile of tiles) {
    check(tile && inWorld(tile.i, tile.j) && tools.includes(tile.kind) && tile.kind !== 'walk');
  }
  return { ...value, version: 1, characters: normalized, tiles };
}

export function findCharacter(world, name) {
  const key = nameKey(name);
  return world.characters.find((p) => nameKey(p.name) === key);
}

// Apply intent against the latest snapshot. Joining a known name always preserves its saved position.
export function apply(world, events) {
  const characters = new Map(world.characters.map((p) => [nameKey(p.name), p]));
  const tiles = new Map(world.tiles.map((t) => [keyOf(t.i, t.j), t]));
  for (const event of events) {
    const { kind, person, i, j } = event;
    const key = nameKey(person.name);
    check(validName(key));
    if (!characters.has(key)) characters.set(key, { ...person, name: key });
    if (kind === 'move') {
      characters.set(key, { ...characters.get(key), i, j });
    } else if (kind !== 'join') {
      tiles.set(keyOf(i, j), { i, j, kind });
    }
  }
  return { ...world, characters: [...characters.values()], tiles: [...tiles.values()] };
}

export function describe(events) {
  const { person, kind, i, j } = events.at(-1);
  if (events.length > 1) return 'Giternia remembers ' + events.length + ' changes';
  if (kind === 'join') return nameKey(person.name) + ' arrived in Giternia';
  const action = kind === 'move' ? ' moved to ' : kind === 'erase' ? ' cleared ' : ' placed ' + kind + ' at ';
  return nameKey(person.name) + action + i + ', ' + j;
}

export function encodeWorld(world) {
  const bytes = new TextEncoder().encode(JSON.stringify(world) + '\n');
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
