import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, normHp } from '../lib/media-core.mjs';

// Tiruan Netlify Blobs (etag + onlyIfMatch/onlyIfNew)
function fakeStore() {
  const m = new Map(); let v = 0;
  const salin = (x) => (x instanceof Uint8Array ? x.slice().buffer : structuredClone(x));
  return {
    m,
    async get(k, { type } = {}) { const r = m.get(k); return r ? (type === 'json' ? structuredClone(r.data) : r.data) : null; },
    async getWithMetadata(k) { const r = m.get(k); return r ? { data: salin(r.data), etag: r.etag, metadata: r.metadata } : null; },
    async setJSON(k, data, o = {}) {
      const r = m.get(k);
      if (o.onlyIfNew && r) return { modified: false };
      if (o.onlyIfMatch && (!r || r.etag !== o.onlyIfMatch)) return { modified: false };
      m.set(k, { data: structuredClone(data), etag: 'e' + ++v }); return { modified: true, etag: 'e' + v };
    },
    async set(k, data, o = {}) { m.set(k, { data, metadata: o.metadata, etag: 'e' + ++v }); return { modified: true }; },
    async delete(k) { m.delete(k); }
  };
}
const PW = 'rahasia-yayasan-123';
const mk = (env = { ADMIN_PASSWORD: PW }) => { const store = fakeStore(); return { store, app: createApp({ store, env }) }; };
const call = async (app, method, path, { body, token, headers = {}, raw } = {}) => {
  const h = { ...headers }; if (token) h.authorization = 'Bearer ' + token;
  if (body !== undefined) h['content-type'] = 'application/json';
  const res = await app.handle(new Request('https://x.test/api/media' + path, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) }), { ip: '1.2.3.4' });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, res, data: ct.includes('json') ? await res.json() : null };
};
const login = async (app) => (await call(app, 'POST', '/login', { body: { password: PW } })).data.token;
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);

test('login: tanpa ADMIN_PASSWORD 503, salah 401, benar dapat token, rate limit 429', async () => {
  assert.equal((await call(mk({}).app, 'POST', '/login', { body: { password: 'x' } })).status, 503);
  const { app } = mk();
  assert.equal((await call(app, 'POST', '/login', { body: { password: 'salah' } })).status, 401);
  assert.ok(await login(app));
  for (let i = 0; i < 8; i++) await call(app, 'POST', '/login', { body: { password: 'salah' } });
  assert.equal((await call(app, 'POST', '/login', { body: { password: PW } })).status, 429);
});

test('admin wajib token valid; token kedaluwarsa & palsu ditolak', async () => {
  const store = fakeStore(); let t = 1e12;
  const app = createApp({ store, env: { ADMIN_PASSWORD: PW }, now: () => t });
  assert.equal((await call(app, 'GET', '/admin/konten')).status, 401);
  const tok = await login(app);
  assert.equal((await call(app, 'GET', '/admin/konten', { token: tok })).status, 200);
  assert.equal((await call(app, 'GET', '/admin/konten', { token: tok.slice(0, -2) + 'xx' })).status, 401);
  const lain = createApp({ store, env: { ADMIN_PASSWORD: 'pw-lain' }, now: () => t });
  assert.equal((await call(lain, 'GET', '/admin/konten', { token: tok })).status, 401, 'ganti password membatalkan token');
  t += 8 * 24 * 3600e3;   // sesi berlaku 7 hari
  assert.equal((await call(app, 'GET', '/admin/konten', { token: tok })).status, 401);
});

test('upload: cek jenis, isi file, ukuran; file bisa diambil publik', async () => {
  const { app } = mk(); const tok = await login(app);
  assert.equal((await call(app, 'POST', '/admin/upload', { token: tok, raw: JPG, headers: { 'content-type': 'text/html' } })).status, 415);
  assert.equal((await call(app, 'POST', '/admin/upload', { token: tok, raw: new Uint8Array([60, 104, 116, 109, 108]), headers: { 'content-type': 'image/jpeg' } })).status, 415, 'HTML berpura-pura JPG');
  assert.equal((await call(app, 'POST', '/admin/upload', { token: tok, raw: new Uint8Array(5 * 1024 * 1024).fill(0xff), headers: { 'content-type': 'image/jpeg' } })).status, 413);
  const up = await call(app, 'POST', '/admin/upload', { token: tok, raw: JPG, headers: { 'content-type': 'image/jpeg', 'x-nama': encodeURIComponent('foto santunan.jpg') } });
  assert.equal(up.status, 201); assert.match(up.data.id, /^[a-f0-9]{24}$/);
  const f = await call(app, 'GET', '/file/' + up.data.id);
  assert.equal(f.res.headers.get('content-type'), 'image/jpeg');
  assert.match(f.res.headers.get('cache-control'), /immutable/);
  assert.deepEqual(new Uint8Array(await f.res.arrayBuffer()), JPG);
  assert.equal((await call(app, 'GET', '/file/../crm')).status, 404);
});

