'use strict';
/* Shared layers, named animations, sprite sheets, palettes, shortcuts, recovery and the start screen. */

/* ---------- shared layers and frame timing ---------- */
function toggleShared(i) {
  const l = doc.layers[i];
  if (!l.link && doc.frames.some(f => f.layers.length >= 32)) return toast('One of your frames already has 32 layers.');
  edit(() => {
    if (l.link) { const k = l.link; for (const f of doc.frames) for (const m of f.layers) if (m.link === k) m.link = 0; return; }
    l.link = nextLink++;
    doc.frames.forEach((f, n) => { if (n === doc.frame) return; const at = Math.min(i, f.layers.length); f.layers.splice(at, 0, copyLayer(l)); if (f.active >= at) f.active++; });
  });
}
function holdBy(d) { const n = clamp(doc.frames[doc.frame].hold + d, 1, 50); if (n !== doc.frames[doc.frame].hold) edit(() => { doc.frames[doc.frame].hold = n; }); }
async function nameFrames() {
  const n = doc.frames.length, same = doc.frames[doc.frame].tag, mine = doc.frames.map((f, i) => i).filter(i => same && doc.frames[i].tag === same);
  const num = v => el('input', { type: 'number', min: 1, max: n, value: v, required: true }), from = num(mine.length ? mine[0] + 1 : 1), to = num(mine.length ? mine.at(-1) + 1 : n), name = el('input', { value: same, maxLength: 24, placeholder: 'walk' });
  const r = await dialog('Name these frames', [text('Give a run of frames a name. Leave the name empty to remove it.'), el('label', { className: 'row' }, 'Name ', name), el('div', { className: 'row' }, el('label', {}, 'From frame ', from), el('label', {}, 'to ', to))], [['Cancel', null], ['Save', 1]], () => ({ name: name.value.trim(), a: Math.min(+from.value, +to.value) - 1, b: Math.max(+from.value, +to.value) - 1 }));
  if (r) { playTag = r.name; edit(() => { doc.frames.forEach((f, i) => { if (i >= r.a && i <= r.b) f.tag = r.name; }); }); }
}
$('#anim').onchange = e => { stopPlay(); playTag = e.target.value; e.target.blur(); if (!chosen().includes(doc.frame)) goFrame(chosen()[0]); };

/* ---------- sprite sheet ---------- */
async function exportSheet() {
  const list = chosen().map(i => doc.frames[i]), n = list.length, most = k => Math.floor(8192 / (doc.w * k));
  const cols = el('input', { type: 'number', min: 1, max: Math.min(n, most(1)), value: Math.min(n, most(1), Math.ceil(Math.sqrt(n))), required: true, oninput: () => say() }), info = text('');
  const data = el('input', { type: 'checkbox', checked: true }); let k = 1;
  const sizes = [1, 2, 4, 8].filter(s => Math.max(doc.w, doc.h) * s <= 8192), row = chips(sizes.map(s => [s + 'x', () => { k = s; say(); }]));
  const size = () => { const c = clamp(+cols.value || 1, 1, n), r = Math.ceil(n / c); return { c, r, W: c * doc.w * k, H: r * doc.h * k }; };
  const say = () => { [...row.children].forEach((b, i) => b.classList.toggle('on', sizes[i] === k)); const s = size(), big = s.W > 8192 || s.H > 8192; info.textContent = big ? 'That is too big. Pick a smaller size or change the columns.' : `${n} frames, ${s.c} across and ${s.r} down. The PNG will be ${s.W} × ${s.H}.`; };
  say();
  const s = await dialog('Sprite sheet', [text('Puts every frame in one picture, in order.' + (playTag ? ` Animation: ${playTag}.` : '')), el('label', { className: 'row' }, 'Columns ', cols), el('div', { className: 'row' }, 'Size', row), el('label', { className: 'row' }, data, 'Also save a data file (JSON) with frame positions and times'), info], [['Cancel', null], ['Export', 1]], () => { const v = size(); if (v.W <= 8192 && v.H <= 8192) return v; });
  if (!s) return;
  const c = el('canvas', { width: s.W, height: s.H }), g = c.getContext('2d'), w = doc.w * k, h = doc.h * k; g.imageSmoothingEnabled = false;
  list.forEach((f, i) => g.drawImage(frameCanvas(f), i % s.c * w, Math.floor(i / s.c) * h, w, h));
  if (await native({ a: 'save', path: null, name: file.name + (playTag ? '-' + playTag : '') + '-sheet', ext: 'png', data: png(c), side: data.checked ? sheetData(list, s, w, h, k) : null })) toast('Sprite sheet saved.');
}
// Same layout as Aseprite's JSON, which most game engines can read. The Mac app fills in the picture's name.
function sheetData(list, s, w, h, scale) {
  const frameTags = [];
  list.forEach((f, i) => { const t = frameTags.at(-1); if (!f.tag) return; if (t && t.name === f.tag && t.to === i - 1) t.to = i; else frameTags.push({ name: f.tag, from: i, to: i, direction: 'forward' }); });
  return JSON.stringify({
    frames: list.map((f, i) => ({ filename: `${file.name} ${i}`, frame: { x: i % s.c * w, y: Math.floor(i / s.c) * h, w, h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h }, duration: Math.round(1000 * f.hold / doc.fps) })),
    meta: { app: 'Pixel Edit', version: '1.0', image: '__IMAGE__', format: 'RGBA8888', size: { w: s.W, h: s.H }, scale: String(scale), frameTags }
  }, null, 2);
}

