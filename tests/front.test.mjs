import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const pub = new URL('../public/', import.meta.url);
function el() {
  const t = { value: '', innerHTML: '', textContent: '', hidden: false, dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, focus() {}, scrollIntoView() {}, closest() { return null; } };
  return new Proxy(t, { get: (o, k) => (k in o ? o[k] : undefined), set: (o, k, v) => ((o[k] = v), true) });
}
function load(file, extra = '') {
  const els = {};
  const ctx = { console, URL, URLSearchParams, Blob, setTimeout, clearTimeout, encodeURIComponent, decodeURIComponent,
    document: { getElementById: (id) => (els[id] ||= el()), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, body: el(), title: '' },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { origin: 'https://attaawun-finance.netlify.app', search: '', href: 'https://x/media/' },
    history: { pushState() {} }, fetch: async () => { throw new Error('offline'); }, addEventListener() {}, navigator: {}, window: null, scrollTo() {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL(file, pub), 'utf8') + extra, ctx);
  return ctx;
}

test('admin: isi template, rapikan sapaan kosong, tautan konten, WA link', () => {
  const c = load('admin/admin.js', `
    ;S.crm.profil = { nama: 'Yayasan Attaawun', rekening: 'BSI 123', wa: '6281211112222', situs: 'https://attaawun-finance.netlify.app/' };
    globalThis.out = {
      a: isiPesan('Assalamu\\'alaikum {sapaan} {nama},\\n\\n*{judul}*\\n{ringkasan}\\n\\n\\n\\nInfo: {link}\\nRek: {rekening} · WA {wa} {tidakada}', { nama: 'Ahmad', sapaan: 'Bapak' }, { judul: 'Santunan Yatim', ringkas: '25 anak', slug: 'santunan yatim' }),
      b: isiPesan('Halo {sapaan} {nama}, apa kabar?', { nama: 'Rina', sapaan: '' }),
      c: isiPesan('{link}', { nama: 'x' }),
      w: waLink('6281200000001', 'Halo & salam\\nbaris 2'),
      csv: parseCSV('\\ufeffNama;No WA;Sapaan;Kategori\\n"H. Ahmad, S.E.";0812 3456 7890;Bapak;Tetap\\n\\n"Ibu ""Siti""";\\'081299990000;Ibu;insidental\\n'),
    };`);
  const o = c.out;
  assert.match(o.a, /^Assalamu'alaikum Bapak Ahmad,/);
  assert.ok(o.a.includes('*Santunan Yatim*\n25 anak'));
  assert.ok(o.a.includes('https://attaawun-finance.netlify.app/media/?id=santunan%20yatim'), 'situs tanpa garis miring ganda');
  assert.ok(o.a.includes('Rek: BSI 123 · WA 081211112222 {tidakada}'), 'kode tak dikenal dibiarkan');
  assert.ok(!/\n{3,}/.test(o.a), 'baris kosong berlebih dirapikan');
  assert.equal(o.b, 'Halo Rina, apa kabar?');
  assert.equal(o.c, 'https://attaawun-finance.netlify.app/media/');
  assert.equal(o.w, 'https://wa.me/6281200000001?text=Halo%20%26%20salam%0Abaris%202');
  assert.equal(o.csv.length, 2);
  assert.equal(o.csv[0].nama, 'H. Ahmad, S.E.'); assert.equal(o.csv[0].hp, '0812 3456 7890'); assert.equal(o.csv[0].kategori, 'tetap');
  assert.equal(o.csv[1].nama, 'Ibu "Siti"'); assert.equal(o.csv[1].hp, '081299990000');
  assert.throws(() => vm.runInContext('parseCSV("a,b\\n1,2")', c), /nama/);
});

test('publik: isi konten di-escape (tanpa XSS), tautan & tebal', () => {
  const c = load('media/portal.js', `;globalThis.h = isiHTML('Halo <img src=x onerror=alert(1)> *Penting*\\nbaris\\n\\nLihat https://contoh.id/a?b=1. "kutip"'); globalThis.y = ytId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3');`);
  assert.ok(!c.h.includes('<img'), 'tag HTML dari isi tidak dirender');
  assert.ok(c.h.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(c.h.includes('<b>Penting</b>') && c.h.includes('<br>') && (c.h.match(/<p>/g) || []).length === 2);
  assert.ok(c.h.includes('<a href="https://contoh.id/a?b=1" target="_blank" rel="noopener nofollow">'));
  assert.ok(c.h.includes('&quot;kutip&quot;'));
  assert.equal(c.y, 'dQw4w9WgXcQ');
});
