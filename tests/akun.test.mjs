// Login pengguna, peran, data bersama di server, dan integrasi frontend (js/akun.js + app.js) tanpa browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createApp } from '../lib/media-core.mjs';

function fakeStore() {
  const m = new Map(); let v = 0;
  return {
    m,
    async get(k) { const r = m.get(k); return r ? structuredClone(r.data) : null; },
    async getWithMetadata(k) { const r = m.get(k); return r ? { data: structuredClone(r.data), etag: r.etag, metadata: {} } : null; },
    async setJSON(k, data, o = {}) {
      const r = m.get(k);
      if (o.onlyIfNew && r) return { modified: false };
      if (o.onlyIfMatch && (!r || r.etag !== o.onlyIfMatch)) return { modified: false };
      m.set(k, { data: structuredClone(data), etag: 'e' + ++v }); return { modified: true, etag: 'e' + v };
    },
    async set(k, data) { m.set(k, { data, etag: 'e' + ++v }); return { modified: true }; },
    async delete(k) { m.delete(k); }
  };
}
const PW = 'pw-utama-123';
const mk = () => { const store = fakeStore(); return { store, app: createApp({ store, env: { ADMIN_PASSWORD: PW } }) }; };
async function call(app, method, path, body, tok) {
  const h = {}; if (tok) h.authorization = 'Bearer ' + tok; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await app.handle(new Request('https://x/api/media' + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined }), { ip: '9.9.9.9' });
  return { s: r.status, d: await r.json() };
}
const login = async (app, username, password) => (await call(app, 'POST', '/login', { username, password })).d;

test('akun utama, buat pengguna, login per peran, izin', async () => {
  const { app, store } = mk();
  const root = await login(app, 'admin', PW);
  assert.equal(root.user.role, 'admin');
  assert.ok((await login(app, '', PW)).token, 'login lama (tanpa username) tetap bisa');
  const T = root.token;
  assert.equal((await call(app, 'POST', '/admin/users', { username: 'Admin', nama: 'X', role: 'admin', password: '12345678' }, T)).s, 422);
  assert.equal((await call(app, 'POST', '/admin/users', { username: 'siti', nama: 'Siti', role: 'bendahara', password: 'pendek' }, T)).s, 422);
  const b = await call(app, 'POST', '/admin/users', { username: 'Siti.Bendahara', nama: 'Siti', role: 'bendahara', password: 'rahasia-siti' }, T);
  assert.equal(b.s, 201); assert.equal(b.d.username, 'siti.bendahara'); assert.ok(!('hash' in b.d) && !('salt' in b.d));
  assert.equal((await call(app, 'POST', '/admin/users', { username: 'siti.bendahara', nama: 'Siti 2', role: 'pengurus', password: 'rahasia-siti' }, T)).s, 409);
  await call(app, 'POST', '/admin/users', { username: 'ahmad', nama: 'Ahmad', role: 'pengurus', password: 'rahasia-ahmad' }, T);
  await call(app, 'POST', '/admin/users', { username: 'rina', nama: 'Rina', role: 'media', password: 'rahasia-rina' }, T);
  const raw = JSON.stringify(store.m.get('media/users') || store.m.get('users'));
  assert.ok(!raw.includes('rahasia-siti'), 'password disimpan sebagai hash');
  assert.equal((await call(app, 'POST', '/login', { username: 'siti.bendahara', password: 'salah' })).s, 401);
  const S = (await login(app, 'siti.bendahara', 'rahasia-siti')).token;
  const A = (await login(app, 'ahmad', 'rahasia-ahmad')).token;
  const R = (await login(app, 'rina', 'rahasia-rina')).token;
  const me = (await call(app, 'GET', '/admin/me', undefined, S)).d;
  assert.deepEqual([me.nama, me.role, me.izin.users, me.izin.dataTulis, me.izin.media], ['Siti', 'bendahara', false, true, true]);
  assert.equal((await call(app, 'GET', '/admin/users', undefined, S)).s, 403, 'bendahara tidak kelola pengguna');
  assert.equal((await call(app, 'GET', '/admin/crm', undefined, A)).s, 403, 'pengurus tidak buka admin media');
  assert.equal((await call(app, 'GET', '/admin/crm', undefined, R)).s, 200, 'tim media buka admin media');
  // data bersama
  const data = { data: { versi: 1, kategori: [{ id: 'infaq', nama: 'Infaq', jenis: 'in' }], transaksi: [{ id: 1, tanggal: '2026-12-13', jenis: 'in', kategori: 'infaq', jumlah: 50000 }], yatim: [] }, meta: { ubah: { 't:1': 1 }, hapus: {} } };
  assert.equal((await call(app, 'GET', '/admin/data', undefined, A)).d.data, null);
  assert.equal((await call(app, 'PUT', '/admin/data', { ...data, etag: null }, A)).s, 403, 'pengurus tidak bisa menulis');
  assert.equal((await call(app, 'PUT', '/admin/data', { ...data, etag: null }, R)).s, 403, 'tim media tidak bisa menulis keuangan');
  const w = await call(app, 'PUT', '/admin/data', { ...data, etag: null }, S);
  assert.equal(w.s, 200); assert.equal(w.d.oleh, 'Siti');
  const g = (await call(app, 'GET', '/admin/data', undefined, A)).d;
  assert.equal(g.data.transaksi[0].jumlah, 50000); assert.equal(g.etag, w.d.etag);
  assert.equal((await call(app, 'PUT', '/admin/data', { ...data, etag: 'kuno' }, S)).s, 409, 'etag lama ditolak');
  assert.equal((await call(app, 'PUT', '/admin/data', { data: { kategori: 'x' } }, S)).s, 422);
  // nonaktifkan & ganti peran berlaku untuk penulisan walau token masih berlaku
  const sid = b.d.id;
  await call(app, 'PUT', '/admin/users/' + sid, { nama: 'Siti', role: 'pengurus', aktif: true }, T);
  assert.equal((await call(app, 'PUT', '/admin/data', { ...data, etag: g.etag }, S)).s, 403);
  await call(app, 'PUT', '/admin/users/' + sid, { nama: 'Siti', role: 'bendahara', aktif: false }, T);
  assert.equal((await call(app, 'PUT', '/admin/data', { ...data, etag: g.etag }, S)).s, 401);
  assert.equal((await call(app, 'POST', '/login', { username: 'siti.bendahara', password: 'rahasia-siti' })).s, 401, 'akun nonaktif tidak bisa masuk');
  // ganti password sendiri
  assert.equal((await call(app, 'PUT', '/admin/me/password', { lama: 'salah', baru: 'baru-ahmad-1' }, A)).s, 401);
  assert.equal((await call(app, 'PUT', '/admin/me/password', { lama: 'rahasia-ahmad', baru: 'baru-ahmad-1' }, A)).s, 200);
  assert.equal((await call(app, 'POST', '/login', { username: 'ahmad', password: 'baru-ahmad-1' })).s, 200);
  assert.equal((await call(app, 'PUT', '/admin/me/password', { lama: PW, baru: 'xxxxxxxxxx' }, T)).s, 400, 'akun utama lewat env');
});

