import { brush, random, surface, sprite, houseArt } from './art.js';

export const limit = 35;
export function project(i, j) {
  return { x: (i - j) * 16, y: (i + j) * 8 };
}
export function tileAt(x, y) {
  return { i: Math.round(y / 16 + x / 32), j: Math.round(y / 16 - x / 32) };
}
export const keyOf = (i, j) => i + ',' + j;
export const inWorld = (i, j) =>
  Number.isInteger(i) && Number.isInteger(j) && Math.abs(i) <= limit && Math.abs(j) <= limit;
export const tools = ['walk', 'tree', 'flowers', 'rock', 'lantern', 'fire', 'path', 'erase'];
const mapRadius = 37;
const water = '#2989ac';
const groundWidth = mapRadius * 32 + 32;
const groundHeight = mapRadius * 16 + 32;
const noise = (x, y) => Math.abs(Math.imul(x, 12241) ^ Math.imul(y, 7691) ^ Math.imul(x * y, 17891));
const buildings = [
  { x: 145, y: -6 },
  { x: -361, y: 163 },
  { x: 246, y: 241 },
  { x: -52, y: -244 },
];
// prettier-ignore
const trails=[
  [[-440,-61],[-314,3],[-252,-27],[-191,-16],[-128,16],[-97,32],[-46,7],[4,11],[58,34],[108,6],[116,-16]],
  [[57,34],[143,79],[181,101],[273,48],[375,101],[501,39]],
  [[-97,32],[-38,64],[-67,87],[-140,127],[-104,145],[-8,202],[60,238],[128,203],[205,241]],
  [[-47,8],[-75,-24],[22,-78],[62,-108],[132,-156],[142,-194],[66,-235],[-84,-245]]
];
// prettier-ignore
const river=[
  [-680,-500],[-290,-270],[-150,-210],[-250,-164],[-210,-126],[-121,-78],[-108,-32],[-160,0],[-199,30],[-187,56],[-109,98],[-192,143],[-238,190],[-155,266],[-2,323],[84,431],[338,608]
];
function riverCenter(y) {
  for (let i = 1; i < river.length; i++) {
    const [x1, y1] = river[i - 1],
      [x2, y2] = river[i];
    if (y < y2) return x1 + (x2 - x1) * ((y - y1) / (y2 - y1));
  }
  return 338;
}
const bridgeCenters = [
  [-160, 0],
  [-113, 96],
  [-235, 192],
  [-161, -208],
];
function bridgeAt(x, y) {
  return bridgeCenters.some(([bx, by]) => Math.abs(y - by - (x - bx) / 2) <= 10 && Math.abs(x - bx) <= 51);
}
function landDistance(x, y, mid = riverCenter(y)) {
  const edge = 556 - Math.abs(x) * 0.51 - Math.abs(y) + 6 * Math.sin(x * 0.05);
  const bank =
    Math.abs(x - mid) - (36 + 4 * Math.cos(y * 0.07) + 3 * Math.sin(y * 0.21) + 2 * Math.sin(0.4 * y + 0.11 * x));
  const lake = Math.hypot(x - 356, (y + 48) * 1.7) - 86;
  return Math.min(edge, bank, lake);
}
function onPath(x, y) {
  for (const trail of trails)
    for (let k = 1; k < trail.length; k++) {
      const [x1, y1] = trail[k - 1],
        [x2, y2] = trail[k];
      if (
        x < Math.min(x1, x2) - 16 ||
        x > Math.max(x1, x2) + 16 ||
        y < Math.min(y1, y2) - 12 ||
        y > Math.max(y1, y2) + 12
      )
        continue;
      const a = x2 - x1,
        b = (y2 - y1) * 1.6;
      const t = Math.max(0, Math.min(1, ((x - x1) * a + (y - y1) * 1.6 * b) / (a * a + b * b)));
      if (Math.hypot(x - x1 - t * a, 1.6 * (y - y1) - t * b) < 11) return true;
    }
  return false;
}

