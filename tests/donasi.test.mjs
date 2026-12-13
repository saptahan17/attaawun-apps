// Program donasi, pembayaran zakat/infaq, verifikasi -> keuangan, akun donatur, statistik.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../lib/media-core.mjs';
import { qrisValid } from '../lib/donasi-core.mjs';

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
async function call(app, method, path, body, tok, ip = '7.7.7.7') {
  const h = {}; if (tok) h.authorization = 'Bearer ' + tok; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await app.handle(new Request('https://x/api/media' + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined }), { ip });
  return { s: r.status, d: await r.json() };
}
// QRIS contoh (statis) dengan CRC benar
function qrisContoh() {
  const tlv = (t, v) => t + String(v.length).padStart(2, '0') + v;
  const body = tlv('00', '01') + tlv('01', '11') + tlv('26', tlv('00', 'ID.CO.QRIS.WWW') + tlv('01', '936009180000000001')) + tlv('52', '8661') + tlv('53', '360') +
    tlv('58', 'ID') + tlv('59', 'YAYASAN ATTAAWUN') + tlv('60', 'BOGOR') + '6304';
  let c = 0xffff;
  for (let i = 0; i < body.length; i++) { c ^= body.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return body + c.toString(16).toUpperCase().padStart(4, '0');
}

test('alur lengkap: program, donasi publik, verifikasi lunas -> progres & keuangan, batal -> keuangan dibalik', async () => {
  const { app, store } = mk();
  const T = (await call(app, 'POST', '/login', { username: 'admin', password: PW })).d.token;
  // profil pembayaran
  assert.equal((await call(app, 'PUT', '/admin/profil', { nama: 'Yayasan Attaawun', qris: '000201xx' }, T)).s, 422, 'QRIS rusak ditolak');
  const Q = qrisContoh(); assert.ok(qrisValid(Q));
  await call(app, 'PUT', '/admin/profil', { nama: 'Yayasan Attaawun', wa: '081211112222', qris: Q, qrisNama: 'YAYASAN ATTAAWUN',
    bank: [{ bank: 'BSI', norek: '7123456789', an: 'Yayasan Attaawun' }, { bank: '', norek: '1' }], hargaEmas: 1500000, fitrah: 45000 }, T);
  const pr = (await call(app, 'GET', '/profil')).d;
  assert.equal(pr.qris, Q); assert.equal(pr.bank.length, 1);
  const z = (await call(app, 'GET', '/zakat')).d;
  assert.deepEqual([z.hargaEmas, z.nisabGram, z.fitrah, z.kadar], [1500000, 85, 45000, 0.025]);
  // program
  assert.equal((await call(app, 'POST', '/admin/kampanye', { judul: 'Ab', program: 'santunan' }, T)).s, 422);
  const k = (await call(app, 'POST', '/admin/kampanye', { judul: 'Santunan 59 Anak Yatim', program: 'santunan', target: 10000000, selesai: '2099-12-31',
    status: 'aktif', ringkas: 'Bantu biaya sekolah', unggulan: true, pos: 'infaq', terkumpulAwal: 500000 }, T)).d;
  const draft = (await call(app, 'POST', '/admin/kampanye', { judul: 'Draft rahasia', program: 'dakwah', status: 'draft' }, T)).d;
  let list = (await call(app, 'GET', '/kampanye')).d.items;
  assert.equal(list.length, 1, 'draft tidak tampil'); assert.equal(list[0].terkumpul, 500000); assert.equal(list[0].persen, 5);
  assert.equal((await call(app, 'GET', '/kampanye/' + draft.slug)).s, 404);
  // donasi publik
  assert.equal((await call(app, 'POST', '/donasi', { jenis: 'infaq', nominal: 5000, nama: 'A', hp: '0812' })).s, 422);
  assert.equal((await call(app, 'POST', '/donasi', { jenis: 'infaq', nominal: 50000, nama: 'Budi', hp: '123' })).s, 422);
  const d1 = await call(app, 'POST', '/donasi', { kampanyeId: k.id, nominal: 250000, nama: 'Budi', hp: '0812 3456 7890', doa: 'Semoga berkah', metode: 'qris' });
  assert.equal(d1.s, 201); assert.match(d1.d.kode, /^ATW-[A-Z0-9]{6}$/);
  assert.ok(d1.d.kodeUnik >= 1 && d1.d.kodeUnik <= 499 && d1.d.total === 250000 + d1.d.kodeUnik);
  assert.equal(d1.d.status, 'menunggu'); assert.ok(!('hp' in d1.d), 'nomor HP tidak dikirim balik');
  const d2 = (await call(app, 'POST', '/donasi', { jenis: 'zakat-profesi', nominal: 300000, anonim: true, hp: '081299990000', metode: 'transfer', rincianZakat: { penghasilan: 12000000 } })).d;
  assert.equal(d2.nama, 'Hamba Allah');
  assert.equal((await call(app, 'GET', '/donasi/' + d1.d.kode)).d.status, 'menunggu');
  assert.equal((await call(app, 'GET', '/donasi/ATW-ZZZZZZ')).s, 404);
  assert.equal((await call(app, 'GET', '/kampanye/' + k.slug)).d.terkumpul, 500000, 'belum lunas belum dihitung');
  // verifikasi: tim media boleh lihat, tidak boleh verifikasi
  await call(app, 'POST', '/admin/users', { username: 'rina', nama: 'Rina', role: 'media', password: 'rahasia-rina' }, T);
  const R = (await call(app, 'POST', '/login', { username: 'rina', password: 'rahasia-rina' })).d.token;
  const adm = (await call(app, 'GET', '/admin/donasi', undefined, R)).d;
  assert.equal(adm.list.length, 2); assert.equal(adm.bolehVerifikasi, false);
  const idD1 = adm.list.find((x) => x.kode === d1.d.kode).id;
  assert.equal((await call(app, 'PUT', '/admin/donasi/' + idD1, { status: 'lunas' }, R)).s, 403);
  const v = await call(app, 'PUT', '/admin/donasi/' + idD1, { status: 'lunas', tanggal: '2026-12-13' }, T);
  assert.equal(v.s, 200); assert.ok(v.d.trxId);
  const det = (await call(app, 'GET', '/kampanye/' + k.slug)).d;
  assert.equal(det.terkumpul, 750000); assert.equal(det.nDonasi, 1);
  assert.equal(det.donatur[0].nama, 'Budi'); assert.equal(det.donatur[0].doa, 'Semoga berkah'); assert.ok(!JSON.stringify(det).includes('62812'));
  // masuk ke data keuangan aplikasi sebagai pemasukan
  let data = (await store.getWithMetadata('data')).data;
  const tr = data.data.transaksi.find((t) => t.id === v.d.trxId);
  assert.deepEqual([tr.jenis, tr.kategori, tr.jumlah, tr.tanggal, tr.rincian], ['in', 'infaq', 250000 + d1.d.kodeUnik, '2026-12-13', 'qris']);
  assert.match(tr.catatan, new RegExp(d1.d.kode)); assert.ok(data.meta.ubah['t:' + tr.id]);
  // zakat lunas -> pos zakat
  const idD2 = adm.list.find((x) => x.kode === d2.kode).id;
  const v2 = (await call(app, 'PUT', '/admin/donasi/' + idD2, { status: 'lunas' }, T)).d;
  data = (await store.getWithMetadata('data')).data;
  assert.equal(data.data.transaksi.find((t) => t.id === v2.trxId).kategori, 'zakat');
  // batal setelah lunas -> transaksi dihapus & dicatat sebagai hapus
  await call(app, 'PUT', '/admin/donasi/' + idD1, { status: 'batal' }, T);
  data = (await store.getWithMetadata('data')).data;
  assert.ok(!data.data.transaksi.some((t) => t.id === v.d.trxId)); assert.ok(data.meta.hapus['t:' + v.d.trxId]);
  assert.equal((await call(app, 'GET', '/kampanye/' + k.slug)).d.terkumpul, 500000);
  // donasi tunai (offline) langsung lunas & masuk keuangan
  const off = await call(app, 'POST', '/admin/donasi', { kampanyeId: k.id, nominal: 1000000, nama: 'Jamaah Masjid', metode: 'tunai', tanggal: '2026-12-12' }, T);
  assert.equal(off.s, 201); assert.equal(off.d.status, 'lunas'); assert.ok(off.d.trxId);
  assert.equal((await call(app, 'GET', '/kampanye/' + k.slug)).d.terkumpul, 1500000);
  // statistik
  const st = (await call(app, 'GET', '/statistik')).d;
  assert.equal(st.nDonasi, 2); assert.equal(st.programAktif, 1); assert.equal(st.terkumpul, 300000 + d2.kodeUnik + 1000000 + 500000);
  // program yang sudah menerima donasi tidak bisa dihapus
  assert.equal((await call(app, 'DELETE', '/admin/kampanye/' + k.id, undefined, T)).s, 409);
  assert.equal((await call(app, 'DELETE', '/admin/kampanye/' + draft.id, undefined, T)).s, 200);
});

test('akun donatur: daftar, masuk, riwayat, tidak bisa akses admin; program berakhir menolak donasi', async () => {
  const { app } = mk();
  const T = (await call(app, 'POST', '/login', { username: 'admin', password: PW })).d.token;
  assert.equal((await call(app, 'POST', '/akun/daftar', { nama: 'Siti', hp: '0813', password: '12345678' })).s, 422);
  assert.equal((await call(app, 'POST', '/akun/daftar', { nama: 'Siti', hp: '081377778888', password: 'pendek' })).s, 422);
  const reg = await call(app, 'POST', '/akun/daftar', { nama: 'Siti Aminah', hp: '081377778888', email: 'siti@contoh.id', password: 'rahasia-siti' });
  assert.equal(reg.s, 201);
  assert.equal((await call(app, 'POST', '/akun/daftar', { nama: 'Lain', hp: '+6281377778888', password: 'rahasia-lain' })).s, 409);
  assert.equal((await call(app, 'POST', '/akun/masuk', { hp: '081377778888', password: 'salah' })).s, 401);
  const D = (await call(app, 'POST', '/akun/masuk', { hp: '6281377778888', password: 'rahasia-siti' })).d.token;
  assert.equal((await call(app, 'GET', '/admin/crm', undefined, D)).s, 403, 'donatur tidak bisa admin');
  assert.equal((await call(app, 'GET', '/admin/data', undefined, D)).s, 403);
  // donasi saat login: nama & HP dari akun
  const d = (await call(app, 'POST', '/donasi', { jenis: 'zakat-fitrah', nominal: 90000, jiwa: 2 }, D)).d;
  assert.equal(d.nama, 'Siti Aminah');
  // donasi tanpa login dengan nomor yang sama juga masuk riwayat
  await call(app, 'POST', '/donasi', { jenis: 'sedekah', nominal: 20000, nama: 'Siti', hp: '0813-7777-8888' });
  let saya = (await call(app, 'GET', '/akun/saya', undefined, D)).d;
  assert.equal(saya.donasi.length, 2); assert.equal(saya.total, 0);
  const adm = (await call(app, 'GET', '/admin/donasi', undefined, T)).d.list;
  await call(app, 'PUT', '/admin/donasi/' + adm.find((x) => x.jenis === 'zakat-fitrah').id, { status: 'lunas' }, T);
  saya = (await call(app, 'GET', '/akun/saya', undefined, D)).d;
  assert.equal(saya.zakat, saya.donasi.find((x) => x.jenis === 'zakat-fitrah').total);
  assert.equal((await call(app, 'GET', '/akun/saya')).s, 401);
  // ubah profil & password
  assert.equal((await call(app, 'PUT', '/akun/saya', { nama: 'Siti A', passwordBaru: 'baru-siti-1', passwordLama: 'salah' }, D)).s, 401);
  assert.equal((await call(app, 'PUT', '/akun/saya', { nama: 'Siti A', passwordBaru: 'baru-siti-1', passwordLama: 'rahasia-siti' }, D)).s, 200);
  assert.equal((await call(app, 'POST', '/akun/masuk', { hp: '081377778888', password: 'baru-siti-1' })).s, 200);
  // token dengan peran tak dikenal ditolak
  const [p, s] = D.split('.');
  const palsu = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), r: 'superuser' })).toString('base64url') + '.' + s;
  assert.equal((await call(app, 'GET', '/admin/crm', undefined, palsu)).s, 401);
  // program berakhir
  const k = (await call(app, 'POST', '/admin/kampanye', { judul: 'Program Lama', program: 'dakwah', status: 'aktif', selesai: '2020-01-01' }, T)).d;
  assert.equal((await call(app, 'POST', '/donasi', { kampanyeId: k.id, nominal: 50000, nama: 'X', hp: '081200000009' })).s, 422);
  // batas permintaan per IP
  let kena = false;
  for (let i = 0; i < 12; i++) if ((await call(app, 'POST', '/donasi', { jenis: 'infaq', nominal: 10000, nama: 'Spam', hp: '081200000010' }, undefined, '6.6.6.6')).s === 429) kena = true;
  assert.ok(kena, 'spam dibatasi');
});