/* ---------- swap a color ---------- */
async function recolor() {
  const field = v => { const i = el('i'), t = el('input', { value: v, maxLength: 7, spellcheck: false, oninput: () => { i.style.background = Color.parseHex(t.value) || 'none'; } }); i.style.background = v; return { t, i }; };
  const a = field(primary), b = field(secondary), where = el('select', {}, ...[['all', 'Every frame'], ['frame', 'This frame'], ['layer', 'This layer']].map(([value, textContent]) => el('option', { value, textContent }))), warn = text('');
  const r = await dialog('Swap color', [text('Starts with your main color and your second color.'), el('div', { className: 'swap' }, a.i, a.t, 'becomes', b.i, b.t), el('label', { className: 'row' }, 'Where ', where), warn], [['Cancel', null], ['Swap', 1]], () => {
    const from = Color.parseHex(a.t.value), to = Color.parseHex(b.t.value); if (from && to) return { from, to, where: where.value }; warn.textContent = 'Hex codes look like #FF8800.';
  });
  if (!r) return;
  const from = pack(r.from) & 0xffffff, to = pack(r.to) & 0xffffff, done = new Map(); let count = 0;
  const swapIn = l => {
    if (!done.has(l.data)) { let out = null; l.data.forEach((v, i) => { if (v >>> 24 && (v & 0xffffff) === from) { out ||= l.data.slice(); out[i] = (v & 0xff000000 | to) >>> 0; count++; } }); done.set(l.data, out || l.data); }
    l.data = done.get(l.data);
  };
  edit(() => { (r.where === 'all' ? doc.frames.flatMap(f => f.layers) : r.where === 'frame' ? doc.layers : [layer()]).forEach(swapIn); return count > 0; });
  toast(count ? `Changed ${count} pixel${count === 1 ? '' : 's'}.` : `${r.from} is not used there.`);
}

