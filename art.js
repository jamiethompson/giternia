// All art is drawn on a whole-pixel canvas, before display scaling.
export function seedOf(text) {
  let n = 2166136261;
  for (const ch of text) n = Math.imul(n ^ ch.codePointAt(0), 16777619);
  return n >>> 0;
}

export function random(seed) {
  let state = seed >>> 0;
  return (limit = 1) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * limit);
  };
}

export function surface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

export function brush(ctx) {
  function box(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }
  function oval(x, y, w, h, color) {
    for (let i = -h; i <= h; i++) {
      const span = Math.round(w * Math.sqrt(1 - (i / (h + 0.25)) ** 2));
      box(x - span, y + i, span * 2 + 1, 1, color);
    }
  }
  function line(x1, y1, x2, y2, color, thick = 1) {
    const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let i = 0; i <= n; i++) {
      box(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, thick, thick, color);
    }
  }
  function poly(points, color) {
    const ys = points.map((point) => point[1]);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const hits = [];
      let a = points.at(-1);
      for (const b of points) {
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          hits.push(Math.round(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])));
        }
        a = b;
      }
      hits.sort((a, b) => a - b);
      for (let i = 0; i < hits.length; i += 2) box(hits[i], y, hits[i + 1] - hits[i] + 1, 1, color);
    }
  }
  return { box, oval, line, poly };
}

const trees = [
  ['#123c39', '#175244', '#217052', '#348b50', '#68ac48', '#9cca4b', '#d0df61'],
  ['#12363b', '#0e4742', '#19604e', '#197954', '#3d9953', '#78b752', '#b9db69'],
  ['#1b4140', '#235640', '#39753e', '#699745', '#9dba41', '#ced74f', '#ffed7e'],
  ['#15343b', '#164d4c', '#196664', '#288573', '#4da576', '#86c665', '#c2e476'],
];

function leaves(b, x, y, w, h, p, r) {
  const { box, oval } = b;
  const lobes = [[x, y, w, h]];
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571;
    lobes.push([
      x + Math.round(w * 0.78 * Math.cos(a)),
      y + Math.round(h * 0.75 * Math.sin(a)),
      3 + r(3) + Math.floor(w / 6),
      2 + r(3) + Math.floor(h / 7),
    ]);
  }
  for (const [cx, cy, rx, ry] of lobes) oval(cx, cy + 1, rx + 1, ry + 1, p[0]);
  for (const [cx, cy, rx, ry] of lobes) oval(cx, cy, rx, ry, p[1]);
  for (let i = 0; i < 4; i++) {
    const cx = x - i,
      cy = y - i * 2 + 1;
    const rx = Math.max(2, w - i * 2),
      ry = Math.max(1, h - i * 2);
    oval(cx, cy, rx, ry, p[i + 2]);
    for (let j = 0; j < 21; j++) {
      const a = j * 0.3;
      const dx = cx + Math.round(rx * Math.cos(a)),
        dy = cy + Math.round(ry * Math.sin(a));
      oval(dx, dy, 1 + r(4), 1 + r(3), p[i + 2]);
      box(dx - 1, dy - 1, 2 + r(2), 1 + r(2), p[i + 2 + r(2)]);
    }
  }
  for (let i = 0; i < w * 4; i++) {
    const dx = r(w * 2) - w,
      dy = r(h * 2) - h;
    if ((dx * dx) / w / w + (dy * dy) / h / h > 1) continue;
    const level = Math.min(6, Math.max(1, 4 + Math.floor((-dx * 0.42 - dy) / 4) + r(3) - 1));
    box(x + dx, y + dy, r(3) + 1, 1, p[level]);
    if (r(2)) box(x + dx - 1, y + dy + 1, 2, 1, p[level]);
  }
}

