'use strict';
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const MAX = 1024, { clamp } = Color;
const native = msg => window.webkit.messageHandlers.pixel.postMessage(msg);

/* ---------- pixel icons ---------- */
const INK = { '#': '#2a2433', o: '#f2c14e', w: '#fffaf0', r: '#c93f33', b: '#5b9bd5' };
const ICONS = {
  pencil: '.........##.|........#rr#|.......#orr#|......#ooo#.|.....#ooo#..|....#ooo#...|...#ooo#....|..#ooo#.....|.#wwo#......|.#ww#.......|.###........|............',
  eraser: '............|......####..|.....#rrrr#.|....#rrrrrr#|...#wrrrrr#.|..#wwwrrr#..|.#wwwwwr#...|.#wwwww#....|..#www#.....|...###......|............|.##########.',
  fill: '....##......|...#..#.....|...#.##.....|...##ww#....|..##wwww#...|.#wwwwwww#..|#bbbbbbbbb#.|.#bbbbbbb#b#|..#bbbbb#.b#|...#bbb#..b#|....###...b#|..........#.',
  picker: '........###.|.......#rrr#|.....##rrrr#|......#rrr#.|.....#w###..|....#ww##...|...#ww#.#...|..#bw#......|.#bb#.......|.#b#........|#.#.........|............',
  line: '..........##|.........###|........###.|.......###..|......###...|.....###....|....###.....|...###......|..###.......|.###........|###.........|##..........',
  rect: '............|############|############|##........##|##........##|##........##|##........##|##........##|##........##|############|############|............',
  ellipse: '....####....|..########..|.###....###.|.##......##.|##........##|##........##|##........##|##........##|.##......##.|.###....###.|..########..|....####....',
  gradient: '############|#rrrrrrrrrr#|#rrrrrrrrrr#|#rorrrorrro#|#rrrorrrorr#|#orororororo|#rorororoor#|#ooroooroor#|#ooooroooro#|#oooooooooo#|#oooooooooo#|############',
  select: '###.####.###|#..........#|#..........#|............|#..........#|#..........#|#..........#|#..........#|............|#..........#|#..........#|###.####.###',
  move: '.....##.....|....####....|...######...|.....##.....|..#..##..#..|.##########.|.##########.|..#..##..#..|.....##.....|...######...|....####....|.....##.....',
  hand: '....#.##....|...#w#w#w#..|...#w#w#w##.|...#w#w#w#w#|.#.#w#w#w#w#|#w##wwwwwww#|#ww#wwwwwww#|.#wwwwwwwww#|..#wwwwwwww#|...#wwwwww#.|....#wwwww#.|.....#####..',
  eye: '..........|..........|...####...|..#wwww#..|.#ww##ww#.|.#ww##ww#.|..#wwww#..|...####...|..........|..........',
  shut: '..........|..........|..........|..........|.#......#.|..#....#..|...####...|..#....#..|..........|..........'
};
function icon(name) {
  const rows = ICONS[name].split('|'), c = el('canvas', { width: rows.length, height: rows.length }), g = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (INK[ch] && x < rows.length) { g.fillStyle = INK[ch]; g.fillRect(x, y, 1, 1); } }));
  return c;
}

/* ---------- document ----------
   Layer pixels are Uint32Arrays that are never changed once committed, so an
   undo step is only a list of references. */
const pack = hex => { const [r, g, b] = Color.rgb(hex); return (255 << 24 | b << 16 | g << 8 | r) >>> 0; };
const unpack = v => '#' + [v & 255, v >> 8 & 255, v >> 16 & 255].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
let nextId = 1;
const newLayer = (name, data, visible = true, opacity = 1) => ({ id: nextId++, name, visible, opacity, data });
let doc, state = {}, savedState = state, undoStack = [], redoStack = [], file = { path: null, name: 'Untitled' };
const caches = new Map(); // layer id -> { canvas, src }
let floating = null;      // moved/pasted pixels that still sit "above" their layer

const layer = () => doc.layers[doc.active];
const snap = () => ({ w: doc.w, h: doc.h, active: doc.active, sel: doc.sel, layers: doc.layers.map(l => ({ ...l })), state });
const restore = s => { doc = { w: s.w, h: s.h, active: s.active, sel: s.sel, layers: s.layers.map(l => ({ ...l })) }; state = s.state; };
function commit(before) {
  undoStack.push(before);
  const keep = clamp(Math.floor(256e6 / (doc.w * doc.h * 4)), 10, 100);
  while (undoStack.length > keep) undoStack.shift();
  redoStack = []; state = {}; refresh();
}
function edit(fn) { const before = snap(); if (fn() !== false) commit(before); }
function timeTravel(from, to) {
  if (!from.length) return;
  const old = [doc.w, doc.h]; to.push(snap()); restore(from.pop()); floating = null; refresh();
  if (old[0] !== doc.w || old[1] !== doc.h) fit();
}
let savedPalette = null; // the palette is saved with the project but is not part of undo
const isDirty = () => state !== savedState || palette.join() !== savedPalette;
function setDoc(w, h, layers, f, active = layers.length - 1) {
  doc = { w, h, layers, active, sel: null }; file = f; floating = null;
  undoStack = []; redoStack = []; state = savedState = {}; savedPalette = palette.join(); refresh(); fit();
}

/* ---------- selection helpers ---------- */
const clipSel = s => { const x = Math.max(0, s.x), y = Math.max(0, s.y); return { x, y, w: Math.min(doc.w, s.x + s.w) - x, h: Math.min(doc.h, s.y + s.h) - y }; };
const area = () => doc.sel ? clipSel(doc.sel) : { x: 0, y: 0, w: doc.w, h: doc.h };
const inArea = (a, x, y) => x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h;
function grab(data, a) { const p = new Uint32Array(a.w * a.h); for (let y = 0; y < a.h; y++) p.set(data.subarray((a.y + y) * doc.w + a.x, (a.y + y) * doc.w + a.x + a.w), y * a.w); return p; }
function wipe(data, a) { for (let y = a.y; y < a.y + a.h; y++) data.fill(0, y * doc.w + a.x, y * doc.w + a.x + a.w); }
function blit(data, W, H, p, w, h, dx, dy) { for (let y = Math.max(0, -dy); y < h && y + dy < H; y++) for (let x = Math.max(0, -dx); x < w && x + dx < W; x++) { const v = p[y * w + x]; if (v >>> 24) data[(y + dy) * W + x + dx] = v; } }

// Pick up the selection (or keep holding what is already picked up).
function lift() {
  const L = layer(), s = doc.sel;
  if (floating && floating.result === L.data && (s ? s.x === floating.x && s.y === floating.y && s.w === floating.w && s.h === floating.h : floating.whole)) return;
  const a = area(), base = L.data.slice(), pix = grab(L.data, a);
  wipe(base, a);
  floating = { pix, base, x: a.x, y: a.y, w: a.w, h: a.h, whole: !s, result: L.data };
}
function dropAt(x, y) {
  const f = floating; f.x = x; f.y = y; f.result = f.base.slice();
  blit(f.result, doc.w, doc.h, f.pix, f.w, f.h, x, y);
  layer().data = f.result; if (!f.whole) doc.sel = { x, y, w: f.w, h: f.h };
}
function pasteFloat(pix, w, h) {
  floating = { pix, base: layer().data, w, h, whole: false };
  dropAt(Math.floor((doc.w - w) / 2), Math.floor((doc.h - h) / 2)); setTool('move');
}