/* ---------- palettes ---------- */
async function choosePalette() {
  const row = (name, colors) => { const strip = el('div', {}, ...colors.map(c => { const i = el('i'); i.style.background = c; return i; })); return el('button', { type: 'button', className: 'pal', onclick: () => openDialogs.at(-1)({ name, colors }) }, `${name}, ${colors.length} colors`, strip); };
  const r = await dialog('Choose a palette', [el('div', { className: 'scroll' }, ...Object.entries(Color.PALETTES).map(([k, v]) => row(k, v))), text('You can also load a .hex, .gpl or .pal file, or a picture. Palettes from Lospec.com work.')], [['Cancel', null], ['Save mine…', 'save'], ['Load file…', 'load']]);
  if (!r) return;
  if (r === 'save') { if (await native({ a: 'save', path: null, name: file.name + ' palette', ext: 'hex', data: await toB64(new Blob([palette.map(c => c.slice(1).toLowerCase()).join('\n') + '\n'])) })) toast('Palette saved.'); return; }
  let colors = r.colors;
  if (r === 'load') {
    const f = await native({ a: 'open', kind: 'palette' }); if (!f) return;
    if (/\.(png|gif)$/i.test(f.name)) { const i = await decode(f.data); if (i.naturalWidth * i.naturalHeight > 4e6) return toast('That picture is too big to use as a palette.'); colors = [...new Set([...pixels(i, i.naturalWidth, i.naturalHeight, false)].filter(v => v >>> 24 > 127).map(v => v & 0xffffff))].map(unpack); }
    else colors = Color.parsePalette(new TextDecoder().decode(fromB64(f.data)));
    if (!colors.length) return toast('No colors found in that file.');
  }
  palette = colors.slice(0, 64); renderPalette(); status();
  if (colors.length > 64) toast(`Loaded the first 64 of ${colors.length} colors.`);
}

/* ---------- shortcuts ---------- */
const KEY_NAMES = { swap: ['Swap colors', 'x'], smaller: ['Smaller brush', '['], bigger: ['Bigger brush', ']'], play: ['Play or stop', 'p'], framePrev: ['Previous frame', ','], frameNext: ['Next frame', '.'], frameDup: ['Copy frame', 'n'], zoomIn: ['Zoom in', '+'], zoomOut: ['Zoom out', '-'], fit: ['Fit to window', '0'], grid: ['Grid', "'"], tile: ['Tile mode', 't'] };
for (const [id, [name, key]] of Object.entries(TOOLS)) KEY_NAMES[id] = [name, key.toLowerCase()];
const defaultKeys = () => Object.fromEntries(Object.entries(KEY_NAMES).map(([k, v]) => [k, v[1]]));
let keymap = defaultKeys();
function showKeys() {
  for (const b of $('#tools').children) { const [name, , tip] = TOOLS[b.dataset.tool], k = keymap[b.dataset.tool]; b.dataset.tip = `${name}${k ? ` (${k.toUpperCase()})` : ''}|${tip}`; }
  $('#play').dataset.tip = 'Play or stop|' + (keymap.play ? 'Key: ' + keymap.play.toUpperCase() : 'Watch your animation.');
}
async function askKeys() {
  let keys = { ...keymap }; const list = el('div', { className: 'keys' }), info = text('Click a key, then press the new one.');
  const fill = () => list.replaceChildren(...Object.entries(KEY_NAMES).flatMap(([id, [name]]) => {
    const b = el('button', { type: 'button', textContent: keys[id] ? keys[id].toUpperCase() : 'none', onclick: () => { b.textContent = 'press…'; b.focus(); }, onblur: () => { b.textContent = keys[id] ? keys[id].toUpperCase() : 'none'; }, onkeydown: e => {
      if (b.textContent !== 'press…' || e.metaKey || e.ctrlKey || e.key === 'Shift') return; e.preventDefault(); e.stopPropagation();
      const k = e.key.toLowerCase(); if (k.length !== 1 || k === ' ') { info.textContent = 'Use a letter, number or symbol.'; return; }
      const other = Object.keys(keys).find(a => a !== id && keys[a] === k); if (other) keys[other] = ''; keys[id] = k;
      info.textContent = other ? `${KEY_NAMES[other][0]} no longer has a key.` : `${name} is now ${k.toUpperCase()}.`; fill();
    } }); b.setAttribute('aria-label', name + ' key'); return [el('span', { textContent: name }), b];
  }));
  fill();
  const r = await dialog('Shortcuts', [el('div', { className: 'scroll' }, list), info, chips([['Back to normal', () => { keys = defaultKeys(); fill(); }]])], [['Cancel', null], ['Save', 1]]);
  if (r) { keymap = keys; showKeys(); savePrefs(); }
}

