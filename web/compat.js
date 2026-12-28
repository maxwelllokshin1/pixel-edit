'use strict';
// Stand-ins for features that older versions of macOS and older browsers do not have.
for (const P of [Array, Uint8Array, Uint32Array]) if (!P.prototype.at) Object.defineProperty(P.prototype, 'at', { value(i) { return this[i < 0 ? this.length + i : i]; }, configurable: true, writable: true });
if (!Array.prototype.findLast) Object.defineProperty(Array.prototype, 'findLast', { value(f) { for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i]; }, configurable: true, writable: true });

const keyboardFocus = e => { try { return e.matches(':focus-visible'); } catch { return false; } };

function openModal(d) {
  if (d.showModal) return d.showModal();
  const back = document.createElement('div'); back.className = 'oldback'; d.classList.add('olddialog'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.before(back);
  const top = () => [...document.querySelectorAll('.olddialog')].pop() === d;
  const key = e => { if (e.key === 'Escape' && top()) { e.preventDefault(); d.oncancel(e); } };
  const keep = e => { if (top() && !d.contains(e.target)) (d.querySelector('input') || d.querySelector('button')).focus(); };
  document.addEventListener('keydown', key); document.addEventListener('focusin', keep);
  d.close = () => { back.remove(); document.removeEventListener('keydown', key); document.removeEventListener('focusin', keep); };
}

// zlib-format compression, used when the system has no CompressionStream.
const Zlib = (() => {
  const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DX = DIST.map((_, i) => i < 4 ? 0 : (i >> 1) - 1);
  const flip = (v, n) => { let r = 0; while (n--) { r = r << 1 | v & 1; v >>= 1; } return r; };
  const place = (table, v) => { let i = table.length - 1; while (table[i] > v) i--; return i; };

  function deflate(b) {
    let out = new Uint8Array(1024 + (b.length >> 2)), n = 0, acc = 0, bits = 0;
    const put = v => { if (n === out.length) { const c = new Uint8Array(n * 2); c.set(out); out = c; } out[n++] = v; };
    const add = (v, k) => { acc |= v << bits; bits += k; while (bits >= 8) { put(acc & 255); acc >>>= 8; bits -= 8; } };
    const symbol = s => s < 144 ? add(flip(48 + s, 8), 8) : s < 256 ? add(flip(256 + s, 9), 9) : s < 280 ? add(flip(s - 256, 7), 7) : add(flip(s - 88, 8), 8);
    put(0x78); put(0x9c); add(3, 3); // one final block with the standard code table
    const seen = new Int32Array(32768).fill(-1);
    for (let i = 0; i < b.length;) {
      let run = 0, back = 0;
      if (i + 3 < b.length) {
        const h = Math.imul(b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24, 0x9e3779b1) >>> 17, at = seen[h]; seen[h] = i;
        if (at >= 0 && i - at <= 32768) { while (run < 258 && i + run < b.length && b[at + run] === b[i + run]) run++; back = i - at; }
      }
      if (run < 4) { symbol(b[i++]); continue; }
      const l = place(LEN, run), d = place(DIST, back);
      symbol(257 + l); add(run - LEN[l], LX[l]); add(flip(d, 5), 5); add(back - DIST[d], DX[d]); i += run;
    }
    symbol(256); if (bits) put(acc & 255);
    let s1 = 1, s2 = 0; for (const v of b) { s1 = (s1 + v) % 65521; s2 = (s2 + s1) % 65521; }
    for (const v of [s2 >> 8, s2 & 255, s1 >> 8, s1 & 255]) put(v);
    return out.slice(0, n);
  }

  function inflate(b) {
    let out = new Uint8Array(b.length * 8 + 1024), n = 0, p = 2, acc = 0, bits = 0;
    const need = k => { if (n + k > out.length) { const c = new Uint8Array(Math.max(out.length * 2, n + k)); c.set(out); out = c; } };
    const take = k => { while (bits < k) { if (p >= b.length) throw Error('damaged data'); acc |= b[p++] << bits; bits += 8; } const v = acc & (1 << k) - 1; acc >>>= k; bits -= k; return v; };
    const tree = lens => { const count = new Uint16Array(16), at = new Uint16Array(16), order = []; for (const l of lens) count[l]++; count[0] = 0; for (let i = 1; i < 16; i++) at[i] = at[i - 1] + count[i - 1]; lens.forEach((l, s) => { if (l) order[at[l]++] = s; }); return { count, order }; };
    const read = t => { let code = 0, first = 0, index = 0; for (let l = 1; l < 16; l++) { code |= take(1); const c = t.count[l]; if (code - first < c) return t.order[index + code - first]; index += c; first = first + c << 1; code <<= 1; } throw Error('damaged data'); };
    for (let last = 0; !last;) {
      last = take(1); const kind = take(2);
      if (kind === 0) { acc = bits = 0; const k = b[p] | b[p + 1] << 8; p += 4; if (p + k > b.length) throw Error('damaged data'); need(k); out.set(b.subarray(p, p + k), n); n += k; p += k; continue; }
      if (kind === 3) throw Error('damaged data');
      let lit, dist;
      if (kind === 1) { lit = tree(Array.from({ length: 288 }, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)); dist = tree(Array(30).fill(5)); }
      else {
        const a = take(5) + 257, c = take(5) + 1, k = take(4) + 4, small = Array(19).fill(0), lens = [];
        for (let i = 0; i < k; i++) small[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][i]] = take(3);
        const t = tree(small);
        while (lens.length < a + c) { const s = read(t); if (s < 16) lens.push(s); else { const v = s === 16 ? lens[lens.length - 1] : 0; for (let r = s === 16 ? take(2) + 3 : s === 17 ? take(3) + 3 : take(7) + 11; r--;) lens.push(v); } }
        lit = tree(lens.slice(0, a)); dist = tree(lens.slice(a, a + c));
      }
      for (let s; (s = read(lit)) !== 256;) {
        if (s < 256) { need(1); out[n++] = s; continue; }
        const l = LEN[s - 257] + take(LX[s - 257]), d = read(dist), back = DIST[d] + take(DX[d]);
        if (back > n) throw Error('damaged data'); need(l); for (let i = 0; i < l; i++, n++) out[n] = out[n - back];
      }
    }
    return out.slice(0, n);
  }
  return { deflate, inflate };
})();
if (typeof module !== 'undefined') module.exports = Zlib;