function foundation(x, y) {
  return buildings.some((h) => Math.abs(x - h.x) < 56 && Math.abs(y - h.y + 24) < 25 - Math.abs(x - h.x) * 0.28);
}
function hill(x, y) {
  return y < -118 - Math.abs(x + 25) * 0.32 + 8 * Math.sin(x / 32) && y > -182 && x > -146 && x < 145;
}
const tiles = new Map();
const fixed = new Map();
export function getTile(i, j) {
  return tiles.get(keyOf(i, j));
}
export function available(i, j) {
  const cell = getTile(i, j);
  return inWorld(i, j) && cell && !cell.blocked;
}
export function editable(i, j) {
  return available(i, j) && !getTile(i, j).bridge;
}
export function contents(cell, changes) {
  return changes.get(cell.key) ?? cell.item;
}
export function canWalk(i, j, changes) {
  if (!available(i, j)) return false;
  return !['tree', 'pine', 'rock', 'fire', 'fence', 'rail', 'lantern', 'bush'].includes(
    contents(getTile(i, j), changes),
  );
}

// prettier-ignore
for(const [i,j,kind] of [
  [-4,-4,'pine'],[-5,-3,'tree'],[-6,-1,'bush'],[-3,-6,'pine'],[-2,-6,'rock'],
  [-6,0,'tree'],[-7,0,'pine'],[-9,2,'pine'],[-10,2,'tree'],[-9,4,'bush'],
  [-6,7,'tree'],[-6,8,'pine'],[-5,9,'tree'],[-4,9,'rock'],[-3,10,'flowers'],
  [-2,6,'flowers'],[-1,5,'bush'],[-1,4,'flowers'],[-3,4,'rock'],[-3,3,'flowers'],
  [-6,1,'pine'],[-4,0,'rock'],[-3,0,'flowers'],[-4,2,'flowers'],
  [0,-4,'flowers'],[0,-5,'bush'],[1,-5,'tree'],[1,-6,'pine'],[2,-4,'flowers'],
  [6,-5,'bush'],[6,-6,'flowers'],[7,-6,'pine'],[9,-7,'tree'],[10,-5,'pine'],
  [7,-4,'flowers'],[5,-4,'lantern'],[3,-3,'flowers'],[2,-2,'flowers'],
  [3,-1,'rock'],[3,0,'flowers'],[0,2,'flowers'],[2,3,'flowers'],
  [1,6,'tree'],[1,7,'pine'],[2,7,'bush'],[3,8,'tree'],[4,8,'pine'],
  [8,0,'fire'],[8,-1,'rock'],[7,0,'flowers'],[9,0,'flowers'],[10,0,'pine'],[11,0,'tree'],
  [9,3,'tree'],[9,4,'bush'],[10,6,'tree'],[10,7,'pine'],[11,8,'tree'],[10,8,'bush'],
  [-2,1,'lantern'],[3,3,'rock'],[2,4,'bush'],[0,-2,'rock']
]) fixed.set(keyOf(i,j),kind);
for (let n = 0; n < 5; n++) {
  fixed.set(keyOf(6 + n, -2), 'fence');
  fixed.set(keyOf(-1, 5 + n), 'rail');
}
const grassShades = ['#7bb74d', '#86c24f', '#90c953', '#96cc54', '#9cd35b', '#a6d55d', '#acda62'];
function drawGround(ctx) {
  const r = random(4213),
    b = brush(ctx);
  const { box, oval, line } = b;
  const waterSpots = [];
  box(-groundWidth, -groundHeight, groundWidth * 2, groundHeight * 2, water);
  function diamond(x, y, c) {
    for (let k = -8; k < 8; k++) {
      const span = k < 0 ? (8 + k) * 2 + 1 : (8 - k) * 2 - 1;
      box(x - span, y + k, span * 2, 1, c);
    }
  }
  for (let i = -mapRadius; i <= mapRadius; i++)
    for (let j = -mapRadius; j <= mapRadius; j++) {
      const { x, y } = project(i, j),
        key = keyOf(i, j);
      const variation = Math.sin(i * 0.7) + Math.cos(j * 0.68) + Math.sin((i + j) * 0.54);
      const shade = Math.min(6, Math.max(0, Math.floor(3.5 + variation * 0.88 + r(3) - 1)));
      diamond(x, y, grassShades[shade]);
      const entry = { key, i, j, x, y, seed: noise(i + 47, j + 100), item: null, bridge: bridgeAt(x, y) };
      const onWater = landDistance(x, y) < 1;
      entry.blocked = (!entry.bridge && onWater) || foundation(x, y) || hill(x, y);
      tiles.set(key, entry);
      if (onWater || entry.bridge || foundation(x, y)) continue;
      const special = fixed.get(key);
      if (special) entry.item = special;
      else if (!onPath(x, y) && !(Math.abs(x) < 65 && Math.abs(y) < 54)) {
        const roll = r(100);
        const chance = Math.abs(x) < 198 && Math.abs(y) < 95 ? 6 : 17;
        if (roll < chance) entry.item = r(3) ? 'tree' : 'pine';
        else if (roll < chance + 7) entry.item = 'bush';
        else if (roll < chance + 13) entry.item = 'rock';
        else if (roll < chance + 25) entry.item = 'flowers';
      }
      if ((y > 15 && y < 100 && Math.abs(x) < 52) || (Math.abs(x) < 34 && y > -58 && y < 24)) entry.item = null;
    }
  // Keep the footbridge and campfire visible through the foreground trees.
  for (const [i, j, item] of [
    [-2, 7, 'flowers'],
    [-6, 8, 'bush'],
    [-3, 6, null],
    [-3, 7, null],
    [-3, 4, 'flowers'],
    [1, 7, null],
    [9, 3, 'flowers'],
    [10, 0, null],
    [11, 0, 'bush'],
    [12, 4, 'bush'],
  ]) {
    const cell = getTile(i, j);
    if (!cell.blocked && !cell.bridge) cell.item = item;
  }
  // Clumps of grass and broken edges soften the diamond shapes.
  for (let k = 0; k < 29000; k++) {
    const x = r(2120) - 1060,
      y = r(1060) - 530;
    if (Math.abs(x) * 0.5 + Math.abs(y) > 545) continue;
    const c = ['#78b749', '#71af48', '#c1df62', '#c9e676', '#97d553', '#b0d756'][r(6)];
    const w = 1 + r(5);
    box(x, y, w, 1, c);
    if (r(3) === 0) {
      box(x + 2, y - 1, 1 + r(3), 1, c);
      box(x - 1, y + 1, 2, 1, c);
    }
    if (r(4) === 0) {
      line(x, y, x - 1, y - 2, '#59973e');
      box(x + 1, y - 2, 1, 2, '#70a83e');
      line(x + 2, y, x + 3, y - 1, '#4e993c');
      box(x - 1, y - 2, 1, 1, '#d4ed63');
    }
  }
  for (const trail of trails)
    for (let k = 1; k < trail.length; k++) {
      const [x1, y1] = trail[k - 1],
        [x2, y2] = trail[k];
      const len = Math.hypot(x2 - x1, y2 - y1);
      for (let t = 0; t < len; t++) {
        const x = Math.round(x1 + ((x2 - x1) * t) / len),
          y = Math.round(y1 + ((y2 - y1) * t) / len);
        oval(x + r(5) - 2, y + r(3) - 1, 11 + r(4), 6 + r(3), '#c9b954');
        oval(x, y, 11, 6, '#deb45b');
      }
    }
  for (const trail of trails)
    for (let k = 1; k < trail.length; k++) {
      const [x1, y1] = trail[k - 1],
        [x2, y2] = trail[k];
      const len = Math.hypot(x2 - x1, y2 - y1);
      for (let t = 0; t < len; t++) {
        const x = Math.round(x1 + ((x2 - x1) * t) / len),
          y = Math.round(y1 + ((y2 - y1) * t) / len);
        oval(x, y, 9 + r(3), 5 + r(2), '#f0c878');
      }
      for (let t = 0; t < len * 1.5; t++) {
        const x = Math.round(x1 + ((x2 - x1) * t) / (len * 1.5)) + r(19) - 9,
          y = Math.round(y1 + ((y2 - y1) * t) / (len * 1.5)) + r(15) - 7;
        const c = ['#fadd91', '#ffdf8f', '#d4a354', '#e3b05e', '#d5ad55'][r(5)];
        box(x, y, r(4) + 1, 1, c);
        if (!r(6)) {
          box(x, y + 1, 4, 1, '#b88348');
          box(x, y, 4, 1, '#f4d792');
          box(x + 1, y - 1, 2, 1, '#ffe2a2');
        }
      }
    }

  // Cross-sections of the riverbank, shallow water and ripples.
  for (let y = -565; y <= 565; y++) {
    const mid = riverCenter(y);
    const outer = 2 * (555 - Math.abs(y));
    for (let x = -1170; x <= 1170; x++) {
      if (Math.abs(x) < outer - 50 && Math.abs(x - mid) > 62 && (Math.abs(x - 356) > 90 || Math.abs(y + 48) > 55))
        continue;
      if (Math.abs(x) > outer + 50) {
        box(x, y, 1, 1, water);
        continue;
      }
      const d = landDistance(x, y, mid) + r(2);
      if (d > 2) continue;
      let c;
      if (d > 0) c = r(3) ? '#6caa44' : '#bace53';
      else if (d > -3) c = r(5) ? '#795138' : '#ae7240';
      else if (d > -5) c = r(3) ? '#c58e51' : '#9b6941';
      else if (d > -8) c = r(4) ? '#f0c56d' : '#ffe395';
      else if (d > -10) c = '#bcf5ce';
      else if (d > -14) c = '#5edacd';
      else if (d > -20) c = '#32c4c6';
      else if (d > -27) c = '#21aebb';
      else c = '#1995b4';
      box(x, y, 1, 1, c);
      if (d < -13 && r(30) === 0) {
        const len = 2 + r(7);
        box(x - len, y, len, 1, r(4) ? '#54cdd3' : '#beefd2');
        if (!r(4)) waterSpots.push({ x, y });
      }
    }
  }
  for (let i = 0; i < 26000; i++) {
    const x = r(2320) - 1160,
      y = r(1140) - 570;
    if (Math.abs(x) * 0.5 + Math.abs(y) > 576) box(x, y, r(9) + 1, 1, r(4) ? '#359dba' : '#62bfcf');
  }
  for (const [cx, cy] of bridgeCenters) {
    for (let i = -48; i < 48; i++) {
      const x = cx + i,
        y = cy + Math.floor(i / 2);
      box(x, y - 12, 1, 30, '#372535');
      box(x, y + 8, 1, 7, '#754334');
      box(x, y + 10, 1, 2, '#b26937');
    }
    for (let i = -48; i < 48; i += 6) {
      const x = cx + i,
        y = cy + Math.floor(i / 2);
      for (let j = 0; j < 6; j++) {
        const color = ['#5b332d', '#ffb955', '#e79849', '#d08742', '#c67433', '#a55331'][j];
        line(x + j - 9, y + Math.floor(j / 2) + 6, x + j + 9, y + Math.floor(j / 2) - 5, color, 2);
      }
      box(x - 4, y + 3, 1, 1, '#663828');
      box(x + 8, y - 3, 1, 1, '#51362d');
    }
    for (const sign of [-1, 1]) {
      for (let i = -44; i <= 44; i++) {
        const y = cy + Math.round(i / 2) - 13 + 10 * sign;
        box(cx + i, y, 1, 3, '#5a332d');
        box(cx + i, y, 1, 1, '#ed9d46');
        if (i % 22 === 0) {
          box(cx + i - 3, y - 5, 6, 20, '#492c30');
          box(cx + i - 2, y - 4, 3, 18, '#a1542b');
          box(cx + i - 2, y - 3, 1, 16, '#ef9f46');
          box(cx + i - 2, y - 5, 4, 2, '#fbc66c');
          box(cx + i - 3, y + 1, 6, 2, '#71422b');
        }
      }
    }
  }
  // Mossy terrace above the village.
  for (let x = -112; x < 111; x++) {
    const y = -115 - Math.floor(Math.abs(x + 25) * 0.32) + Math.round(8 * Math.sin(x / 32));
    const rise = 16 + Math.floor(3 * Math.sin(x * 0.15));
    box(x, y - rise, 1, rise, ['#715749', '#88614b', '#946d50', '#795746'][Math.floor(Math.abs(x) / 7) % 4]);
    box(x, y - 3, 1, 4, '#564539');
    box(x, y - rise - 3, 1, 6 + r(3), '#376c3c');
    box(x, y - rise - 5, 1, 6, '#6cae41');
    box(x, y - rise - 6, 1, 3, '#bcd74b');
    if (!r(7)) box(x, y - rise, 1, 6 + r(10), '#619844');
  }
  return waterSpots;
}