/* ---------- drawing primitives ---------- */
function lineTo(x0, y0, x1, y1, f) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  for (let e = dx + dy; ;) { f(x0, y0); if (x0 === x1 && y0 === y1) return; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
function ellipsePts(x0, y0, x1, y1, f) {
  let a = Math.abs(x1 - x0), b = Math.abs(y1 - y0), b1 = b & 1, dx = 4 * (1 - a) * b * b, dy = 4 * (b1 + 1) * a * a, err = dx + dy + b1 * a * a;
  if (x0 > x1) { x0 = x1; x1 += a; }
  if (y0 > y1) y0 = y1;
  y0 += (b + 1) >> 1; y1 = y0 - b1; const a8 = 8 * a * a, b8 = 8 * b * b;
  do {
    f(x1, y0); f(x0, y0); f(x0, y1); f(x1, y1);
    const e2 = 2 * err;
    if (e2 <= dy) { y0++; y1--; err += dy += a8; }
    if (e2 >= dx || 2 * err > dy) { x0++; x1--; err += dx += b8; }
  } while (x0 <= x1);
  while (y0 - y1 <= b) { f(x0 - 1, y0); f(x1 + 1, y0++); f(x0 - 1, y1); f(x1 + 1, y1--); }
}
function stamp(data, a, x, y, size, v) {
  const o = (size - 1) >> 1;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const px = x - o + i, py = y - o + j, mx = doc.w - 1 - px, my = doc.h - 1 - py;
    const put = (X, Y) => { if (inArea(a, X, Y)) data[Y * doc.w + X] = v; };
    put(px, py); if (opt.mirrorX) put(mx, py); if (opt.mirrorY) put(px, my); if (opt.mirrorX && opt.mirrorY) put(mx, my);
  }
}
function region(data, a, x, y, everywhere) { // indexes of same-colored pixels
  const W = doc.w, target = data[y * W + x], out = [];
  if (everywhere) { for (let j = a.y; j < a.y + a.h; j++) for (let i = a.x; i < a.x + a.w; i++) if (data[j * W + i] === target) out.push(j * W + i); return out; }
  const seen = new Uint8Array(data.length), stack = [y * W + x]; seen[stack[0]] = 1;
  while (stack.length) {
    const p = stack.pop(), px = p % W, py = (p - px) / W; out.push(p);
    for (const [i, j] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]]) { const q = j * W + i; if (inArea(a, i, j) && !seen[q] && data[q] === target) { seen[q] = 1; stack.push(q); } }
  }
  return out;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function paintGradient(data, cells, colors, p0, p1) {
  const v = colors.map(pack), dx = p1.x - p0.x, dy = p1.y - p0.y, len = dx * dx + dy * dy || 1;
  for (const c of cells) {
    const x = c % doc.w, y = (c - x) / doc.w, t = clamp(((x - p0.x) * dx + (y - p0.y) * dy) / len);
    let i;
    if (opt.dither) { const f = t * (v.length - 1); i = Math.floor(f); if (f - i > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16) i++; }
    else i = Math.min(v.length - 1, Math.floor(t * v.length));
    data[c] = v[i];
  }
}

/* ---------- tools ---------- */
const TOOLS = {
  pencil: ['Pencil', 'B', 'Draw pixel by pixel. Right click draws with the second color.'], eraser: ['Eraser', 'E', 'Rub pixels out to see-through.'],
  fill: ['Fill', 'G', 'Pour color into an area.'], picker: ['Color picker', 'I', 'Take a color from the art. Or hold Option with any drawing tool.'],
  line: ['Line', 'L', 'Hold Shift for straight and diagonal lines.'], rect: ['Rectangle', 'R', 'Hold Shift for a square.'],
  ellipse: ['Circle', 'C', 'Hold Shift for a perfect circle.'], gradient: ['Gradient', 'D', 'Drag across an area to fill it with the gradient you chose on the right.'],
  select: ['Select', 'M', 'Drag a box, then move, copy, flip or crop it.'], move: ['Move', 'V', 'Move the selection or the whole layer. Arrow keys nudge.'],
  hand: ['Pan', 'H', 'Slide the view around. Or hold Space, or scroll.']
};
const opt = { size: 1, filled: false, everywhere: false, dither: true, mirrorX: false, mirrorY: false, grid: true };
let tool = 'pencil', primary = '#D9483B', secondary = '#2A9D8F', hsv = Color.hexToHsv(primary), base = primary;
let scheme = 'mix', count = 5, gradId = 'shade', gradList = [];
let palette = ['#1A1C2C', '#5D275D', '#B13E53', '#EF7D57', '#FFCD75', '#A7F070', '#38B764', '#257179', '#29366F', '#3B5DC9', '#41A6F6', '#73EFF7', '#F4F4F4', '#94B0C2', '#566C86', '#333C57'];

function setTool(t) { tool = t; renderTools(); draw(); }
function renderTools() {
  document.querySelectorAll('#tools button').forEach(b => { b.classList.toggle('on', b.dataset.tool === tool); b.setAttribute('aria-pressed', b.dataset.tool === tool); });
  const box = $('#options'); box.textContent = '';
  const check = (key, label, tip) => { const i = el('input', { type: 'checkbox', checked: opt[key], onchange: () => { opt[key] = i.checked; draw(); } }), r = el('label', { className: 'row' }, i, label); r.dataset.tip = tip; box.append(r); };
  if (['pencil', 'eraser', 'line', 'rect', 'ellipse'].includes(tool)) {
    const out = el('output', { textContent: opt.size }), r = el('input', { type: 'range', min: 1, max: 16, value: opt.size, oninput: () => { opt.size = +r.value; out.textContent = opt.size; draw(); } });
    const row = el('label', { className: 'row' }, 'Size', r, out); row.dataset.tip = 'Brush size|Keys: [ and ]'; box.append(row);
    if (tool === 'rect' || tool === 'ellipse') check('filled', 'Filled in', 'Filled in|Fill the shape instead of drawing its outline.');
    check('mirrorX', 'Mirror ↔', 'Mirror sideways|Copies each stroke to the other side. Good for faces.'); check('mirrorY', 'Mirror ↕', 'Mirror up and down|Copies each stroke above and below.');
  } else if (tool === 'fill') check('everywhere', 'All of this color', 'All of this color|Recolors every matching pixel on the layer, even ones that do not touch.');
  else if (tool === 'gradient') { check('dither', 'Dither', 'Dither|Mixes the steps with a checker pattern, the classic pixel art blend.'); box.append(el('p', { className: 'row', textContent: 'Fills the area you start in.' })); }
  else box.append(el('p', { className: 'row', textContent: TOOLS[tool][2] }));
}