function tree(b, seed, kind) {
  const r = random(seed);
  const { box, line, oval, poly } = b;
  const p = trees[kind === 'pine' ? 3 : seed % 3];
  if (kind === 'bush') {
    leaves(b, 0, -8, 9, 6, p, r);
    if (seed % 2)
      for (let i = 0; i < 7; i++) {
        const x = r(17) - 9,
          y = -6 - r(7);
        box(x, y, 2, 2, '#c8433b');
        box(x, y, 1, 1, '#ff9961');
      }
    return;
  }
  poly(
    [
      [-5, -36],
      [5, -36],
      [5, -6],
      [9, -2],
      [4, 1],
      [0, -1],
      [-8, 1],
      [-5, -6],
    ],
    '#342835',
  );
  box(-3, -29, 7, 27, '#714336');
  box(-3, -30, 2, 26, '#ae673c');
  box(0, -20, 1, 14, '#915334');
  line(-3, -7, -7, -2, '#714336', 2);
  line(1, -9, 6, -3, '#503033', 2);
  if (kind === 'pine') {
    for (let i = 0; i < 4; i++) {
      const w = 23 - i * 4,
        y = -12 - i * 12;
      for (let pass = 0; pass < 2; pass++) {
        const outline = pass === 0;
        for (let j = -w; j <= w; j++) {
          const depth = Math.floor(Math.abs(j) * 0.45) + (Math.abs(j) % 6 < 3 ? 2 : 0);
          const lower = y - depth,
            top = y - 36 + i * 2 + Math.floor((Math.abs(j) * (24 - i * 2)) / w);
          box(
            j - (outline ? 1 : 0),
            top - (outline ? 1 : 0),
            outline ? 3 : 1,
            lower - top + (outline ? 4 : 1),
            p[outline ? 0 : 1],
          );
          if (outline) continue;
          for (let k = top; k <= lower - 3; k++) {
            const light = 2 + (j < 1 ? 1 : 0) + (k < lower - 8 ? 1 : 0) + (j < -2 && k < lower - 12 ? 1 : 0);
            box(j, k, 1, 1, p[Math.min(6, light + (r(6) === 0 ? 1 : 0))]);
          }
        }
      }
      for (let j = 0; j < 32; j++) {
        const dx = r(w * 2) - w;
        const dy = y - 6 - Math.floor(Math.abs(dx) * 0.48) - r(7);
        line(dx, dy, dx - 2, dy + 2, p[dx < 0 ? 4 + r(2) : 2 + r(2)]);
      }
    }
    return;
  }
  line(-1, -12, 13, -29, '#482e32', 4);
  line(-1, -17, -15, -29, '#593431', 4);
  line(-3, -16, -13, -27, '#aa643a', 2);
  const offset = r(8);
  for (const [x, y, w, h] of [
    [0, -28, 20, 10],
    [16, -33, 13, 10],
    [-16, -31, 12, 10],
    [0, -39, 17, 12],
    [12, -46, 12, 10],
    [-12, -46, 13, 10],
    [0, -53, 14, 11],
  ]) {
    leaves(b, x + r(5) - 2, y - offset + r(4), w, h, p, r);
  }
}

const stoneColors = ['#303746', '#515569', '#767989', '#999b9e', '#c6c1ae', '#f1deb1'];
function rock({ poly, line, box }, seed) {
  const p = stoneColors;
  const r = random(seed);
  const h = 8 + r(6);
  poly(
    [
      [-11, -2],
      [-9, -h + 2],
      [-4, -h - 2],
      [4, -h - 3],
      [10, -7],
      [10, -2],
      [5, 2],
      [-5, 2],
    ],
    p[0],
  );
  poly(
    [
      [-10, -3],
      [-8, -h + 2],
      [-4, -h],
      [4, -h - 2],
      [9, -6],
      [8, -2],
      [2, 1],
      [-5, 0],
    ],
    p[2],
  );
  poly(
    [
      [-1, -5],
      [4, -h - 1],
      [9, -6],
      [8, -2],
      [1, 0],
    ],
    p[1],
  );
  poly(
    [
      [-9, -5],
      [-8, -h + 2],
      [-4, -h - 1],
      [4, -h - 2],
      [1, -6],
      [-4, -4],
    ],
    p[4],
  );
  line(-7, -h + 1, -3, -h - 1, p[5]);
  box(-4, -5, 4, 2, p[3]);
  box(-7, -3, 2, 1, p[1]);
  if (seed % 3) {
    box(-6, -h, 8, 2, '#819042');
    box(-5, -h - 1, 5, 2, '#c6cb53');
  }
}