test('kelola akun donatur: hanya admin, donatur tak bisa masuk admin, nonaktif tak bisa login, reset password', async () => {
  const { app } = mk();
  const adm = (await call(app, 'POST', '/login', { username: 'admin', password: PW })).d.token;
  const reg = await call(app, 'POST', '/akun/daftar', { nama: 'Budi', hp: '081355556666', password: 'rahasia-budi' });
  assert.equal(reg.s, 201);
  // token donatur ditolak di semua rute admin
  assert.equal((await call(app, 'GET', '/admin/konten', undefined, reg.d.token)).s, 403);
  assert.equal((await call(app, 'GET', '/admin/donatur-akun', undefined, reg.d.token)).s, 403);
  // bendahara bukan admin: tidak boleh kelola akun donatur
  await call(app, 'POST', '/admin/users', { username: 'bend', nama: 'Bendahara', role: 'bendahara', password: 'bendahara-123' }, adm);
  const bt = (await call(app, 'POST', '/login', { username: 'bend', password: 'bendahara-123' })).d.token;
  assert.equal((await call(app, 'GET', '/admin/donatur-akun', undefined, bt)).s, 403);
  // admin melihat daftar & tidak ada hash bocor
  const l = await call(app, 'GET', '/admin/donatur-akun', undefined, adm);
  assert.equal(l.s, 200); assert.equal(l.d.list.length, 1);
  assert.ok(!JSON.stringify(l.d).includes('hash') && !JSON.stringify(l.d).includes('salt'));
  const id = l.d.list[0].id;
  // nonaktifkan + reset password
  const u = await call(app, 'PUT', '/admin/donatur-akun/' + id, { nama: 'Budi S', aktif: false, password: 'baru-12345' }, adm);
  assert.equal(u.s, 200); assert.equal(u.d.aktif, false);
  assert.equal((await call(app, 'POST', '/akun/masuk', { hp: '081355556666', password: 'baru-12345' })).s, 403);
  assert.equal((await call(app, 'GET', '/akun/saya', undefined, reg.d.token)).s, 401);
  await call(app, 'PUT', '/admin/donatur-akun/' + id, { nama: 'Budi S', aktif: true }, adm);
  assert.equal((await call(app, 'POST', '/akun/masuk', { hp: '081355556666', password: 'rahasia-budi' })).s, 401);
  assert.equal((await call(app, 'POST', '/akun/masuk', { hp: '081355556666', password: 'baru-12345' })).s, 200);
  assert.equal((await call(app, 'DELETE', '/admin/donatur-akun/' + id, undefined, adm)).s, 200);
  assert.equal((await call(app, 'GET', '/admin/donatur-akun', undefined, adm)).d.list.length, 0);
});
