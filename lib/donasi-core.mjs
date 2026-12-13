// Attaawun Apps - kampanye/program donasi, pembayaran zakat & infaq, akun donatur, statistik.
// Dipasang di lib/media-core.mjs (createApp) dan memakai helper dari sana (store, baca, ubah, token, hash).
//
// Kunci penyimpanan:
//   "kampanye"      { items: [kampanye] }
//   "donasi"        { list: [donasi] }            terbaru di depan
//   "donatur-akun"  { list: [akun donatur] }      password = hash scrypt
//   "data"          data keuangan aplikasi; donasi yang diverifikasi LUNAS ditambahkan sebagai transaksi pemasukan
//
// Pembayaran tanpa payment gateway: QRIS dinamis (nominal terisi) atau transfer bank, dengan kode unik
// 3 digit agar mudah dicocokkan di mutasi. Admin/bendahara menandai LUNAS setelah dana masuk.
import { randomBytes } from 'node:crypto';

export const JENIS = {
  'zakat-maal': { nama: 'Zakat Maal', pos: 'zakat', rincian: 'zakat-mal' },
  'zakat-profesi': { nama: 'Zakat Penghasilan', pos: 'zakat', rincian: 'zakat-profesi' },
  'zakat-fitrah': { nama: 'Zakat Fitrah', pos: 'zakat', rincian: 'zakat-fitrah' },
  infaq: { nama: 'Infaq', pos: 'infaq' },
  sedekah: { nama: 'Sedekah', pos: 'infaq' },
  wakaf: { nama: 'Wakaf', pos: 'wakaf', rincian: 'wakaf-uang' },
  kampanye: { nama: 'Donasi Program', pos: 'infaq' }
};
export const PROGRAM = { pendidikan: 'Pendidikan', santunan: 'Santunan Yatim & Dhuafa', pembangunan: 'Pembangunan', dakwah: 'Dakwah', kemanusiaan: 'Kemanusiaan', zakat: 'Zakat' };
const POS_DANA = ['infaq', 'zakat', 'wakaf', 'donatur-tetap', 'hibah', 'masuk-lain'];
const MIN = 10000, MAKS = 1_000_000_000, BATAS_BAYAR_JAM = 24;
const KODE_HURUF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const kodeAcak = (n) => [...randomBytes(n)].map((x) => KODE_HURUF[x % 32]).join('');