export function createLand() {
  const ctx = surface(groundWidth * 2, groundHeight * 2);
  ctx.translate(groundWidth, groundHeight);
  const spots = drawGround(ctx);

  return function draw(c, bounds, time, changes, queue) {
    const { left, top, right, bottom } = bounds;
    const b = brush(c);
    const { box, oval } = b;
    box(left, top, right - left, bottom - top, water);
    c.drawImage(ctx.canvas, -groundWidth, -groundHeight);
    for (const { x, y } of spots) {
      if (x < left || x > right || y < top || y > bottom) continue;
      const t = (Math.floor(time / 280) + noise(x, y)) % 12;
      if (t < 6) box(x + t, y, 1 + (t % 4), 1, '#d1ffeb');
      if (t === 4) box(x + 5, y - 1, 1, 3, '#f2fff3');
    }
    for (const cell of tiles.values()) {
      const { x, y, seed } = cell;
      if (x < left - 42 || x > right + 42 || y < top - 14 || y > bottom + 94) continue;
      const kind = contents(cell, changes);
      if (!kind || kind === 'erase') continue;
      if (kind === 'path') {
        b.poly(
          [
            [x - 16, y],
            [x, y - 8],
            [x + 16, y],
            [x, y + 8],
          ],
          '#edc16a',
        );
        for (let k = 0; k < 12; k++)
          box(x + ((k * 17 + seed) % 16) - 8, y + ((k * 9 + seed) % 7) - 3, 2, 1, k % 2 ? '#d4a65c' : '#ffe09a');
        continue;
      }
      const radius = kind === 'tree' ? 32 : kind === 'pine' ? 22 : kind === 'flowers' ? 7 : 11;
      oval(x + Math.floor(radius * 0.23), y, radius, Math.round(radius * 0.33), '#1a454b4a');
      if (radius > 15) oval(x + 4, y, 12, 4, '#13383455');
      queue.push({ x, y, kind, seed });
    }
    for (const h of buildings) {
      if (h.x < left - 75 || h.x > right + 75 || h.y < top - 20 || h.y > bottom + 175) continue;
      oval(h.x + 8, h.y - 17, 68, 23, '#15323d61');
      queue.push({ ...h, kind: 'house' });
    }
  };
}

