import { brush, paintTitle, personArt, seedOf, sprite, surface } from './art.js';
import { nameKey } from './world.js';
import {
  canWalk,
  createLand,
  drawProp,
  editable,
  getTile,
  inWorld,
  keyOf,
  limit,
  project,
  tileAt,
  tools,
} from './land.js';

const ui = (id) => document.getElementById(id);
const stage = ui('scene');
const ctx = stage.getContext('2d', { alpha: false });
let frameWidth, frameHeight, scale;
const drawTerrain = createLand();
const camera = { x: 0, y: 0 };
let zoom = 1,
  target = null,
  selection = 'walk',
  toolCell = null,
  faceLeft = false;
let profile = null,
  previewLook = seedOf('Bramble'),
  active = null;
let characters = [],
  changes = new Map(),
  route = [];
let moving = false,
  following = true;
const keys = new Set();
const motionOff = matchMedia('(prefers-reduced-motion: reduce)');
let callbacks;
export function avatar(canvas, look) {
  canvas.width = 32;
  canvas.height = 38;
  canvas.getContext('2d').drawImage(personArt(look), 0, 0);
}
export function preview(name) {
  previewLook =
    characters.find((ch) => nameKey(ch.name) === nameKey(name))?.look ?? seedOf(nameKey(name) || 'Bramble');
}
export function spawn(name) {
  const look = seedOf(nameKey(name));
  const places = [];
  for (let i = -5; i <= 5; i++)
    for (let j = -5; j <= 5; j++) {
      if (canWalk(i, j, changes)) places.push({ i, j });
    }
  const free = places.filter((p) => !characters.some((ch) => p.i === ch.i && p.j === ch.j));
  free.sort((a, b) => a.i ** 2 + a.j ** 2 - (b.i ** 2 + b.j ** 2));
  const spaced = free.filter((p) =>
    characters.every((ch) => {
      const { x, y } = project(p.i - ch.i, p.j - ch.j);
      return Math.abs(x) >= 43 || Math.abs(y) >= 50;
    }),
  );
  const candidates = spaced.length ? spaced : free;
  const point = candidates[look % Math.min(4, candidates.length)] ?? places[0] ?? { i: 0, j: 0 };
  return { name, look, ...point };
}
function setProfile(person) {
  if (profile?.name !== person.name) ui('character-name').textContent = person.name;
  if (profile?.look !== person.look) avatar(ui('portrait'), person.look);
  profile = person;
}
export function setWorld(world, resetPosition = false) {
  changes = new Map(world.tiles.map((t) => [keyOf(t.i, t.j), t.kind]));
  characters = world.characters;
  if (profile && resetPosition) {
    const saved = characters.find((p) => nameKey(p.name) === nameKey(profile.name));
    if (saved) {
      setProfile(saved);
      if (!moving) active = { ...saved, ...project(saved.i, saved.j) };
    }
  }
}
function resize() {
  const width = stage.clientWidth,
    height = stage.clientHeight;
  const baseline = profile ? Math.min(3, Math.max(1.8, height / 372)) : Math.max(1.65, Math.min(3.5, height / 345));
  scale = baseline * (profile ? zoom : 1);
  frameWidth = stage.width = Math.round(width / scale);
  frameHeight = stage.height = Math.round(height / scale);
  ctx.imageSmoothingEnabled = false;
  if (!profile) {
    const rect = ui('join').getBoundingClientRect(),
      logo = ui('logo').getBoundingClientRect();
    const landscape = rect.left > width * 0.5;
    const feet = landscape ? height * 0.79 : (logo.bottom + rect.top) / 2 + 16 * scale;
    camera.x = landscape ? Math.round((width * 0.23) / scale) : 0;
    camera.y = Math.round((height * 0.5 - feet) / scale);
  }
}
export function enter(person) {
  setProfile(person);
  active = { ...person, ...project(person.i, person.j) };
  route = [];
  keys.clear();
  target = null;
  moving = false;
  following = true;
  camera.x = active.x;
  camera.y = active.y;
  ui('intro').hidden = true;
  ui('playing').hidden = false;
  ui('game').classList.remove('joining');
  chooseTool('walk');
  resize();
}
export function leave() {
  if (!profile) return;
  stop();
  profile = null;
  active = null;
  toolCell = null;
  keys.clear();
  ui('game').classList.add('joining');
  ui('intro').hidden = false;
  ui('playing').hidden = true;
  preview(ui('name').value);
  resize();
}
function marker(x, y, valid) {
  const b = brush(ctx);
  const c = valid ? '#fff3a5' : '#ff8171';
  b.poly(
    [
      [x, y - 8],
      [x + 16, y],
      [x, y + 8],
      [x - 16, y],
    ],
    valid ? '#ffffad47' : '#ff473947',
  );
  for (const s of [-1, 1]) for (const t of [-1, 1]) b.line(x, y + s * 8, x + t * 16, y, c);
}
function paintWalker(person, x, y, now, isMe, joining = false) {
  const b = brush(ctx);
  const saved = person.look;
  const blink = !motionOff.matches && (now + (saved % 3037)) % 4330 < 110;
  const step = moving && isMe ? 1 + (Math.floor(now / 125) % 2) : 0;
  const art = personArt(saved, step, blink);
  const size = joining ? Math.max(24, Math.min(53, Math.round(frameHeight * 0.145))) : 34;
  const width = Math.round(size * (joining ? 0.95 : 0.91));
  const bob = motionOff.matches ? 0 : Math.round(Math.sin(now / 530 + saved) * 0.63);
  b.oval(x, y, Math.floor(width * 0.36), 4, '#1b283576');
  b.oval(x, y, Math.floor(width * 0.22), 2, '#17273466');
  ctx.save();
  ctx.translate(x, y - size + bob + 1);
  if (isMe && faceLeft && !joining) ctx.scale(-1, 1);
  ctx.drawImage(art, -Math.floor(width / 2), 0, width, size);
  ctx.restore();
  if (joining) paintLabel(person, x, y, now, isMe, size, true);
  else if (!isMe) paintLabel(person, x, y, now, false, size, false);
}
function paintLabel(person, x, y, now, isMe, size, joining) {
  const b = brush(ctx);
  if (isMe) {
    const top = y - size - (joining ? 8 : 20) + (motionOff.matches ? 0 : Math.round(1.6 * Math.sin(now / 280)));
    b.poly(
      [
        [x - 6, top - 2],
        [x + 6, top - 2],
        [x, top + 5],
      ],
      '#432933',
    );
    b.poly(
      [
        [x - 4, top - 1],
        [x + 4, top - 1],
        [x, top + 3],
      ],
      '#ffbe31',
    );
    b.box(x - 4, top - 1, 9, 1, '#ffef8a');
  }
  if (joining) return;
  const label = person.name;
  ctx.textAlign = 'center';
  ctx.font = '11px Jersey, sans-serif';
  const labelWidth = Math.min(114, Math.ceil(ctx.measureText(label).width) + 8);
  const top = y - size - 12;
  b.box(x - Math.floor(labelWidth / 2), top, labelWidth, 12, '#122733dd');
  ctx.fillStyle = isMe ? '#ffe490' : '#fff7df';
  ctx.fillText(label, x, top + 9, labelWidth - 6);
}
function draw(time) {
  const left = Math.round(camera.x - frameWidth / 2),
    top = Math.round(camera.y - frameHeight / 2);
  const bounds = { left, top, right: left + frameWidth, bottom: top + frameHeight };
  ctx.setTransform(1, 0, 0, 1, -left, -top);
  const queue = [];
  const now = motionOff.matches ? 1000 : time;
  drawTerrain(ctx, bounds, now, changes, queue);
  if (active) {
    if (toolCell && getTile(toolCell.i, toolCell.j)) {
      const { x, y } = project(toolCell.i, toolCell.j);
      marker(
        x,
        y,
        selection === 'walk' ? canWalk(toolCell.i, toolCell.j, changes) : editable(toolCell.i, toolCell.j),
      );
    }
    if (target) marker(target.x, target.y, true);
    for (const p of characters) {
      if (p.name === profile.name) continue;
      const { x, y } = project(p.i, p.j);
      if (x >= left - 35 && x <= bounds.right + 35 && y >= top - 10 && y <= bounds.bottom + 55)
        queue.push({ x, y, person: p });
    }
    queue.push({ x: Math.round(active.x), y: Math.round(active.y), person: active, isMe: true });
  }
  queue.sort((a, b) => a.y - b.y);
  for (const obj of queue) {
    if (obj.person) {
      paintWalker(obj.person, obj.x, obj.y, time, obj.isMe);
      continue;
    }
    if (
      active &&
      Math.abs(obj.x - active.x) < (obj.kind === 'house' ? 62 : 27) &&
      obj.y > active.y &&
      obj.y - active.y < (obj.kind === 'house' ? 124 : 65)
    )
      ctx.globalAlpha = 0.29;
    drawProp(ctx, obj, now);
    ctx.globalAlpha = 1;
  }
  // Keep the current name legible when standing behind a tree or another person.
  if (active) paintLabel(profile, Math.round(active.x), Math.round(active.y), now, true, 34, false);
  else paintWalker({ look: previewLook }, 0, 0, now, true, true);
  for (let i = 0; i < 42; i++) {
    const x = left + Math.round((i * 181.46 + Math.sin(now / 3000 + i) * 7 + 12) % frameWidth);
    const y = top + Math.round((i * 263.2 + Math.cos(now / 3500 + i) * 12 + 19) % frameHeight);
    ctx.globalAlpha = 0.5 + 0.45 * Math.sin(now / 900 + i);
    ctx.fillStyle = '#fff99c';
    ctx.fillRect(x, y, 1 + (i % 2), 1);
    if (i % 9 === 0) ctx.fillRect(x, y - 1, 1, 3);
  }
  ctx.globalAlpha = 1;
}
function icon(canvas, kind) {
  canvas.width = 16;
  canvas.height = 16;
  const { box, line } = brush(canvas.getContext('2d'));
  const c = kind === 'arrow' ? '#402821' : '#fff0bf';
  // prettier-ignore
  const patterns={
    arrow:['        ##','         ##','          ##','#############','#############','          ##','         ##','        ##'],
    dice:['   ########  ','  #  ####  # ','  #  ####  # ','  ########## ','  ####  #### ','  ####  #### ','  ########## ','  #  ####  # ','  #  ####  # ','   ########  '],
    people:['   ###    ###','  #####   ###','  #####   ###','   ###    ###','             ','  #####   ###',' #######  ####','######### ####','######### ####'],
    gear:['     ###     ',' ##  ###  ## ',' ########### ','  #########  ','  ###   ###  ','####     ####','####     ####','####     ####','  ###   ###  ','  #########  ',' ########### ',' ##  ###  ## ','     ###     '],
    sound:['     #    #  ','    ##     # ','   ###  #   #','######   #  #','######   #  #','######   #  #','######   #  #','   ###  #   #','    ##     # ','     #    #  '],
    mute:['     #       ','    ##       ','   ###  #   #','######   # # ','######    #  ','######    #  ','######   # # ','   ###  #   #','    ##       ','     #       '],
    switch:['##      ##',' ##    ## ','  ##  ##  ','   ####   ','    ##    ']
  };
  if (kind === 'fullscreen') {
    for (const x of [2, 12])
      for (const y of [2, 12]) {
        box(x, y === 2 ? y : y - 3, 2, 5, c);
        box(x === 2 ? x : x - 3, y, 5, 2, c);
      }
  } else {
    const rows = patterns[kind];
    rows.forEach((row, y) =>
      [...row].forEach((s, x) => {
        if (s === '#') box(x + Math.floor((16 - row.length) / 2), y + Math.floor((16 - rows.length) / 2), 1, 1, c);
      }),
    );
  }
}
function paintButton(id, kind) {
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  icon(c, kind);
  ui(id).replaceChildren(c);
}
export function setSoundIcon(enabled) {
  paintButton('sound', enabled ? 'sound' : 'mute');
  ui('sound').title = enabled ? 'MUTE SOUND' : 'TURN SOUND ON';
  ui('sound').setAttribute('aria-label', ui('sound').title);
}
export function initMap(actions) {
  callbacks = actions;
  controls();
  paintTitle(ui('logo'));
  for (const el of document.querySelectorAll('[data-icon]')) icon(el, el.dataset.icon);
  paintButton('dice', 'dice');
  paintButton('fullscreen', 'fullscreen');
  paintButton('open-settings', 'gear');
  setSoundIcon(false);
  window.addEventListener('resize', resize);
  resize();
  let prev = -100;
  function tick(now) {
    requestAnimationFrame(tick);
    if (now - prev < (moving ? 15 : 32)) return;
    if (active) updatePlayer(Math.min(75, now - prev));
    prev = now;
    draw(now);
  }
  requestAnimationFrame(tick);
}