/* ---------- things remembered between launches ---------- */
let recents = [];
const savePrefs = () => native({ a: 'prefsWrite', text: JSON.stringify({ keymap, recents, mini: opt.mini, grid: opt.grid }) });
async function loadPrefs() {
  try {
    const p = JSON.parse(await native({ a: 'prefsRead' }) || '{}');
    if (p.keymap) for (const k in keymap) if (typeof p.keymap[k] === 'string') keymap[k] = p.keymap[k];
    if (Array.isArray(p.recents)) recents = p.recents.filter(r => r && typeof r.path === 'string').slice(0, 6);
    if (Number.isInteger(p.mini)) opt.mini = clamp(p.mini, 0, 3); if (typeof p.grid === 'boolean') opt.grid = p.grid;
  } catch { /* damaged settings: carry on with the normal ones */ }
  showKeys(); showToggles(); draw();
}
function remember() {
  if (!file.path || window.PixelHost) return; // browsers cannot reopen a file by its path
  const c = el('canvas', { width: 80, height: 80 }), g = c.getContext('2d'), k = Math.min(80 / doc.w, 80 / doc.h); g.imageSmoothingEnabled = k < 1; g.drawImage(frameCanvas(doc.frames[0]), (80 - doc.w * k) / 2, (80 - doc.h * k) / 2, doc.w * k, doc.h * k);
  recents = [{ path: file.path, name: file.name, size: `${doc.w} × ${doc.h}`, thumb: c.toDataURL() }, ...recents.filter(r => r.path !== file.path)].slice(0, 6); savePrefs();
}

/* ---------- recovery copy ----------
   Unsaved work is copied to a private file a few seconds after each change and removed once it is saved. */
let safeTimer = null, safeGen = 0, safeKept = false, safeHold = false;
const forgetSafe = () => { clearTimeout(safeTimer); safeTimer = null; safeGen++; safeKept = false; native({ a: 'safeClear' }); };
function keepSafe(wait = 3000) {
  if (safeHold) return;
  if (!isDirty()) { if (safeKept || safeTimer) forgetSafe(); return; }
  if (safeTimer) return;
  safeTimer = setTimeout(async () => {
    safeTimer = null; if (op) return keepSafe();
    const gen = safeGen, data = await projectData();
    if (gen === safeGen && isDirty()) { safeKept = true; await native({ a: 'safeWrite', text: JSON.stringify({ path: file.path, name: file.name, data }) }); }
  }, wait);
}
async function offerRecovery() {
  const kept = await native({ a: 'safeRead' }); if (!kept) return false;
  safeHold = true;
  try {
    const k = JSON.parse(kept), p = await parseProject(fromB64(k.data));
    const r = await dialog('We kept your unsaved work', [text(`Pixel Edit closed before "${k.name}" was saved.`)], [['Throw it away', 'drop'], ['Bring it back', 'keep']]);
    safeHold = false;
    if (r === 'drop') { forgetSafe(); return false; }
    if (p.pal && p.pal.length) palette = p.pal;
    setDoc(p.w, p.h, null, { path: k.path || null, name: k.name }, 0, p.anim); state = {}; safeKept = true; renderPalette(); status(); return true;
  } catch { forgetSafe(); return false; } finally { safeHold = false; }
}

/* ---------- start screen ---------- */
const TEMPLATES = [
  { name: 'Icon', w: 16, h: 16 }, { name: 'Character', w: 32, h: 32 }, { name: 'Portrait', w: 64, h: 64 },
  { name: 'Walk cycle', w: 32, h: 32, frames: 4, fps: 8, tag: 'walk', note: '4 frames' }, { name: 'Seamless tile', w: 16, h: 16, tile: true, note: 'tile mode on' }, { name: 'Game Boy scene', w: 160, h: 144, palette: 'Game Boy', note: '4 colors' }];