/* ---------- view ---------- */
const view = $('#view'), ctx = view.getContext('2d'), comp = el('canvas'), cctx = comp.getContext('2d');
const ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64];
let zoom = 12, ox = 0, oy = 0, hover = null, op = null, queued = false, space = false;
const checks = (() => { const c = el('canvas', { width: 16, height: 16 }), g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#dcd9e2'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8); return c; })();
function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } }
function layerCanvas(l) {
  let c = caches.get(l.id);
  if (!c || c.canvas.width !== doc.w || c.canvas.height !== doc.h) caches.set(l.id, c = { canvas: el('canvas', { width: doc.w, height: doc.h }) });
  if (c.src !== l.data) { c.canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(l.data.buffer), doc.w, doc.h), 0, 0); c.src = l.data; }
  return c.canvas;
}
function composite() {
  if (comp.width !== doc.w || comp.height !== doc.h) { comp.width = doc.w; comp.height = doc.h; }
  cctx.clearRect(0, 0, doc.w, doc.h);
  for (const l of doc.layers) if (l.visible) { cctx.globalAlpha = l.opacity; cctx.drawImage(layerCanvas(l), 0, 0); }
  cctx.globalAlpha = 1; return comp;
}
function paint() {
  const r = window.devicePixelRatio || 1, W = view.clientWidth, H = view.clientHeight;
  if (view.width !== Math.round(W * r) || view.height !== Math.round(H * r)) { view.width = Math.round(W * r); view.height = Math.round(H * r); }
  ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H); ctx.imageSmoothingEnabled = false;
  const w = doc.w * zoom, h = doc.h * zoom;
  ctx.fillStyle = '#1e1b26'; ctx.fillRect(ox - 4, oy - 4, w + 12, h + 12); ctx.fillStyle = '#2a2433'; ctx.fillRect(ox - 4, oy - 4, w + 8, h + 8);
  ctx.save(); ctx.translate(ox, oy); ctx.fillStyle = ctx.createPattern(checks, 'repeat'); ctx.fillRect(0, 0, w, h);
  ctx.drawImage(composite(), 0, 0, w, h);
  if (opt.grid && zoom >= 6) {
    const X0 = Math.max(0, Math.floor(-ox / zoom)), X1 = Math.min(doc.w, Math.ceil((W - ox) / zoom)), Y0 = Math.max(0, Math.floor(-oy / zoom)), Y1 = Math.min(doc.h, Math.ceil((H - oy) / zoom));
    for (let x = X0; x <= X1; x++) { ctx.fillStyle = x % 8 ? 'rgba(42,36,51,.16)' : 'rgba(42,36,51,.5)'; ctx.fillRect(x * zoom, 0, 1, h); }
    for (let y = Y0; y <= Y1; y++) { ctx.fillStyle = y % 8 ? 'rgba(42,36,51,.16)' : 'rgba(42,36,51,.5)'; ctx.fillRect(0, y * zoom, w, 1); }
  }
  if (['pencil', 'eraser', 'line', 'rect', 'ellipse'].includes(tool)) {
    ctx.fillStyle = 'rgba(201,63,51,.8)';
    if (opt.mirrorX) ctx.fillRect(w / 2 - 1, 0, 2, h);
    if (opt.mirrorY) ctx.fillRect(0, h / 2 - 1, w, 2);
  }
  const box = (x, y, bw, bh, dash) => {
    ctx.lineWidth = 2; ctx.setLineDash([]); ctx.strokeStyle = '#fff'; ctx.strokeRect(x * zoom, y * zoom, bw * zoom, bh * zoom);
    ctx.strokeStyle = '#2a2433'; if (dash) { ctx.setLineDash([6, 6]); ctx.strokeRect(x * zoom, y * zoom, bw * zoom, bh * zoom); } else ctx.strokeRect(x * zoom - 2, y * zoom - 2, bw * zoom + 4, bh * zoom + 4);
    ctx.setLineDash([]);
  };
  if (doc.sel) box(doc.sel.x, doc.sel.y, doc.sel.w, doc.sel.h, true);
  if (op && op.type === 'gradient') { const c = p => [(p.x + .5) * zoom, (p.y + .5) * zoom]; for (const [cw, s] of [[5, '#2a2433'], [2, '#fff']]) { ctx.lineWidth = cw; ctx.strokeStyle = s; ctx.beginPath(); ctx.moveTo(...c(op.start)); ctx.lineTo(...c(op.last)); ctx.stroke(); } }
  else if (hover && !op && !space && !['hand', 'move', 'select'].includes(tool)) {
    const n = ['pencil', 'eraser', 'line', 'rect', 'ellipse'].includes(tool) ? opt.size : 1, o = (n - 1) >> 1;
    if (hover.x >= 0 && hover.y >= 0 && hover.x < doc.w && hover.y < doc.h) box(hover.x - o, hover.y - o, n, n);
  }
  ctx.restore();
  view.style.cursor = space || tool === 'hand' ? (op ? 'grabbing' : 'grab') : tool === 'move' ? 'move' : 'crosshair';
  $('#pos').textContent = hover ? `X ${hover.x}  Y ${hover.y}` : '';
}
function setZoom(z, cx = view.clientWidth / 2, cy = view.clientHeight / 2) {
  z = clamp(z, ZOOMS[0], 64); ox = Math.round(cx - (cx - ox) / zoom * z); oy = Math.round(cy - (cy - oy) / zoom * z); zoom = z; showZoom();
}
const showZoom = () => { $('#zoom').textContent = Math.round(zoom * 100) + '%'; draw(); };
const stepZoom = d => setZoom(d > 0 ? ZOOMS.find(z => z > zoom + 0.01) || 64 : ZOOMS.findLast(z => z < zoom - 0.01) || ZOOMS[0]);
function fit() {
  const W = view.clientWidth, H = view.clientHeight, m = Math.min((W - 48) / doc.w, (H - 48) / doc.h);
  zoom = m >= 1 ? Math.min(40, Math.floor(m)) : Math.max(ZOOMS[0], m);
  ox = Math.round((W - doc.w * zoom) / 2); oy = Math.round((H - doc.h * zoom) / 2); showZoom();
}