test('konten CRUD: draft tidak publik, terbit tampil, slug unik, YouTube, hapus file ikut', async () => {
  const { app, store } = mk(); const tok = await login(app);
  const up = (await call(app, 'POST', '/admin/upload', { token: tok, raw: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  assert.equal((await call(app, 'POST', '/admin/konten', { token: tok, body: { judul: 'Hi', kategori: 'syiar', tanggal: '2026-12-01' } })).status, 422);
  assert.equal((await call(app, 'POST', '/admin/konten', { token: tok, body: { judul: 'Video', kategori: 'kajian', tanggal: '2026-12-01', video: 'https://evil.test/x' } })).status, 422);
  const k1 = (await call(app, 'POST', '/admin/konten', { token: tok, body: { judul: 'Santunan Yatim Desember', kategori: 'dokumentasi', tanggal: '2026-12-10',
    ringkas: 'Santunan untuk 25 anak', isi: 'Alhamdulillah...', media: [{ id: up.id, type: 'image/jpeg', ket: 'Foto bersama' }], status: 'draft' } })).data;
  assert.equal(k1.cover, up.id); assert.equal(k1.slug, 'santunan-yatim-desember');
  assert.equal((await call(app, 'GET', '/konten')).data.total, 0, 'draft tidak tampil');
  assert.equal((await call(app, 'GET', '/konten/' + k1.id)).status, 404);
  const k1b = (await call(app, 'PUT', '/admin/konten/' + k1.id, { token: tok, body: { ...k1, status: 'terbit' } })).data;
  assert.equal(k1b.status, 'terbit');
  const k2 = (await call(app, 'POST', '/admin/konten', { token: tok, body: { judul: 'Santunan Yatim Desember', kategori: 'kajian', tanggal: '2026-12-11', video: 'https://youtu.be/dQw4w9WgXcQ', status: 'terbit' } })).data;
  assert.equal(k2.slug, 'santunan-yatim-desember-2');
  const list = (await call(app, 'GET', '/konten')).data;
  assert.equal(list.total, 2); assert.equal(list.items[0].id, k2.id, 'terbaru dulu');
  assert.ok(!('isi' in list.items[0]) && !('status' in list.items[0]));
  assert.equal((await call(app, 'GET', '/konten?kategori=dokumentasi')).data.total, 1);
  assert.equal((await call(app, 'GET', '/konten?q=25 anak')).data.total, 1);
  const det = (await call(app, 'GET', '/konten/' + k1.slug)).data;
  assert.equal(det.isi, 'Alhamdulillah...'); assert.ok(!('status' in det));
  assert.equal((await call(app, 'DELETE', '/admin/file/' + up.id, { token: tok })).status, 409, 'file dipakai');
  assert.equal((await call(app, 'DELETE', '/admin/konten/' + k1.id, { token: tok })).status, 200);
  assert.ok(!store.m.has('file/' + up.id), 'file konten ikut dihapus');
  assert.equal((await call(app, 'GET', '/konten')).data.total, 1);
});

test('donatur CRUD, normalisasi HP, duplikat, import, tidak bocor ke publik', async () => {
  const { app } = mk(); const tok = await login(app);
  assert.equal(normHp('0812-3456-7890'), '6281234567890'); assert.equal(normHp('+62 812 3456 789'), '62812345678 9'.replace(' ', '')); assert.equal(normHp('12345'), '');
  const d1 = (await call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'H. Ahmad', hp: '0812 3456 7890', sapaan: 'Bapak', kategori: 'tetap' } })).data;
  assert.equal(d1.hp, '6281234567890');
  assert.equal((await call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'Lain', hp: '+6281234567890' } })).status, 409);
  assert.equal((await call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'X', hp: '123' } })).status, 422);
  const im = (await call(app, 'POST', '/admin/donatur/import', { token: tok, body: { rows: [{ nama: 'Ibu Siti', hp: '081299990000', sapaan: 'Ibu' }, { nama: 'H. Ahmad Baru', hp: '6281234567890' }, { nama: 'Rusak', hp: 'abc' }] } })).data;
  assert.deepEqual([im.tambah, im.perbarui, im.nGagal], [1, 1, 1]);
  const crm = (await call(app, 'GET', '/admin/crm', { token: tok })).data;
  assert.equal(crm.donatur.length, 2); assert.equal(crm.donatur[0].nama, 'H. Ahmad Baru');
  assert.ok(crm.template.length >= 4, 'template bawaan');
  assert.equal((await call(app, 'PUT', '/admin/donatur/' + d1.id, { token: tok, body: { ...d1, hp: '081299990000' } })).status, 409);
  assert.equal((await call(app, 'PUT', '/admin/donatur/' + d1.id, { token: tok, body: { ...d1, optin: false } })).data.optin, false);
  const pub = JSON.stringify((await call(app, 'GET', '/profil')).data) + JSON.stringify((await call(app, 'GET', '/konten')).data);
  assert.ok(!pub.includes('628123') && !pub.includes('Siti'), 'data donatur tidak ada di endpoint publik');
  assert.equal((await call(app, 'GET', '/admin/crm')).status, 401);
  assert.equal((await call(app, 'DELETE', '/admin/donatur/' + d1.id, { token: tok })).status, 200);
});

