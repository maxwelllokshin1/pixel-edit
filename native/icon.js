// Draws the 16x16 pixel icon below. Usage: node icon.js out.png [size], or node icon.js out.ico
const zlib = require('zlib'), fs = require('fs');
const C = { '.': [0, 0, 0, 0], '#': [42, 36, 51, 255], s: [207, 200, 184, 255], h: [239, 233, 220, 255], l: [157, 148, 132, 255], r: [201, 63, 51, 255], o: [242, 193, 78, 255], w: [255, 250, 240, 255], g: [56, 183, 100, 255], b: [65, 166, 246, 255], p: [93, 39, 93, 255] };
const A = [
  '................', '..############..', '.#hhhhhhhhhhhh#.', '.#hsssssssss##l.', '.#hs######s#rr#.', '.#hs#bbbb##orr#.', '.#hs#bbb#ooo#l#.', '.#hs#bb#ooo#sl#.',
  '.#hs#b#ooo##sl#.', '.#hs##woo#g#sl#.', '.#hs##ww#gg#sl#.', '.#hs######s#sl#.', '.#hsrrsoosggsl#.', '.#sllllllllllll.', '..############..', '................'];
const at = (x, y, k) => C[A[Math.floor(y / k)][Math.floor(x / k)]];
const out = process.argv[2], N = +(process.argv[3] || 1024);

function png() {
  const raw = Buffer.alloc((N * 4 + 1) * N), k = N / 16;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) raw.set(at(x, y, k), y * (N * 4 + 1) + 1 + x * 4);
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(zlib.crc32(b), b.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function ico() { // plain bitmaps, bottom row first, which every version of Windows can read
  const sizes = [16, 32, 48, 64, 128], images = sizes.map(n => {
    const row = Math.ceil(n / 32) * 4, b = Buffer.alloc(40 + n * n * 4 + row * n);
    b.writeUInt32LE(40, 0); b.writeInt32LE(n, 4); b.writeInt32LE(n * 2, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14); b.writeUInt32LE(n * n * 4 + row * n, 20);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [r, g, l, a] = at(x, n - 1 - y, n / 16); b.set([l, g, r, a], 40 + (y * n + x) * 4); if (!a) b[40 + n * n * 4 + y * row + (x >> 3)] |= 128 >> (x & 7); }
    return b;
  });
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let pos = head.length; sizes.forEach((n, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = n; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(images[i].length, o + 8); head.writeUInt32LE(pos, o + 12); pos += images[i].length; });
  return Buffer.concat([head, ...images]);
}
fs.writeFileSync(out, out.endsWith('.ico') ? ico() : png());