/* ---------- pointer ---------- */
const at = e => { const r = view.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left - ox) / zoom), y: Math.floor((e.clientY - r.top - oy) / zoom) }; };
function pickAt(p, second) {
  if (!inArea({ x: 0, y: 0, w: doc.w, h: doc.h }, p.x, p.y)) return;
  const d = composite().getContext('2d').getImageData(p.x, p.y, 1, 1).data;
  if (d[3]) setColor(unpack(d[0] | d[1] << 8 | d[2] << 16), { second });
}
view.addEventListener('contextmenu', e => e.preventDefault());
view.addEventListener('pointerdown', e => {
  if (op || e.button > 2) return;
  if (document.activeElement !== document.body) document.activeElement.blur();
  view.setPointerCapture(e.pointerId);
  const p = at(e), second = e.button === 2 || e.ctrlKey, L = layer();
  if (space || tool === 'hand' || e.button === 1) { op = { type: 'pan', cx: e.clientX, cy: e.clientY, ox, oy }; return draw(); }
  if (tool === 'picker' || (e.altKey && !['select', 'move'].includes(tool))) { op = { type: 'pick', second }; return pickAt(p, second); }
  if (!L.visible && tool !== 'select') return toast('This layer is hidden. Click its eye to show it.');
  const s = doc.sel;
  if (tool === 'move' || (tool === 'select' && s && inArea(s, p.x, p.y))) {
    if (s && (clipSel(s).w < 1 || clipSel(s).h < 1) && !(floating && floating.result === L.data)) return;
    op = { type: 'move', before: snap(), start: p, last: p, moved: false }; lift(); op.fx = floating.x; op.fy = floating.y; return;
  }
  if (tool === 'select') { op = { type: 'select', before: snap(), start: p, last: p, moved: false }; doc.sel = null; return draw(); }
  const a = area(), inside = inArea(a, p.x, p.y);
  if (s && !inside) toast('Only the selected area can be drawn on. Press Esc to deselect.');
  const v = tool === 'eraser' ? 0 : pack(second ? secondary : primary);
  if (tool === 'fill') {
    if (inside) edit(() => { const cells = region(L.data, a, p.x, p.y, opt.everywhere); if (L.data[p.y * doc.w + p.x] === v) return false; L.data = L.data.slice(); for (const c of cells) L.data[c] = v; });
    return;
  }
  if (tool === 'gradient' && !inside) return;
  const from = L.data;
  op = { type: tool, before: snap(), from, data: from.slice(), start: p, last: p, v, a };
  if (tool === 'gradient') op.cells = doc.sel ? Array.from({ length: a.w * a.h }, (_, i) => (a.y + Math.floor(i / a.w)) * doc.w + a.x + i % a.w) : region(from, a, p.x, p.y);
  L.data = op.data; stroke(p, e.shiftKey);
});
function snapPoint(s, p, kind) {
  const dx = p.x - s.x, dy = p.y - s.y, m = Math.max(Math.abs(dx), Math.abs(dy));
  if (kind !== 'line' && kind !== 'gradient') return { x: s.x + (dx < 0 ? -m : m), y: s.y + (dy < 0 ? -m : m) };
  if (Math.abs(dx) > 2 * Math.abs(dy)) return { x: p.x, y: s.y };
  if (Math.abs(dy) > 2 * Math.abs(dx)) return { x: s.x, y: p.y };
  return { x: s.x + Math.sign(dx) * m, y: s.y + Math.sign(dy) * m };
}
function stroke(p, shift) {
  const { data, a, v, start: s } = op, dot = (x, y) => stamp(data, a, x, y, opt.size, v);
  if (op.type === 'pencil' || op.type === 'eraser') lineTo(op.last.x, op.last.y, p.x, p.y, dot);
  else {
    if (shift) p = snapPoint(s, p, op.type);
    data.set(op.from);
    const x0 = Math.min(s.x, p.x), x1 = Math.max(s.x, p.x), y0 = Math.min(s.y, p.y), y1 = Math.max(s.y, p.y);
    if (op.type === 'line') lineTo(s.x, s.y, p.x, p.y, dot);
    else if (op.type === 'rect') {
      for (let x = x0; x <= x1; x++) { dot(x, y0); dot(x, y1); }
      for (let y = y0; y <= y1; y++) { dot(x0, y); dot(x1, y); }
      if (opt.filled) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) stamp(data, a, x, y, 1, v);
    } else if (op.type === 'ellipse') {
      const rows = new Map();
      ellipsePts(x0, y0, x1, y1, (x, y) => { dot(x, y); const r = rows.get(y) || [x, x]; rows.set(y, [Math.min(r[0], x), Math.max(r[1], x)]); });
      if (opt.filled) for (const [y, [l, r]] of rows) for (let x = l; x <= r; x++) stamp(data, a, x, y, 1, v);
    } else if (op.type === 'gradient') paintGradient(data, op.cells, activeGrad().colors, s, p);
  }
  op.last = p; const c = caches.get(layer().id); if (c) c.src = null; draw();
}
view.addEventListener('pointermove', e => {
  const p = at(e); hover = p;
  if (!op) return draw();
  if (op.type === 'pan') { ox = op.ox + e.clientX - op.cx; oy = op.oy + e.clientY - op.cy; }
  else if (op.type === 'pick') pickAt(p, op.second);
  else if (op.type === 'move') { if (p.x !== op.last.x || p.y !== op.last.y) { op.moved = true; op.last = p; dropAt(op.fx + p.x - op.start.x, op.fy + p.y - op.start.y); } }
  else if (op.type === 'select') {
    if (p.x !== op.start.x || p.y !== op.start.y) op.moved = true;
    if (op.moved) {
      const q = { x: clamp(p.x, 0, doc.w - 1), y: clamp(p.y, 0, doc.h - 1) }, s = { x: clamp(op.start.x, 0, doc.w - 1), y: clamp(op.start.y, 0, doc.h - 1) };
      doc.sel = { x: Math.min(s.x, q.x), y: Math.min(s.y, q.y), w: Math.abs(q.x - s.x) + 1, h: Math.abs(q.y - s.y) + 1 };
    }
  } else stroke(p, e.shiftKey);
  draw();
});
function endOp(e) {
  if (!op) return;
  const o = op; op = null;
  if (o.type === 'move') { if (o.moved) commit(o.before); else if (tool === 'select') doc.sel = null; }
  else if (o.before && o.type !== 'select') {
    if (o.data.some((v, i) => v !== o.from[i])) commit(o.before); else layer().data = o.from;
  }
  draw();
}
view.addEventListener('pointerup', endOp); view.addEventListener('pointercancel', endOp);
view.addEventListener('pointerleave', () => { if (!op) { hover = null; draw(); } });
view.addEventListener('wheel', e => {
  e.preventDefault(); if (op) return;
  const r = view.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) setZoom(zoom * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
  else { ox = clamp(ox - e.deltaX, 40 - doc.w * zoom, view.clientWidth - 40); oy = clamp(oy - e.deltaY, 40 - doc.h * zoom, view.clientHeight - 40); draw(); }
}, { passive: false });
let pinch = 1;
document.addEventListener('gesturestart', e => { e.preventDefault(); pinch = zoom; });
document.addEventListener('gesturechange', e => { e.preventDefault(); const r = view.getBoundingClientRect(); if (!op) setZoom(pinch * e.scale, e.clientX - r.left, e.clientY - r.top); });

/* ---------- color ---------- */
// keepBase: picking a suggested color leaves the suggestions as they are.
function setColor(hex, { second = false, keepBase = false, from = null } = {}) {
  if (second) secondary = hex;
  else { primary = hex; const n = from || Color.hexToHsv(hex); if (!from && (!n.s || !n.v)) n.h = hsv.h; hsv = n; if (!keepBase) base = hex; }
  renderColor();
}
const activeGrad = () => gradList.find(g => g.id === gradId);
const tips = new WeakMap();
function swatch(hex, tip, label) {
  const b = el('button', { className: 'swatch' + (hex === primary ? ' cur' : '') }); b.style.background = hex; b.setAttribute('aria-label', label + ' ' + hex); tips.set(b, tip); return b;
}
const pickable = (b, hex) => { b.onclick = () => setColor(hex, { keepBase: true }); b.oncontextmenu = e => { e.preventDefault(); setColor(hex, { second: true }); }; return b; };
const cap = s => s[0].toUpperCase() + s.slice(1);
function renderColor() {
  $('#chip1').style.background = primary; $('#chip2').style.background = secondary;
  if (document.activeElement !== $('#hex')) $('#hex').value = primary;
  $('#rgb').textContent = 'RGB ' + Color.rgb(primary).join(' ');
  const found = Color.matches(base, scheme, count), box = $('#matches');
  hideTip(); box.replaceChildren(...found.map(m => pickable(swatch(m.hex, { title: m.label, colors: [m.hex], text: m.tip }, m.label), m.hex)));
  $('#basechip').style.background = base;
  tips.set($('#basechip'), { title: `${cap(Color.name(base))} goes well with`, colors: found.map(m => m.hex), labels: found.map(m => m.label), text: `Matched to ${base}. Hover a color below to see how to use it.` });
  $('#rebase').hidden = primary === base; $('#count').textContent = count; $('#less').disabled = count <= 2; $('#more').disabled = count >= 5;
  gradList = Color.gradients(base, secondary, count);
  $('#grads').replaceChildren(...gradList.map(g => {
    const tip = { title: g.label, colors: g.colors, text: g.tip }, strip = el('div', { className: 'strip' }, ...g.colors.map(c => pickable(swatch(c, tip, g.label), c)));
    const use = el('button', { className: 'use' + (g.id === gradId ? ' on' : ''), textContent: 'Use', onclick: () => { gradId = g.id; setTool('gradient'); renderColor(); } }); use.setAttribute('aria-label', 'Use gradient: ' + g.label); tips.set(use, { title: 'Draw with this gradient', text: 'Then drag across the area you want to fill.' });
    const add = el('button', { className: 'use', textContent: '+', onclick: () => addToPalette(g.colors) }); add.setAttribute('aria-label', 'Add to palette: ' + g.label); tips.set(add, { title: 'Add these colors to the palette' });
    return el('div', { className: 'grad' }, strip, add, use);
  }));
  renderPalette(); drawWheel(found);
}
function renderPalette() {
  $('#palette').replaceChildren(...palette.map((c, i) => {
    const b = swatch(c, { title: cap(Color.name(c)), colors: [c], text: 'Click to use. Option-click to remove.' }, Color.name(c));
    b.onclick = e => { if (e.altKey) { palette.splice(i, 1); renderPalette(); status(); } else setColor(c); };
    b.oncontextmenu = e => { e.preventDefault(); setColor(c, { second: true }); }; return b;
  }));
}
function addToPalette(colors) {
  const add = colors.filter((c, i) => !palette.includes(c) && colors.indexOf(c) === i);
  if (!add.length) return toast('Already in the palette.');
  if (palette.length + add.length > 64) return toast('The palette is full (64 colors). Option-click a color to remove it.');
  palette.push(...add); renderPalette(); status();
}