function crc16(s) {
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
export const qrisValid = (p) => /^000201/.test(p) && /6304[0-9A-F]{4}$/i.test(p) && crc16(p.slice(0, -4)) === p.slice(-4).toUpperCase();

export function createDonasi(h) {
  const { store, baca, ubah, json, err, now, str, tgl, normHp, newId, buatToken, cekToken, hashPw, cocokPw, slugify } = h;
  const awalK = () => ({ items: [] }), awalD = () => ({ list: [] }), awalA = () => ({ list: [] });
  const rlMem = new Map();   // batas buat donasi per IP (memori instance: hemat kuota penyimpanan)
  function batasi(ip, maks, menit) {
    const k = ip || 'x', t = now(), r = rlMem.get(k) || { n: 0, t };
    if (t - r.t > menit * 6e4) { r.n = 0; r.t = t; }
    r.n++; rlMem.set(k, r);
    if (rlMem.size > 5000) rlMem.clear();
    return r.n > maks;
  }
  const hariIni = () => new Date(now() + 7 * 3600e3).toISOString().slice(0, 10);   // WIB

  /* ---------- kampanye ---------- */
  function hitung(k, list) {
    const lunas = list.filter((d) => d.status === 'lunas' && d.kampanyeId === k.id);
    const terkumpul = lunas.reduce((s, d) => s + d.nominal, 0) + (Number(k.terkumpulAwal) || 0);
    const sisa = k.selesai ? Math.ceil((new Date(k.selesai + 'T23:59:59+07:00') - now()) / 864e5) : null;
    return { terkumpul, nDonasi: lunas.length + (Number(k.donaturAwal) || 0), persen: k.target ? Math.min(100, Math.round((terkumpul / k.target) * 100)) : null,
      sisaHari: sisa === null ? null : Math.max(0, sisa), berakhir: k.status === 'selesai' || (sisa !== null && sisa < 0) };
  }
  const pubK = (k, list) => ({ id: k.id, slug: k.slug, judul: k.judul, program: k.program, ringkas: k.ringkas, cover: k.cover, target: k.target,
    selesai: k.selesai, unggulan: !!k.unggulan, nominalPilihan: k.nominalPilihan, status: k.status, ...hitung(k, list) });
  function bentukK(b, lama = {}) {
    const judul = str(b.judul, 140); if (judul.length < 3) return 'Judul program minimal 3 huruf';
    if (!PROGRAM[b.program]) return 'Kategori program tidak dikenal';
    const target = Math.round(Number(b.target) || 0); if (target < 0 || target > 1e11) return 'Target dana tidak valid';
    const selesai = b.selesai ? tgl(b.selesai) : ''; if (b.selesai && !selesai) return 'Tanggal selesai belum benar';
    const media = Array.isArray(b.media) ? b.media.slice(0, 20).filter((m) => m && /^[a-f0-9]{24}$/.test(m.id) && /^image\//.test(m.type)).map((m) => ({ id: m.id, type: m.type, ket: str(m.ket, 200) })) : [];
    const pilihan = (Array.isArray(b.nominalPilihan) ? b.nominalPilihan : []).map((n) => Math.round(Number(n))).filter((n) => n >= MIN && n <= MAKS).slice(0, 6);
    return { judul, program: b.program, ringkas: str(b.ringkas, 300), isi: str(b.isi, 20000), target, selesai,
      status: ['draft', 'aktif', 'selesai'].includes(b.status) ? b.status : 'draft', unggulan: !!b.unggulan,
      pos: POS_DANA.includes(b.pos) ? b.pos : 'infaq', media, cover: media.some((m) => m.id === b.cover) ? b.cover : (media[0] || {}).id || '',
      terkumpulAwal: Math.max(0, Math.round(Number(b.terkumpulAwal) || 0)), donaturAwal: Math.max(0, Math.round(Number(b.donaturAwal) || 0)),
      nominalPilihan: pilihan.length ? pilihan : [50000, 100000, 250000, 500000], penerima: str(b.penerima, 120), slug: lama.slug || slugify(judul) };
  }

  /* ---------- donasi ---------- */
  const namaTampil = (d) => (d.anonim || !d.nama ? 'Hamba Allah' : d.nama);
  const pubD = (d, kj) => ({ kode: d.kode, status: d.status, jenis: d.jenis, jenisNama: JENIS[d.jenis].nama, nominal: d.nominal, kodeUnik: d.kodeUnik,
    total: d.total, metode: d.metode, kampanyeId: d.kampanyeId || '', kampanye: kj || '', nama: namaTampil(d), doa: d.doa || '', dibuat: d.dibuat,
    lunasPada: d.lunasPada || null, batasBayar: d.dibuat + BATAS_BAYAR_JAM * 3600e3, rincianZakat: d.rincianZakat || null });
  function bentukDonasi(b, kampanye, akun) {
    const jenis = JENIS[b.jenis] ? b.jenis : '';
    if (!jenis) return 'Jenis donasi tidak dikenal';
    if (jenis === 'kampanye' && !kampanye) return 'Program tidak ditemukan';
    if (kampanye && (kampanye.status !== 'aktif' || hitung(kampanye, []).berakhir)) return 'Program ini sudah berakhir';
    const nominal = Math.round(Number(b.nominal) || 0);
    if (nominal < MIN) return `Nominal minimal Rp ${MIN.toLocaleString('id-ID')}`;
    if (nominal > MAKS) return 'Nominal terlalu besar, hubungi admin yayasan';
    const nama = str(b.nama, 80) || (akun && akun.nama) || '';
    const hp = normHp(b.hp || (akun && akun.hp) || '');
    if (!hp) return 'No. WhatsApp wajib diisi dengan benar (untuk konfirmasi & bukti donasi)';
    if (!b.anonim && nama.length < 2) return 'Nama wajib diisi, atau centang "Sembunyikan nama (Hamba Allah)"';
    const email = str(b.email, 120); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Email belum benar';
    const metode = b.metode === 'transfer' ? 'transfer' : 'qris';
    const rz = b.rincianZakat && typeof b.rincianZakat === 'object' ? JSON.parse(JSON.stringify(b.rincianZakat).slice(0, 1500)) : null;
    return { jenis, kampanyeId: kampanye ? kampanye.id : '', nominal, nama, hp, email, anonim: !!b.anonim, doa: str(b.doa, 300), metode,
      rincianZakat: jenis.startsWith('zakat') ? rz : null, jiwa: jenis === 'zakat-fitrah' ? Math.max(1, Math.min(50, Math.round(Number(b.jiwa) || 1))) : undefined };
  }

  /* ---------- tulis ke data keuangan aplikasi saat LUNAS ---------- */
  async function catatKeuangan(d, kampanye, hapus = false) {
    const awal = () => ({ data: { versi: 1, kategori: [], transaksi: [] }, meta: { ubah: {}, hapus: {} } });
    return ubah('data', awal, (rec) => {
      rec.data = rec.data || { versi: 1, kategori: [], transaksi: [] };
      rec.meta = rec.meta || { ubah: {}, hapus: {} }; rec.meta.ubah = rec.meta.ubah || {}; rec.meta.hapus = rec.meta.hapus || {};
      const tr = rec.data.transaksi = rec.data.transaksi || [];
      const t0 = now();
      if (hapus) {
        if (!d.trxId) return { ok: true };
        rec.data.transaksi = tr.filter((t) => t.id !== d.trxId);
        delete rec.meta.ubah['t:' + d.trxId]; rec.meta.hapus['t:' + d.trxId] = t0;
        return { ok: true };
      }
      const j = JENIS[d.jenis];
      const pos = d.jenis === 'kampanye' && kampanye ? kampanye.pos : j.pos;
      const rincian = j.rincian || (d.metode === 'qris' ? 'qris' : pos === 'infaq' ? 'transfer' : undefined);
      const id = d.trxId || Number(String(t0) + String(Math.floor(Math.random() * 900) + 100));
      const t = { id, tanggal: d.tanggalLunas || hariIni(), jenis: 'in', kategori: pos, jumlah: d.total,
        catatan: `Donasi online ${d.kode}${kampanye ? ' · ' + kampanye.judul : ' · ' + j.nama} · ${namaTampil(d)}`.slice(0, 120) };
      if (rincian && (pos !== 'infaq' || ['qris', 'transfer'].includes(rincian))) t.rincian = rincian;
      const i = tr.findIndex((x) => x.id === id);
      if (i >= 0) tr[i] = t; else tr.push(t);
      rec.meta.ubah['t:' + id] = t0; delete rec.meta.hapus['t:' + id];
      rec.oleh = 'Donasi online'; rec.waktu = t0;
      return { ok: true, id };
    });
  }

  /* ---------- akun donatur ---------- */
  const pubA = (a) => ({ id: a.id, nama: a.nama, hp: a.hp, email: a.email || '', dibuat: a.dibuat });
  function tokenDonatur(req) { const me = cekToken(req); return me && me.role === 'donatur' ? me : null; }

  /* ---------- rute publik ---------- */
  async function publik(req, seg, M, url, ctx) {
    const r = seg[0];
    if (r === 'statistik' && M === 'GET') {
      const [{ data: D }, { data: K }] = await Promise.all([baca('donasi', awalD), baca('kampanye', awalK)]);
      const lunas = D.list.filter((d) => d.status === 'lunas');
      let binaan = null;
      try { const x = await store.get('data', { type: 'json' }); if (x && x.data && Array.isArray(x.data.yatim)) binaan = x.data.yatim.filter((a) => (a.binaan || 'aktif') === 'aktif').length; } catch { /* abaikan */ }
      return json({ terkumpul: lunas.reduce((s, d) => s + d.total, 0) + K.items.reduce((s, k) => s + (Number(k.terkumpulAwal) || 0), 0),
        nDonasi: lunas.length, nDonatur: new Set(lunas.map((d) => d.hp)).size, programAktif: K.items.filter((k) => k.status === 'aktif').length, anakBinaan: binaan },
      200, 'public, max-age=60');
    }
    if (r === 'zakat' && M === 'GET') {
      const { data } = await baca('crm', () => ({ profil: {} }));
      const p = data.profil || {};
      return json({ hargaEmas: Number(p.hargaEmas) || 0, tglHargaEmas: p.tglHargaEmas || '', nisabGram: 85, fitrah: Number(p.fitrah) || 0,
        berasKg: 2.5, kadar: 0.025 }, 200, 'public, max-age=300');
    }
    if (r === 'kampanye' && M === 'GET') {
      const [{ data: K }, { data: D }] = await Promise.all([baca('kampanye', awalK), baca('donasi', awalD)]);
      if (seg.length === 1) {
        const items = K.items.filter((k) => k.status !== 'draft').map((k) => pubK(k, D.list))
          .sort((a, b) => (b.unggulan - a.unggulan) || (a.berakhir - b.berakhir) || String(b.id).localeCompare(String(a.id)));
        return json({ items, program: PROGRAM }, 200, 'public, max-age=30');
      }
      const k = K.items.find((x) => (x.slug === seg[1] || x.id === seg[1]) && x.status !== 'draft');
      if (!k) return err('Program tidak ditemukan', 404);
      const donatur = D.list.filter((d) => d.status === 'lunas' && d.kampanyeId === k.id).slice(0, 40)
        .map((d) => ({ nama: namaTampil(d), nominal: d.nominal, doa: d.doa || '', waktu: d.lunasPada || d.dibuat }));
      return json({ ...pubK(k, D.list), isi: k.isi, media: k.media, penerima: k.penerima, donatur, daftarProgram: PROGRAM }, 200, 'public, max-age=30');
    }
    if (r === 'donasi' && M === 'POST' && seg.length === 1) {
      if (batasi(ctx.ip, 8, 10)) return err('Terlalu banyak permintaan. Coba lagi beberapa menit lagi.', 429);
      let b = {}; try { b = await req.json(); } catch { /* kosong */ }
      const akunMe = tokenDonatur(req);
      let akun = null;
      if (akunMe) { const { data: A } = await baca('donatur-akun', awalA); akun = A.list.find((a) => a.id === akunMe.id) || null; }
      const { data: K } = await baca('kampanye', awalK);
      const kampanye = b.kampanyeId ? K.items.find((k) => k.id === b.kampanyeId) : null;
      const o = bentukDonasi({ ...b, jenis: kampanye ? 'kampanye' : b.jenis }, kampanye, akun);
      if (typeof o === 'string') return err(o, 422);
      return ubah('donasi', awalD, (d) => {
        let kode; do kode = 'ATW-' + kodeAcak(6); while (d.list.some((x) => x.kode === kode));
        const kodeUnik = 1 + Math.floor(Math.random() * 499);
        const item = { id: newId(8), kode, ...o, kodeUnik, total: o.nominal + kodeUnik, status: 'menunggu', userId: akun ? akun.id : '', dibuat: now() };
        if (item.jiwa === undefined) delete item.jiwa;
        d.list.unshift(item);
        return json(pubD(item, kampanye ? kampanye.judul : ''), 201);
      });
    }
    if (r === 'donasi' && M === 'GET' && seg.length === 2) {
      if (!/^ATW-[A-Z0-9]{6}$/.test(seg[1])) return err('Kode donasi tidak dikenal', 404);
      const [{ data: D }, { data: K }] = await Promise.all([baca('donasi', awalD), baca('kampanye', awalK)]);
      const d = D.list.find((x) => x.kode === seg[1]);
      if (!d) return err('Kode donasi tidak dikenal', 404);
      const k = d.kampanyeId && K.items.find((x) => x.id === d.kampanyeId);
      return json(pubD(d, k ? k.judul : ''));
    }
    // ---- akun donatur ----
    if (r === 'akun') {
      const sub = seg[1];
      if (M === 'POST' && (sub === 'daftar' || sub === 'masuk')) {
        if (batasi('akun:' + (ctx.ip || ''), 12, 15)) return err('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 429);
        let b = {}; try { b = await req.json(); } catch { /* kosong */ }
        const hp = normHp(b.hp);
        if (!hp) return err('No. WhatsApp belum benar', 422);
        if (sub === 'daftar') {
          const nama = str(b.nama, 80); if (nama.length < 2) return err('Nama wajib diisi', 422);
          if (String(b.password || '').length < 8) return err('Password minimal 8 karakter', 422);
          const email = str(b.email, 120); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Email belum benar', 422);
          const hs = await hashPw(b.password);
          return ubah('donatur-akun', awalA, (A) => {
            if (A.list.some((a) => a.hp === hp)) return err('No. WhatsApp ini sudah terdaftar, silakan masuk', 409);
            const a = { id: 'd' + newId(7), nama, hp, email, ...hs, dibuat: now() };
            A.list.push(a);
            return json({ token: buatToken({ id: a.id, role: 'donatur', nama: a.nama, username: a.hp }), akun: pubA(a) }, 201);
          });
        }
        const { data: A } = await baca('donatur-akun', awalA);
        const a = A.list.find((x) => x.hp === hp);
        if (!a || !(await cocokPw(b.password, a))) return err('No. WhatsApp atau password salah', 401);
        if (a.aktif === false) return err('Akun dinonaktifkan. Hubungi pengurus yayasan.', 403);
        return json({ token: buatToken({ id: a.id, role: 'donatur', nama: a.nama, username: a.hp }), akun: pubA(a) });
      }
      const me = tokenDonatur(req);
      if (!me) return err('Silakan masuk dulu', 401);
      if (M === 'GET' && sub === 'saya') {
        const [{ data: A }, { data: D }, { data: K }] = await Promise.all([baca('donatur-akun', awalA), baca('donasi', awalD), baca('kampanye', awalK)]);
        const a = A.list.find((x) => x.id === me.id); if (!a || a.aktif === false) return err('Akun tidak ditemukan', 401);
        const mine = D.list.filter((d) => d.userId === a.id || d.hp === a.hp);
        const judul = (id) => (K.items.find((k) => k.id === id) || {}).judul || '';
        return json({ akun: pubA(a), donasi: mine.map((d) => pubD(d, judul(d.kampanyeId))),
          total: mine.filter((d) => d.status === 'lunas').reduce((s, d) => s + d.total, 0),
          zakat: mine.filter((d) => d.status === 'lunas' && d.jenis.startsWith('zakat')).reduce((s, d) => s + d.total, 0) });
      }
      if (M === 'PUT' && sub === 'saya') {
        let b = {}; try { b = await req.json(); } catch { /* kosong */ }
        const nama = str(b.nama, 80); if (nama.length < 2) return err('Nama wajib diisi', 422);
        const email = str(b.email, 120); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Email belum benar', 422);
        const hs = b.passwordBaru ? (String(b.passwordBaru).length < 8 ? null : await hashPw(b.passwordBaru)) : undefined;
        if (hs === null) return err('Password baru minimal 8 karakter', 422);
        if (hs) {
          const { data: A0 } = await baca('donatur-akun', awalA);
          const a0 = A0.list.find((x) => x.id === me.id);
          if (!a0 || !(await cocokPw(b.passwordLama, a0))) return err('Password lama salah', 401);
        }
        return ubah('donatur-akun', awalA, (A) => {
          const a = A.list.find((x) => x.id === me.id); if (!a) return err('Akun tidak ditemukan', 401);
          Object.assign(a, { nama, email }, hs || {}); return json({ akun: pubA(a) });
        });
      }
    }
    return null;   // bukan rute donasi
  }

  /* ---------- rute admin ---------- */
  async function admin(req, me, r, id, M, url, boleh) {
    if (r === 'kampanye') {
      if (!boleh(me, 'media')) return err('Akun ini tidak punya izin untuk ini', 403);
      if (M === 'GET' && !id) {
        const [{ data: K }, { data: D }] = await Promise.all([baca('kampanye', awalK), baca('donasi', awalD)]);
        return json({ items: K.items.map((k) => ({ ...k, ...hitung(k, D.list) })), program: PROGRAM, pos: POS_DANA });
      }
      const b = M === 'DELETE' ? {} : await req.json().catch(() => ({}));
      if (M === 'POST' && !id) return ubah('kampanye', awalK, (K) => {
        const o = bentukK(b); if (typeof o === 'string') return err(o, 422);
        let slug = o.slug, n = 2; while (K.items.some((x) => x.slug === slug)) slug = `${o.slug}-${n++}`;
        const k = { id: newId(8), ...o, slug, dibuat: now(), diubah: now() }; K.items.push(k); return json(k, 201);
      });
      if (M === 'PUT' && id) return ubah('kampanye', awalK, (K) => {
        const i = K.items.findIndex((x) => x.id === id); if (i < 0) return err('Program tidak ditemukan', 404);
        const o = bentukK(b, K.items[i]); if (typeof o === 'string') return err(o, 422);
        K.items[i] = { ...K.items[i], ...o, diubah: now() }; return json(K.items[i]);
      });
      if (M === 'DELETE' && id) {
        const { data: D } = await baca('donasi', awalD);
        if (D.list.some((d) => d.kampanyeId === id && d.status === 'lunas')) return err('Program sudah menerima donasi. Ubah statusnya menjadi "Selesai" saja.', 409);
        return ubah('kampanye', awalK, (K) => {
          if (!K.items.some((x) => x.id === id)) return err('Program tidak ditemukan', 404);
          K.items = K.items.filter((x) => x.id !== id); return json({ ok: true });
        });
      }
    }
    if (r === 'donasi') {
      const bolehUang = boleh(me, 'dataTulis');
      if (M === 'GET' && !id) {
        if (!boleh(me, 'media')) return err('Akun ini tidak punya izin untuk ini', 403);
        const [{ data: D }, { data: K }] = await Promise.all([baca('donasi', awalD), baca('kampanye', awalK)]);
        const judul = (x) => (K.items.find((k) => k.id === x) || {}).judul || '';
        return json({ list: D.list.map((d) => ({ ...d, kampanye: judul(d.kampanyeId), jenisNama: JENIS[d.jenis].nama, namaTampil: namaTampil(d) })), jenis: JENIS, bolehVerifikasi: bolehUang });
      }
      if (!bolehUang) return err('Hanya admin atau bendahara yang bisa mengubah status donasi', 403);
      const b = await req.json().catch(() => ({}));
      if (M === 'POST' && !id) {   // donasi tunai / offline: langsung lunas
        const { data: K } = await baca('kampanye', awalK);
        const kampanye = b.kampanyeId ? K.items.find((k) => k.id === b.kampanyeId) : null;
        const o = bentukDonasi({ ...b, jenis: kampanye ? 'kampanye' : b.jenis, hp: b.hp || '081100000000', anonim: b.anonim || !b.nama }, kampanye ? { ...kampanye, status: 'aktif', selesai: '' } : null, null);
        if (typeof o === 'string') return err(o, 422);
        const tanggalLunas = tgl(b.tanggal) || hariIni();
        let item;
        const res = await ubah('donasi', awalD, (d) => {
          let kode; do kode = 'ATW-' + kodeAcak(6); while (d.list.some((x) => x.kode === kode));
          item = { id: newId(8), kode, ...o, hp: normHp(b.hp) || '', metode: b.metode === 'qris' ? 'qris' : b.metode === 'transfer' ? 'transfer' : 'tunai',
            kodeUnik: 0, total: o.nominal, status: 'lunas', offline: true, dibuat: now(), lunasPada: now(), tanggalLunas, oleh: me.nama };
          if (item.jiwa === undefined) delete item.jiwa;
          d.list.unshift(item); return json(item, 201);
        });
        if (res.status === 201) {
          const w = await catatKeuangan(item, kampanye);
          if (w && w.id) { item.trxId = w.id; await ubah('donasi', awalD, (d) => { const x = d.list.find((v) => v.id === item.id); if (x) x.trxId = w.id; return json({ ok: true }); }); }
          return json(item, 201);
        }
        return res;
      }
      if (M === 'PUT' && id) {
        const status = ['lunas', 'batal', 'menunggu'].includes(b.status) ? b.status : '';
        if (!status) return err('Status tidak dikenal', 422);
        let lama, baru;
        const res = await ubah('donasi', awalD, (d) => {
          const x = d.list.find((v) => v.id === id); if (!x) return err('Donasi tidak ditemukan', 404);
          lama = { ...x };
          x.status = status; x.catatanAdmin = str(b.catatan, 200) || x.catatanAdmin || '';
          if (status === 'lunas') { x.lunasPada = x.lunasPada || now(); x.tanggalLunas = tgl(b.tanggal) || x.tanggalLunas || hariIni(); x.oleh = me.nama; }
          else { delete x.lunasPada; delete x.tanggalLunas; }
          baru = x; return json(x);
        });
        if (res.status !== 200) return res;
        const { data: K } = await baca('kampanye', awalK);
        const kampanye = baru.kampanyeId ? K.items.find((k) => k.id === baru.kampanyeId) : null;
        if (status === 'lunas') {
          const w = await catatKeuangan(baru, kampanye);
          const trxId = w && w.id;
          if (trxId && trxId !== baru.trxId) await ubah('donasi', awalD, (d) => { const x = d.list.find((v) => v.id === id); if (x) x.trxId = trxId; return json({ ok: true }); });
          return json({ ...baru, trxId: trxId || baru.trxId });
        }
        if (lama.status === 'lunas') {
          await catatKeuangan(lama, kampanye, true);
          await ubah('donasi', awalD, (d) => { const x = d.list.find((v) => v.id === id); if (x) delete x.trxId; return json({ ok: true }); });
        }
        return res;
      }
    }
    if (r === 'donatur-akun') {
      if (!boleh(me, 'users')) return err('Hanya admin yang boleh mengelola akun donatur', 403);
      if (M === 'GET' && !id) {
        const [{ data: A }, { data: D }] = await Promise.all([baca('donatur-akun', awalA), baca('donasi', awalD)]);
        return json({ list: A.list.map((a) => {
          const mine = D.list.filter((d) => d.userId === a.id || d.hp === a.hp);
          return { ...pubA(a), aktif: a.aktif !== false, nDonasi: mine.length, total: mine.filter((d) => d.status === 'lunas').reduce((n, d) => n + d.total, 0) };
        }) });
      }
      if (M === 'PUT' && id) {
        const b = await req.json().catch(() => ({}));
        const nama = str(b.nama, 80); if (nama.length < 2) return err('Nama wajib diisi', 422);
        const email = str(b.email, 120); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Email belum benar', 422);
        if (b.password && String(b.password).length < 8) return err('Password minimal 8 karakter', 422);
        const hs = b.password ? await hashPw(b.password) : null;
        return ubah('donatur-akun', awalA, (A) => {
          const a = A.list.find((x) => x.id === id); if (!a) return err('Akun tidak ditemukan', 404);
          Object.assign(a, { nama, email, aktif: b.aktif !== false }, hs || {});
          return json({ ...pubA(a), aktif: a.aktif !== false });
        });
      }
      if (M === 'DELETE' && id) return ubah('donatur-akun', awalA, (A) => {
        if (!A.list.some((x) => x.id === id)) return err('Akun tidak ditemukan', 404);
        A.list = A.list.filter((x) => x.id !== id); return json({ ok: true });
      });
    }
    return null;
  }

  return { publik, admin, qrisValid };
}
