// Import CSV data anak yatim (menu Yatim -> Import CSV) dan usia perkiraan, di DOM tiruan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const pub = new URL('../public/', import.meta.url);
function el(id) {
  const t = { id, value: '', innerHTML: '', textContent: '', hidden: false, dataset: {}, style: {}, checked: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return el('c'); }, contains() { return false; }, focus() {}, blur() {}, scrollIntoView() {} };
  return new Proxy(t, { get: (o, k) => (k in o ? o[k] : undefined), set: (o, k, v) => ((o[k] = v), true) });
}
export function muatApp(opsi = {}) {
  const els = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? (o[k] ||= el(k)) : undefined) }), store = {}, toasts = [];
  const ctx = {
    console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, setImmediate, Blob, File, URL, TextEncoder, TextDecoder, crypto, btoa, atob, Intl, Date, Math, JSON,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] },
    document: { getElementById: (id) => els[id], querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => el('x'), body: el('body'), activeElement: null, visibilityState: 'visible' },
    navigator: { onLine: false, serviceWorker: { register: async () => ({}) } },
    location: { protocol: 'file:', search: '', hash: '', pathname: '/' }, history: { replaceState() {} }, matchMedia: () => ({ matches: false }),
    addEventListener() {}, confirm: opsi.confirm || (() => true), fetch: async () => { throw new Error('offline'); }, els, toasts
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['js/pdf.js', 'js/xlsx.js', 'js/app.js', 'js/yatim.js', 'js/laporan-io.js', 'js/akun.js']) vm.runInContext(fs.readFileSync(new URL(f, pub), 'utf8'), ctx, { filename: f });
  vm.runInContext('toast = (m) => toasts.push(m);', ctx);
  return ctx;
}
const siap = async (ctx) => { for (let i = 0; i < 100 && !vm.runInContext('!!db', ctx); i++) await new Promise((r) => setImmediate(r)); };
const fileDari = (teks, name = 'data.csv') => ({ name, text: async () => teks });

test('import CSV: normalisasi, usia perkiraan, pembaruan, baris kosong dilewati', async () => {
  const c = muatApp(); await siap(c);
  const csv = '\ufeffNo;Nama;Jenis Kelamin;Tanggal Lahir;Usia;Pendidikan;Nama Ibu;Contact Person;Alamat;RT;Status Ayah\n' +
    '1;"Aisyah  Nur";Perempuan;;9;Kelas 3;Siti;81295213108;;6;wafat\n' +
    '2;Budi Santoso;Laki - Laki;17-01-2010;16;Kelas 11;Ani;+62 812-0000-1111;"Kp. Duren Baru, Blok A";3;\n' +
    '3;Cici;Perempuan;;;TK;;12345;;;\n' +
    ';;;;;;;;;;\n';
  await vm.runInContext('yImportCSV', c)(fileDari(csv));
  const A = vm.runInContext('db.yatim', c);
  assert.equal(A.length, 3);
  const a = A.find((x) => x.nama === 'Aisyah Nur');
  assert.deepEqual([a.jk, a.usia, a.jenjang, a.kelas, a.hpWali, a.wali, a.hubWali, a.ayahStatus], ['P', 9, 'SD/MI', '3', '081295213108', 'Siti', 'Ibu', 'wafat']);
  assert.match(a.alamat, /RT 006/);
  assert.equal(vm.runInContext('statusYatim', c)(a), 'Yatim');
  assert.match(vm.runInContext('umurTeks', c)(a), /^± 9 th$/);
  const b = A.find((x) => x.nama === 'Budi Santoso');
  assert.deepEqual([b.tglLahir, b.usia, b.jenjang, b.hpWali, b.alamat], ['2010-01-17', undefined, 'SMA/SMK/MA', '081200001111', 'Kp. Duren Baru, Blok A, RT 003']);
  const ci = A.find((x) => x.nama === 'Cici');
  assert.equal(ci.jenjang, 'PAUD/TK'); assert.equal(ci.hpWali, undefined, 'nomor tidak valid dibuang');
  // usia perkiraan bertambah setelah setahun
  assert.equal(vm.runInContext('umurAnak', c)({ usia: 9, usiaPer: '2026-12-13' }, '2028-01-01').th, 10);
  // import ulang: memperbarui, tidak menggandakan; kolom kosong tidak menghapus
  await vm.runInContext('yImportCSV', c)(fileDari('Nama,Usia,Sekolah\nAisyah Nur,,MI Attaawun\n'));
  const a2 = vm.runInContext('db.yatim', c).find((x) => x.nama === 'Aisyah Nur');
  assert.equal(vm.runInContext('db.yatim.length', c), 3);
  assert.deepEqual([a2.sekolah, a2.usia, a2.hpWali], ['MI Attaawun', 9, '081295213108']);
  // ekspor -> import ulang (format aplikasi sendiri) tidak menambah anak
  let ekspor = ''; vm.runInContext('unduh = (n, isi) => { globalThis.__e = isi; }', c);
  vm.runInContext('yCSV()', c); ekspor = vm.runInContext('__e', c);
  assert.ok(ekspor.split('\n')[0].includes('Usia'));
  await vm.runInContext('yImportCSV', c)(fileDari(ekspor));
  assert.equal(vm.runInContext('db.yatim.length', c), 3);
  assert.equal(vm.runInContext('db.yatim', c).find((x) => x.nama === 'Budi Santoso').tglLahir, '2010-01-17');
});