function flowers({ box, line }, seed) {
  const r = random(seed);
  const colors = [
    ['#a43343', '#f16042', '#ffbb75'],
    ['#dd9840', '#ffffcb', '#fffff0'],
    ['#8c4aa4', '#c884f4', '#fad1ff'],
    ['#df7831', '#ffcb30', '#fff593'],
  ][seed % 4];
  for (let i = 0; i < 5; i++) {
    const x = r(14) - 7,
      y = -r(5),
      h = 2 + r(5);
    line(x, y, x, y - h, '#356941');
    box(x - 2, y - 2, 2, 1, '#2e7744');
    box(x + 1, y - 3, 2, 1, '#83ac36');
    box(x - 1, y - h - 1, 3, 3, colors[0]);
    box(x - 1, y - h - 2, 3, 2, colors[1]);
    box(x, y - h - 2, 1, 1, colors[2]);
  }
}

function lantern({ box, line }) {
  box(-2, -25, 5, 26, '#412737');
  box(-1, -24, 3, 23, '#8e5333');
  box(-1, -24, 1, 22, '#e2944b');
  line(1, -16, 7, -22, '#482637', 2);
  box(-4, -25, 17, 4, '#3d2432');
  box(-3, -24, 15, 2, '#b06e3d');
  box(-3, -24, 14, 1, '#f4aa53');
  box(8, -21, 1, 5, '#382636');
  box(5, -18, 7, 10, '#482034');
  box(4, -16, 9, 1, '#5d3638');
  box(6, -15, 5, 5, '#e57427');
  box(6, -15, 4, 4, '#ffd049');
  box(7, -14, 2, 3, '#fffab4');
  box(-3, -3, 7, 3, '#342337');
}

function fence({ box, line }, reverse) {
  for (const y of [-11, -6]) {
    line(-8, y + (reverse ? 4 : -4), 8, y + (reverse ? -4 : 4), '#523030', 4);
    line(-8, y + (reverse ? 4 : -4), 8, y + (reverse ? -4 : 4), '#c17a3a', 2);
    line(-8, y + (reverse ? 4 : -4), 8, y + (reverse ? -4 : 4), '#ffd579');
  }
  const x = -9,
    y = reverse ? 4 : -4;
  box(x - 1, y - 15, 6, 17, '#482e2a');
  box(x, y - 14, 4, 14, '#9a5533');
  box(x, y - 14, 2, 13, '#d9944a');
  box(x, y - 15, 4, 2, '#ffdf83');
  box(x + 2, y - 9, 1, 1, '#583328');
}

function campfire(b) {
  const { line, box, poly } = b;
  for (let i = 0; i < 8; i++) {
    const x = Math.round(Math.cos(i * 0.785) * 9),
      y = Math.round(Math.sin(i * 0.785) * 4);
    b.oval(x, y, 3, 2, '#46313a');
    b.oval(x - 1, y - 1, 2, 1, '#9c8780');
  }
  line(-7, -4, 4, 0, '#6a2d22', 3);
  line(-6, 0, 6, -5, '#8d3c22', 3);
  poly(
    [
      [-6, -4],
      [-4, -11],
      [-2, -8],
      [1, -18],
      [4, -9],
      [6, -12],
      [5, -3],
      [0, -1],
    ],
    '#d64020',
  );
  poly(
    [
      [-4, -5],
      [0, -12],
      [1, -8],
      [4, -9],
      [2, -3],
      [-2, -2],
    ],
    '#ff8e17',
  );
  box(-1, -8, 2, 5, '#ffea4e');
  box(-2, -5, 4, 2, '#fff7a1');
}