const names = {
  walk: 'Walk',
  tree: 'Tree',
  flowers: 'Flowers',
  rock: 'Rock',
  lantern: 'Lantern',
  fire: 'Campfire',
  path: 'Path',
  erase: 'Shovel',
};
function toolIcon(kind) {
  const ctx = surface(32, 32);
  const { box, line, poly } = brush(ctx);
  if (kind === 'erase') {
    line(6, 24, 22, 7, '#2b2330', 4);
    line(7, 24, 23, 7, '#c08954', 2);
    line(22, 5, 26, 9, '#f3c584', 3);
    poly(
      [
        [4, 28],
        [4, 20],
        [10, 14],
        [18, 22],
        [12, 28],
      ],
      '#282530',
    );
    poly(
      [
        [5, 27],
        [6, 20],
        [10, 16],
        [16, 22],
        [11, 26],
      ],
      '#93a5ac',
    );
    line(6, 23, 11, 17, '#e0e7d8', 2);
    line(10, 16, 16, 22, '#526975');
  } else if (kind === 'walk') {
    for (const [x, y] of [
      [14, 4],
      [4, 11],
    ]) {
      box(x, y, 12, 15, '#221824');
      box(x, y + 10, 16, 7, '#201a29');
      box(x + 1, y + 1, 10, 12, '#934932');
      box(x + 2, y + 11, 13, 4, '#c57737');
      box(x + 1, y + 1, 10, 3, '#f3ae53');
      box(x + 1, y + 6, 10, 2, '#ffca55');
      box(x + 3, y + 6, 2, 2, '#fffb93');
      box(x + 9, y + 10, 5, 2, '#ffa74c');
    }
  } else if (kind === 'path') {
    for (let i = 0; i < 8; i++) box(2 + i * 2, 16 - i, 28 - i * 4, 2 * i + 1, '#ac7333');
    poly(
      [
        [1, 15],
        [16, 7],
        [30, 15],
        [16, 23],
      ],
      '#f6ce79',
    );
    box(8, 14, 5, 2, '#d9a150');
    box(19, 16, 4, 2, '#d9a150');
    box(14, 12, 3, 2, '#ffe18b');
  } else {
    const image = sprite(kind, kind === 'tree' ? 0 : kind === 'flowers' ? 12 : 4);
    const size = kind === 'tree' ? 75 : kind === 'lantern' ? 33 : kind === 'fire' ? 31 : 24;
    ctx.drawImage(image, 40 - Math.floor(size / 2), 95 - size, size, size, 1, 1, 30, 30);
  }
  return ctx.canvas;
}
function chooseTool(kind) {
  selection = kind;
  for (const el of ui('toolbar').children) el.setAttribute('aria-pressed', String(el.dataset.kind === kind));
}
function setZoom(value) {
  zoom = Math.min(1.75, Math.max(0.6, value));
  ui('plus').disabled = zoom >= 1.75;
  ui('minus').disabled = zoom <= 0.6;
  resize();
}
function screenCell(e) {
  return tileAt(
    (e.clientX / stage.clientWidth - 0.5) * frameWidth + camera.x,
    (e.clientY / stage.clientHeight - 0.5) * frameHeight + camera.y,
  );
}
function findRoute(dest) {
  const start = getTile(active.i, active.j);
  const search = [start],
    parents = new Map([[start, null]]);
  for (let n = 0; n < search.length; n++) {
    const cell = search[n];
    if (cell === dest) {
      const path = [];
      for (let t = dest; t !== start; t = parents.get(t)) path.unshift(t);
      return path;
    }
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ]) {
      const i = cell.i + di,
        j = cell.j + dj,
        next = getTile(i, j);
      if (parents.has(next) || !canWalk(i, j, changes)) continue;
      if (di && dj && !canWalk(i, cell.j, changes) && !canWalk(cell.i, j, changes)) continue;
      parents.set(next, cell);
      search.push(next);
    }
  }
  return [];
}
function interact(cell) {
  const { i, j } = cell;
  if (!inWorld(i, j)) return callbacks.notice('The sea lies beyond the map.');
  if (selection !== 'walk') {
    if (!editable(i, j)) return callbacks.notice('Choose an open patch of land.');
    if (
      selection !== 'erase' &&
      selection !== 'flowers' &&
      selection !== 'path' &&
      ((active.i === i && active.j === j) || characters.some((p) => p.i === i && p.j === j))
    ) {
      return callbacks.notice('Someone is standing there.');
    }
    callbacks.build(i, j, selection);
    return;
  }
  following = true;
  if (i === active.i && j === active.j) return stop();
  const path = findRoute(getTile(i, j));
  if (!path.length) return callbacks.notice('There’s no clear path to that spot.');
  route = path;
  target = path.at(-1);
  moving = true;
}
function stop() {
  route = [];
  target = null;
  if (!active || !moving) return;
  moving = false;
  Object.assign(active, project(active.i, active.j));
}
export function settle() {
  keys.clear();
  stop();
}
function updatePlayer(ms) {
  if (!route.length && keys.size) {
    const x = Number(keys.has('d')) - Number(keys.has('a'));
    const y = Number(keys.has('s')) - Number(keys.has('w'));
    let di = Math.sign(x + y),
      dj = Math.sign(y - x);
    if (di || dj) {
      const dest = getTile(active.i + di, active.j + dj);
      const corner =
        di && dj && !canWalk(active.i + di, active.j, changes) && !canWalk(active.i, active.j + dj, changes);
      if (dest && !corner && canWalk(dest.i, dest.j, changes)) {
        route = [dest];
        moving = true;
        following = true;
      }
    }
  }
  if (route.length) {
    const cell = route[0];
    const dx = cell.x - active.x,
      dy = cell.y - active.y;
    const dist = Math.hypot(dx, dy * 1.3);
    const speed = ms * 0.12;
    if (!canWalk(cell.i, cell.j, changes)) {
      stop();
    } else if (dist <= speed) {
      Object.assign(active, { i: cell.i, j: cell.j, x: cell.x, y: cell.y });
      route.shift();
      callbacks.moved(active.i, active.j);
    } else {
      if (dx) faceLeft = dx < 0;
      active.x += (dx * speed) / dist;
      active.y += (dy * speed) / dist;
    }
  } else if (moving) stop();
  if (following) {
    const t = motionOff.matches ? 1 : 1 - Math.exp(-ms * 0.012);
    camera.x += (active.x - camera.x) * t;
    camera.y += (active.y - camera.y) * t;
  }
}

