// Writes a 1024px PNG of the 16x16 pixel icon below. Usage: node icon.js out.png
const zlib = require('zlib'), fs = require('fs');
const C = { '.': [0, 0, 0, 0], '#': [42, 36, 51, 255], s: [207, 200, 184, 255], h: [239, 233, 220, 255], l: [157, 148, 132, 255], r: [201, 63, 51, 255], o: [242, 193, 78, 255], w: [255, 250, 240, 255], g: [56, 183, 100, 255], b: [65, 166, 246, 255], p: [93, 39, 93, 255] };
const A = [
  '................', '..############..', '.#hhhhhhhhhhhh#.', '.#hsssssssss##l.', '.#hs######s#rr#.', '.#hs#bbbb##orr#.', '.#hs#bbb#ooo#l#.', '.#hs#bb#ooo#sl#.',
  '.#hs#b#ooo##sl#.', '.#hs##woo#g#sl#.', '.#hs##ww#gg#sl#.', '.#hs######s#sl#.', '.#hsrrsoosggsl#.', '.#sllllllllllll.', '..############..', '................'];
const N = 1024, raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = C[A[y >> 6][x >> 6]]; raw.set(c, y * (N * 4 + 1) + 1 + x * 4); }
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(zlib.crc32(b), b.length + 4); return o; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(process.argv[2], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