let startScreen = null; // closes the start screen when it is open
const leaveStart = () => { startScreen(null); return new Promise(r => setTimeout(r)); };
async function showStart() {
  const pick = v => openDialogs.at(-1)(v);
  const cards = TEMPLATES.map(t => el('button', { type: 'button', onclick: () => pick({ t }) }, el('span', {}, t.name, el('small', { textContent: `${t.w} × ${t.h}` + (t.note ? ', ' + t.note : '') }))));
  const old = recents.map(r => el('button', { type: 'button', onclick: () => pick({ path: r.path }) }, el('img', { src: r.thumb, alt: '' }), el('span', {}, r.name, el('small', { textContent: r.size }))));
  const wait = dialog('Pixel Edit', [...(old.length ? [el('h4', { textContent: 'Recent projects' }), el('div', { className: 'cards' }, ...old)] : []), el('h4', { textContent: 'Start something new' }), el('div', { className: 'cards' }, ...cards)], [['Open file…', 'open'], ['Other size…', 'new'], ['Blank canvas', null]], v => v, 'wide');
  startScreen = openDialogs.at(-1); const r = await wait; startScreen = null;
  if (typeof r === 'string') return CMDS[r]();
  if (r && r.path) {
    const f = await native({ a: 'openPath', path: r.path });
    if (f) return openFile(f);
    recents = recents.filter(x => x.path !== r.path); savePrefs(); toast('That project was moved or deleted.');
  }
  if (r && r.t && await canLeave()) useTemplate(r.t);
}
function useTemplate(t) {
  const frames = Array.from({ length: t.frames || 1 }, () => newFrame([newLayer('Layer 1', new Uint32Array(t.w * t.h))], 0, 1, t.tag || ''));
  if (t.palette) palette = [...Color.PALETTES[t.palette]];
  opt.tile = !!t.tile; showToggles();
  setDoc(t.w, t.h, null, { path: null, name: 'Untitled' }, 0, { frames, fps: t.fps });
  if (t.palette) setColor(palette[0]); else renderPalette();
}
const showToggles = () => { for (const [id, on] of [['gridbtn', opt.grid], ['tilebtn', opt.tile], ['minibtn', opt.mini > 0]]) { $('#' + id).classList.toggle('on', on); $('#' + id).setAttribute('aria-pressed', on); } };

Object.assign(CMDS, {
  sheet: exportSheet, nameFrames, recolor, palettes: choosePalette, keys: askKeys, start: showStart,
  holdMore: () => holdBy(1), holdLess: () => holdBy(-1), shareLayer: () => toggleShared(doc.active),
  grid() { opt.grid = !opt.grid; showToggles(); savePrefs(); draw(); },
  tile() { opt.tile = !opt.tile; showToggles(); fit(); },
  mini() { opt.mini = opt.mini ? 0 : 1; showToggles(); savePrefs(); draw(); if (opt.mini && $('#mini').hidden && Math.max(doc.w, doc.h) > 260) toast('This project is too big for the small preview.'); }
});
$('#mini').onclick = () => { opt.mini = opt.mini % 3 + 1; if (Math.max(doc.w, doc.h) * opt.mini > 260) opt.mini = 1; savePrefs(); draw(); };
// Called by the Mac app once the page is ready. file: a project or picture the app was opened with.
PE.start = async f => {
  if (busy) return; busy = true;
  try { await loadPrefs(); const back = await offerRecovery(); if (f) await openFile(f); else if (!back) { busy = false; await run('start'); } } finally { busy = false; }
};

for (const [id, [name]] of Object.entries(TOOLS)) { const b = el('button', { onclick: () => setTool(id) }, icon(id)); b.dataset.tool = id; b.setAttribute('aria-label', name); $('#tools').append(b); }
showKeys(); showToggles();
setDoc(32, 32, [newLayer('Layer 1', new Uint32Array(32 * 32))], file);
renderTools(); renderColor();
if (window.PixelHost) { // in a browser there is no menu bar, so offer its extra commands here
  $('#top').append(el('div', { className: 'group' }, ...[['saveAs', 'Save as'], ['keys', 'Shortcuts'], ['start', 'Start screen']].map(([c, t]) => { const b = el('button', { textContent: t }); b.dataset.cmd = c; return b; })));
  if (window.PixelHost.web) PE.start(null);
}