function controls() {
  tools.forEach((kind, index) => {
    const button = document.createElement('button');
    button.className = 'tool';
    button.type = 'button';
    button.dataset.kind = kind;
    button.dataset.label = names[kind];
    button.setAttribute('aria-label', names[kind]);
    button.setAttribute('aria-keyshortcuts', String(index + 1));
    button.append(toolIcon(kind));
    button.onclick = () => {
      chooseTool(kind);
      callbacks.sound('tap');
    };
    ui('toolbar').append(button);
  });
  ui('plus').onclick = () => setZoom(zoom + 0.2);
  ui('minus').onclick = () => setZoom(zoom - 0.2);
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (!profile || !e.isPrimary) return;
    drag = { x: e.clientX, y: e.clientY, cx: camera.x, cy: camera.y, panning: false };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!profile || !e.isPrimary) return;
    if (drag && (drag.panning || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7)) {
      following = false;
      drag.panning = true;
      toolCell = null;
      const dx = drag.cx - (e.clientX - drag.x) / scale,
        dy = drag.cy - (e.clientY - drag.y) / scale;
      const clamp = (v) => Math.max(-limit, Math.min(limit, v));
      const { x, y } = project(clamp(dy / 16 + dx / 32), clamp(dy / 16 - dx / 32));
      camera.x = x;
      camera.y = y;
    } else toolCell = screenCell(e);
  });
  stage.addEventListener('pointerup', (e) => {
    if (!drag || !e.isPrimary) return;
    if (!drag.panning && profile) interact(screenCell(e));
    drag = null;
    toolCell = null;
  });
  stage.addEventListener('pointercancel', () => {
    drag = null;
    toolCell = null;
  });
  stage.addEventListener('pointerleave', () => {
    toolCell = null;
  });
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!profile) return;
      e.preventDefault();
      setZoom(zoom - e.deltaY * 0.0015);
    },
    { passive: false },
  );
  const keyMap = { arrowup: 'w', arrowdown: 's', arrowright: 'd', arrowleft: 'a' };
  function direction(event) {
    const key = event.key.toLowerCase();
    return keyMap[key] ?? key;
  }
  window.addEventListener('keydown', (e) => {
    if (!active || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = direction(e);
    if (['w', 'a', 's', 'd'].includes(k)) {
      e.preventDefault();
      if (target) {
        route = [];
        target = null;
      }
      keys.add(k);
    } else if (k === 'escape') {
      chooseTool('walk');
      following = true;
    } else if (tools[Number(k) - 1]) chooseTool(tools[Number(k) - 1]);
  });
  window.addEventListener('keyup', (e) => keys.delete(direction(e)));
  window.addEventListener('blur', settle);
}

export function focusCells() {
  const cells=[tileAt(camera.x,camera.y)];
  if(active)cells.push({i:active.i,j:active.j});
  return cells;
}
