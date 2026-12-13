// Attaawun Apps - backend Media Syiar, Donatur & Broadcast.
// Logika dipisah dari penyimpanan: createApp({ store, env }) -> handle(Request) -> Response.
// store = Netlify Blobs store (atau tiruan saat diuji) dengan get/getWithMetadata/set/setJSON/delete.
//
// Kunci penyimpanan:
//   "konten"     JSON  { items: [konten] }                      (publik hanya yang status "terbit")
//   "crm"        JSON  { donatur: [], template: [], broadcast: [], profil: {} }   (khusus admin)
//   "file/<id>"  biner + metadata { type, nama, size }
//   "rl/<ip>"    JSON  batas percobaan login
import { createHmac, createHash, timingSafeEqual, randomBytes, scrypt } from 'node:crypto';
import { createDonasi, qrisValid } from './donasi-core.mjs';

export const MAX_FILE = 4.5 * 1024 * 1024;              // bawaan (batas body Netlify Function ~6 MB). Cloudflare: lihat maxFile
const TIPE = {
  'image/jpeg': [[0xff, 0xd8, 0xff]], 'image/png': [[0x89, 0x50, 0x4e, 0x47]], 'image/webp': [[0x52, 0x49, 0x46, 0x46]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38]], 'application/pdf': [[0x25, 0x50, 0x44, 0x46]], 'video/mp4': [] // mp4: cek "ftyp" di offset 4
};
export const KATEGORI = { dokumentasi: 'Dokumentasi Kegiatan', syiar: 'Syiar & Artikel', kajian: 'Kajian', pengumuman: 'Pengumuman', laporan: 'Laporan Penyaluran' };
const SAPAAN = ['Bapak', 'Ibu', 'Bapak/Ibu', 'Saudara', 'Saudari', 'Kak', ''];
const KAT_DONATUR = ['tetap', 'insidental', 'korporat', 'lembaga'];
const TOKEN_JAM = 24 * 7;   // sesi login 7 hari (ganti SESSION_SECRET untuk mengeluarkan semua sesi)
export const PERAN = { admin: 'Admin', bendahara: 'Bendahara', media: 'Tim Media', pengurus: 'Pengurus (lihat saja)' };
const MAX_DATA = 3.8 * 1024 * 1024;   // data keuangan + anak yatim per yayasan (batas body Vercel 4,5 MB)
const LOGIN_MAKS = 8, LOGIN_JENDELA = 15 * 60 * 1000;

const DEFAULT_TEMPLATE = [
  { id: 't-laporan', nama: 'Laporan kegiatan', isi: 'Assalamu\'alaikum {sapaan} {nama},\n\nAlhamdulillah, berikut kabar kegiatan {yayasan}: *{judul}*\n{ringkasan}\n\nSelengkapnya: {link}\n\nJazaakumullahu khairan atas dukungan {sapaan}. 🤲' },
  { id: 't-jumat', nama: 'Ajakan infaq Jumat', isi: 'Assalamu\'alaikum {sapaan} {nama}, Jumat Berkah 🌙\n\nMari lanjutkan kebaikan untuk anak-anak yatim binaan {yayasan}.\nInfaq dapat disalurkan ke:\n{rekening}\n\nKonfirmasi: {wa}\nSemoga Allah melapangkan rezeki {sapaan}. Aamiin.' },
  { id: 't-terimakasih', nama: 'Ucapan terima kasih', isi: 'Assalamu\'alaikum {sapaan} {nama},\n\nTerima kasih atas donasi yang telah {sapaan} titipkan kepada {yayasan}. Semoga menjadi amal jariyah dan keberkahan bagi keluarga {sapaan}.\n\nJazaakumullahu khairan katsiran. 🤲' },
  { id: 't-kajian', nama: 'Undangan kajian', isi: 'Assalamu\'alaikum {sapaan} {nama},\n\nKami mengundang {sapaan} hadir dalam *{judul}*.\n{ringkasan}\n\nInfo lengkap: {link}\nWassalamu\'alaikum.' }
];