export function drawProp(ctx, obj, time) {
  const { kind, x, y, seed } = obj;
  if (kind === 'house') {
    ctx.drawImage(houseArt(), x - 72, y - 147);
    const b = brush(ctx);
    for (let i = 0; i < 5; i++) {
      const t = (time / 160 + i * 7) % 35;
      const cx = x + 15 + Math.sin(t * 0.25) * 3 + t * 0.45;
      ctx.globalAlpha = (1 - t / 35) * 0.75;
      b.oval(Math.round(cx), Math.round(y - 142 - t), 2 + Math.round(t / 9), 2 + Math.floor(t / 10), '#fff1c5');
    }
    ctx.globalAlpha = 1;
    return;
  }
  ctx.drawImage(sprite(kind, seed), x - 40, y - 88);
  if (kind === 'fire' || kind === 'lantern') {
    const { box } = brush(ctx);
    const cx = kind === 'fire' ? x : x + 8,
      cy = kind === 'fire' ? y - 7 : y - 14;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 18 + Math.sin(time * 0.012));
    glow.addColorStop(0, '#ffda63ad');
    glow.addColorStop(1, '#ffaf3300');
    box(cx - 20, cy - 20, 40, 40, glow);
    if (kind === 'fire') {
      for (let k = 0; k < 5; k++) {
        const t = (Math.floor(time / 100) + k * 5) % 24;
        box(x + Math.sin(t * 0.4 + k) * 3, cy - t, 1, 2, '#fff0a4');
      }
    }
  }
}
