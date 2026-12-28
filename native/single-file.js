// Packs web/ into one HTML file that opens in any browser. Usage: node single-file.js webFolder out.html
const fs = require('fs'), path = require('path'), [, , dir, out] = process.argv, read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const css = read('style.css').replace(/url\((\w+\.ttf)\)/g, (_, f) => `url(data:font/ttf;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')})`);
let html = read('index.html').replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}</style>`);
html = html.replace(/<script src="([\w.]+)"><\/script>/g, (_, f) => { const js = read(f); if (/<\/script/i.test(js)) throw Error(f + ' cannot be embedded'); return `<script>\n${js}</script>`; });
if (/(src|href)="[\w.]+"|url\((?!"?data:)/.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw Error('something was not embedded');
const icon = path.join(require('os').tmpdir(), `pixel-edit-icon-${process.pid}.png`);
require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'icon.js'), icon, '64']);
html = html.replace('<title>', () => `<link rel="icon" href="data:image/png;base64,${fs.readFileSync(icon).toString('base64')}">\n<title>`); fs.unlinkSync(icon);
fs.writeFileSync(out, html);