const wheel = $('#wheel'), wx = wheel.getContext('2d'), WS = 92, R1 = 45, R0 = 35, SQ = 46, S0 = (WS - SQ) / 2;
const ring = (() => {
  const d = new ImageData(WS, WS), v = new Uint32Array(d.data.buffer);
  for (let y = 0; y < WS; y++) for (let x = 0; x < WS; x++) { const dx = x + .5 - WS / 2, dy = y + .5 - WS / 2, r = Math.hypot(dx, dy); if (r <= R1 && r >= R0) v[y * WS + x] = r > R1 - 1.2 || r < R0 + 1.2 ? pack('#2A2433') : pack(Color.hsvToHex(Math.round((Math.atan2(dy, dx) * 180 / Math.PI + 90) / 6) * 6, 1, 1)); }
  return d;
})();
function drawWheel(found) {
  const d = new ImageData(new Uint8ClampedArray(ring.data), WS, WS), v = new Uint32Array(d.data.buffer);
  for (let y = 0; y < SQ; y++) for (let x = 0; x < SQ; x++) { const edge = !x || !y || x === SQ - 1 || y === SQ - 1; v[(S0 + y) * WS + S0 + x] = pack(edge ? '#2A2433' : Color.hsvToHex(hsv.h, ((x - 1) >> 1) / 21, 1 - ((y - 1) >> 1) / 21)); }
  wx.putImageData(d, 0, 0);
  const mark = (h, n, fill) => { const a = (h - 90) * Math.PI / 180, x = Math.round(WS / 2 + Math.cos(a) * 40 - n / 2), y = Math.round(WS / 2 + Math.sin(a) * 40 - n / 2); wx.fillStyle = '#2a2433'; wx.fillRect(x - 1, y - 1, n + 2, n + 2); wx.fillStyle = fill; wx.fillRect(x, y, n, n); };
  for (const m of found) if (Color.hexToHsl(m.hex).s > 0.1) mark(Color.hexToHsv(m.hex).h, 3, m.hex);
  mark(hsv.h, 7, '#fff'); mark(hsv.h, 5, Color.hsvToHex(hsv.h, 1, 1));
  const x = Math.round(S0 + 1 + hsv.s * (SQ - 3)), y = Math.round(S0 + 1 + (1 - hsv.v) * (SQ - 3));
  wx.fillStyle = '#2a2433'; wx.fillRect(x - 3, y - 3, 7, 7); wx.fillStyle = '#fff'; wx.fillRect(x - 2, y - 2, 5, 5); wx.fillStyle = primary; wx.fillRect(x - 1, y - 1, 3, 3);
}
let wheelPart = null;
function wheelMove(e) {
  const r = wheel.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * WS, y = (e.clientY - r.top) / r.height * WS;
  if (wheelPart === 'ring') { const h = (Math.atan2(y - WS / 2, x - WS / 2) * 180 / Math.PI + 450) % 360; hsv = { h, s: hsv.s < 0.05 ? 1 : hsv.s, v: hsv.v < 0.05 ? 1 : hsv.v }; }
  else hsv = { h: hsv.h, s: clamp((x - S0 - 1) / (SQ - 3)), v: 1 - clamp((y - S0 - 1) / (SQ - 3)) };
  setColor(Color.hsvToHex(hsv.h, hsv.s, hsv.v), { from: hsv });
}
wheel.addEventListener('pointerdown', e => {
  const r = wheel.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * WS, y = (e.clientY - r.top) / r.height * WS, d = Math.hypot(x - WS / 2, y - WS / 2);
  wheelPart = d >= R0 && d <= R1 + 1 ? 'ring' : inArea({ x: S0, y: S0, w: SQ, h: SQ }, x, y) ? 'square' : null;
  if (wheelPart) { document.activeElement.blur(); wheel.setPointerCapture(e.pointerId); wheelMove(e); }
});
wheel.addEventListener('pointermove', e => { if (wheelPart) wheelMove(e); });
for (const t of ['pointerup', 'pointercancel']) wheel.addEventListener(t, () => wheelPart = null);
$('#hex').addEventListener('input', e => { const h = Color.parseHex(e.target.value); if (h && e.target.value.replace('#', '').length === 6) setColor(h); });
const hexDone = () => { const h = Color.parseHex($('#hex').value); if (h) { if (h !== primary) setColor(h); } else toast('Hex codes look like #FF8800.'); $('#hex').value = primary; };
$('#hex').addEventListener('blur', hexDone);
$('#hex').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = primary; e.target.blur(); } });
const swap = () => { const p = primary; secondary = [p, primary = secondary][0]; hsv = Color.hexToHsv(primary); base = primary; renderColor(); };
$('#swap').onclick = $('#chip2').onclick = swap;
$('#rebase').onclick = $('#chip1').onclick = () => setColor(primary);
tips.set($('#chip1'), { title: 'Main color', text: 'Left click draws with this.' }); tips.set($('#chip2'), { title: 'Second color', text: 'Right click draws with this. Click to swap.' });
for (const [k, v] of Object.entries(Color.SCHEMES)) $('#scheme').append(el('option', { value: k, textContent: v }));
$('#scheme').onchange = e => { scheme = e.target.value; e.target.blur(); renderColor(); };
$('#less').onclick = () => { count--; renderColor(); }; $('#more').onclick = () => { count++; renderColor(); };
$('#paladd').onclick = () => addToPalette([primary]);
$('#palgrab').onclick = () => {
  const d = new Uint32Array(composite().getContext('2d').getImageData(0, 0, doc.w, doc.h).data.buffer), n = new Map();
  for (const v of d) if (v >>> 24 > 127) n.set(v & 0xffffff, (n.get(v & 0xffffff) || 0) + 1);
  if (!n.size) return toast('Draw something first.');
  palette = [...n].sort((a, b) => b[1] - a[1]).slice(0, 32).map(x => unpack(x[0])); renderPalette(); status();
};

/* ---------- tooltips ---------- */
const tipBox = $('#tip'); let tipTimer, tipFor = null;
function hideTip() { clearTimeout(tipTimer); tipFor = null; tipBox.hidden = true; }
function tipData(t) { if (tips.has(t)) return tips.get(t); const [title, text] = t.dataset.tip.split('|'); return { title, text }; }
function findTip(t) { for (; t && t.nodeType === 1; t = t.parentElement) if (tips.has(t) || t.dataset.tip) return t; return null; }
function showTip(t) {
  if (!t.isConnected) return;
  const d = tipData(t); tipBox.replaceChildren(el('b', { textContent: d.title }));
  (d.colors || []).forEach((c, i) => { const s = el('i'); s.style.background = c; tipBox.append(el('div', { className: 'sw' }, s, el('code', { textContent: c }), (d.labels ? d.labels[i] : Color.name(c)))); });
  if (d.text) tipBox.append(el('p', { textContent: d.text }));
  tipBox.hidden = false;
  const r = t.getBoundingClientRect(), w = tipBox.offsetWidth, h = tipBox.offsetHeight, side = t.closest('#right') ? $('#right').getBoundingClientRect().left - w - 8 : t.closest('#left') ? $('#left').getBoundingClientRect().right + 8 : null;
  tipBox.style.left = clamp(side ?? r.left, 4, innerWidth - w - 6) + 'px';
  tipBox.style.top = clamp(side === null ? (r.top > innerHeight / 2 ? r.top - h - 8 : r.bottom + 8) : r.top - 6, 4, innerHeight - h - 6) + 'px';
}
function wantTip(t, now) { if (t === tipFor) return; hideTip(); if (t) { tipFor = t; tipTimer = setTimeout(showTip, now ? 60 : 450, t); } }
document.addEventListener('pointerover', e => { if (!e.buttons) { const t = findTip(e.target); wantTip(t, t && tipData(t).colors); } });
document.addEventListener('pointerdown', hideTip, true);
document.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) wantTip(findTip(e.target), true); });
document.addEventListener('focusout', hideTip);
document.documentElement.addEventListener('pointerleave', hideTip);