const spriteCache = new Map();
export function sprite(kind, seed = 0) {
  const variation = (seed >>> 0) % 24;
  const key = kind + variation;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const ctx = surface(80, 96);
  ctx.translate(40, 88);
  const b = brush(ctx);
  if (kind === 'tree' || kind === 'bush' || kind === 'pine') tree(b, variation, kind);
  if (kind === 'rock') rock(b, variation);
  if (kind === 'flowers') flowers(b, variation);
  if (kind === 'lantern') lantern(b);
  if (kind === 'fire') campfire(b);
  if (kind === 'fence' || kind === 'rail') fence(b, kind === 'rail');
  spriteCache.set(key, ctx.canvas);
  return ctx.canvas;
}

let cottage;
export function houseArt() {
  if (cottage) return cottage;
  const ctx = surface(144, 154);
  ctx.translate(72, 147);
  const { box, line, poly, oval } = brush(ctx);
  const r = random(940);
  const dark = '#322637',
    deep = '#562c2b',
    wood = '#965131',
    oak = '#c07842',
    cream = '#ffdc93';
  // Foundation and half-timbered walls.
  for (let x = -54; x <= 54; x++) {
    const face = x < -6;
    const y = -Math.round(Math.abs(x + 6) * 0.5);
    box(x, y - 47, 1, 50, dark);
    box(x, y - 42, 1, 42, face ? '#df974f' : '#ac693d');
    box(x, y - 37, 1, 29, face ? '#ffdd94' : '#e0a958');
    box(x, y - 7, 1, 8, '#5a4849');
    for (let i = 0; i < 2; i++) {
      const off = y - 7 + i * 4;
      box(x, off, 1, 3, (x + i * 5) % 9 === 0 ? deep : face ? '#a8876a' : '#786365');
      if ((x + i * 5) % 9 !== 0) box(x, off, 1, 1, face ? '#eaba7f' : '#b89165');
    }
    if (r(7) === 0) box(x, y - 12 - r(23), 2, 1, '#ce8951');
  }
  poly(
    [
      [-55, -63],
      [-32, -96],
      [-4, -37],
      [-4, -27],
      [-54, -52],
    ],
    '#edab59',
  );
  poly(
    [
      [-49, -62],
      [-32, -89],
      [-10, -41],
    ],
    '#ffe5a5',
  );
  for (const x of [-53, -39, -22, -7, 8, 29, 50]) {
    const y = -Math.round(Math.abs(x + 6) * 0.5);
    box(x - 2, y - 40, 6, 35, deep);
    box(x - 1, y - 39, 3, 33, wood);
    box(x - 1, y - 37, 1, 31, oak);
  }
  for (const y of [-40, -33, -9]) {
    for (const end of [-54, 54]) {
      const ty = y - (end === 54 ? 30 : 24);
      line(-7, y, end, ty, dark, 4);
      line(-7, y, end, ty, wood, 2);
      line(-7, y, end, ty, oak);
    }
  }
  line(-33, -92, -33, -51, deep, 5);
  line(-32, -91, -32, -51, wood, 3);
  for (let i = 0; i < 2; i++) {
    const x = 11 + i * 22,
      y = -Math.floor((x + 6) * 0.5);
    line(x - 3, y - 24, x - 3, y - 11, dark, 15);
    for (let j = 0; j < 12; j++) {
      const top = y - 23 - Math.floor(j / 2);
      box(x - 2 + j, top, 1, 16, wood);
      box(x - 2 + j, top + 2, 1, 11, j === 5 || j === 6 ? deep : '#ff9129');
      if (j % 6 !== 0 && j % 6 !== 5) {
        box(x - 2 + j, top + 3, 1, 9, '#ffe364');
        box(x - 2 + j, top + 5, 1, 6, '#fff7aa');
      }
      box(x - 2 + j, top + 7, 1, 1, '#925431');
      box(x - 2 + j, top + 14, 1, 2, '#f4ac5b');
    }
    line(x - 4, y - 8, x + 11, y - 15, deep, 3);
    line(x - 4, y - 9, x + 11, y - 16, oak, 2);
  }
  // Arched door, lintel and stone doorstep.
  oval(-31, -35, 10, 9, deep);
  box(-41, -35, 21, 21, deep);
  oval(-31, -34, 8, 8, dark);
  for (let x = -39; x <= -23; x++) {
    const base = -Math.floor(Math.abs(x + 6) * 0.5);
    box(x, -34, 1, base + 35, dark);
    if (x % 4 !== 0) box(x, -36, 1, base + 34, x % 4 === -3 ? '#bc6f36' : '#86412d');
    box(x, base - 10, 1, 2, deep);
  }
  box(-28, -23, 2, 2, '#ffe273');
  box(-28, -23, 1, 1, '#fffaba');
  for (let i = 0; i < 3; i++) {
    const x = -31 - 3 * i,
      y = -11 + i * 3;
    poly(
      [
        [x - 13, y - 4],
        [x - 8, y - 7],
        [x + 11, y + 2],
        [x + 9, y + 6],
        [x + 8, y + 8],
        [x - 12, y - 2],
      ],
      '#624948',
    );
    line(x - 12, y - 5, x + 8, y + 5, '#d2ad7b', 3);
    line(x - 12, y - 5, x + 8, y + 5, '#ffe3a0');
  }
  // Chimney behind ridge, overhanging eaves, rows of half-round tiles.
  box(9, -138, 14, 30, dark);
  box(10, -137, 7, 24, '#b5784e');
  box(17, -137, 5, 24, '#87504a');
  for (let i = 0; i < 5; i++) {
    box(10, -134 + i * 4, 12, 1, deep);
    box(i % 2 ? 12 : 15, -133 + i * 4, 1, 3, wood);
  }
  box(7, -141, 18, 7, dark);
  box(8, -140, 16, 4, '#a4755a');
  box(8, -140, 12, 2, '#dfac78');
  box(11, -140, 9, 1, '#4f3239');
  poly(
    [
      [-35, -101],
      [27, -132],
      [63, -69],
      [63, -60],
      [-1, -28],
      [-8, -31],
    ],
    dark,
  );
  for (let j = 0; j < 4; j++) line(-3, -32 - j * 2, 61, -64 - j * 2, [deep, wood, deep, '#9f3927'][j], 2);
  const reds = ['#a6372a', '#c04026', '#df5424', '#e96329', '#e35720', '#f37b2f'];
  for (let row = 10; row >= 0; row--) {
    for (let col = 0; col < 11; col++) {
      const x = -34 + row * 3 + col * 6,
        y = -99 + row * 5 - col * 3;
      const c = reds[1 + r(4)];
      for (let j = 0; j < 6; j++) {
        const top = y - Math.floor(j / 2),
          len = j === 0 || j === 5 ? 6 : 7;
        box(x + j, top, 1, len + 2, '#812c26');
        box(x + j, top, 1, len, j === 5 ? '#b03620' : c);
        if (j < 4) box(x + j, top + len - 2, 1, 1, r(4) === 0 ? '#ffac47' : '#f4802e');
      }
    }
  }
  for (const [x, y] of [
    [-63, -58],
    [-3, -33],
  ]) {
    line(-35, -101, x, y, dark, 7);
    line(-34, -100, x + 1, y, '#753a26', 5);
    line(-33, -100, x + 2, y, '#cb6431', 3);
    line(-33, -101, x + 2, y - 1, '#ff9c42');
  }
  line(-35, -102, 27, -133, dark, 5);
  line(-35, -101, 27, -132, '#d34721', 4);
  line(-35, -101, 27, -132, '#ffab49', 2);
  for (let i = 0; i < 10; i++) box(i * 6 - 34, -100 - i * 3, 2, 3, '#952b22');
  for (const [x, y] of [[-32, -63]]) {
    oval(x, y, 7, 7, deep);
    oval(x, y, 5, 5, '#de7826');
    oval(x, y, 4, 4, '#ffe687');
    box(x, y - 5, 1, 11, wood);
    box(x - 5, y, 11, 1, wood);
  }
  // Light at the entrance and vines.
  box(-17, -34, 7, 10, dark);
  box(-16, -32, 5, 6, '#fd9e32');
  box(-15, -32, 3, 5, '#fff392');
  for (const [x, y] of [
    [-48, -55],
    [-8, -36],
    [47, -57],
    [42, -23],
    [3, -9],
  ]) {
    for (let j = 0; j < 19; j++) {
      const dx = x + r(10) - 5,
        dy = y + r(14);
      box(dx, dy, 3, 4, '#395734');
      box(dx, dy, 2, 2, r(2) ? '#97ac37' : '#719636');
    }
  }
  cottage = ctx.canvas;
  return cottage;
}