/* ---------- frontend: app.js + akun.js + yatim.js di DOM tiruan, fetch diarahkan ke backend ---------- */
const pub = new URL('../public/', import.meta.url);
function el(id) {
  const t = { id, value: '', innerHTML: '', textContent: '', hidden: false, disabled: false, dataset: {}, style: {}, checked: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener(ev, fn) { (t._l ||= {})[ev] = fn; }, removeEventListener() {},
    setAttribute() {}, getAttribute() { return null; }, querySelector() { return el('q'); }, querySelectorAll() { return []; }, closest() { return el('c'); },
    contains() { return false; }, focus() {}, blur() {}, scrollIntoView() {}, click() {}, appendChild(c) { return c; }, remove() {}, reset() {} };
  return new Proxy(t, { get: (o, k) => (k in o ? o[k] : undefined), set: (o, k, v) => ((o[k] = v), true) });
}
function device(app, store = {}) {
  const els = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? (o[k] ||= el(k)) : undefined) }), toasts = [];
  const ctx = {
    console, setTimeout: (f, ms) => (ms <= 900 ? setTimeout(f, 0) : 0), clearTimeout() {}, setInterval: () => 0, setImmediate, Blob, File, URL, TextEncoder, TextDecoder, crypto, btoa, atob, Intl, Date, Math, JSON,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] },
    document: { getElementById: (id) => els[id], querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => el('x'),
      body: el('body'), documentElement: el('html'), activeElement: null, visibilityState: 'visible' },
    navigator: { onLine: true, serviceWorker: { register: async () => ({}) } },
    location: { protocol: 'https:', search: '', hash: '', pathname: '/', origin: 'https://attaawun-apps.vercel.app', reload() { ctx.reloaded = true; } },
    history: { replaceState() {} }, matchMedia: () => ({ matches: false }), addEventListener() {}, confirm: () => true, prompt: () => null, isSecureContext: true,
    fetch: async (url, o = {}) => app.handle(new Request('https://attaawun-apps.vercel.app' + url, { method: o.method || 'GET', headers: o.headers, body: o.body }), { ip: '1.1.1.1' }),
    els, toasts, store
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['js/pdf.js', 'js/xlsx.js', 'js/app.js', 'js/yatim.js', 'js/laporan-io.js', 'js/akun.js']) vm.runInContext(fs.readFileSync(new URL(f, pub), 'utf8'), ctx, { filename: f });
  vm.runInContext('toast = (m) => toasts.push(m);', ctx);
  return ctx;
}
const tunggu = async (ctx, f, n = 200) => { for (let i = 0; i < n; i++) { if (vm.runInContext(f, ctx)) return true; await new Promise((r) => setTimeout(r, 5)); } return false; };
async function masuk(ctx, username, password) {
  ctx.els.lgUser.value = username; ctx.els.lgPw.value = password;
  await ctx.els.lgForm._l.submit({ preventDefault() {} });
  await tunggu(ctx, 'typeof db !== "undefined" && db && !syncBusy');
}

