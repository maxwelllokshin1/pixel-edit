// Colour maths: conversions, matching colours and gradients. No DOM in here.
const Color = (() => {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mod = h => ((h % 360) + 360) % 360;
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase();

  function parseHex(text) {
    let s = String(text).trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map(c => c + c).join('');
    return /^[0-9a-f]{6}$/i.test(s) ? '#' + s.toUpperCase() : null;
  }
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

  function hsvToHex(h, s, v) {
    const f = n => { const k = (n + mod(h) / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return hex(f(5), f(3), f(1));
  }
  function hueOf(r, g, b, max, d) {
    if (!d) return 0;
    return mod(60 * (max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4));
  }
  function hexToHsv(h) {
    const [r, g, b] = rgb(h).map(v => v / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    return { h: hueOf(r, g, b, max, d), s: max ? d / max : 0, v: max };
  }
  function hexToHsl(h) {
    const [r, g, b] = rgb(h).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    return { h: hueOf(r, g, b, max, d), s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
  }
  function hslToHex(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = n => { const k = (n + mod(h) / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
    return hex(f(0), f(8), f(4));
  }

  // Mix in OKLab so in-between steps look evenly spaced to the eye.
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const gam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);
  function toLab(h) {
    const [r, g, b] = rgb(h).map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function fromLab([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return hex(gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s));
  }
  function mix(a, b, t) {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const x = toLab(a), y = toLab(b);
    return fromLab(x.map((v, i) => v + (y[i] - v) * t));
  }
  const steps = (stops, n) => Array.from({ length: n }, (_, i) => {
    const p = i / (n - 1) * (stops.length - 1), k = Math.min(Math.floor(p), stops.length - 2);
    return mix(stops[k], stops[k + 1], p - k);
  });

  function name(h) {
    const c = hexToHsl(h);
    if (c.l < 0.06) return 'black';
    if (c.l > 0.96) return 'white';
    if (c.s < 0.1) return c.l < 0.35 ? 'dark grey' : c.l > 0.7 ? 'light grey' : 'grey';
    if (c.h >= 15 && c.h < 48 && c.l < 0.42) return c.l < 0.2 ? 'dark brown' : 'brown';
    const hue = [[12, 'red'], [42, 'orange'], [66, 'yellow'], [90, 'lime'], [155, 'green'], [185, 'teal'], [205, 'cyan'], [250, 'blue'], [290, 'purple'], [325, 'magenta'], [347, 'pink'], [361, 'red']].find(x => c.h < x[0])[1];
    return (c.l < 0.3 ? 'dark ' : c.l > 0.72 ? 'light ' : '') + hue;
  }

  const toward = (h, target, amount) => {
    const d = mod(target - h + 180) - 180;
    return h + Math.sign(d) * Math.min(Math.abs(d), amount);
  };
  // t: -1 deepest shadow, 0 the colour itself, 1 brightest light.
  // Shadows lean to blue-purple and lights to yellow, as pixel artists usually shade.
  function shade(h, t) {
    if (t === 0) return h;
    const c = hexToHsl(h), k = Math.abs(t);
    return t < 0
      ? hslToHex(toward(c.h, 255, 32 * k), c.s * (1 - 0.12 * k), c.l + (Math.min(c.l, Math.max(0.07, c.l * 0.35)) - c.l) * k)
      : hslToHex(toward(c.h, 55, 28 * k), c.s * (1 - 0.1 * k), c.l + (1 - c.l) * 0.72 * k);
  }

  const SCHEMES = { mix: 'Best mix', opposite: 'Opposites', near: 'Neighbors', triad: 'Triangle', light: 'Light + shadow' };

  function matches(base, scheme, count) {
    const c = hexToHsl(base), n = name(base), grey = c.s < 0.1;
    const s = clamp(c.s, 0.38, 0.9), l = clamp(c.l, 0.32, 0.72);
    const at = (deg, dl = 0) => hslToHex(c.h + deg, s, clamp(l + dl, 0.15, 0.88));
    const shadow = ['Shadow', shade(base, -0.55), `Shade ${n} areas with this instead of black. It keeps the art lively.`];
    const light = ['Highlight', shade(base, 0.55), `Put this where light hits your ${n}.`];
    let list;
    if (scheme === 'light') list = [shadow, light,
      ['Deep shadow', shade(base, -1), 'For outlines and the darkest corners.'],
      ['Bright spot', shade(base, 1), 'Just a pixel or two, for shine.'],
      ['Soft shadow', shade(base, -0.28), 'A gentle step between base and shadow.']];
    else if (grey) list = [
      ['Cool accent', hslToHex(212, 0.62, 0.55), 'Grey goes with everything. Blue feels calm and metallic.'],
      ['Warm accent', hslToHex(36, 0.85, 0.58), 'Amber on a neutral looks like lamplight.'],
      ['Strong accent', hslToHex(352, 0.7, 0.54), 'Red stands out most. Use it for the thing to look at.'],
      ['Cool neutral', hslToHex(230, 0.16, c.l > 0.5 ? c.l - 0.3 : c.l + 0.25), 'A blue-tinted grey for shadow or metal.'],
      ['Warm neutral', hslToHex(35, 0.25, c.l > 0.5 ? c.l - 0.15 : c.l + 0.5), 'A sandy grey for stone, paper or cloth.']];
    else if (scheme === 'opposite') list = [
      ['Opposite', at(180), `Straight across the wheel from ${n}. The strongest contrast.`],
      ['Near opposite', at(150), 'Strong contrast, a little softer.'],
      ['Other near opposite', at(210), 'Pairs with the one before it for a three-color set.'],
      ['Dark opposite', at(180, -0.2), 'A background that pushes your color forward.'],
      ['Pale opposite', at(180, 0.2), 'For small sparkles and trim.']];
    else if (scheme === 'near') list = [
      ['Next door', at(30), `One step around the wheel from ${n}. Blends easily.`],
      ['Other side', at(-30), 'One step the other way. Good for soft variety.'],
      ['Two steps over', at(60), 'Still friendly, but clearly a different color.'],
      ['Two steps back', at(-60), 'Widens the set without clashing.'],
      ['Dark neighbor', at(-15, -0.18), 'A calm background for the others.']];
    else if (scheme === 'triad') list = [
      ['Triangle 1', at(120), 'A third of the way around. Bright and playful.'],
      ['Triangle 2', at(240), 'Completes the triangle. Use the least of this one.'],
      ['Dark triangle 1', at(120, -0.2), 'Shading for the first triangle color.'],
      ['Dark triangle 2', at(240, -0.2), 'Shading for the second triangle color.'],
      ['Pale triangle', at(120, 0.2), 'Highlights and trim.']];
    else list = [
      ['Opposite', at(180), `Pops hardest next to ${n}. Use a little: eyes, gems, buttons.`],
      ['Neighbor', at(32), `Sits beside ${n} on the wheel, so it blends calmly.`],
      shadow, light,
      ['Third color', at(120), 'A playful extra for items or enemies. Keep it small.']];
    const seen = new Set([base]);
    return list.slice(0, count).map(([label, h, tip]) => {
      for (let i = 0; seen.has(h) && i < 9; i++) { const q = hexToHsl(h); h = hslToHex(q.h, q.s, clamp(q.l + (c.l > 0.5 ? -0.09 : 0.09))); }
      seen.add(h);
      return { label, hex: h, tip };
    });
  }

  function gradients(base, second, count) {
    const c = hexToHsl(base), g = c.s < 0.1, s = clamp(c.s, 0.38, 0.9), l = clamp(c.l, 0.32, 0.72);
    const make = (id, label, colors, tip) => ({ id, label, colors, tip });
    return [
      make('shade', 'Shadow to light', steps([shade(base, -1), shade(base, -0.5), base, shade(base, 0.5), shade(base, 1)], count), 'Shadows drift cool and lights drift warm. Use it to shade round things: balls, faces, trees.'),
      make('near', 'Neighbors', g ? steps([hslToHex(230, 0.2, 0.3), base, hslToHex(35, 0.3, 0.75)], count) : steps([hslToHex(c.h - 40, s, clamp(l - 0.1, 0.2, 0.8)), base, hslToHex(c.h + 40, s, clamp(l + 0.1, 0.2, 0.85))], count), 'Colors that sit side by side on the wheel. Smooth for skies, water and slime.'),
      make('opposite', 'To its opposite', steps([base, g ? hslToHex(36, 0.85, 0.58) : hslToHex(c.h + 180, s, l)], count), 'Crosses the wheel, so the middle turns softer and greyer. Good for sunsets and magic.'),
      make('night', 'Into the night', steps([base, '#17122E'], count), 'Fades to deep indigo rather than flat black. Good for caves, night skies and depth.'),
      make('sun', 'Into the sun', steps([base, '#FFF3C4'], count), 'Fades to warm cream. Good for glows, fire and morning light.'),
      make('two', 'Your two colors', steps([base, second], count), 'Blends from this color to your second color. Change the second color to make your own.')
    ];
  }
  // How different two colors look: 0 is identical, black to white is 1.
  const distance = (a, b) => { const x = toLab(a), y = toLab(b); return Math.hypot(...x.map((v, i) => v - y[i])); };
  function lookalikes(list, limit = 0.035) {
    const out = [];
    list.forEach((a, i) => list.slice(i + 1).forEach(b => { if (a !== b && distance(a, b) < limit) out.push([a, b]); }));
    return out;
  }
  const lightness = h => toLab(h)[0];

  // Reads .hex, .gpl (GIMP), .pal (JASC) and Paint.NET .txt palettes.
  function parsePalette(text) {
    const out = [], lines = text.split(/\r?\n/).map(l => l.trim()), jasc = /^JASC-PAL/i.test(lines[0]), triples = jasc || /^GIMP Palette/i.test(lines[0]);
    for (const l of jasc ? lines.slice(3) : lines) {
      const n = triples && l.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(\s|$)/), h = !triples && l.match(/^#?([0-9a-f]{2})?([0-9a-f]{6})$/i);
      const c = n && n.slice(1, 4).every(v => v < 256) ? hex(+n[1], +n[2], +n[3]) : h ? '#' + h[2].toUpperCase() : null;
      if (c && !out.includes(c)) out.push(c);
    }
    return out;
  }
  const PALETTES = {
    'Sweetie 16': '1A1C2C5D275DB13E53EF7D57FFCD75A7F07038B76425717929366F3B5DC941A6F673EFF7F4F4F494B0C2566C86333C57',
    'Game Boy': '0F380F3062308BAC0F9BBC0F',
    'PICO-8': '0000001D2B537E2553008751AB52365F574FC2C3C7FFF1E8FF004DFFA300FFEC2700E43629ADFF83769CFF77A8FFCCAA',
    'Endesga 32': 'BE4A2FD77643EAD4AAE4A672B86F50733E393E2731A22633E43B44F77622FEAE34FEE76163C74D3E8948265C42193C3E124E890099DB2CE8F5FFFFFFC0CBDC8B9BB45A69883A4466262B44181425FF004468386CB55088F6757AE8B796C28569',
    'Commodore 64': '000000FFFFFF68372B70A4B26F3D86588D43352879B8C76F6F4F254339009A67594444446C6C6C9AD2846C5EB5959595',
    'ZX Spectrum': '0000000000D7D70000D700D700D70000D7D7D7D700D7D7D70000FFFF0000FF00FF00FF0000FFFFFFFF00FFFFFF',
    'CGA': '00000055FFFFFF55FFFFFFFF',
    'Black and white': '000000FFFFFF'
  };
  for (const k in PALETTES) PALETTES[k] = PALETTES[k].match(/.{6}/g).map(c => '#' + c);
  return { shade, distance, lookalikes, lightness, parsePalette, PALETTES, clamp, parseHex, rgb, hsvToHex, hexToHsv, hexToHsl, hslToHex, mix, name, matches, gradients, SCHEMES };
})();
if (typeof module !== 'undefined') module.exports = Color;