const hairstyles = [
  ['#653029', '#ad542e', '#e7883a', '#ffbf58'],
  ['#322031', '#533046', '#814244', '#b8694b'],
  ['#7f4234', '#b46c32', '#edb648', '#ffef9f'],
  ['#402c51', '#64517d', '#ad83bb', '#ebb0d6'],
  ['#1f3142', '#384d65', '#587492', '#89afba'],
  ['#6d3640', '#b33b39', '#ee6740', '#ff9951'],
  ['#585374', '#938899', '#ded5bc', '#fff6cf'],
];
const shirts = [
  ['#154753', '#16746b', '#38b98a', '#9add89'],
  ['#253456', '#3557a4', '#508dd5', '#68d8fb'],
  ['#4a254b', '#803541', '#d64b39', '#ff8649'],
  ['#42275d', '#643e8f', '#a271d0', '#d79aea'],
  ['#593138', '#a45430', '#ee9432', '#ffde75'],
];
const skins = [
  ['#b75940', '#ef9761', '#ffcc8a'],
  ['#95473a', '#c97651', '#eca269'],
  ['#723d3c', '#9b5441', '#c88359'],
  ['#d37457', '#ffad79', '#ffe4aa'],
];

// prettier-ignore
const person = [
 '        ######        ',
 '      ##cdccbb##      ',
 '    ##ddccccccbb##    ',
 '   #cdcccddccccbbb#   ',
 '  #dccddccccccbbbb#   ',
 '  #ccdcccccbbcccbaa#  ',
 ' #cccccbbcbbbcbbbaa#  ',
 ' #bcbbbaaabcbbbaaaa#  ',
 ' #bbbassssabassssaa#  ',
 '  #aastttttattttsa#   ',
 ' #s#stttttttttttts#s# ',
 ' #tsstt##ttttt##tts#  ',
 ' #ssstt##ttttt##tts#  ',
 '  #astt##ttttt##tsa#  ',
 '  #asspptttttttppsa#  ',
 '   #assstttttttssa#   ',
 '    ##asssssssaa##    ',
 '    #rryyyyyyrro#     ',
 '   #arrroooorrra##    ',
 '  #bb##339933##221#   ',
 '  #ak#3244k422#331#   ',
 '  #ak#2233k322#21#    ',
 '   ##s#11kkk11#ts#    ',
 '    #t#bbbybbb#ss#    ',
 '    ##222111122##     ',
 '      #########       ',
];
const playerSprites = new Map();
export function personArt(look, step = 0, blink = false) {
  const key = [look, step, blink].join(',');
  if (playerSprites.has(key)) return playerSprites.get(key);
  const rng = random(look);
  const hair = hairstyles[rng(hairstyles.length)],
    shirt = shirts[rng(shirts.length)],
    skin = skins[rng(skins.length)];
  const scarf = shirts[(shirts.indexOf(shirt) + 1 + rng(4)) % shirts.length];
  const ink = '#211b30';
  const colors = {
    '#': ink,
    a: hair[0],
    b: hair[1],
    c: hair[2],
    d: hair[3],
    s: skin[1],
    t: skin[2],
    p: skin[0],
    1: shirt[0],
    2: shirt[1],
    3: shirt[2],
    4: shirt[3],
    k: '#703c33',
    9: '#fdbd48',
    y: scarf[3],
    o: scarf[1],
    r: scarf[2],
  };
  const ctx = surface(32, 38);
  const { box, line, oval } = brush(ctx);
  ctx.translate(4, 5 + (step ? 0 : 1));
  for (let i = 0; i < 2; i++) {
    const x = 6 + i * 6 + (step === i + 1 ? 2 : step ? -1 : 0),
      y = 25 + (step === i + 1 ? -2 : step ? 1 : 0);
    box(x, y, 5, 5, ink);
    box(x + 1, y + 1, 3, 3, '#593336');
    box(x + 1, y + 2, 3, 1, '#b46c40');
    box(x + 1, y + 4, 5, 2, ink);
    box(x + 2, y + 4, 3, 1, '#8b4a2f');
  }
  // Cloak and scarf tails.
  line(5, 20, 2, 25, ink, 3);
  line(5, 20, 3, 25, shirt[1], 2);
  box(1, 19, 8, 4, ink);
  box(0, 20, 6, 3, scarf[1]);
  box(1, 20, 6, 1, scarf[3]);
  if (rng(4) === 1) {
    oval(4, 3, 4, 4, ink);
    oval(4, 3, 3, 3, hair[1]);
    box(2, 1, 4, 2, hair[2]);
  }
  for (let y = 0; y < person.length; y++) {
    for (let x = 0; x < person[y].length; x++) {
      const ch = person[y][x];
      if (ch === ' ') continue;
      const eye = (x === 7 || x === 8 || x === 14 || x === 15) && y >= 11 && y <= 13;
      box(x, y, 1, 1, eye && blink && y !== 13 ? colors.t : colors[ch]);
    }
  }
  if (!blink) {
    box(7, 11, 1, 1, '#fffcda');
    box(14, 11, 1, 1, '#fffcda');
  }
  const style = rng(5);
  if (style === 0 || style === 1) {
    line(7, 4, 1, -3, ink, 3);
    line(7, 4, 1, -3, scarf[2], 2);
    box(3, -1, 1, 2, scarf[3]);
    box(5, 4, 3, 2, '#ffa730');
    box(6, 4, 1, 1, '#ffe086');
  } else if (style === 2) {
    box(3, 4, 5, 2, scarf[2]);
    box(4, 3, 2, 4, scarf[3]);
    box(5, 4, 2, 2, '#ffdd68');
    line(17, 4, 20, 2, hair[1], 2);
  } else if (style === 3) {
    line(12, 1, 16, -2, ink, 2);
    line(12, 2, 15, -1, hair[2], 2);
    box(14, 2, 8, 3, hair[1]);
    box(14, 2, 7, 1, hair[2]);
  } else {
    box(2, 6, 17, 2, scarf[1]);
    box(3, 6, 15, 1, scarf[2]);
    box(5, 5, 2, 3, '#ffce58');
  }
  if (playerSprites.size > 240) playerSprites.clear();
  playerSprites.set(key, ctx.canvas);
  return ctx.canvas;
}