test('frontend: wajib login, data tersimpan ke server, HP lain melihat, pengurus hanya lihat', async () => {
  const { app } = mk();
  const T = (await login(app, 'admin', PW)).token;
  await call(app, 'POST', '/admin/users', { username: 'bendahara', nama: 'Bu Bendahara', role: 'bendahara', password: 'rahasia-bdh' }, T);
  await call(app, 'POST', '/admin/users', { username: 'ahmad', nama: 'Ahmad', role: 'pengurus', password: 'rahasia-ahmad' }, T);

  const hp1 = device(app);
  assert.equal(vm.runInContext('typeof db === "undefined" || !db', hp1), true, 'belum login: aplikasi belum dimulai');
  assert.equal(hp1.els.loginGate.hidden, false, 'layar login tampil');
  hp1.els.lgUser.value = 'bendahara'; hp1.els.lgPw.value = 'salah';
  await hp1.els.lgForm._l.submit({ preventDefault() {} });
  assert.match(hp1.els.lgMsg.textContent, /salah/);
  await masuk(hp1, 'bendahara', 'rahasia-bdh');
  assert.equal(hp1.els.loginGate.hidden, true);
  assert.equal(hp1.els.cardAkun.hidden, false); assert.equal(hp1.els.cardSync.hidden, true);
  assert.equal(hp1.els.akNama.textContent, 'Bu Bendahara');
  vm.runInContext(`db.transaksi.push({ id: 77, tanggal: bulan + '-02', jenis: 'in', kategori: 'infaq', jumlah: 125000, catatan: 'Kotak amal' });
    db.yatim.push({ id: 5, nama: 'Ahmad Fauzi', jk: 'L', tglLahir: '2015-01-01', binaan: 'aktif' }); save();`, hp1);
  await vm.runInContext('sinkron(true)', hp1);
  const srv = (await call(app, 'GET', '/admin/data', undefined, T)).d;
  assert.ok(srv.data.transaksi.some((t) => t.id === 77), 'transaksi masuk ke server');
  assert.ok(srv.data.yatim.some((a) => a.nama === 'Ahmad Fauzi'), 'data anak yatim ikut');
  assert.equal(srv.oleh, 'Bu Bendahara');

  const hp2 = device(app);
  await masuk(hp2, 'ahmad', 'rahasia-ahmad');
  assert.ok(vm.runInContext('db.transaksi.some((t) => t.id === 77) && db.yatim.length === 1', hp2), 'HP pengurus melihat data yayasan');
  assert.equal(vm.runInContext('bisaUbah()', hp2), false);
  vm.runInContext('ySimpan()', hp2);
  assert.ok(hp2.toasts.some((m) => /hanya bisa melihat/.test(m)), 'pengurus ditolak saat mengubah');

  // HP1 hapus transaksi, HP3 (bendahara, data lama) tidak menghidupkannya lagi
  const hp3 = device(app); await masuk(hp3, 'bendahara', 'rahasia-bdh');
  vm.runInContext('db.transaksi = db.transaksi.filter((t) => t.id !== 77); save();', hp1);
  await vm.runInContext('sinkron(true)', hp1);
  vm.runInContext(`db.transaksi.push({ id: 88, tanggal: bulan + '-03', jenis: 'out', kategori: 'operasional', jumlah: 40000 }); save();`, hp3);
  await vm.runInContext('sinkron(true)', hp3);
  const akhir = (await call(app, 'GET', '/admin/data', undefined, T)).d.data.transaksi.map((t) => t.id).sort();
  assert.deepEqual(akhir, [88], 'hapus dari HP1 & tambah dari HP3 sama-sama tersimpan');

  // sesi tidak valid -> layar login muncul lagi
  vm.runInContext("auth.token = 'rusak.token'", hp2);
  await vm.runInContext('sinkron(true)', hp2);
  assert.equal(hp2.els.loginGate.hidden, false);
  // keluar menghapus data di HP
  vm.runInContext('keluar()', hp1);
  assert.equal(hp1.store['attaawun-auth'], undefined); assert.equal(hp1.store['attaawun-finance'], undefined); assert.ok(hp1.reloaded);
});