/* ---------- layers and status ---------- */
function status() {
  $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length;
  $('#dims').textContent = `${doc.w} × ${doc.h} pixels` + (doc.sel ? `, ${doc.sel.w} × ${doc.sel.h} selected` : '');
  native({ a: 'state', name: file.name, path: file.path, dirty: isDirty() });
}
function refresh() {
  for (const id of caches.keys()) if (!doc.layers.some(l => l.id === id)) caches.delete(id);
  $('#layers').replaceChildren(...doc.layers.map((l, i) => {
    const eye = el('button', { className: 'eye', onclick: e => { e.stopPropagation(); edit(() => { doc.layers[i].visible = !l.visible; }); } }, icon(l.visible ? 'eye' : 'shut')); eye.setAttribute('aria-label', (l.visible ? 'Hide ' : 'Show ') + l.name);
    const t = el('canvas', { className: 'thumb', width: 24, height: 24 }), g = t.getContext('2d'), k = Math.min(24 / doc.w, 24 / doc.h); g.imageSmoothingEnabled = k < 1;
    g.drawImage(layerCanvas(l), (24 - doc.w * k) / 2, (24 - doc.h * k) / 2, doc.w * k, doc.h * k);
    const nm = el('button', { className: 'nm', textContent: l.name }); nm.dataset.tip = 'Double-click to rename';
    const row = el('div', { className: 'layer' + (i === doc.active ? ' sel' : ''), onclick: () => { if (doc.active !== i) { doc.active = i; floating = null; refresh(); } } }, eye, t, nm);
    row.ondblclick = e => { if (e.target.closest('.eye')) return; rename(i); };
    return row;
  }).reverse());
  $('#lop').value = Math.round(layer().opacity * 100); $('#lopv').textContent = $('#lop').value + '%';
  status(); draw();
}
function rename(i) {
  const row = $('#layers').children[doc.layers.length - 1 - i], l = doc.layers[i], input = el('input', { className: 'nm', value: l.name, maxLength: 40 }); let done = false;
  const end = ok => { if (done) return; done = true; const n = input.value.trim(); if (ok && n && n !== l.name) edit(() => { l.name = n; }); else refresh(); };
  input.onblur = () => end(true); input.onkeydown = e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
  row.querySelector('.nm').replaceWith(input); input.focus(); input.select();
}
let lopBefore = null;
$('#lop').oninput = e => { lopBefore ||= snap(); layer().opacity = e.target.value / 100; $('#lopv').textContent = e.target.value + '%'; draw(); };
$('#lop').onchange = () => { if (lopBefore) commit(lopBefore); lopBefore = null; };
let toastTimer;
function toast(t) { const b = $('#toast'); b.textContent = t; b.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => b.classList.remove('show'), 3200); }

/* ---------- dialogs ---------- */
const openDialogs = [];
function dialog(title, body, buttons, read = v => v) {
  return new Promise(done => {
    const finish = v => { if (!d.isConnected) return; d.close(); d.remove(); openDialogs.splice(openDialogs.indexOf(finish), 1); done(v); };
    const foot = el('div', { className: 'foot' }, ...buttons.map(([label, val]) => el('button', { type: 'button', textContent: label, onclick: () => finish(val) })));
    const ok = foot.lastChild; ok.type = 'submit'; ok.onclick = null; ok.className = 'primary';
    const form = el('form', { onsubmit: e => { e.preventDefault(); const v = read(buttons.at(-1)[1]); if (v !== undefined) finish(v); } }, el('h3', { textContent: title }), ...body, foot);
    const d = el('dialog', { oncancel: e => { e.preventDefault(); finish(null); } }, form);
    document.body.append(d); openDialogs.push(finish); hideTip(); d.showModal(); (d.querySelector('input') || ok).focus();
  });
}
const text = t => el('p', { textContent: t });
function sizeFields(w, h, locked) {
  const W = el('input', { type: 'number', min: 1, max: MAX, value: w, required: true }), H = el('input', { type: 'number', min: 1, max: MAX, value: h, required: true });
  const lock = el('input', { type: 'checkbox', checked: !!locked }), lim = v => clamp(Math.round(v), 1, MAX);
  W.oninput = () => { if (lock.checked && W.value) H.value = lim(W.value * h / w); }; H.oninput = () => { if (lock.checked && H.value) W.value = lim(H.value * w / h); };
  const row = el('div', { className: 'row' }, el('label', {}, 'Width ', W), el('label', {}, 'Height ', H));
  return { row, lock: el('label', { className: 'row' }, lock, 'Keep proportions'), lockBox: lock, set(a, b) { W.value = lim(a); H.value = lim(b); }, get: () => ({ w: lim(+W.value), h: lim(+H.value) }) };
}
const chips = list => el('div', { className: 'chips' }, ...list.map(([t, f]) => el('button', { type: 'button', textContent: t, onclick: f })));

async function askNew() {
  const f = sizeFields(32, 32);
  const r = await dialog('New project', [chips([8, 16, 32, 64, 128, 256].map(n => [`${n}`, () => f.set(n, n)])), f.row], [['Cancel', null], ['Create', 1]], f.get);
  if (r && await canLeave()) setDoc(r.w, r.h, [newLayer('Layer 1', new Uint32Array(r.w * r.h))], { path: null, name: 'Untitled' });
}
async function askResize() {
  let mode = 'scale', ax = 1, ay = 1; const f = sizeFields(doc.w, doc.h, true), info = text('');
  const tabs = chips([['Scale the art', () => set('scale')], ['Change canvas only', () => set('canvas')]]);
  const times = chips([['Half', () => f.set(doc.w / 2, doc.h / 2)], ...[2, 3, 4].map(n => [n + 'x', () => f.set(doc.w * n, doc.h * n)])]);
  const grid = el('div', { id: 'anchor' }, ...Array.from({ length: 9 }, (_, i) => { const b = el('button', { type: 'button', onclick: () => { ax = i % 3; ay = Math.floor(i / 3); mark(); } }); b.setAttribute('aria-label', ['Top', 'Middle', 'Bottom'][Math.floor(i / 3)] + ' ' + ['left', 'center', 'right'][i % 3]); return b; }));
  const mark = () => [...grid.children].forEach((b, i) => b.classList.toggle('on', i === ay * 3 + ax)), hold = el('div', { className: 'row' }, grid, 'Where the art stays when space is added or trimmed.');
  const set = m => { mode = m; tabs.children[0].classList.toggle('on', m === 'scale'); tabs.children[1].classList.toggle('on', m === 'canvas'); times.hidden = m !== 'scale'; hold.hidden = m === 'scale'; f.lockBox.checked = m === 'scale'; info.textContent = m === 'scale' ? 'Makes every pixel bigger or smaller. 2x, 3x and 4x stay perfectly sharp.' : 'Adds or trims empty space. The art itself does not change size.'; };
  set(mode); mark();
  const r = await dialog('Resize', [tabs, info, times, f.row, f.lock, hold], [['Cancel', null], ['Resize', 1]], f.get);
  if (!r || (r.w === doc.w && r.h === doc.h)) return;
  reshape(r.w, r.h, d => {
    const out = new Uint32Array(r.w * r.h);
    if (mode === 'scale') { for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) out[y * r.w + x] = d[Math.floor((y + .5) * doc.h / r.h) * doc.w + Math.floor((x + .5) * doc.w / r.w)]; }
    else for (let y = 0, dx = Math.floor((r.w - doc.w) * ax / 2), dy = Math.floor((r.h - doc.h) * ay / 2); y < doc.h; y++) for (let x = 0; x < doc.w; x++) if (inArea({ x: 0, y: 0, w: r.w, h: r.h }, x + dx, y + dy)) out[(y + dy) * r.w + x + dx] = d[y * doc.w + x];
    return out;
  });
}
function reshape(w, h, fn) { edit(() => { const all = doc.layers.map(l => fn(l.data)); doc.layers.forEach((l, i) => l.data = all[i]); doc.w = w; doc.h = h; doc.sel = null; floating = null; }); fit(); }
async function canLeave() {
  if (!isDirty()) return true;
  const r = await dialog('Save your changes?', [text(`"${file.name}" has changes that are not saved yet.`)], [['Cancel', null], ['Don\'t save', 'drop'], ['Save', 'save']]);
  return r === 'drop' || (r === 'save' && await save(false));
}