// Hand-lettered title. The expanded silhouettes form the outline and bevel.
// prettier-ignore
const glyphs = {
  G:['011111110','110000011','110000001','110000000','110000000','110011111','110000110','110000110','110000110','110000110','011111100'],
  I:['1111','0110','0110','0110','0110','0110','0110','0110','0110','0110','1111'],
  T:['11111111','10011001','10011001','00011000','00011000','00011000','00011000','00011000','00011000','00011000','00111100'],
  E:['11111111','01100001','01100001','01100000','01100100','01111100','01100100','01100000','01100001','01100001','11111111'],
  R:['11111110','01100011','01100011','01100011','01100011','01111110','01101100','01100110','01100110','01100011','11100011'],
  N:['111000111','011000010','011100010','010110010','010110010','010011010','010011010','010001110','010000110','010000110','111000010'],
  A:['000111000','000111000','001101100','001101100','001101100','011000110','011111110','011000110','110000011','110000011','110000011']
};
export function paintTitle(canvas) {
  canvas.width = 258;
  canvas.height = 59;
  const ctx = canvas.getContext('2d');
  const { box, line, oval, poly } = brush(ctx);
  // Border foliage.
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(129, 0);
    ctx.scale(s, 1);
    const dark = '#172734';
    for (const [x, y, a, d] of [
      [89, 37, 17, 7],
      [99, 39, 19, 0],
      [100, 36, 21, -7],
      [96, 31, 14, -13],
      [96, 24, 8, -16],
    ]) {
      for (let p = 0; p < 2; p++) {
        const margin = p ? 0 : 2;
        const path = [
          [x, y + 3 + margin],
          [x + 2, y - 3 - margin],
          [x + a * 0.6, y + d - 4 - margin],
          [x + a + margin, y + d - 3 - margin],
          [x + a - 3, y + d + 2 + margin],
          [x + a / 2, y + d + 5 + margin],
        ];
        poly(
          path.map((q) => q.map(Math.round)),
          p ? '#1b6852' : dark,
        );
      }
      line(x + 2, y, x + a - 3, y + d - 2, '#4bae58', 3);
      line(x + 4, y - 1, x + a - 3, y + d - 3, '#badd60', 1);
    }
    box(97, 33, 5, 4, dark);
    box(98, 33, 3, 3, '#f8a346');
    for (const [x, y, size] of [
      [118, 15, 4],
      [89, 5, 2],
      [79, 51, 2],
      [123, 42, 1],
    ]) {
      box(x - size, y, size * 2 + 1, 1, '#ffe073');
      box(x, y - size, 1, size * 2 + 1, '#fff1a3');
      box(x - 1, y - 1, 3, 3, '#ffdc58');
      box(x, y, 1, 1, '#ffffee');
    }
    ctx.restore();
  }
  const pixels = [];
  let x = 29;
  for (const ch of 'GITERNIA') {
    const glyph = glyphs[ch];
    const top = ch === 'G' ? 5 : 9;
    for (let j = 0; j < 11; j++)
      for (let i = 0; i < glyph[j].length; i++) {
        if (glyph[j][i] === '1') pixels.push([x + i * 3, Math.round(top + j * (ch === 'G' ? 3.5 : 3))]);
      }
    x += (glyph[0].length + 1) * 3;
  }
  for (const [margin, dy, c] of [
    [4, 4, '#192333'],
    [4, 1, '#192333'],
    [3, 4, '#542831'],
    [2, 3, '#95432a'],
    [2, 0, '#4e2531'],
    [1, 0, '#b65b24'],
  ]) {
    for (const [px, py] of pixels) box(px - margin, py - margin + dy, 3 + margin * 2, 4 + margin * 2, c);
  }
  for (const [px, py] of pixels) {
    box(
      px,
      py,
      3,
      4,
      py < 15 ? '#fff8bf' : py < 21 ? '#ffe88a' : py < 28 ? '#ffd269' : py < 35 ? '#ffb648' : '#ff9833',
    );
    box(px, py, 1, 4, py < 22 ? '#fff9b2' : '#ffde6c');
    if (py <= 9) box(px, py, 3, 1, '#fffce1');
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 44; i++) {
      box(128 + s * (i + 6), 49, 1, 2, '#4f2a27');
      box(128 + s * (i + 6), 48, i < 31 ? 1 : 0, 1, '#ffc748');
    }
  }
  oval(128, 49, 6, 6, '#1d2937');
  for (const [r, c] of [
    [6, '#ffd463'],
    [4, '#733732'],
    [3, '#24ceb0'],
  ])
    poly(
      [
        [128, 49 - r],
        [128 + r, 49],
        [128, 50 + r],
        [128 - r, 49],
      ],
      c,
    );
  box(127, 47, 2, 2, '#fffcb4');
}