test('template, profil, broadcast: hanya donatur aktif & bersedia, tandai terkirim', async () => {
  const { app } = mk(); const tok = await login(app);
  const t = (await call(app, 'POST', '/admin/template', { token: tok, body: { nama: 'Ramadhan', isi: 'Halo {nama}, {judul}' } })).data;
  assert.equal((await call(app, 'PUT', '/admin/template/' + t.id, { token: tok, body: { nama: 'Ramadhan 1448', isi: 'Halo {sapaan} {nama}' } })).data.nama, 'Ramadhan 1448');
  assert.equal((await call(app, 'POST', '/admin/template', { token: tok, body: { nama: '', isi: '' } })).status, 422);
  assert.equal((await call(app, 'PUT', '/admin/profil', { token: tok, body: { nama: 'Yayasan Attaawun', wa: '0812' } })).status, 422);
  await call(app, 'PUT', '/admin/profil', { token: tok, body: { nama: 'Yayasan Pondok At-Ta\'awun', wa: '081211112222', rekening: 'BSI 123 a.n. Yayasan', instagram: '@attaawun' } });
  const pr = (await call(app, 'GET', '/profil')).data;
  assert.equal(pr.wa, '6281211112222'); assert.equal(pr.instagram, 'attaawun');
  const a = (await call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'Aktif', hp: '081200000001' } })).data;
  const b = (await call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'Tolak', hp: '081200000002', optin: false } })).data;
  const c = (await call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'Nonaktif', hp: '081200000003', aktif: false } })).data;
  assert.equal((await call(app, 'POST', '/admin/broadcast', { token: tok, body: { pesan: 'Halo semua', penerima: [b.id, c.id] } })).status, 422);
  const bc = (await call(app, 'POST', '/admin/broadcast', { token: tok, body: { judul: 'Jumat', pesan: 'Halo {nama}', penerima: [a.id, b.id, c.id, a.id] } })).data;
  assert.equal(bc.penerima.length, 1); assert.equal(bc.penerima[0].status, 'belum');
  const bc2 = (await call(app, 'PUT', '/admin/broadcast/' + bc.id, { token: tok, body: { donaturId: a.id, status: 'terkirim' } })).data;
  assert.equal(bc2.penerima[0].status, 'terkirim');
  assert.equal((await call(app, 'GET', '/admin/crm', { token: tok })).data.broadcast.length, 1);
  assert.equal((await call(app, 'DELETE', '/admin/template/' + t.id, { token: tok })).status, 200);
});

test('dua admin menyimpan bersamaan: tidak ada yang hilang', async () => {
  const { app } = mk(); const tok = await login(app);
  await Promise.all(Array.from({ length: 8 }, (_, i) => call(app, 'POST', '/admin/donatur', { token: tok, body: { nama: 'Donatur ' + i, hp: '08120000010' + i } })));
  assert.equal((await call(app, 'GET', '/admin/crm', { token: tok })).data.donatur.length, 8);
});