test('import CSV ditolak tanpa kolom Nama, dan dibatalkan bila tidak dikonfirmasi', async () => {
  const c = muatApp({ confirm: () => false }); await siap(c);
  await vm.runInContext('yImportCSV', c)(fileDari('A,B\n1,2\n'));
  assert.ok(c.toasts.some((m) => /Nama/.test(m)));
  await vm.runInContext('yImportCSV', c)(fileDari('Nama\nAhmad\n'));
  assert.equal(vm.runInContext('db.yatim.length', c), 0);
});

test('Data Yatim: tabel, ekspor Excel (.xlsx) & PDF mendatar sesuai filter', async () => {
  const c = muatApp(); await siap(c);
  const csv = 'Nama,L/P,Usia,Pendidikan,Nama Ibu,HP Wali,Alamat,Status Ayah\nBudi,L,9,Kelas 3,Siti,081200001111,Kp. Duren Baru,wafat\n' +
    '"Ani & ""Ana"" <b>",P,12,Kelas 6,Rina,081200002222,RT 003,wafat\nCaca,P,5,TK,,,,\n';
  await vm.runInContext('yImportCSV', c)({ name: 'x.csv', text: async () => csv });
  vm.runInContext('renderYatim()', c);
  const html = c.els.yList.innerHTML;
  assert.ok(html.includes('<table class="y-tbl">') && (html.match(/<tr data-yid=/g) || []).length === 3);
  assert.ok(html.includes('Ani &amp; &quot;Ana&quot; &lt;b&gt;'), 'isi tabel di-escape');
  assert.ok(html.includes('https://wa.me/6281200001111'));
  // filter Yatim -> 2 anak (Caca tanpa status ayah = Dhuafa)
  vm.runInContext("yState.st = 'Yatim'", c);
  assert.equal(vm.runInContext('yFilterRows().length', c), 2);
  let out = {}; vm.runInContext('unduh = (n, isi, t) => { globalThis.__o = { n, isi, t }; }', c);
  vm.runInContext('yExcel()', c); out = vm.runInContext('__o', c);
  assert.match(out.n, /^data-yatim-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const buf = new Uint8Array(await out.isi.arrayBuffer());
  assert.deepEqual([...buf.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04], 'file ZIP');
  const s = new TextDecoder('latin1').decode(buf);
  assert.ok(s.includes('xl/worksheets/sheet1.xml') && s.includes('Budi') && s.includes('081200001111') && !s.includes('Caca'));
  assert.ok(s.includes('Ani &amp; &quot;Ana&quot; &lt;b&gt;'));
  if (process.env.XLSX_OUT) fs.writeFileSync(process.env.XLSX_OUT, buf);
  vm.runInContext("document.getElementById('btnYPdf').onclick()", c); out = vm.runInContext('__o', c);
  const p = new TextDecoder('latin1').decode(new Uint8Array(await out.isi.arrayBuffer()));
  assert.ok(p.startsWith('%PDF-') && p.includes('/MediaBox [0 0 841.89 595.28]') && p.includes('Data Yatim Binaan') && !p.includes('Caca'));
  if (process.env.PDF_OUT) fs.writeFileSync(process.env.PDF_OUT, Buffer.from(await out.isi.arrayBuffer()));
  // dokumen berikutnya kembali tegak
  const prof = new TextDecoder('latin1').decode(new Uint8Array(await vm.runInContext('pdfProfil(db.yatim[0])', c).arrayBuffer()));
  assert.ok(prof.includes('/MediaBox [0 0 595.28 841.89]'));
  assert.equal(vm.runInContext('TITLES.yatim', c), 'Data Yatim');
});
