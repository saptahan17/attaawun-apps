// Portal donasi publik (/media/portal.js) di DOM tiruan, fetch diarahkan ke backend asli (penyimpanan tiruan).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createApp } from '../lib/media-core.mjs';

function fakeStore() {
  const m = new Map(); let v = 0;
  return {
    async get(k) { const r = m.get(k); return r ? structuredClone(r.data) : null; },
    async getWithMetadata(k) { const r = m.get(k); return r ? { data: structuredClone(r.data), etag: r.etag, metadata: {} } : null; },
    async setJSON(k, data, o = {}) { const r = m.get(k); if (o.onlyIfNew && r) return { modified: false }; if (o.onlyIfMatch && (!r || r.etag !== o.onlyIfMatch)) return { modified: false };
      m.set(k, { data: structuredClone(data), etag: 'e' + ++v }); return { modified: true, etag: 'e' + v }; },
    async set(k, data) { m.set(k, { data, etag: 'e' + ++v }); return { modified: true }; },
    async delete(k) { m.delete(k); }
  };
}
const pub = new URL('../public/', import.meta.url);
function el(id) {
  const t = { id, value: '', innerHTML: '', textContent: '', hidden: false, disabled: false, checked: false, dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener(ev, fn) { (t._l ||= {})[ev] = fn; },
    querySelector() { return el('q'); }, querySelectorAll() { return []; }, closest() { return null; }, focus() {}, scrollIntoView() {} };
  return new Proxy(t, { get: (o, k) => (k in o ? o[k] : undefined), set: (o, k, v) => ((o[k] = v), true) });
}
async function portal(app) {
  const els = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? (o[k] ||= el(k)) : undefined) }), store = {}, toasts = [];
  const ctx = {
    console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, URL, URLSearchParams, Blob, encodeURIComponent, decodeURIComponent, Intl, Date, Math, JSON,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] },
    document: { getElementById: (id) => els[id], querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => el('x'), body: el('body'), title: '', visibilityState: 'visible' },
    location: { hash: '', search: '', origin: 'https://attaawun-apps.vercel.app', href: 'https://attaawun-apps.vercel.app/media/' },
    history: { replaceState() {} }, navigator: {}, addEventListener() {}, scrollTo() {}, prompt() {},
    fetch: async (url, o = {}) => app.handle(new Request('https://attaawun-apps.vercel.app' + url, { method: o.method || 'GET', headers: o.headers, body: o.body }), { ip: '5.5.5.5' }),
    els, toasts, store
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['js/vendor/qrcode.js', 'js/qris.js', 'js/pdf.js', 'media/portal.js']) vm.runInContext(fs.readFileSync(new URL(f, pub), 'utf8'), ctx, { filename: f });
  vm.runInContext('toast = (m) => toasts.push(m);', ctx);
  await new Promise((r) => setTimeout(r, 30));
  ctx.buka = async (hash) => { ctx.location.hash = hash; await vm.runInContext('rute()', ctx); };
  return ctx;
}
function qrisContoh() {
  const tlv = (t, v) => t + String(v.length).padStart(2, '0') + v;
  const body = tlv('00', '01') + tlv('01', '11') + tlv('26', tlv('00', 'ID.CO.QRIS.WWW')) + tlv('52', '8661') + tlv('53', '360') + tlv('58', 'ID') + tlv('59', 'YAYASAN ATTAAWUN') + tlv('60', 'BOGOR') + '6304';
  let c = 0xffff; for (let i = 0; i < body.length; i++) { c ^= body.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return body + c.toString(16).toUpperCase().padStart(4, '0');
}

test('portal: beranda, program, kalkulator zakat, bayar QRIS, verifikasi, akun donatur', async () => {
  const app = createApp({ store: fakeStore(), env: { ADMIN_PASSWORD: 'pw-admin-123' } });
  const A = async (m, p, b, tok) => (await app.handle(new Request('https://x/api/media' + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: b ? JSON.stringify(b) : undefined }))).json();
  const T = (await A('POST', '/login', { username: 'admin', password: 'pw-admin-123' })).token;
  await A('PUT', '/admin/profil', { nama: 'Yayasan Attaawun', wa: '081211112222', qris: qrisContoh(), qrisNama: 'YAYASAN ATTAAWUN', bank: [{ bank: 'BSI', norek: '7123456789', an: 'Yayasan Attaawun' }], hargaEmas: 1500000, fitrah: 45000 }, T);
  const k = await A('POST', '/admin/kampanye', { judul: 'Beasiswa Santri Yatim', program: 'pendidikan', target: 20000000, status: 'aktif', unggulan: true, ringkas: 'Biaya sekolah 1 tahun' }, T);

  const c = await portal(app);
  const view = () => c.els.view.innerHTML;
  assert.match(view(), /Program pilihan/); assert.match(view(), /Beasiswa Santri Yatim/); assert.match(view(), /7123456789/);
  await c.buka('#/program/' + k.slug);
  assert.match(view(), /Cerita program/); assert.match(view(), /Jadilah donatur pertama/); assert.match(view(), /Pendidikan/);

  // kalkulator zakat penghasilan: nisab bulanan = 85 x 1.500.000 / 12 = 10.625.000
  await c.buka('#/zakat?tab=profesi');
  c.els.zGaji.value = '12.000.000';
  c.els.zForm._l.input({ target: { matches: () => false } });
  assert.match(c.els.zHasil.innerHTML, /Rp 10\.625\.000/); assert.match(c.els.zHasil.innerHTML, /Sudah wajib zakat/); assert.match(c.els.zHasil.innerHTML, /Rp 300\.000/);
  c.els.zGaji.value = '8.000.000'; c.els.zForm._l.input({ target: { matches: () => false } });
  assert.match(c.els.zHasil.innerHTML, /Belum mencapai nisab/);
  // maal: 100 jt tabungan + 10 gram emas - 5 jt utang = 110 jt >= nisab 127,5 jt? belum
  await c.buka('#/zakat?tab=maal');
  c.els.zTab.value = '150.000.000'; c.els.zGram.value = '10'; c.els.zUtang.value = '5.000.000'; c.els.zHaul.checked = true;
  c.els.zForm._l.input({ target: { matches: () => false } });
  assert.match(c.els.zHasil.innerHTML, /Rp 127\.500\.000/); assert.match(c.els.zHasil.innerHTML, /Rp 4\.000\.000/, '2,5% x 160 jt');
  // fitrah
  await c.buka('#/zakat?tab=fitrah');
  c.els.zJiwa.value = '4'; c.els.zForm._l.input({ target: { matches: () => false } });
  assert.match(c.els.zHasil.innerHTML, /Rp 180\.000/);

  // bayar donasi program via QRIS
  await c.buka('#/bayar?kampanye=' + k.id + '&nominal=250000');
  assert.match(view(), /QRIS/); assert.match(view(), /Transfer bank/);
  c.els.bNom.value = '250.000';   // DOM tiruan tidak membaca value dari HTML
  c.els.bNama.value = 'Budi'; c.els.bHp.value = '081234567890'; c.els.bDoa.value = 'Semoga lancar sekolahnya';
  await c.els.bForm.onsubmit({ preventDefault() {} });
  const kode = c.location.hash.replace('#/status/', '');
  assert.match(kode, /^ATW-[A-Z0-9]{6}$/, 'pindah ke halaman status');
  await c.buka('#/status/' + kode);
  assert.match(view(), /Menunggu pembayaran/); assert.match(view(), /<svg/, 'QRIS dinamis tampil'); assert.match(view(), /konfirmasi via WhatsApp/);
  const payload = vm.runInContext('S.qrisPayload', c);
  const total = Number(view().match(/data-salin="(\d+)"/)[1]);
  assert.ok(payload.includes('54' + String(total).length.toString().padStart(2, '0') + total), 'nominal QRIS = total + kode unik');
  assert.ok(vm.runInContext('QRIS.periksa', c)(payload).dinamis);
  assert.deepEqual(JSON.parse(c.store['attaawun-donasi-saya']), [kode]);
  // admin verifikasi -> status diterima + bukti PDF + progres program bertambah
  const d = (await A('GET', '/admin/donasi', null, T)).list.find((x) => x.kode === kode);
  await A('PUT', '/admin/donasi/' + d.id, { status: 'lunas' }, T);
  await c.buka('#/status/' + kode);
  assert.match(view(), /donasi diterima/); assert.match(view(), /Unduh bukti donasi/);
  vm.runInContext('S.program = null', c);
  await c.buka('#/program/' + k.slug);
  assert.match(view(), /Semoga lancar sekolahnya/); assert.match(view(), /Budi/);

  // akun donatur
  await c.buka('#/akun?mode=daftar');
  c.els.akNama.value = 'Budi Santoso'; c.els.akHp.value = '081234567890'; c.els.akEmail.value = ''; c.els.akPw.value = 'rahasia-budi';
  await c.els.akForm.onsubmit({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(JSON.parse(c.store['attaawun-donatur']).token);
  await c.buka('#/akun');
  assert.match(view(), /Riwayat donasi/); assert.match(view(), new RegExp(kode), 'donasi tanpa akun dengan nomor sama ikut tampil'); assert.match(view(), /Diterima/);
  // isi teks pengguna di-escape
  await A('POST', '/admin/kampanye', { judul: '<img src=x onerror=alert(1)> Program', program: 'dakwah', status: 'aktif' }, T);
  vm.runInContext('S.program = null', c); await c.buka('#/program');
  assert.ok(!view().includes('<img src=x') && view().includes('&lt;img src=x'));
});
