'use strict';
/* Lets the editor run in an ordinary web browser, doing the jobs the Mac app's window normally does:
   opening and saving files, the clipboard, settings and the recovery copy. Does nothing inside the Mac app. */
if (!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pixel) && !window.PixelHost) window.PixelHost = (() => {
  let dirty = false, clip = null, pasted = null, nextId = 1; const handles = new Map(), spare = new Map();
  const TYPES = { pixeledit: ['Pixel Edit project', 'application/x-pixeledit'], png: ['PNG picture', 'image/png'], gif: ['Animated GIF', 'image/gif'], hex: ['Palette', 'text/plain'] };
  const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  const blobOf = (data, type) => new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type });

  // Small private store. Falls back to memory when the browser blocks storage.
  const db = new Promise(ok => { try { const r = indexedDB.open('pixel-edit', 1); r.onupgradeneeded = () => r.result.createObjectStore('kept'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } });
  async function kept(mode, fn, fallback) {
    const d = await db; if (!d) return fallback();
    return new Promise(ok => { try { const t = d.transaction('kept', mode), r = fn(t.objectStore('kept')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ok(fallback()); } catch { ok(fallback()); } });
  }
  const read = k => kept('readonly', s => s.get(k), () => spare.get(k)), write = (k, v) => kept('readwrite', s => s.put(v, k), () => { spare.set(k, v); }), clear = k => kept('readwrite', s => s.delete(k), () => { spare.delete(k); });

  function choose(accept) {
    return new Promise(ok => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none'; document.body.append(i);
      const done = f => { i.remove(); window.removeEventListener('focus', back); ok(f || null); };
      const back = () => setTimeout(() => { if (i.isConnected && !i.files.length) done(null); }, 1500); // older browsers do not report Cancel
      i.onchange = () => done(i.files[0]); i.oncancel = () => done(null); if (!('oncancel' in i)) window.addEventListener('focus', back); i.click();
    });
  }
  async function open(m) {
    const accept = m.kind === 'palette' ? '.hex,.gpl,.pal,.txt,.png,.gif' : (m.project ? '.pixeledit,' : '') + 'image/*';
    if (m.project && window.showOpenFilePicker) {
      try {
        const [h] = await showOpenFilePicker({ types: [{ description: 'Projects and pictures', accept: { 'application/x-pixeledit': ['.pixeledit'], 'image/*': ['.png', '.gif', '.jpg', '.jpeg', '.webp', '.bmp'] } }] }), f = await h.getFile();
        const path = 'file-' + nextId++; handles.set(path, h); return { name: f.name, path, data: await base64(f) };
      } catch (e) { if (e.name === 'AbortError') return null; } // anything else: use the simple picker
    }
    const f = await choose(accept); return f && { name: f.name, path: null, data: await base64(f) };
  }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  async function save(m) {
    const [description, type] = TYPES[m.ext], blob = blobOf(m.data, type), wanted = m.name + '.' + m.ext, base = n => n.replace(/\.[^.]+$/, '');
    const side = name => { if (m.side) download(base(name) + '.json', new Blob([m.side.replace('__IMAGE__', () => JSON.stringify(name).slice(1, -1))], { type: 'application/json' })); };
    const put = async h => { const w = await h.createWritable(); await w.write(blob); await w.close(); };
    if (handles.has(m.path)) { try { await put(handles.get(m.path)); return { path: m.path, name: m.name }; } catch (e) { if (e.name === 'AbortError') return null; } }
    if (window.showSaveFilePicker) {
      try {
        const h = await showSaveFilePicker({ suggestedName: wanted, types: [{ description, accept: { [type]: ['.' + m.ext] } }] }); await put(h);
        const path = 'file-' + nextId++; handles.set(path, h); side(h.name); return { path, name: base(h.name) };
      } catch (e) { if (e.name === 'AbortError') return null; }
    }
    download(wanted, blob); side(wanted); return { path: null, name: m.name };
  }
  const actions = {
    state(m) { dirty = m.dirty; document.title = (m.dirty ? '• ' : '') + m.name + ' - Pixel Edit'; },
    open, save, openPath: () => null,
    copy(m) { clip = m.data; try { navigator.clipboard.write([new ClipboardItem({ 'image/png': blobOf(m.data, 'image/png') })]).catch(() => {}); } catch { /* still works inside the app */ } },
    paste() { const data = pasted || clip; pasted = null; return data ? { data } : null; },
    prefsRead: () => read('settings'), prefsWrite: m => write('settings', m.text), safeRead: () => read('recovery'), safeWrite: m => write('recovery', m.text), safeClear: () => clear('recovery')
  };
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // The Mac app gets these from its menu bar.
  const typing = () => { const a = document.activeElement; return a && a.tagName === 'INPUT' && !['range', 'checkbox'].includes(a.type); };
  const KEYS = { z: 'undo', y: 'redo', s: 'save', o: 'open', c: 'copy', x: 'cut', a: 'selectAll', d: 'deselect', e: 'export', i: 'import' }, SHIFTED = { z: 'redo', s: 'saveAs', e: 'gif' };
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return; const k = e.key.toLowerCase(), name = e.shiftKey ? SHIFTED[k] : KEYS[k];
    if (!name || (typing() && !['s', 'o', 'e'].includes(k))) return; e.preventDefault(); window.PE.menu(name);
  });
  document.addEventListener('paste', async e => {
    if (typing()) return; e.preventDefault(); const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) pasted = await base64(f); window.PE.menu('paste');
  });
  return { web: true, post: async m => { const r = await actions[m.a](m); return r === undefined ? null : r; } };
})();
