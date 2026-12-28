// Reads and writes animated GIFs. Pixels are Uint32Arrays in ABGR order, as the editor uses. No DOM in here.
const Gif = (() => {
  function writer() {
    let b = new Uint8Array(65536), n = 0;
    const room = k => { if (n + k > b.length) { const c = new Uint8Array(Math.max(b.length * 2, n + k)); c.set(b); b = c; } };
    return { byte(v) { room(1); b[n++] = v; }, short(v) { this.byte(v & 255); this.byte(v >> 8); }, text(s) { for (const c of s) this.byte(c.charCodeAt(0)); }, bytes(a) { room(a.length); b.set(a, n); n += a.length; }, done: () => b.slice(0, n) };
  }
  const solid = v => v >>> 24 > 127; // GIF pixels are either fully solid or fully clear

  // Median cut: repeatedly split the most spread-out group of colors.
  function reduce(counts, max) {
    const make = list => {
      let best = 0, axis = 0, total = 0;
      for (const [, n] of list) total += n;
      for (const s of [0, 8, 16]) { let lo = 255, hi = 0; for (const [c] of list) { const v = c >> s & 255; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > best) { best = hi - lo; axis = s; } }
      return { list, axis, total, score: best * Math.sqrt(total) };
    };
    const boxes = [make([...counts])];
    while (boxes.length < max) {
      let k = 0; boxes.forEach((b, i) => { if (b.score > boxes[k].score) k = i; });
      const b = boxes[k]; if (!b.score) break;
      b.list.sort((p, q) => (p[0] >> b.axis & 255) - (q[0] >> b.axis & 255));
      let cut = 0, sum = 0; while (cut < b.list.length - 1 && sum < b.total / 2) sum += b.list[cut++][1];
      boxes.splice(k, 1, make(b.list.slice(0, cut)), make(b.list.slice(cut)));
    }
    const colors = [], index = new Map();
    boxes.forEach((b, i) => {
      const avg = s => Math.round(b.list.reduce((t, [c, n]) => t + (c >> s & 255) * n, 0) / b.total);
      colors.push(avg(0) | avg(8) << 8 | avg(16) << 16); for (const [c] of b.list) index.set(c, i);
    });
    return { colors, index };
  }
  function tally(frames) { const m = new Map(); for (const f of frames) for (const v of f) if (solid(v)) { const c = v & 0xffffff; m.set(c, (m.get(c) || 0) + 1); } return m; }

  function lzw(out, px, min) {
    const clear = 1 << min, next = new Uint16Array(4096 * 256), used = [];
    let size = min + 1, avail = clear + 2, acc = 0, bits = 0, block = new Uint8Array(255), fill = 0;
    const flush = () => { if (fill) { out.byte(fill); out.bytes(block.subarray(0, fill)); fill = 0; } };
    const put = v => { block[fill++] = v; if (fill === 255) flush(); };
    const emit = code => { acc |= code << bits; bits += size; while (bits >= 8) { put(acc & 255); acc >>>= 8; bits -= 8; } };
    out.byte(min); emit(clear);
    let cur = px[0];
    for (let i = 1; i < px.length; i++) {
      const c = px[i], key = cur << 8 | c, n = next[key];
      if (n) { cur = n; continue; }
      emit(cur); cur = c;
      if (avail === 4096) { emit(clear); for (const k of used) next[k] = 0; used.length = 0; size = min + 1; avail = clear + 2; }
      else { if (avail >= 1 << size) size++; next[key] = avail++; used.push(key); }
    }
    emit(cur); if (avail === 1 << size && size < 12) size++;
    emit(clear + 1); if (bits) put(acc & 255); flush(); out.byte(0);
  }

  // GIF timing is in 1/100 s. Spread the rounding so the average speed is exact.
  const delays = (holds, fps) => { let t = 0; return holds.map(n => { const from = Math.round(t * 100 / fps); t += n; return clamp16(Math.round(t * 100 / fps) - from); }); };
  const clamp16 = v => Math.min(65535, Math.max(2, v));

  function encode({ w, h, frames, fps, holds = frames.map(() => 1), scale = 1, loop = true }) {
    const W = w * scale, H = h * scale, out = writer(), all = tally(frames), shared = all.size <= 255 ? reduce(all, 255) : null;
    const clearAny = frames.some(f => f.some(v => !solid(v))), time = delays(holds, fps);
    const bitsFor = n => { let b = 1; while (1 << b < n) b++; return b; };
    const table = (p, b) => { for (let i = 0; i < 1 << b; i++) { const c = p.colors[i] || 0; out.byte(c & 255); out.byte(c >> 8 & 255); out.byte(c >> 16 & 255); } };
    out.text('GIF89a'); out.short(W); out.short(H);
    const gb = shared && bitsFor(shared.colors.length + 1);
    out.byte(shared ? 0xf0 | gb - 1 : 0x70); out.byte(0); out.byte(0); if (shared) table(shared, gb);
    if (loop && frames.length > 1) { out.bytes([0x21, 0xff, 11]); out.text('NETSCAPE2.0'); out.bytes([3, 1, 0, 0, 0]); }
    frames.forEach((f, i) => {
      const p = shared || reduce(tally([f]), 255), b = gb || bitsFor(p.colors.length + 1), none = p.colors.length;
      out.bytes([0x21, 0xf9, 4, clearAny ? 2 << 2 | 1 : 1 << 2]); out.short(time[i]); out.byte(clearAny ? none : 0); out.byte(0);
      out.byte(0x2c); out.short(0); out.short(0); out.short(W); out.short(H); out.byte(shared ? 0 : 0x80 | b - 1); if (!shared) table(p, b);
      const px = new Uint8Array(W * H);
      for (let y = 0; y < h; y++) {
        const row = y * scale * W;
        for (let x = 0; x < w; x++) { const v = f[y * w + x]; px.fill(solid(v) ? p.index.get(v & 0xffffff) : none, row + x * scale, row + (x + 1) * scale); }
        for (let k = 1; k < scale; k++) px.copyWithin(row + k * W, row, row + W);
      }
      lzw(out, px, Math.max(2, b));
    });
    out.byte(0x3b); return out.done();
  }

  const isGif = b => b[0] === 71 && b[1] === 73 && b[2] === 70;
  // Calls onFrame(pixels, delay, index) with each finished picture; return false to stop early. pixels is reused.
  function decode(b, onFrame) {
    if (!isGif(b)) throw Error('not a GIF');
    let p = 6, trans = -1, delay = 10, dispose = 0, index = 0;
    const short = () => (p += 2, b[p - 2] | b[p - 1] << 8);
    const w = short(), h = short(), flags = b[p]; p += 3;
    if (!w || !h || w * h > 5e7) throw Error('bad GIF size');
    const table = n => { const t = new Uint32Array(256); for (let i = 0; i < n; i++, p += 3) t[i] = (255 << 24 | b[p + 2] << 16 | b[p + 1] << 8 | b[p]) >>> 0; return t; };
    const global = flags & 0x80 ? table(2 << (flags & 7)) : new Uint32Array(256), screen = new Uint32Array(w * h);
    const skip = () => { while (p < b.length && b[p]) p += b[p] + 1; p++; };
    const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
    while (p < b.length) {
      const kind = b[p++];
      if (kind === 0x3b) break;
      if (kind === 0x21) { if (b[p++] === 0xf9) { const f = b[p + 1]; delay = b[p + 2] | b[p + 3] << 8; trans = f & 1 ? b[p + 4] : -1; dispose = f >> 2 & 7; } skip(); continue; }
      if (kind !== 0x2c) break;
      const x0 = short(), y0 = short(), fw = short(), fh = short(), f = b[p++], colors = f & 0x80 ? table(2 << (f & 7)) : global;
      const saved = dispose === 3 ? screen.slice() : null, rows = [];
      if (f & 0x40) for (const [s, d] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < fh; y += d) rows.push(y);
      const min = b[p++], clear = 1 << min, total = fw * fh;
      if (min < 1 || min > 11) throw Error('bad GIF data');
      let size = min + 1, avail = clear + 2, prev = -1, first = 0, acc = 0, bits = 0, n = 0, end = false;
      const plot = c => { if (n < total) { const r = Math.floor(n / fw), x = x0 + n % fw, y = y0 + (rows.length ? rows[r] : r); if (c !== trans && x < w && y < h) screen[y * w + x] = colors[c]; n++; } };
      while (p < b.length && b[p]) {
        const stop = p + 1 + b[p]; p++;
        for (; p < stop; p++) {
          if (end) continue;
          acc |= b[p] << bits; bits += 8;
          while (bits >= size && !end) {
            let code = acc & (1 << size) - 1; acc >>>= size; bits -= size;
            if (code === clear) { size = min + 1; avail = clear + 2; prev = -1; continue; }
            if (code === clear + 1 || code > avail || (prev < 0 && code > clear)) { end = true; break; }
            const start = code; let k = 0;
            if (code === avail) { if (prev < 0) { end = true; break; } stack[k++] = first; code = prev; }
            while (code > clear) { stack[k++] = suffix[code]; code = prefix[code]; }
            first = code; stack[k++] = first;
            while (k) plot(stack[--k]);
            if (prev >= 0 && avail < 4096) { prefix[avail] = prev; suffix[avail++] = first; if (avail === 1 << size && size < 12) size++; }
            prev = start;
          }
        }
      }
      p++;
      // Browsers play delays of 0 or 1 as 1/10 s, so do the same.
      if (onFrame(screen, delay < 2 ? 10 : delay, index++) === false) break;
      if (dispose === 2) for (let y = y0; y < Math.min(h, y0 + fh); y++) screen.fill(0, y * w + x0, y * w + Math.min(w, x0 + fw));
      else if (saved) screen.set(saved);
      trans = -1; delay = 10; dispose = 0;
    }
    if (!index) throw Error('empty GIF');
    return { w, h, count: index };
  }
  // Turn frame delays back into one speed plus how many beats each frame is held.
  function timing(times) {
    const min = Math.min(...times), short = times.filter(t => t < min * 1.5), beat = short.reduce((a, b) => a + b, 0) / short.length;
    return { fps: Math.min(50, Math.max(1, Math.round(100 / beat))), holds: times.map(t => Math.min(50, Math.max(1, Math.round(t / beat)))) };
  }
  return { timing, encode, decode, isGif, delays, tally };
})();
if (typeof module !== 'undefined') module.exports = Gif;