/* ---------- files ---------- */
const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const pipe = async (bytes, S, how) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new S(how))).arrayBuffer());
async function save(as) {
  const at = state, pal = palette.join(), path = as ? null : file.path;
  const layers = []; for (const l of doc.layers) layers.push({ name: l.name, visible: l.visible, opacity: l.opacity, pixels: await toB64(new Blob([await pipe(l.data, CompressionStream, 'deflate')])) });
  const data = await toB64(new Blob([JSON.stringify({ app: 'Pixel Edit', version: 1, width: doc.w, height: doc.h, active: doc.active, palette, layers })]));
  const r = await native({ a: 'save', path, name: file.name, ext: 'pixeledit', data });
  if (!r) return false;
  file = { path: r.path, name: r.name }; savedState = at; savedPalette = pal; status(); toast('Saved.'); return true;
}
async function parseProject(bytes) {
  const j = JSON.parse(new TextDecoder().decode(bytes)), w = j.width, h = j.height;
  if (j.app !== 'Pixel Edit' || !(w >= 1 && w <= MAX && h >= 1 && h <= MAX) || !Array.isArray(j.layers) || !j.layers.length) throw Error('bad project');
  const layers = [];
  for (const l of j.layers) { const b = await pipe(fromB64(l.pixels), DecompressionStream, 'deflate'); if (b.length !== w * h * 4) throw Error('bad layer'); layers.push(newLayer(String(l.name), new Uint32Array(b.buffer), l.visible !== false, clamp(+l.opacity || 0))); }
  const pal = Array.isArray(j.palette) ? j.palette.map(Color.parseHex).filter(Boolean).slice(0, 64) : null;
  return { w, h, layers, pal, active: clamp(j.active | 0, 0, layers.length - 1) };
}
async function decode(b64) { const i = new Image(); i.src = 'data:;base64,' + b64; await i.decode(); return i; }
function pixels(img, w, h, smooth) {
  // Halve in steps first so shrinking a photo averages its colors evenly.
  let src = img, sw = img.naturalWidth, sh = img.naturalHeight;
  while (smooth && sw >= w * 2 && sh >= h * 2) { const nw = Math.ceil(sw / 2), nh = Math.ceil(sh / 2), c = el('canvas', { width: nw, height: nh }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, nw, nh); src = c; sw = nw; sh = nh; }
  const c = el('canvas', { width: w, height: h }), g = c.getContext('2d'); g.imageSmoothingEnabled = smooth; g.drawImage(src, 0, 0, w, h);
  return new Uint32Array(g.getImageData(0, 0, w, h).data.buffer);
}
function blockSize(img) { // how much was this pixel art enlarged when exported?
  const w = img.naturalWidth, h = img.naturalHeight; if (w * h > 1.7e7) return 1;
  const d = pixels(img, w, h, false);
  for (let k = Math.min(64, w >> 3, h >> 3); k > 1; k--) { if (w % k || h % k) continue; let ok = true; for (let y = 0; ok && y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x] !== d[(y - y % k) * w + x - x % k]) { ok = false; break; } if (ok) return k; }
  return 1;
}
async function askPicture(img, title, limitW, limitH) {
  const w = img.naturalWidth, h = img.naturalHeight, k = blockSize(img), fits = (a, b) => { const s = Math.min(1, a / w, b / h); return [w * s, h * s]; };
  if (k === 1 && w <= limitW && h <= limitH) return { w, h, d: pixels(img, w, h, false) };
  const f = sizeFields(w, h, true), smooth = el('input', { type: 'checkbox', checked: k === 1 });
  f.set(...(k > 1 ? [w / k, h / k] : fits(Math.min(limitW, 128), Math.min(limitH, 128))));
  const r = await dialog(title, [text(k > 1 ? `This looks like pixel art enlarged ${k}x. The size below brings back the original pixels.` : `This picture is ${w} × ${h}. Choose how many pixels to turn it into.`),
    chips([...[32, 64, 128, 256].filter(n => n < Math.max(w, h)).map(n => [`${n}`, () => f.set(...fits(n, n))]), ...(w <= MAX && h <= MAX ? [['Original', () => f.set(w, h)]] : [])]), f.row, f.lock, el('label', { className: 'row' }, smooth, 'Blend colors (best for photos)')], [['Cancel', null], ['Use this size', 1]], f.get);
  return r && { ...r, d: pixels(img, r.w, r.h, smooth.checked) };
}
async function openFile(f) {
  try {
    if (/\.pixeledit$/i.test(f.name)) {
      const p = await parseProject(fromB64(f.data)); if (!await canLeave()) return;
      if (p.pal && p.pal.length) palette = p.pal;
      setDoc(p.w, p.h, p.layers, { path: f.path, name: f.name.replace(/\.[^.]+$/, '') }, p.active); renderPalette();
    } else {
      const img = await decode(f.data); if (!await canLeave()) return;
      const r = await askPicture(img, 'Open picture', 256, 256);
      if (r) setDoc(r.w, r.h, [newLayer('Picture', r.d)], { path: null, name: f.name.replace(/\.[^.]+$/, '') });
    }
  } catch { await dialog('Could not open this file', [text(`"${f.name}" is damaged or is not a picture or Pixel Edit project.`)], [['OK', null]]); }
}
async function importFile(f) {
  let img; try { img = await decode(f.data); } catch { return dialog('Could not add this picture', [text(`"${f.name}" is damaged or is not a picture.`)], [['OK', null]]); }
  const r = await askPicture(img, 'Add picture', doc.w, doc.h); if (!r) return;
  edit(() => { doc.layers.splice(doc.active + 1, 0, newLayer(f.name.replace(/\.[^.]+$/, '').slice(0, 40), new Uint32Array(doc.w * doc.h))); doc.active++; pasteFloat(r.d, r.w, r.h); });
}
function canvasOf(d, w, h, k = 1) {
  const c = el('canvas', { width: w, height: h }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d.buffer), w, h), 0, 0); return k === 1 ? c : enlarge(c, k);
}
function enlarge(c, k) { const o = el('canvas', { width: c.width * k, height: c.height * k }), g = o.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, o.width, o.height); return o; }
const png = c => c.toDataURL('image/png').split(',')[1];
async function exportPng() {
  const max = Math.min(32, Math.floor(8192 / Math.max(doc.w, doc.h))); let k = 1; const info = text('');
  const sizes = [1, 2, 4, 8, 16, 32].filter(n => n <= max), row = chips(sizes.map(n => [n + 'x', () => set(n)]));
  const set = n => { k = n; [...row.children].forEach((b, i) => b.classList.toggle('on', sizes[i] === n)); info.textContent = `The PNG will be ${doc.w * n} × ${doc.h * n}. Empty areas stay see-through.`; };
  set(sizes.findLast(n => n * Math.max(doc.w, doc.h) <= 512) || 1);
  if (!await dialog('Export PNG', [text('Bigger sizes stay sharp when you post them.'), row, info], [['Cancel', null], ['Export', 1]])) return;
  if (await native({ a: 'save', path: null, name: file.name, ext: 'png', data: png(enlarge(composite(), k)) })) toast('PNG exported.');
}