/* ---------- utilitas ---------- */
const json = (obj, status = 200, cache = 'no-store') => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache }
});
const err = (pesan, status = 400) => json({ error: pesan }, status);
const b64u = (buf) => Buffer.from(buf).toString('base64url');
export const newId = (n = 12) => randomBytes(n).toString('hex');
const str = (v, maks) => (typeof v === 'string' ? v.trim().slice(0, maks) : '');
const tgl = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
export function normHp(v) {
  const d = String(v || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  const n = d.startsWith('62') ? d : d.startsWith('0') ? '62' + d.slice(1) : d.startsWith('8') ? '62' + d : d;
  return /^628\d{7,12}$/.test(n) ? n : '';
}
const ytId = (u) => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([\w-]{11})/); return m ? m[1] : ''; };
export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'konten';

function cekMagic(type, b) {
  if (!TIPE[type]) return false;
  if (type === 'video/mp4') return b.length > 12 && String.fromCharCode(...b.slice(4, 8)) === 'ftyp';
  if (type === 'image/webp' && String.fromCharCode(...b.slice(8, 12)) !== 'WEBP') return false;
  return TIPE[type].some((sig) => sig.every((x, i) => b[i] === x));
}

export function createApp({ store, env = {}, now = () => Date.now(), maxFile = MAX_FILE }) {
  const mb = (maxFile / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 });
  const besar = () => err(`File terlalu besar (maks ${mb} MB). Video panjang unggah ke YouTube.`, 413);
  const secret = env.SESSION_SECRET || (env.ADMIN_PASSWORD ? createHash('sha256').update('attaawun-media:' + env.ADMIN_PASSWORD).digest('hex') : '');

  /* ---------- token login (HMAC, berlaku 12 jam), berisi id, nama & peran pengguna ---------- */
  const sign = (p) => b64u(createHmac('sha256', secret).update(p).digest());
  const buatToken = (u) => {
    const p = b64u(JSON.stringify({ exp: now() + TOKEN_JAM * 3600e3, n: newId(6), u: u.id, r: u.role, nm: u.nama, un: u.username }));
    return p + '.' + sign(p);
  };
  // hasil: { id, role, nama, username } atau null
  function cekToken(req) {
    const h = req.headers.get('authorization') || '';
    const t = h.startsWith('Bearer ') ? h.slice(7) : '';
    const [p, s] = t.split('.');
    if (!secret || !p || !s) return null;
    const a = Buffer.from(sign(p)), b = Buffer.from(s);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const o = JSON.parse(Buffer.from(p, 'base64url').toString());
      if (!(o.exp > now())) return null;
      const role = o.r === undefined ? 'admin' : o.r === 'donatur' || PERAN[o.r] ? o.r : null;
      if (!role) return null;
      return { id: o.u || 'root', role, nama: o.nm || 'Administrator', username: o.un || 'admin' };
    } catch { return null; }
  }
  // izin per peran
  const boleh = (u, aksi) => ({
    users: ['admin'], dataTulis: ['admin', 'bendahara'], media: ['admin', 'bendahara', 'media'],
    dataBaca: ['admin', 'bendahara', 'media', 'pengurus']
  }[aksi] || []).includes(u.role);
  async function hashPw(pw, salt = randomBytes(16).toString('hex')) {
    const h = await new Promise((ok, no) => scrypt(String(pw), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
    return { salt, hash: h.toString('hex') };
  }
  async function cocokPw(pw, u) {
    const { hash } = await hashPw(pw, u.salt);
    const a = Buffer.from(hash, 'hex'), b = Buffer.from(u.hash || '', 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }
  const publikUser = (u) => ({ id: u.id, username: u.username, nama: u.nama, role: u.role, aktif: u.aktif !== false, dibuat: u.dibuat, login: u.login });
  const samaPw = (x) => {
    const a = createHash('sha256').update(String(x || '')).digest(), b = createHash('sha256').update(env.ADMIN_PASSWORD || '').digest();
    return timingSafeEqual(a, b);
  };

  /* ---------- baca-ubah-tulis dengan etag (aman bila 2 admin menyimpan bersamaan) ---------- */
  async function baca(key, awal) {
    const r = await store.getWithMetadata(key, { type: 'json' });
    return r ? { data: r.data, etag: r.etag, ada: true } : { data: awal(), etag: null, ada: false };
  }
  // Antrean per kunci: simpanan dalam satu instance function dijalankan bergiliran.
  // Antar-instance dilindungi etag (onlyIfMatch) dari Netlify Blobs.
  const antre = new Map();
  function ubah(key, awal, fn) {
    const prev = antre.get(key) || Promise.resolve();
    const run = prev.then(() => ubahLangsung(key, awal, fn));
    antre.set(key, run.catch(() => {}));
    return run;
  }
  async function ubahLangsung(key, awal, fn) {
    for (let i = 0; i < 10; i++) {
      if (i) await new Promise((r) => setTimeout(r, 15 + Math.random() * 60 * i));   // bentrok: tunggu sebentar
      const { data, etag, ada } = await baca(key, awal);
      const hasil = await fn(data);
      if (hasil instanceof Response && hasil.status >= 400) return hasil;   // gagal validasi: jangan tulis
      // etag ada: tulis hanya bila belum diubah orang lain. Data baru: tulis hanya bila belum ada.
      // (Server Blobs lokal tidak mengirim etag saat membaca: tulis biasa.)
      const w = await store.setJSON(key, data, etag ? { onlyIfMatch: etag } : ada ? {} : { onlyIfNew: true });
      if (!w || w.modified !== false) return hasil;
    }
    return err('Data sedang diubah admin lain, coba lagi', 409);
  }
  const awalKonten = () => ({ items: [] });
  const awalCrm = () => ({ donatur: [], template: DEFAULT_TEMPLATE.map((t) => ({ ...t })), broadcast: [], profil: {} });

  /* ---------- validasi ---------- */
  function bentukKonten(b, lama = {}) {
    const judul = str(b.judul, 140);
    if (judul.length < 3) return 'Judul minimal 3 huruf';
    const kategori = KATEGORI[b.kategori] ? b.kategori : '';
    if (!kategori) return 'Kategori tidak dikenal';
    const tanggal = tgl(b.tanggal);
    if (!tanggal) return 'Tanggal belum benar';
    const media = Array.isArray(b.media) ? b.media.slice(0, 30).map((m) => ({
      id: /^[a-f0-9]{24}$/.test(m && m.id) ? m.id : '', type: str(m && m.type, 40), ket: str(m && m.ket, 200)
    })).filter((m) => m.id && TIPE[m.type]) : [];
    const video = str(b.video, 200);
    if (video && !ytId(video)) return 'Tautan video harus dari YouTube';
    return {
      judul, kategori, tanggal, media, video,
      ringkas: str(b.ringkas, 300), isi: str(b.isi, 20000), lokasi: str(b.lokasi, 120),
      cover: media.find((m) => m.id === b.cover && m.type.startsWith('image/')) ? b.cover : (media.find((m) => m.type.startsWith('image/')) || {}).id || '',
      status: b.status === 'terbit' ? 'terbit' : 'draft',
      slug: lama.slug || slugify(judul)
    };
  }
  function bentukDonatur(b) {
    const nama = str(b.nama, 80);
    if (nama.length < 2) return 'Nama donatur wajib diisi';
    const hp = normHp(b.hp);
    if (!hp) return `No. WhatsApp ${nama} belum benar`;
    return {
      nama, hp, sapaan: SAPAAN.includes(b.sapaan) ? b.sapaan : 'Bapak/Ibu',
      kategori: KAT_DONATUR.includes(b.kategori) ? b.kategori : 'insidental',
      kota: str(b.kota, 60), catatan: str(b.catatan, 300), tag: str(b.tag, 60),
      aktif: b.aktif !== false, optin: b.optin !== false
    };
  }
  const pub = (k) => ({ id: k.id, slug: k.slug, judul: k.judul, kategori: k.kategori, tanggal: k.tanggal, ringkas: k.ringkas,
    lokasi: k.lokasi, cover: k.cover, video: k.video, nMedia: k.media.length });
  const urutTgl = (a, b) => b.tanggal.localeCompare(a.tanggal) || (b.dibuat || 0) - (a.dibuat || 0);

  /* ---------- rute ---------- */
  const donasi = createDonasi({ store, baca, ubah, json, err, now, str, tgl, normHp, newId, buatToken, cekToken, hashPw, cocokPw, slugify });

  async function handle(req, ctx = {}) {
    const url = new URL(req.url);
    const p = url.pathname.replace(/^\/api\/media/, '').replace(/\/+$/, '') || '/';
    const M = req.method;
    const seg = p.split('/').filter(Boolean);

    // ---- publik ----
    if (M === 'GET' && p === '/konten') {
      const { data } = await baca('konten', awalKonten);
      const kat = url.searchParams.get('kategori'), q = (url.searchParams.get('q') || '').toLowerCase().slice(0, 80);
      let items = data.items.filter((k) => k.status === 'terbit' && (!kat || k.kategori === kat) &&
        (!q || [k.judul, k.ringkas, k.isi, k.lokasi].some((v) => String(v || '').toLowerCase().includes(q))));
      items.sort(urutTgl);
      const hal = Math.max(1, parseInt(url.searchParams.get('hal'), 10) || 1), per = 12;
      return json({ total: items.length, hal, per, items: items.slice((hal - 1) * per, hal * per).map(pub), kategori: KATEGORI },
        200, 'public, max-age=30');
    }
    if (M === 'GET' && seg[0] === 'konten' && seg.length === 2) {
      const { data } = await baca('konten', awalKonten);
      const k = data.items.find((x) => (x.id === seg[1] || x.slug === seg[1]) && x.status === 'terbit');
      if (!k) return err('Konten tidak ditemukan', 404);
      const { status, dibuat, diubah, ...rest } = k;
      return json(rest, 200, 'public, max-age=30');
    }
    if (M === 'GET' && p === '/profil') {
      const { data } = await baca('crm', awalCrm);
      const f = data.profil || {};
      return json({ nama: f.nama || 'Yayasan Attaawun', tagline: f.tagline || '', alamat: f.alamat || '', wa: f.wa || '',
        rekening: f.rekening || '', instagram: f.instagram || '', youtube: f.youtube || '', maxFile,
        bank: Array.isArray(f.bank) ? f.bank : [], qris: f.qris || '', qrisNama: f.qrisNama || '' }, 200, 'public, max-age=60');
    }
    if (M === 'GET' && seg[0] === 'file' && seg.length === 2) {
      if (!/^[a-f0-9]{24}$/.test(seg[1])) return err('File tidak ditemukan', 404);
      const r = await store.getWithMetadata('file/' + seg[1], { type: 'arrayBuffer' });
      if (!r) return err('File tidak ditemukan', 404);
      const m = r.metadata || {};
      return new Response(r.data, { headers: {
        'content-type': TIPE[m.type] ? m.type : 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable',
        'content-disposition': `inline; filename="${String(m.nama || 'file').replace(/[^\w.-]/g, '_')}"`, 'x-content-type-options': 'nosniff'
      } });
    }

    // ---- login: akun pengguna, atau "admin" + ADMIN_PASSWORD (akun utama) ----
    if (M === 'POST' && p === '/login') {
      if (!env.ADMIN_PASSWORD) return err('Password admin belum diatur (environment variable ADMIN_PASSWORD)', 503);
      const ip = createHash('sha256').update(String(ctx.ip || req.headers.get('x-nf-client-connection-ip') || 'x')).digest('hex').slice(0, 24);
      const rl = (await store.get('rl/' + ip, { type: 'json' })) || { n: 0, t: now() };
      if (now() - rl.t > LOGIN_JENDELA) { rl.n = 0; rl.t = now(); }
      if (rl.n >= LOGIN_MAKS) return err('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 429);
      let b = {}; try { b = await req.json(); } catch { /* kosong */ }
      const un = str(b.username, 40).toLowerCase();
      let user = null;
      if ((!un || un === 'admin') && samaPw(b.password)) user = { id: 'root', username: 'admin', nama: 'Administrator', role: 'admin' };
      else if (un && un !== 'admin') {
        const { data } = await baca('users', () => ({ list: [] }));
        const u = data.list.find((x) => x.username === un && x.aktif !== false);
        if (u && (await cocokPw(b.password, u))) user = u;
      }
      if (!user) { rl.n++; await store.setJSON('rl/' + ip, rl); return err('Username atau password salah', 401); }
      if (rl.n) await store.delete('rl/' + ip);
      return json({ token: buatToken(user), berlaku: TOKEN_JAM, user: publikUser(user) });
    }

    // ---- donasi, program, zakat, akun donatur (publik) ----
    if (seg[0] !== 'admin') {
      const res = await donasi.publik(req, seg, M, url, ctx);
      return res || err('Tidak ditemukan', 404);
    }
    const me = cekToken(req);
    if (!me) return err('Sesi berakhir, silakan login lagi', 401);
    if (me.role === 'donatur') return err('Akun donatur tidak punya akses admin', 403);
    const r = seg[1], id = seg[2];
    const body = async () => { try { return await req.json(); } catch { return {}; } };
    const tolak = () => err(`Akun ${PERAN[me.role]} tidak punya izin untuk ini`, 403);

    // ---- akun sendiri ----
    if (r === 'me' && M === 'GET' && !id) return json({ ...me, peran: PERAN[me.role], izin: {
      users: boleh(me, 'users'), dataTulis: boleh(me, 'dataTulis'), media: boleh(me, 'media') } });
    if (r === 'me' && id === 'password' && M === 'PUT') {
      if (me.id === 'root') return err('Password akun utama diatur di environment variable ADMIN_PASSWORD', 400);
      const b = await body();
      if (String(b.baru || '').length < 8) return err('Password baru minimal 8 karakter', 422);
      const { data } = await baca('users', () => ({ list: [] }));
      const u0 = data.list.find((x) => x.id === me.id);
      if (!u0 || !(await cocokPw(b.lama, u0))) return err('Password lama salah', 401);
      const h = await hashPw(b.baru);
      return ubah('users', () => ({ list: [] }), (d) => {
        const u = d.list.find((x) => x.id === me.id); if (!u) return err('Akun tidak ditemukan', 404);
        Object.assign(u, h, { diubah: now() }); return json({ ok: true });
      });
    }

    // ---- data keuangan & anak yatim (dibaca semua peran, ditulis admin/bendahara) ----
    if (r === 'data' && !id) {
      if (M === 'GET') {
        if (!boleh(me, 'dataBaca')) return tolak();
        const x = await store.getWithMetadata('data', { type: 'json' });
        return json(x ? { ...x.data, etag: x.etag || null } : { data: null, meta: null, etag: null });
      }
      if (M === 'PUT') {
        if (!boleh(me, 'dataTulis')) return tolak();
        if (me.id !== 'root') {   // akun yang dinonaktifkan / diturunkan perannya tidak bisa menulis lagi
          const { data: ud } = await baca('users', () => ({ list: [] }));
          const u = ud.list.find((x) => x.id === me.id);
          if (!u || u.aktif === false) return err('Akun ini sudah dinonaktifkan', 401);
          if (!['admin', 'bendahara'].includes(u.role)) return err(`Akun ${PERAN[u.role]} tidak punya izin untuk ini`, 403);
        }
        const text = await req.text();
        if (text.length > MAX_DATA) return err('Data terlalu besar untuk disimpan di server', 413);
        let b; try { b = JSON.parse(text); } catch { return err('JSON tidak valid'); }
        const d = b && b.data;
        if (!d || typeof d !== 'object' || !Array.isArray(d.kategori) || !Array.isArray(d.transaksi)) return err('Format data tidak valid', 422);
        const rec = { data: d, meta: b.meta && typeof b.meta === 'object' ? b.meta : { ubah: {}, hapus: {} }, oleh: me.nama, waktu: now() };
        // Kunci optimistis: klien mengirim etag versi yang terakhir ia gabungkan. Bila server sudah
        // berubah sejak itu -> 409, klien ambil & gabungkan ulang lalu kirim lagi.
        const x = await store.getWithMetadata('data', { type: 'json' });
        const kini = x ? x.etag || null : null;
        if (x && kini && (b.etag || null) !== kini) return err('Data di server sudah berubah, sinkron ulang', 409);
        const w = await store.setJSON('data', rec, kini ? { onlyIfMatch: kini } : x ? {} : { onlyIfNew: true });
        if (w && w.modified === false) return err('Data di server sudah berubah, sinkron ulang', 409);
        return json({ ok: true, etag: (w && w.etag) || null, oleh: rec.oleh, waktu: rec.waktu });
      }
    }

    // ---- kelola pengguna (admin) ----
    if (r === 'users') {
      if (!boleh(me, 'users')) return tolak();
      const awalU = () => ({ list: [] });
      if (M === 'GET' && !id) { const { data } = await baca('users', awalU); return json({ list: data.list.map(publikUser), peran: PERAN }); }
      const b = M === 'DELETE' ? {} : await body();
      const cekUser = (o, baru) => {
        const username = str(o.username, 30).toLowerCase();
        if (baru && !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) return 'Username 3-30 huruf kecil/angka (boleh . _ -)';
        if (baru && username === 'admin') return 'Username "admin" dipakai akun utama';
        const nama = str(o.nama, 60); if (nama.length < 2) return 'Nama wajib diisi';
        if (!PERAN[o.role]) return 'Peran tidak dikenal';
        if ((baru || o.password) && String(o.password || '').length < 8) return 'Password minimal 8 karakter';
        return { username, nama, role: o.role, aktif: o.aktif !== false };
      };
      if (M === 'POST' && !id) {
        const v = cekUser(b, true); if (typeof v === 'string') return err(v, 422);
        const h = await hashPw(b.password);
        return ubah('users', awalU, (d) => {
          if (d.list.some((x) => x.username === v.username)) return err('Username sudah dipakai', 409);
          const u = { id: newId(8), ...v, ...h, dibuat: now() }; d.list.push(u); return json(publikUser(u), 201);
        });
      }
      if (M === 'PUT' && id) {
        const v = cekUser(b, false); if (typeof v === 'string') return err(v, 422);
        const h = b.password ? await hashPw(b.password) : null;
        return ubah('users', awalU, (d) => {
          const u = d.list.find((x) => x.id === id); if (!u) return err('Pengguna tidak ditemukan', 404);
          Object.assign(u, { nama: v.nama, role: v.role, aktif: v.aktif, diubah: now() }, h || {});
          return json(publikUser(u));
        });
      }
      if (M === 'DELETE' && id) return ubah('users', awalU, (d) => {
        if (!d.list.some((x) => x.id === id)) return err('Pengguna tidak ditemukan', 404);
        d.list = d.list.filter((x) => x.id !== id); return json({ ok: true });
      });
    }

    // ---- program donasi & verifikasi donasi ----
    { const res = await donasi.admin(req, me, r, id, M, url, boleh); if (res) return res; }

    // ---- selebihnya: media syiar, donatur, template, broadcast, profil ----
    if (!boleh(me, 'media')) return tolak();

    // ---- unggah file ----
    if (r === 'upload' && M === 'POST') {
      const type = (req.headers.get('content-type') || '').split(';')[0].trim();
      if (!TIPE[type]) return err('Jenis file tidak didukung (JPG, PNG, WebP, GIF, PDF, MP4)', 415);
      const len = Number(req.headers.get('content-length') || 0);
      if (len > maxFile) return besar();
      const ab = await req.arrayBuffer();
      const buf = new Uint8Array(ab);
      if (!buf.length) return err('File kosong');
      if (buf.length > maxFile) return besar();
      if (!cekMagic(type, buf)) return err('Isi file tidak sesuai jenisnya', 415);
      const fid = newId();
      const nama = str(decodeURIComponent(req.headers.get('x-nama') || 'file'), 100);
      await store.set('file/' + fid, ab, { metadata: { type, nama, size: buf.length, t: now() } });   // Blobs menerima ArrayBuffer
      return json({ id: fid, type, nama, size: buf.length, url: '/api/media/file/' + fid }, 201);
    }
    if (r === 'file' && M === 'DELETE' && /^[a-f0-9]{24}$/.test(id || '')) {
      const { data } = await baca('konten', awalKonten);
      const dipakai = data.items.find((k) => k.media.some((m) => m.id === id));
      if (dipakai) return err(`File masih dipakai di "${dipakai.judul}"`, 409);
      await store.delete('file/' + id);
      return json({ ok: true });
    }

    // ---- konten ----
    if (r === 'konten') {
      if (M === 'GET' && !id) { const { data } = await baca('konten', awalKonten); return json({ items: [...data.items].sort(urutTgl), kategori: KATEGORI }); }
      if (M === 'POST' && !id) {
        const b = await body();
        return ubah('konten', awalKonten, (d) => {
          const k = bentukKonten(b);
          if (typeof k === 'string') return err(k, 422);
          let slug = k.slug, n = 2;
          while (d.items.some((x) => x.slug === slug)) slug = `${k.slug}-${n++}`;
          const item = { id: newId(8), ...k, slug, dibuat: now(), diubah: now() };
          d.items.push(item);
          return json(item, 201);
        });
      }
      if (M === 'PUT' && id) {
        const b = await body();
        return ubah('konten', awalKonten, (d) => {
          const i = d.items.findIndex((x) => x.id === id);
          if (i < 0) return err('Konten tidak ditemukan', 404);
          const k = bentukKonten(b, d.items[i]);
          if (typeof k === 'string') return err(k, 422);
          d.items[i] = { ...d.items[i], ...k, diubah: now() };
          return json(d.items[i]);
        });
      }
      if (M === 'DELETE' && id) {
        let lama;
        const res = await ubah('konten', awalKonten, (d) => {
          lama = d.items.find((x) => x.id === id);
          if (!lama) return err('Konten tidak ditemukan', 404);
          d.items = d.items.filter((x) => x !== lama);
          return json({ ok: true });
        });
        // hapus file yang tidak dipakai konten lain
        if (res.status === 200 && lama) {
          const { data } = await baca('konten', awalKonten);
          for (const m of lama.media) if (!data.items.some((k) => k.media.some((x) => x.id === m.id))) await store.delete('file/' + m.id);
        }
        return res;
      }
    }

    // ---- donatur, template, profil, broadcast ----
    if (r === 'crm' && M === 'GET') {
      const { data } = await baca('crm', awalCrm);
      return json(data);
    }
    if (r === 'donatur') {
      const b = await body();
      if (M === 'POST' && id === 'import') {
        const rows = Array.isArray(b.rows) ? b.rows.slice(0, 2000) : [];
        return ubah('crm', awalCrm, (d) => {
          let tambah = 0, perbarui = 0; const gagal = [];
          rows.forEach((row, i) => {
            const o = bentukDonatur(row || {});
            if (typeof o === 'string') return gagal.push(`Baris ${i + 1}: ${o}`);
            const ada = d.donatur.find((x) => x.hp === o.hp);
            if (ada) { Object.assign(ada, o, { diubah: now() }); perbarui++; } else { d.donatur.push({ id: newId(8), ...o, dibuat: now() }); tambah++; }
          });
          return json({ tambah, perbarui, gagal: gagal.slice(0, 50), nGagal: gagal.length });
        });
      }
      if (M === 'POST' && !id) return ubah('crm', awalCrm, (d) => {
        const o = bentukDonatur(b);
        if (typeof o === 'string') return err(o, 422);
        if (d.donatur.some((x) => x.hp === o.hp)) return err('No. WhatsApp ini sudah terdaftar', 409);
        const item = { id: newId(8), ...o, dibuat: now() };
        d.donatur.push(item);
        return json(item, 201);
      });
      if (M === 'PUT' && id) return ubah('crm', awalCrm, (d) => {
        const x = d.donatur.find((v) => v.id === id);
        if (!x) return err('Donatur tidak ditemukan', 404);
        const o = bentukDonatur(b);
        if (typeof o === 'string') return err(o, 422);
        if (d.donatur.some((v) => v.hp === o.hp && v.id !== id)) return err('No. WhatsApp ini sudah dipakai donatur lain', 409);
        Object.assign(x, o, { diubah: now() });
        return json(x);
      });
      if (M === 'DELETE' && id) return ubah('crm', awalCrm, (d) => {
        if (!d.donatur.some((v) => v.id === id)) return err('Donatur tidak ditemukan', 404);
        d.donatur = d.donatur.filter((v) => v.id !== id);
        return json({ ok: true });
      });
    }
    if (r === 'template') {
      const b = await body();
      const bentuk = () => { const nama = str(b.nama, 60), isi = str(b.isi, 3000); return nama.length < 2 ? 'Nama template wajib diisi' : isi.length < 5 ? 'Isi template terlalu pendek' : { nama, isi }; };
      if (M === 'POST' && !id) return ubah('crm', awalCrm, (d) => {
        const o = bentuk(); if (typeof o === 'string') return err(o, 422);
        const t = { id: newId(6), ...o }; d.template.push(t); return json(t, 201);
      });
      if (M === 'PUT' && id) return ubah('crm', awalCrm, (d) => {
        const t = d.template.find((v) => v.id === id); if (!t) return err('Template tidak ditemukan', 404);
        const o = bentuk(); if (typeof o === 'string') return err(o, 422);
        Object.assign(t, o); return json(t);
      });
      if (M === 'DELETE' && id) return ubah('crm', awalCrm, (d) => {
        if (!d.template.some((v) => v.id === id)) return err('Template tidak ditemukan', 404);
        d.template = d.template.filter((v) => v.id !== id); return json({ ok: true });
      });
    }
    if (r === 'profil' && M === 'PUT') {
      const b = await body();
      return ubah('crm', awalCrm, (d) => {
        const wa = b.wa ? normHp(b.wa) : '';
        if (b.wa && !wa) return err('No. WhatsApp yayasan belum benar', 422);
        const qris = String(b.qris || '').replace(/[\r\n\t]+/g, '').trim();
        if (qris && !qrisValid(qris)) return err('Payload QRIS tidak valid (harus diawali 000201 dan CRC cocok). Pindai stiker QRIS dengan kamera/Google Lens lalu salin teksnya.', 422);
        const bank = (Array.isArray(b.bank) ? b.bank : []).slice(0, 6).map((x) => ({ bank: str(x && x.bank, 40), norek: str(x && x.norek, 40).replace(/[^\d -]/g, ''), an: str(x && x.an, 80) }))
          .filter((x) => x.bank && x.norek);
        const hargaEmas = Math.round(Number(b.hargaEmas) || 0), fitrah = Math.round(Number(b.fitrah) || 0);
        if (hargaEmas < 0 || hargaEmas > 1e8 || fitrah < 0 || fitrah > 1e7) return err('Harga emas / nominal fitrah tidak valid', 422);
        d.profil = { nama: str(b.nama, 80), tagline: str(b.tagline, 160), alamat: str(b.alamat, 300), wa, rekening: str(b.rekening, 400),
          instagram: str(b.instagram, 60).replace(/^@/, ''), youtube: str(b.youtube, 200), situs: str(b.situs, 200),
          qris, qrisNama: str(b.qrisNama, 80), bank, hargaEmas, tglHargaEmas: hargaEmas ? (tgl(b.tglHargaEmas) || new Date(now()).toISOString().slice(0, 10)) : '', fitrah };
        return json(d.profil);
      });
    }
    if (r === 'broadcast') {
      const b = await body();
      if (M === 'POST' && !id) return ubah('crm', awalCrm, (d) => {
        const judul = str(b.judul, 120) || 'Broadcast';
        const pesan = str(b.pesan, 3000);
        if (pesan.length < 5) return err('Isi pesan masih kosong', 422);
        const ids = Array.isArray(b.penerima) ? [...new Set(b.penerima)] : [];
        const penerima = ids.map((x) => d.donatur.find((v) => v.id === x)).filter((v) => v && v.aktif && v.optin)
          .map((v) => ({ id: v.id, nama: v.nama, hp: v.hp, status: 'belum' }));
        if (!penerima.length) return err('Pilih minimal 1 donatur aktif yang bersedia menerima info', 422);
        const bc = { id: newId(6), judul, pesan, templateId: str(b.templateId, 40), kontenId: str(b.kontenId, 40), dibuat: now(), penerima };
        d.broadcast.unshift(bc);
        d.broadcast = d.broadcast.slice(0, 50);   // simpan 50 riwayat terakhir
        return json(bc, 201);
      });
      if (M === 'PUT' && id) return ubah('crm', awalCrm, (d) => {
        const bc = d.broadcast.find((v) => v.id === id); if (!bc) return err('Broadcast tidak ditemukan', 404);
        const pn = bc.penerima.find((v) => v.id === b.donaturId); if (!pn) return err('Penerima tidak ada di broadcast ini', 404);
        pn.status = ['terkirim', 'lewati', 'belum'].includes(b.status) ? b.status : 'terkirim';
        pn.t = now();
        return json(bc);
      });
      if (M === 'DELETE' && id) return ubah('crm', awalCrm, (d) => {
        d.broadcast = d.broadcast.filter((v) => v.id !== id); return json({ ok: true });
      });
    }
    return err('Tidak ditemukan', 404);
  }
  return { handle };
}
