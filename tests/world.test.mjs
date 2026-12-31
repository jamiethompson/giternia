import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, Batch, encodeWorld, findCharacter, nameInput, nameKey, parseWorld, validName } from '../world.js';

const square = { color: '#ABABC0' };
const original = parseWorld(square);
const person = { name: 'FERN VALE', look: 3258, i: 0, j: 1 };
const join = { kind: 'join', person };
const step = (i, j) => ({ kind: 'move', person, i, j });
const plant = (i, j, kind = 'tree') => ({ kind, person, i, j });

test('first save retains the original square’s color, characters round-trip through JSON', () => {
  const world = apply(original, [join]);
  const stored = JSON.parse(Buffer.from(encodeWorld(world), 'base64').toString());
  assert.equal(stored.color, square.color);
  assert.deepEqual(findCharacter(parseWorld(stored), '   FERN  VALE  '), person);
  assert.equal(original.characters.length, 0);
});

test('joining a name found during a conflict keeps the existing appearance and position', () => {
  const remote = apply(original, [step(4, 3)]);
  const result = apply(remote, [{ kind: 'join', person: { ...person, name: 'fern vale', look: 13 } }]);
  assert.deepEqual(result, remote);
});

test('names are uppercase in both newly saved and previously stored characters', () => {
  const mixed = { ...person, name: 'Fern Vale' };
  const saved = apply(original, [{ kind: 'join', person: mixed }]);
  assert.deepEqual(saved.characters, [person]);
  assert.deepEqual(parseWorld({ ...original, characters: [mixed] }).characters, [person]);
});

test('name entry accepts ASCII letters and spaces, while saved names must be canonical', () => {
  assert.equal(nameInput('!aÉ🌱z 3_ßA'), 'AZ A');
  assert.equal(nameKey('  fern     Vale  '), 'FERN VALE');
  for (const bad of [' ', 'ZE2', 'É', 'A_B', 'A'.repeat(25), 'lower']) assert.equal(validName(bad), false);
  assert.equal(validName('HILL TOP'), true);
  assert.throws(() => parseWorld({ ...original, characters: [{ ...person, name: 'HILL$' }] }));
});

test('a batch remembers one destination per name and one edit per tile', () => {
  const batch = new Batch();
  for (const event of [join, step(2, 3), plant(1, 1), step(3, 4), plant(1, 1, 'flowers'), plant(2, 4)])
    batch.add(event);
  assert.equal(batch.length, 3);
  const result = apply(original, batch.events);
  assert.deepEqual(result.characters, [{ ...person, i: 3, j: 4 }]);
  assert.deepEqual(result.tiles, [
    { i: 1, j: 1, kind: 'flowers' },
    { i: 2, j: 4, kind: 'tree' },
  ]);
});

test('a quiet period, continuous play and recent writes set the next save time', () => {
  const batch = new Batch();
  batch.add(join, 10000);
  assert.equal(batch.dueAt(0), 11200);
  assert.equal(batch.dueAt(9900), 14900);
  for (let i = 1; i < 6; i++) batch.add(step(i, 0), 10000 + i * 1000);
  assert.equal(batch.dueAt(0), 16000);
});

test('acknowledging a save keeps edits to the same tile made while the request was in flight', () => {
  const batch = new Batch();
  batch.add(plant(3, 4));
  batch.add(step(0, 1));
  const inflight = batch.events;
  batch.add(plant(3, 4, 'lantern'));
  batch.add(step(2, 2));
  batch.acknowledge(inflight);
  assert.deepEqual(batch.events, [plant(3, 4, 'lantern'), step(2, 2)]);
  batch.acknowledge(batch.events);
  assert.equal(batch.length, 0);
});

test('replaying a batch over someone else’s world preserves unrelated changes', () => {
  const other = { name: 'WREN', look: 3542, i: 1, j: 0 };
  const remote = apply(original, [{ ...plant(6, 3, 'rock'), person: other }]);
  const merged = apply(remote, [join, plant(2, 1)]);
  assert.deepEqual(merged.characters, [other, person]);
  assert.deepEqual(merged.tiles, [...remote.tiles, { i: 2, j: 1, kind: 'tree' }]);
  assert.deepEqual(apply(merged, [join, plant(2, 1)]), merged);
});