/* ---------- commands ---------- */
function copy() { const a = area(); if (a.w < 1 || a.h < 1) return false; native({ a: 'copy', data: png(canvasOf(grab(layer().data, a), a.w, a.h)) }); return true; }
function clearArea() { edit(() => { const a = area(), L = layer(); if (a.w < 1 || a.h < 1) return false; L.data = L.data.slice(); wipe(L.data, a); }); }
function flip(h) {
  edit(() => { const a = area(), L = layer(); if (a.w < 1 || a.h < 1) return false; const p = grab(L.data, a); L.data = L.data.slice(); for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) L.data[(a.y + y) * doc.w + a.x + x] = p[(h ? y : a.h - 1 - y) * a.w + (h ? a.w - 1 - x : x)]; });
}
function shiftLayer(d) { const i = doc.active, j = i + d; if (j < 0 || j >= doc.layers.length) return; edit(() => { [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]; doc.active = j; }); }
const CMDS = {
  new: askNew, resize: askResize, export: exportPng, save: () => save(false), saveAs: () => save(true),
  async open() { const f = await native({ a: 'open', project: true }); if (f) await openFile(f); },
  async import() { const f = await native({ a: 'open', project: false }); if (f) await importFile(f); },
  undo: () => timeTravel(undoStack, redoStack), redo: () => timeTravel(redoStack, undoStack),
  copy, cut: () => { if (copy()) clearArea(); }, clear: clearArea,
  async paste() {
    const f = await native({ a: 'paste' }); if (!f) return toast('No picture to paste.');
    if (!layer().visible) return toast('This layer is hidden. Click its eye to show it.');
    const img = await decode(f.data); if (img.naturalWidth > MAX || img.naturalHeight > MAX || (img.naturalWidth > doc.w * 2 && img.naturalHeight > doc.h * 2)) return importFile({ name: 'Pasted', data: f.data });
    edit(() => pasteFloat(pixels(img, img.naturalWidth, img.naturalHeight, false), img.naturalWidth, img.naturalHeight));
  },
  selectAll() { doc.sel = { x: 0, y: 0, w: doc.w, h: doc.h }; status(); draw(); }, deselect() { doc.sel = null; floating = null; status(); draw(); },
  crop() {
    if (!doc.sel) { setTool('select'); return toast('Drag a box around the part to keep, then press Crop.'); }
    const a = area(); if (a.w > 0 && a.h > 0) reshape(a.w, a.h, d => grab(d, a));
  },
  flipH: () => flip(true), flipV: () => flip(false),
  rotate() { const { w, h } = doc; reshape(h, w, d => { const o = new Uint32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + h - 1 - y] = d[y * w + x]; return o; }); },
  layerAdd() { if (doc.layers.length >= 32) return toast('32 layers is the most a project can have.'); edit(() => { let n = 1; while (doc.layers.some(l => l.name === 'Layer ' + n)) n++; doc.layers.splice(++doc.active, 0, newLayer('Layer ' + n, new Uint32Array(doc.w * doc.h))); }); },
  layerDup() { if (doc.layers.length >= 32) return toast('32 layers is the most a project can have.'); edit(() => { const l = layer(); doc.layers.splice(++doc.active, 0, newLayer((l.name + ' copy').slice(0, 40), l.data, l.visible, l.opacity)); }); },
  layerDel() { if (doc.layers.length < 2) return toast('A project needs at least one layer.'); edit(() => { doc.layers.splice(doc.active, 1); doc.active = Math.max(0, doc.active - 1); }); },
  layerUp: () => shiftLayer(1), layerDown: () => shiftLayer(-1),
  zoomIn: () => stepZoom(1), zoomOut: () => stepZoom(-1), fit,
  grid() { opt.grid = !opt.grid; $('#gridbtn').classList.toggle('on', opt.grid); draw(); }
};
let busy = false; // one file panel or dialog at a time
async function run(name) {
  if (busy || op || openDialogs.length) return;
  busy = true; hideTip();
  try { await CMDS[name](); } catch (e) { toast(typeof e === 'string' ? e : e.message || 'Something went wrong.'); } finally { busy = false; }
}
const typing = () => { const a = document.activeElement; return a && a.tagName === 'INPUT' && !['range', 'checkbox'].includes(a.type); };
// Called by the Mac app.
window.PE = {
  menu(name) { if (typing() && ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].includes(name)) return 'text'; run(name); return ''; },
  async canClose() { if (op) endOp(); for (const f of [...openDialogs]) f(null); await new Promise(r => setTimeout(r)); if (busy) return false; busy = true; try { return await canLeave(); } catch (e) { toast(String(e.message || e)); return false; } finally { busy = false; } },
  async openFile(f) { if (busy || op) return; busy = true; try { await openFile(f); } finally { busy = false; } }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-cmd]'); if (b) run(b.dataset.cmd); });
document.addEventListener('keydown', e => {
  if (typing() || openDialogs.length || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase(), t = Object.keys(TOOLS).find(t => TOOLS[t][1].toLowerCase() === k), arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  const focus = document.activeElement;
  if (k === 'tab' || (focus !== document.body && (focus.tagName === 'SELECT' || focus.type === 'range') && (arrow || k === ' ')) || (focus.matches(':focus-visible') && focus.tagName === 'BUTTON' && [' ', 'enter'].includes(k)) || (focus.type === 'checkbox' && k === ' ')) return;
  e.preventDefault(); if (op) return;
  if (k === ' ') { space = true; draw(); }
  else if (arrow) {
    const n = e.shiftKey ? 8 : 1;
    if (!layer().visible || !(tool === 'move' || doc.sel)) return;
    if (doc.sel && (clipSel(doc.sel).w < 1 || clipSel(doc.sel).h < 1) && !(floating && floating.result === layer().data)) return;
    edit(() => { lift(); dropAt(floating.x + arrow[0] * n, floating.y + arrow[1] * n); });
  } else if (t) setTool(t);
  else if (k === 'x') swap();
  else if (k === '[' || k === ']') { opt.size = clamp(opt.size + (k === ']' ? 1 : -1), 1, 16); renderTools(); draw(); }
  else if (k === '+' || k === '=') stepZoom(1); else if (k === '-') stepZoom(-1); else if (k === '0') fit();
  else if (k === "'") run('grid'); else if (k === 'escape') run('deselect'); else if (k === 'backspace' || k === 'delete') run('clear');
});
document.addEventListener('keyup', e => { if (e.key === ' ') { space = false; draw(); } });
window.addEventListener('blur', () => { space = false; draw(); });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) PE.openFile({ name: f.name, path: null, data: await toB64(f) }); });
new ResizeObserver(() => { if (doc) { if (view.clientWidth * (devicePixelRatio || 1) !== view.width) fit(); draw(); } }).observe($('#stage'));

for (const [id, [name, key, tip]] of Object.entries(TOOLS)) { const b = el('button', { onclick: () => setTool(id) }, icon(id)); b.dataset.tool = id; b.dataset.tip = `${name} (${key})|${tip}`; b.setAttribute('aria-label', name); $('#tools').append(b); }
$('#gridbtn').classList.add('on');
setDoc(32, 32, [newLayer('Layer 1', new Uint32Array(32 * 32))], file);
renderTools(); renderColor();
