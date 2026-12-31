import test from 'node:test';
import assert from 'node:assert/strict';
import { splitWorld, Shards, regionPath } from '../shards.js';
const world = {
  version: 1,
  color: '#abcdef',
  characters: [{ name: 'FOO BAR', i: 0, j: 0, look: 123 }],
  tiles: [
    { i: 7, j: -8, kind: 'flowers' },
    { i: 8, j: -9, kind: 'path' },
  ],
};
test('split storage preserves characters, metadata and boundary tiles', () => {
  const files = splitWorld(world);
  assert.equal(files.size, 27);
  assert.equal(regionPath(world.tiles[0]), 'regions/0_0.json');
  assert.equal(regionPath(world.tiles[1]), 'regions/1_-1.json');
  const current = {};
  const store = new Shards(current);
  for (const [path, data] of files) store.store(path, data, 'abc', null);
  store.snapshot();
  assert.deepEqual(current.snapshot.data, world);
});
test('only nearby data is polled and cached files use conditional reads', async () => {
  const current = { token: true, branch: 'world', contentsUrl: 'https://example.com/contents/world.json' };
  const seen = [];
  const store = new Shards(current, async (_, url, { etag }) => {
    assert.equal(etag, 'tag');
    seen.push(decodeURIComponent(url.pathname));
    return { status: 304 };
  });
  for (const [path, data] of splitWorld(world)) store.store(path, data, 'abc', 'tag');
  store.rosterTime = Date.now();
  for (const f of store.files.values()) f.time -= 11000;
  await store.poll(() => [{ i: 0, j: 0 }], false);
  assert.deepEqual(seen, ['/contents/regions/0_0.json', '/contents/characters/FOO BAR.json']);
});
