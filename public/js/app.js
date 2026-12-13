'use strict';
/*
 * Attaawun Apps (Laporan Keuangan Yayasan Attaawun) - PWA berbasis JavaScript + JSON.
 * Seluruh data disimpan sebagai satu dokumen JSON di localStorage perangkat,
 * dengan backup/restore ke file .json.
 *
 * Struktur JSON:
 * {
 *   "versi": 1,
 *   "kategori": [{ "id", "nama", "jenis": "in"|"out", "ikon", "anggaran"?: <batas Rp per bulan, opsional> }],
 *   "transaksi": [{ "id", "tanggal": "YYYY-MM-DD", "jenis", "kategori": <id kategori>, "jumlah", "catatan",
 *                   "tagihan"?: <id tagihan>, "periode"?: "YYYY-MM" }],
 *   "tagihan": [{ "id", "nama", "kategori", "jumlah", "hari": 1-28 | 0 (akhir bulan),
 *                 "interval": 1|3|6|12 (bulan), "mulai": "YYYY-MM", "aktif": true|false }]
 * }
 */
const KEY = 'attaawun-finance'; // kunci data; jangan diubah setelah dipakai
// Pos sederhana (versi simpel). Sama dengan data/kategori.json.
const POS = [
  { id: 'infaq', nama: 'Infaq & Sedekah', jenis: 'in', ikon: '🤲' },
  { id: 'zakat', nama: 'Zakat', jenis: 'in', ikon: '🕋' },
  { id: 'wakaf', nama: 'Wakaf', jenis: 'in', ikon: '🕌' },
  { id: 'donatur-tetap', nama: 'Donatur Tetap', jenis: 'in', ikon: '💚' },
  { id: 'hibah', nama: 'Hibah & Sponsor', jenis: 'in', ikon: '🎁' },
  { id: 'usaha', nama: 'Usaha Yayasan', jenis: 'in', ikon: '🏪' },
  { id: 'masuk-lain', nama: 'Pemasukan Lain', jenis: 'in', ikon: '🧩' },
  { id: 'pendidikan', nama: 'Program Pendidikan', jenis: 'out', ikon: '📖' },
  { id: 'santunan', nama: 'Santunan & Sosial', jenis: 'out', ikon: '🤝' },
  { id: 'dakwah', nama: 'Dakwah & Kegiatan', jenis: 'out', ikon: '📣' },
  { id: 'honor', nama: 'Honor Pengajar & Pengurus', jenis: 'out', ikon: '👥' },
  { id: 'operasional', nama: 'Operasional', jenis: 'out', ikon: '🏢' },
  { id: 'pembangunan', nama: 'Pembangunan & Pemeliharaan', jenis: 'out', ikon: '🏗' },
  { id: 'penyaluran-zakat', nama: 'Penyaluran Zakat', jenis: 'out', ikon: '📦' },
  { id: 'lainnya', nama: 'Lainnya', jenis: 'out', ikon: '🗂' }
];
const FALLBACK_KATEGORI = POS;
// Aplikasi baru: tidak ada kategori lama yang perlu dipindah.
const GABUNG = {};
const NAMA_LAMA = {};
// Rincian (opsional) per pos, dengan ikon sendiri: [id, ikon, nama]
const RINCIAN = {
  infaq: [['kotak-amal', '🗳', 'Kotak Amal'], ['jumat', '🕌', 'Infaq Jumat'], ['transfer', '🏦', 'Transfer'], ['qris', '📱', 'QRIS'], ['hamba-allah', '🤍', 'Hamba Allah']],
  zakat: [['zakat-mal', '💰', 'Zakat Mal'], ['zakat-fitrah', '🌾', 'Zakat Fitrah'], ['zakat-profesi', '💼', 'Zakat Profesi']],
  wakaf: [['wakaf-uang', '💵', 'Wakaf Uang'], ['wakaf-bangunan', '🧱', 'Wakaf Bangunan'], ['wakaf-quran', '📗', "Wakaf Al-Qur'an"]],
  'donatur-tetap': [['bulanan', '📅', 'Donasi Bulanan'], ['orang-tua-asuh', '👨‍👧', 'Orang Tua Asuh']],
  hibah: [['perusahaan', '🏢', 'Perusahaan / CSR'], ['pemerintah', '🏛', 'Pemerintah'], ['lembaga', '🤝', 'Lembaga']],
  usaha: [['penjualan', '🛍', 'Penjualan'], ['sewa', '🔑', 'Sewa'], ['spp-santri', '🎒', 'SPP / Iuran Santri']],
  'masuk-lain': [['bagi-hasil', '📈', 'Bagi Hasil Bank'], ['lain-masuk', '➕', 'Lain-lain']],
  pendidikan: [['tpq', '📖', 'TPQ / Tahfidz'], ['beasiswa', '🎓', 'Beasiswa'], ['kitab', '📚', 'Kitab & Buku'], ['alat-belajar', '✏', 'Alat Belajar'], ['seragam', '👕', 'Seragam']],
  santunan: [['yatim', '🧒', 'Santunan Yatim'], ['dhuafa', '🍚', 'Dhuafa'], ['sembako', '🛒', 'Sembako'], ['bencana', '⛑', 'Bantuan Bencana'], ['kesehatan', '💊', 'Bantuan Kesehatan']],
  dakwah: [['kajian', '🎙', 'Kajian'], ['phbi', '🌙', 'PHBI / Hari Besar'], ['ramadhan', '🕌', 'Kegiatan Ramadhan'], ['qurban', '🐄', 'Qurban'], ['konsumsi', '🍱', 'Konsumsi']],
  honor: [['pengajar', '👳', 'Honor Pengajar'], ['pengurus', '🧑‍💼', 'Honor Pengurus'], ['marbot', '🧹', 'Marbot / Kebersihan'], ['transport', '🚌', 'Transport']],
  operasional: [['listrik', '⚡', 'Listrik'], ['air', '🚰', 'Air'], ['internet', '📶', 'Internet'], ['atk', '🖨', 'ATK & Fotokopi'], ['admin-bank', '🏦', 'Admin Bank'], ['sewa-tempat', '🏠', 'Sewa Tempat']],
  pembangunan: [['bangunan', '🧱', 'Bangunan'], ['renovasi', '🔧', 'Renovasi'], ['perabot', '🪑', 'Perabot & Peralatan'], ['kendaraan', '🚐', 'Kendaraan']],
  'penyaluran-zakat': [['fakir-miskin', '🍚', 'Fakir Miskin'], ['amil', '🧾', 'Amil'], ['fisabilillah', '🕌', 'Fisabilillah'], ['ibnu-sabil', '🧳', 'Ibnu Sabil'], ['gharim', '📉', 'Gharim']],
  lainnya: [['tak-terduga', '⚠', 'Tak Terduga'], ['lain-keluar', '➖', 'Lain-lain']]
};
const rinc = (pos, id) => { const r = (RINCIAN[pos] || []).find((x) => x[0] === id); return r && { id: r[0], ikon: r[1], nama: r[2] }; };
// Kategori lama yang punya padanan rincian
const RIN_LAMA = {};

/* Pindahkan data lama ke pos baru. Aman dijalankan berulang (juga setelah sinkron dari HP versi lama). */
function migrasiPos(d) {
  let ubah = false;
  for (const p of POS) {
    const k = d.kategori.find((x) => x.id === p.id);
    if (!k) { d.kategori.push({ ...p }); ubah = true; }
  }
  for (const [lama, baru] of Object.entries(GABUNG)) {
    const idx = d.kategori.findIndex((x) => x.id === lama);
    const nama = idx >= 0 ? d.kategori[idx].nama : NAMA_LAMA[lama];
    if (idx >= 0) {
      const a = Number(d.kategori[idx].anggaran) || 0;
      const tujuan = d.kategori.find((x) => x.id === baru);
      if (a > 0) tujuan.anggaran = (Number(tujuan.anggaran) || 0) + a;
      d.kategori.splice(idx, 1);
      ubah = true;
    }
    const rin = RIN_LAMA[lama];
    d.transaksi.forEach((t) => {
      if (t.kategori === lama) {
        t.kategori = baru;
        if (rin) { if (!t.rincian) t.rincian = rin; }
        else {
          const c = (t.catatan || '').trim();
          t.catatan = !c ? nama : c.toLowerCase().includes(nama.toLowerCase()) ? c : `${nama} · ${c}`.slice(0, 120);
        }
        ubah = true;
      } else if (rin && t.kategori === baru && !t.rincian && t.catatan &&
        (t.catatan === nama || t.catatan.startsWith(nama + ' · '))) {
        // sudah dipindah versi sebelumnya (nama lama di catatan): jadikan rincian ber-ikon
        t.rincian = rin;
        t.catatan = t.catatan.slice(nama.length + 3);
        ubah = true;
      }
    });
    (d.tagihan || []).forEach((b) => { if (b.kategori === lama) { b.kategori = baru; ubah = true; } });
  }
  return ubah;
}
const PALET = ['#047857', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#14b8a6', '#6366f1', '#a855f7', '#64748b'];
const EMOJI = ['🏷️', '🍽️', '🚗', '⛽', '🏥', '💊', '👕', '🎁', '📱', '🏠', '🧒', '🐱', '✈️', '🎮', '📚', '💳', '🧾', '💧', '🔧', '☕'];
const TITLES = { beranda: 'Beranda', transaksi: 'Transaksi', yatim: 'Data Yatim', laporan: 'Laporan', atur: 'Pengaturan' };

let db = null;
let editId = null;
let bulan = '';
let fJenis = 'all';

/* ---------- Utilitas ---------- */
const $ = (id) => document.getElementById(id);
const rp = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDate = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kat';
const sum = (arr) => arr.reduce((a, t) => a + Number(t.jumlah), 0);
const ofMonth = (m) => db.transaksi.filter((t) => t.tanggal.startsWith(m));
const byNewest = (a, b) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id;
const shiftMonth = (m, d) => {
  const [y, mo] = m.split('-').map(Number);
  const x = new Date(y, mo - 1 + d, 1);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
};
const mLabel = (m, opt = { month: 'long', year: 'numeric' }) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('id-ID', opt);
};
const kat = (id) => db.kategori.find((k) => k.id === id) || { id, nama: id, ikon: '❔', jenis: 'out' };
const warna = (id) => PALET[Math.max(0, db.kategori.findIndex((k) => k.id === id)) % PALET.length];
const digits = (s) => String(s).replace(/\D/g, '').slice(0, 13);
const fmtNum = (n) => (n ? Number(n).toLocaleString('id-ID') : '');

/* ---------- Penyimpanan JSON ---------- */
function valid(d) {
  return d && Array.isArray(d.kategori) && Array.isArray(d.transaksi) &&
    d.kategori.every((k) => k.id && k.nama && (k.jenis === 'in' || k.jenis === 'out') &&
      (k.anggaran === undefined || (Number.isFinite(Number(k.anggaran)) && Number(k.anggaran) >= 0))) &&
    d.transaksi.every((t) => t.id && /^\d{4}-\d{2}-\d{2}$/.test(t.tanggal) && Number(t.jumlah) > 0) &&
    (d.tagihan === undefined || (Array.isArray(d.tagihan) && d.tagihan.every((b) =>
      b.id && b.nama && b.kategori && /^\d{4}-\d{2}$/.test(b.mulai) && [1, 3, 6, 12].includes(Number(b.interval)) &&
      Number(b.hari) >= 0 && Number(b.hari) <= 28 && Number(b.jumlah) >= 0))) &&
    // data anak yatim (opsional; lihat js/yatim.js)
    (d.yatim === undefined || (Array.isArray(d.yatim) && d.yatim.every((a) => a && a.id && typeof a.nama === 'string' && a.nama.trim()))) &&
    (d.pantau === undefined || (Array.isArray(d.pantau) && d.pantau.every((p) => p && p.id && p.yatimId && /^\d{4}-\d{2}-\d{2}$/.test(p.tanggal) && p.isi)));
}
function lengkapi(d) { for (const c of ['tagihan', 'yatim', 'pantau']) if (!Array.isArray(d[c])) d[c] = []; return d; }
function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
  trackChanges();   // catat record yang berubah/dihapus untuk sinkronisasi
  scheduleSync();
}
// ID unik antar-HP (waktu + acak) agar transaksi dari HP berbeda tidak bentrok
const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);

async function init() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (valid(d)) db = d;
  } catch (e) { /* data rusak: mulai dari default */ }
  if (!db) {
    let kategori = FALLBACK_KATEGORI;
    try {
      const res = await fetch('data/kategori.json');
      if (res.ok) kategori = (await res.json()).kategori;
    } catch (e) { /* dibuka via file:// - pakai fallback */ }
    db = { versi: 1, kategori, transaksi: [] };
  }
  lengkapi(db);
  migrasiPos(db);
  save();
  bulan = localDate().slice(0, 7);
  $('emojiPick').innerHTML = EMOJI.map((e) => `<button type="button" data-e="${e}">${e}</button>`).join('');
  render();
  // Saat app dibuka lagi dari latar belakang (HP), ambil data terbaru dari pengurus lain
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sinkron();
  });
  initSync();
}

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg, label, fn) {
  const el = $('toast');
  el.innerHTML = `<span>${esc(msg)}</span>` + (label ? `<button type="button">${esc(label)}</button>` : '');
  if (label) el.querySelector('button').onclick = () => { fn(); hide(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, label ? 5000 : 2200);
  function hide() { el.classList.remove('show'); }
}

/* ---------- Navigasi ---------- */
function go(tab) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + tab));
  document.querySelectorAll('.bottom [data-go], .side [data-go]').forEach((b) => b.classList.toggle('active', b.dataset.go === tab));
  $('pageTitle').textContent = TITLES[tab];
  window.scrollTo({ top: 0 });
}
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) {
    go(g.dataset.go);
    if (g.dataset.scroll) setTimeout(() => $(g.dataset.scroll).scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    return;
  }
  if (e.target.closest('[data-add]')) return openSheet();
  const it = e.target.closest('.item[data-id]');
  if (it) {
    const t = db.transaksi.find((x) => String(x.id) === it.dataset.id);
    if (t) openSheet(t);
  }
});
$('prevM').onclick = () => { bulan = shiftMonth(bulan, -1); render(); };
$('nextM').onclick = () => { bulan = shiftMonth(bulan, 1); render(); };

/* ---------- Render ---------- */
function itemHTML(t) {
  const k = kat(t.kategori);
  const r = rinc(t.kategori, t.rincian);
  return `<div class="item" data-id="${t.id}" role="button" tabindex="0">
    <span class="ic" style="background:${warna(t.kategori)}22">${esc(r ? r.ikon : k.ikon || '•')}</span>
    <div class="mid"><div class="t">${esc(r ? `${r.nama} · ${k.nama}` : k.nama)}</div><small>${esc(t.catatan || (t.jenis === 'in' ? 'Pemasukan' : 'Pengeluaran'))}</small></div>
    <span class="amt ${t.jenis}">${t.jenis === 'in' ? '+' : '−'}${rp(t.jumlah)}</span></div>`;
}
const emptyHTML = (msg) => `<div class="empty"><div class="e">🧾</div><p>${msg}</p><button class="btn p sm" data-add>＋ Tambah transaksi</button></div>`;

function render() {
  $('monthLbl').textContent = mLabel(bulan);
  renderBeranda();
  renderTransaksi();
  renderLaporan();
  renderAtur();
  if (typeof renderYatim === 'function') renderYatim();
  // Jangan bangun ulang form anggaran saat sedang diketik (fokus akan hilang)
  if (!$('budgetForm').contains(document.activeElement)) renderBudgetForm();
  renderBudgetTotal();
}

/* ---------- Anggaran ---------- */
const spentOf = (id, m, exceptId) =>
  sum(ofMonth(m).filter((t) => t.jenis === 'out' && t.kategori === id && t.id !== exceptId));
const status = (p) => (p > 100 ? 'over' : p >= 80 ? 'warn' : 'ok');

function budgetRows(m) {
  return db.kategori.filter((k) => k.jenis === 'out' && Number(k.anggaran) > 0).map((k) => {
    const spent = spentOf(k.id, m);
    return { k, spent, b: Number(k.anggaran), p: (spent / Number(k.anggaran)) * 100 };
  }).sort((a, b) => b.p - a.p);
}

// Pos tanpa batas anggaran: cukup tampilkan total terpakai
const posTanpaBatas = (m) => db.kategori.filter((k) => k.jenis === 'out' && !(Number(k.anggaran) > 0))
  .map((k) => ({ k, spent: spentOf(k.id, m) })).filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent)
  .map((r) => `<div class="b-item"><div class="b-top">
    <span class="ic" style="background:${warna(r.k.id)}22">${esc(r.k.ikon || '•')}</span>
    <div class="mid"><div class="t">${esc(r.k.nama)}</div><small>Tanpa batas anggaran</small></div>
    <span class="amt">${rp(r.spent)}</span></div></div>`).join('');

function renderBudget() {
  const rows = budgetRows(bulan);
  if (!rows.length) {
    $('budget').innerHTML = `<div class="b-list">${posTanpaBatas(bulan)}</div>
      <div class="empty"><div class="e">🎯</div><p>Tentukan batas tiap pos, misalnya Belanja Dapur dan Rumah Tangga, agar pengeluaran terkendali.</p>
      <button class="btn p sm" data-go="atur" data-scroll="cardAnggaran">Atur anggaran</button></div>`;
    return;
  }
  const tb = rows.reduce((a, r) => a + r.b, 0);
  const ts = rows.reduce((a, r) => a + r.spent, 0);
  const tp = (ts / tb) * 100;
  const over = rows.filter((r) => r.p > 100).length;
  const today = localDate();
  const [y, m] = bulan.split('-').map(Number);
  const sisaHari = bulan === today.slice(0, 7) ? new Date(y, m, 0).getDate() - Number(today.slice(8)) + 1 : 0;
  const sisa = tb - ts;
  const perHari = sisaHari && sisa > 0 ? ` · ±${rp(sisa / sisaHari)}/hari untuk ${sisaHari} hari lagi` : '';
  $('budget').innerHTML = `<div class="b-total">
      <div class="row"><span>Terpakai <b class="st ${status(tp)}">${rp(ts)}</b> dari ${rp(tb)}</span><span class="b-pct ${status(tp)}">${Math.round(tp)}%</span></div>
      <div class="bar"><i class="${status(tp)}" style="width:${Math.min(tp, 100)}%"></i></div>
      <div class="sum-line" style="margin-top:8px">${sisa >= 0 ? `Sisa ${rp(sisa)}${perHari}` : `<span class="out">Melebihi ${rp(-sisa)}</span>`}${over ? ` · <span class="out">${over} kategori lewat batas</span>` : ''}</div>
    </div>
    <div class="b-list">${rows.map((r) => {
      const st = status(r.p);
      const ket = r.spent > r.b ? `<span class="out">Lewat ${rp(r.spent - r.b)}</span>` : `Sisa <b>${rp(r.b - r.spent)}</b>`;
      return `<div class="b-item"><div class="b-top">
        <span class="ic" style="background:${warna(r.k.id)}22">${esc(r.k.ikon || '•')}</span>
        <div class="mid"><div class="t">${esc(r.k.nama)}</div><small>${rp(r.spent)} / ${rp(r.b)} · ${ket}</small></div>
        <span class="b-pct ${st}">${Math.round(r.p)}%</span></div>
        <div class="bar"><i class="${st}" style="width:${Math.min(r.p, 100)}%"></i></div></div>`;
    }).join('')}${posTanpaBatas(bulan)}</div>`;
}

function renderBudgetForm() {
  $('budgetForm').innerHTML = db.kategori.filter((k) => k.jenis === 'out').map((k) => `<div class="bf-row">
    <span class="ic" style="background:${warna(k.id)}22">${esc(k.ikon || '•')}</span>
    <div class="mid"><div class="t">${esc(k.nama)}</div><small>Bulan ini: ${rp(spentOf(k.id, bulan))}</small></div>
    <label class="bf-in"><span>Rp</span><input inputmode="numeric" autocomplete="off" placeholder="—" data-bid="${esc(k.id)}"
      value="${fmtNum(k.anggaran || '')}" aria-label="Anggaran ${esc(k.nama)}"></label></div>`).join('');
}
function renderBudgetTotal() {
  const tb = db.kategori.filter((k) => k.jenis === 'out').reduce((a, k) => a + (Number(k.anggaran) || 0), 0);
  const inc = sum(ofMonth(bulan).filter((t) => t.jenis === 'in'));
  $('budgetTotal').innerHTML = tb
    ? `Total anggaran: <b>${rp(tb)}</b>/bulan${inc ? ` · ${Math.round((tb / inc) * 100)}% dari pemasukan ${mLabel(bulan, { month: 'long' })}` : ''}`
    : '';
}
$('budgetForm').addEventListener('input', (e) => {
  const inp = e.target.closest('[data-bid]');
  if (inp) inp.value = fmtNum(digits(inp.value));
});
// Simpan semua isian anggaran sekaligus. Dipanggil oleh tombol Simpan dan otomatis saat kolom ditinggalkan.
function simpanAnggaran(pesan) {
  if (!bisaUbah()) { if (pesan) guardUbah(); return; }
  let n = 0;
  $('budgetForm').querySelectorAll('[data-bid]').forEach((inp) => {
    const k = db.kategori.find((x) => x.id === inp.dataset.bid);
    if (!k) return;
    const v = Number(digits(inp.value));
    if ((Number(k.anggaran) || 0) === v) return;
    if (v > 0) k.anggaran = v; else delete k.anggaran;
    n++;
  });
  if (n) save();
  if (pesan) {
    if (document.activeElement && $('budgetForm').contains(document.activeElement)) document.activeElement.blur();
    render();   // Beranda, laporan & total ikut diperbarui
  } else { renderBeranda(); renderLaporan(); renderBudgetTotal(); }   // jangan bangun ulang form yang sedang diisi
  const tb = db.kategori.filter((k) => k.jenis === 'out').reduce((a, k) => a + (Number(k.anggaran) || 0), 0);
  if (pesan) toast(n ? `Anggaran tersimpan ✓ · total ${rp(tb)}/bulan${sync.id ? ' · disinkronkan ke pengurus' : ''}` : 'Anggaran sudah tersimpan ✓');
  else if (n) toast('Anggaran tersimpan otomatis ✓');
}
$('budgetForm').addEventListener('change', () => simpanAnggaran(false));
$('btnSimpanAnggaran').addEventListener('click', () => simpanAnggaran(true));

function renderBudgetHint() {
  const sel = document.querySelector('input[name="kat"]:checked');
  const k = sel && db.kategori.find((x) => x.id === sel.value);
  const m = ($('tgl').value || '').slice(0, 7);
  if (!k || jenisForm() !== 'out' || !(Number(k.anggaran) > 0) || !m) { $('budgetHint').innerHTML = ''; return; }
  const b = Number(k.anggaran);
  const before = spentOf(k.id, m, editId);
  const after = before + Number(digits($('jml').value) || 0);
  const p = (after / b) * 100;
  const st = status(p);
  $('budgetHint').innerHTML = `🎯 Anggaran ${esc(k.nama)} ${esc(mLabel(m, { month: 'long' }))}: <b class="st ${st}">${rp(after)}</b> / ${rp(b)} ·
    ${after > b ? `<span class="out">lewat ${rp(after - b)}</span>` : `sisa ${rp(b - after)}`}
    <div class="bar"><i class="${st}" style="width:${Math.min(p, 100)}%"></i></div>`;
}
$('katGrid').addEventListener('change', renderBudgetHint);
$('tgl').addEventListener('change', renderBudgetHint);

function renderBeranda() {
  const list = ofMonth(bulan);
  const masuk = sum(list.filter((t) => t.jenis === 'in'));
  const keluar = sum(list.filter((t) => t.jenis === 'out'));
  const saldo = masuk - keluar;
  $('sSaldo').textContent = (saldo < 0 ? '−' : '') + rp(Math.abs(saldo));
  $('hero').classList.toggle('neg', saldo < 0);
  $('sIn').textContent = rp(masuk);
  $('sOut').textContent = rp(keluar);

  const prev = shiftMonth(bulan, -1);
  const prevOut = sum(ofMonth(prev).filter((t) => t.jenis === 'out'));
  if (prevOut > 0 && keluar > 0) {
    const pct = Math.round(((keluar - prevOut) / prevOut) * 100);
    $('sCompare').textContent = pct === 0
      ? `Pengeluaran sama dengan ${mLabel(prev, { month: 'long' })}`
      : `${pct < 0 ? '▼' : '▲'} Pengeluaran ${Math.abs(pct)}% ${pct < 0 ? 'lebih hemat' : 'lebih tinggi'} dari ${mLabel(prev, { month: 'long' })}`;
  } else $('sCompare').textContent = '';

  renderBudget();

  const recent = [...list].sort(byNewest).slice(0, 5);
  $('recent').innerHTML = recent.length ? recent.map(itemHTML).join('') : emptyHTML('Belum ada transaksi bulan ini');
}

function renderTransaksi() {
  const fk = $('filterKat').value;
  $('filterKat').innerHTML = '<option value="">Semua pos</option>' +
    db.kategori.map((k) => `<option value="${esc(k.id)}">${esc(k.ikon || '')} ${esc(k.nama)}</option>`).join('');
  $('filterKat').value = db.kategori.some((k) => k.id === fk) ? fk : '';

  const q = $('q').value.trim().toLowerCase();
  const list = ofMonth(bulan)
    .filter((t) => fJenis === 'all' || t.jenis === fJenis)
    .filter((t) => !$('filterKat').value || t.kategori === $('filterKat').value)
    .filter((t) => !q || kat(t.kategori).nama.toLowerCase().includes(q) || (t.catatan || '').toLowerCase().includes(q) ||
      ((rinc(t.kategori, t.rincian) || {}).nama || '').toLowerCase().includes(q))
    .sort(byNewest);

  const masuk = sum(list.filter((t) => t.jenis === 'in'));
  const keluar = sum(list.filter((t) => t.jenis === 'out'));
  $('sumLine').innerHTML = list.length
    ? `${list.length} transaksi · <span class="in">+${rp(masuk)}</span> · <span class="out">−${rp(keluar)}</span>` : '';

  if (!list.length) {
    $('listTrx').innerHTML = `<div class="card">${emptyHTML(q || fJenis !== 'all' || $('filterKat').value ? 'Tidak ada transaksi yang cocok' : 'Belum ada transaksi bulan ini')}</div>`;
    return;
  }
  const groups = new Map();
  list.forEach((t) => { if (!groups.has(t.tanggal)) groups.set(t.tanggal, []); groups.get(t.tanggal).push(t); });
  let html = '';
  for (const [tgl, items] of groups) {
    const d = new Date(tgl + 'T00:00:00');
    const net = items.reduce((a, t) => a + (t.jenis === 'in' ? 1 : -1) * Number(t.jumlah), 0);
    const label = tgl === localDate() ? 'Hari ini' : tgl === localDate(new Date(Date.now() - 864e5)) ? 'Kemarin'
      : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
    html += `<div class="group"><div class="group-h"><span>${label}</span><span class="${net >= 0 ? 'in' : 'out'}">${net >= 0 ? '+' : '−'}${rp(Math.abs(net))}</span></div>
      ${items.map(itemHTML).join('')}</div>`;
  }
  $('listTrx').innerHTML = html;
}

function renderLaporan() {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(bulan, i - 5));
  const data = months.map((m) => {
    const l = ofMonth(m);
    return { m, masuk: sum(l.filter((t) => t.jenis === 'in')), keluar: sum(l.filter((t) => t.jenis === 'out')) };
  });
  const max = Math.max(1, ...data.flatMap((d) => [d.masuk, d.keluar]));
  $('trend').innerHTML = data.map((d) => `<div class="tcol ${d.m === bulan ? 'cur' : ''}">
    <div class="tbars"><i class="bi" style="height:${(d.masuk / max) * 100}%" title="Masuk ${rp(d.masuk)}"></i>
    <i class="bo" style="height:${(d.keluar / max) * 100}%" title="Keluar ${rp(d.keluar)}"></i></div>
    <small>${mLabel(d.m, { month: 'short' })}</small></div>`).join('');

  const list = ofMonth(bulan);
  const detail = (jenis) => {
    const l = list.filter((t) => t.jenis === jenis);
    const total = sum(l);
    const per = {};
    l.forEach((t) => {
      per[t.kategori] = per[t.kategori] || { v: 0, n: 0 };
      per[t.kategori].v += Number(t.jumlah); per[t.kategori].n++;
    });
    const rows = Object.entries(per).sort((a, b) => b[1].v - a[1].v);
    if (!rows.length) return `<p class="mut">Belum ada ${jenis === 'in' ? 'pemasukan' : 'pengeluaran'} bulan ini.</p>`;
    return rows.map(([id, r]) => {
      const p = (r.v / total) * 100;
      const k = kat(id);
      return `<div class="det"><div class="det-top">
        <span class="ic" style="background:${warna(id)}22">${esc(k.ikon || '•')}</span>
        <div class="mid"><div class="t">${esc(k.nama)}</div><small>${r.n} transaksi · ${p.toFixed(0)}%</small></div>
        <span class="amt">${rp(r.v)}</span></div>
        <div class="bar"><i style="width:${p}%;background:${warna(id)}"></i></div>
        ${rincianPos(l, id).map((x) => `<div class="det-sub"><span>${esc(x.ikon)} ${esc(x.nama)}</span><b>${rp(x.v)}</b></div>`).join('')}</div>`;
    }).join('');
  };
  $('detOut').innerHTML = detail('out');
  $('detIn').innerHTML = detail('in');

  // Anggaran vs realisasi per pos
  const ar = anggaranRealisasi(bulan);
  $('detAnggaran').innerHTML = ar.rows.some((r) => r.b) ? ar.rows.map((r) => {
    const p = r.b ? (r.spent / r.b) * 100 : 0, st = r.b ? status(p) : '';
    return `<div class="det"><div class="det-top">
      <span class="ic" style="background:${warna(r.k.id)}22">${esc(r.k.ikon || '•')}</span>
      <div class="mid"><div class="t">${esc(r.k.nama)}</div><small>${r.b ? `Anggaran ${rp(r.b)} · ${r.spent > r.b ? `<span class="out">lewat ${rp(r.spent - r.b)}</span>` : `sisa ${rp(r.b - r.spent)}`}` : 'Tanpa batas'}</small></div>
      <span class="amt">${rp(r.spent)}${r.b ? `<small class="st ${st}">${Math.round(p)}%</small>` : ''}</span></div>
      ${r.b ? `<div class="bar"><i class="${st}" style="width:${Math.min(p, 100)}%"></i></div>` : ''}</div>`;
  }).join('') + `<div class="sum-line">Total: ${rp(ar.spent)} dari anggaran ${rp(ar.b)}</div>`
    : `<div class="empty"><div class="e">🎯</div><p>Belum ada anggaran.</p><button class="btn p sm" data-go="atur" data-scroll="cardAnggaran">Atur anggaran</button></div>`;
}

// Total per rincian dalam satu pos (yang tanpa rincian digabung "Lain-lain")
function rincianPos(list, pos) {
  const per = {};
  list.filter((t) => t.kategori === pos).forEach((t) => {
    const r = rinc(pos, t.rincian) || { id: '', ikon: '•', nama: 'Tanpa rincian' };
    per[r.id] = per[r.id] || { ...r, v: 0, n: 0 };
    per[r.id].v += Number(t.jumlah); per[r.id].n++;
  });
  const rows = Object.values(per).sort((a, b) => b.v - a.v);
  return rows.length === 1 && !rows[0].id ? [] : rows;
}
function anggaranRealisasi(m) {
  const rows = db.kategori.filter((k) => k.jenis === 'out')
    .map((k) => ({ k, b: Number(k.anggaran) || 0, spent: spentOf(k.id, m) }))
    .filter((r) => r.b || r.spent);
  return { rows, b: rows.reduce((a, r) => a + r.b, 0), spent: rows.reduce((a, r) => a + (r.b ? r.spent : 0), 0) };   // total hanya pos yang punya anggaran
}

/* ---------- Laporan bulanan PDF ---------- */
function laporanPDF(m) {
  const list = ofMonth(m).sort((x, y) => x.tanggal.localeCompare(y.tanggal) || x.id - y.id);
  const masuk = sum(list.filter((t) => t.jenis === 'in'));
  const keluar = sum(list.filter((t) => t.jenis === 'out'));
  const prev = shiftMonth(m, -1), pl = ofMonth(prev);
  const pIn = sum(pl.filter((t) => t.jenis === 'in')), pOut = sum(pl.filter((t) => t.jenis === 'out'));
  const sgn = (n) => (n < 0 ? '-' : '') + rp(Math.abs(n));
  const d = new LK.PDF({ judul: 'Laporan Keuangan Bulanan', sub: mLabel(m), usaha: 'Yayasan Attaawun' });

  d.judulBagian('Ringkasan');
  d.kv('Pemasukan', rp(masuk));
  d.kv('Pengeluaran', rp(keluar));
  d.kv('Saldo bulan ini', sgn(masuk - keluar), { bold: true, latar: true });
  if (masuk) d.kv('Bagian pemasukan yang terpakai', Math.round((keluar / masuk) * 100) + '%');
  if (pIn || pOut) d.kv(`Bulan lalu (${mLabel(prev)})`, `masuk ${rp(pIn)} / keluar ${rp(pOut)}`, { size: 9 });

  const perPos = (jenis) => {
    const l = list.filter((t) => t.jenis === jenis), tot = sum(l), rows = [];
    db.kategori.filter((k) => k.jenis === jenis).map((k) => ({ k, v: sum(l.filter((t) => t.kategori === k.id)) }))
      .filter((r) => r.v).sort((a, b) => b.v - a.v).forEach((r) => {
        rows.push([r.k.nama, '', rp(r.v), Math.round((r.v / tot) * 100) + '%']);
        rincianPos(l, r.k.id).forEach((x) => rows.push(['', x.nama + ` (${x.n}x)`, rp(x.v), '']));
      });
    return { rows, tot };
  };
  const kol = [{ h: 'Pos', w: 0.32 }, { h: 'Rincian', w: 0.34 }, { h: 'Jumlah', w: 0.22, a: 'r' }, { h: '%', w: 0.12, a: 'r' }];
  const pi = perPos('in');
  d.judulBagian('Pemasukan per Pos');
  if (pi.rows.length) d.tabel(kol, pi.rows, { total: ['Total pemasukan', '', rp(pi.tot), '100%'] }); else d.teks('Belum ada pemasukan.', { size: 9 });
  const po = perPos('out');
  d.judulBagian('Pengeluaran per Pos');
  if (po.rows.length) d.tabel(kol, po.rows, { total: ['Total pengeluaran', '', rp(po.tot), '100%'] }); else d.teks('Belum ada pengeluaran.', { size: 9 });

  const ar = anggaranRealisasi(m);
  if (ar.b) {
    d.judulBagian('Anggaran vs Realisasi');
    d.tabel([{ h: 'Pos', w: 0.3 }, { h: 'Anggaran', w: 0.18, a: 'r' }, { h: 'Terpakai', w: 0.18, a: 'r' }, { h: 'Sisa', w: 0.2, a: 'r' }, { h: 'Pakai', w: 0.14, a: 'r' }],
      ar.rows.map((r) => [r.k.nama, r.b ? rp(r.b) : '-', rp(r.spent), r.b ? sgn(r.b - r.spent) : '-', r.b ? Math.round((r.spent / r.b) * 100) + '%' + (r.spent > r.b ? ' (!)' : '') : '-']),
      { total: ['Total', rp(ar.b), rp(ar.spent), sgn(ar.b - ar.spent), ar.b ? Math.round((ar.spent / ar.b) * 100) + '%' : ''] });
  }

  d.judulBagian(`Daftar Transaksi (${list.length})`);
  if (list.length) d.tabel([{ h: 'Tanggal', w: 0.12 }, { h: 'Pos', w: 0.22 }, { h: 'Rincian / catatan', w: 0.36 }, { h: 'Masuk', w: 0.15, a: 'r' }, { h: 'Keluar', w: 0.15, a: 'r' }],
    list.map((t) => {
      const r = rinc(t.kategori, t.rincian);
      return [fmtTanggal(t.tanggal), kat(t.kategori).nama, [r && r.nama, t.catatan].filter(Boolean).join(' - '),
        t.jenis === 'in' ? rp(t.jumlah) : '', t.jenis === 'out' ? rp(t.jumlah) : ''];
    }), { total: ['', '', 'Total', rp(masuk), rp(keluar)] });
  else d.teks('Belum ada transaksi bulan ini.', { size: 9 });
  return d.blob();
}
const fmtTanggal = (s) => new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
$('btnPDF').addEventListener('click', () => {
  if (!window.LK || !LK.PDF) return toast('Pembuat PDF belum termuat, muat ulang aplikasi');
  unduh(`laporan-attaawun-${bulan}.pdf`, laporanPDF(bulan), 'application/pdf');
});

function renderAtur() {
  const row = (k) => `<div class="kat-row">
    <span class="ic" style="background:${warna(k.id)}22">${esc(k.ikon || '•')}</span>
    <div class="mid"><div class="t">${esc(k.nama)}</div><small>${db.transaksi.filter((t) => t.kategori === k.id).length} transaksi</small></div>
    <button class="del" data-delkat="${esc(k.id)}" aria-label="Hapus kategori ${esc(k.nama)}">🗑</button></div>`;
  $('kList').innerHTML =
    '<div class="kat-sub in">Pemasukan</div>' + db.kategori.filter((k) => k.jenis === 'in').map(row).join('') +
    '<div class="kat-sub out">Pengeluaran</div>' + db.kategori.filter((k) => k.jenis === 'out').map(row).join('');
  $('dataInfo').textContent = `${db.transaksi.length} transaksi · ${(db.yatim || []).length} data anak · ${db.kategori.length} pos · ±${(JSON.stringify(db).length / 1024).toFixed(1)} KB`;
}

/* ---------- Filter transaksi ---------- */
$('q').addEventListener('input', renderTransaksi);
$('filterKat').addEventListener('change', renderTransaksi);
$('fJenis').addEventListener('click', (e) => {
  const b = e.target.closest('[data-j]');
  if (!b) return;
  fJenis = b.dataset.j;
  $('fJenis').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  renderTransaksi();
});

/* ---------- Bottom sheet tambah / ubah ---------- */
const jenisForm = () => document.querySelector('input[name="jenis"]:checked').value;

function renderKatGrid(selected) {
  const ks = db.kategori.filter((k) => k.jenis === jenisForm());
  $('katGrid').innerHTML = ks.map((k) => `<label><input type="radio" name="kat" value="${esc(k.id)}" ${k.id === selected ? 'checked' : ''}>
    <span class="kt"><b>${esc(k.ikon || '•')}</b><small>${esc(k.nama)}</small></span></label>`).join('') ||
    '<p class="mut">Belum ada pos. Tambahkan di Pengaturan.</p>';
}
// Pilihan rincian ber-ikon untuk pos terpilih (opsional, ketuk lagi untuk batal)
function renderRincian(selected) {
  const sel = document.querySelector('input[name="kat"]:checked');
  const list = sel ? RINCIAN[sel.value] || [] : [];
  $('rinWrap').hidden = !list.length;
  $('rinGrid').innerHTML = list.map(([id, ikon, nama]) =>
    `<button type="button" class="rin ${id === selected ? 'on' : ''}" data-rin="${id}"><span>${ikon}</span>${esc(nama)}</button>`).join('');
}
const rincianForm = () => { const b = $('rinGrid').querySelector('.rin.on'); return b ? b.dataset.rin : ''; };
$('rinGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rin]');
  if (!b) return;
  const on = !b.classList.contains('on');
  $('rinGrid').querySelectorAll('.rin').forEach((x) => x.classList.remove('on'));
  b.classList.toggle('on', on);
});
$('katGrid').addEventListener('change', () => renderRincian(''));

function openSheet(t, pre) {
  // t = transaksi yang diubah; pre = isian awal (mis. dari tombol "Bayar" tagihan)
  editId = t ? t.id : null;
  const src = t || pre || {};
  document.querySelector(`input[name="jenis"][value="${src.jenis || 'out'}"]`).checked = true;
  renderKatGrid(src.kategori || null);
  renderRincian(src.rincian || '');
  if (typeof yatimFormSync === 'function') yatimFormSync(src.yatimId || '');
  $('jml').value = src.jumlah ? fmtNum(src.jumlah) : '';
  $('tgl').value = src.tanggal || (bulan === localDate().slice(0, 7) ? localDate() : bulan + '-01');
  $('cat').value = src.catatan || '';
  $('formTitle').textContent = t ? 'Ubah Transaksi' : 'Tambah Transaksi';
  $('btnHapus').hidden = !t;
  $('amountBox').classList.remove('err');
  renderBudgetHint();
  $('overlay').classList.add('show');
  document.body.classList.add('lock');
  $('f').scrollTop = 0;
  // Fokus otomatis hanya di perangkat ber-mouse, agar keyboard HP tidak menutupi pilihan kategori
  if (!t && !src.jumlah && matchMedia('(pointer:fine)').matches) setTimeout(() => $('jml').focus(), 250);
}
function closeSheet() {
  $('overlay').classList.remove('show');
  document.body.classList.remove('lock');
  document.activeElement && document.activeElement.blur();
}
$('closeSheet').onclick = closeSheet;
$('overlay').addEventListener('click', (e) => { if (e.target === $('overlay')) closeSheet(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('overlay').classList.contains('show')) closeSheet();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.item[data-id]')) { e.preventDefault(); e.target.click(); }
});
document.querySelectorAll('input[name="jenis"]').forEach((r) => r.addEventListener('change', () => { renderKatGrid(null); renderRincian(''); renderBudgetHint(); }));

$('jml').addEventListener('input', () => {
  $('jml').value = fmtNum(digits($('jml').value));
  $('amountBox').classList.remove('err');
  renderBudgetHint();
});
$('quick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-q]');
  if (!b) return;
  const add = Number(b.dataset.q);
  $('jml').value = add ? fmtNum(Number(digits($('jml').value) || 0) + add) : '';
  $('amountBox').classList.remove('err');
  renderBudgetHint();
});
document.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
  $('tgl').value = localDate(new Date(Date.now() + Number(b.dataset.d) * 864e5));
  renderBudgetHint();
}));

function shake(id) {
  const el = $(id);
  el.classList.remove('err'); void el.offsetWidth; el.classList.add('err');
}

$('f').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!guardUbah()) return;
  const sel = document.querySelector('input[name="kat"]:checked');
  const o = {
    tanggal: $('tgl').value,
    jenis: jenisForm(),
    kategori: sel ? sel.value : '',
    jumlah: Number(digits($('jml').value)),
    catatan: $('cat').value.trim()
  };
  if (!(o.jumlah > 0)) { shake('amountBox'); return toast('Isi jumlah terlebih dahulu'); }
  if (!o.kategori) { shake('katGrid'); return toast('Pilih pos'); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.tanggal)) return toast('Tanggal belum diisi');
  const rin = rincianForm();
  if (rin && rinc(o.kategori, rin)) o.rincian = rin;
  const yid = typeof yatimFormValue === 'function' ? yatimFormValue() : '';
  if (yid) o.yatimId = yid;

  const existing = editId && db.transaksi.find((t) => t.id === editId);
  if (existing) { Object.assign(existing, o); if (!o.rincian) delete existing.rincian; if (!o.yatimId) delete existing.yatimId; }
  else db.transaksi.push({ id: newId(), ...o });
  save();
  bulan = o.tanggal.slice(0, 7);
  closeSheet();
  render();
  const k = kat(o.kategori);
  const b = Number(k.anggaran) || 0;
  const spent = o.jenis === 'out' && b ? spentOf(k.id, bulan) : 0;
  if (spent > b && b) toast(`⚠️ Tersimpan, tapi anggaran ${k.nama} lewat ${rp(spent - b)}`);
  else if (b && spent >= b * 0.8) toast(`Tersimpan ✓ · Anggaran ${k.nama} tinggal ${rp(b - spent)}`);
  else toast(existing ? 'Perubahan disimpan ✓' : 'Transaksi tersimpan ✓');
});

$('btnHapus').addEventListener('click', () => {
  if (!guardUbah()) return;
  const t = db.transaksi.find((x) => x.id === editId);
  if (!t) return;
  db.transaksi = db.transaksi.filter((x) => x.id !== editId);
  save();
  closeSheet();
  render();
  toast('Transaksi dihapus', 'Batalkan', () => { db.transaksi.push(t); save(); render(); });
});

/* ---------- Kategori ---------- */
$('emojiPick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-e]');
  if (!b) return;
  $('kIkon').value = b.dataset.e;
  $('emojiPick').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
});
$('fk').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!guardUbah()) return;
  const nama = $('kNama').value.trim();
  if (!nama) return;
  if (db.kategori.some((k) => k.nama.toLowerCase() === nama.toLowerCase())) return toast('Pos sudah ada');
  let id = slug(nama), n = 2;
  while (db.kategori.some((k) => k.id === id) || GABUNG[id]) id = slug(nama) + '-' + n++;
  const jenis = document.querySelector('input[name="kJenis"]:checked').value;
  db.kategori.push({ id, nama, jenis, ikon: $('kIkon').value.trim() || '🏷️' });
  save();
  $('kNama').value = '';
  $('kIkon').value = '🏷️';
  $('emojiPick').querySelectorAll('button').forEach((x) => x.classList.remove('on'));
  render();
  toast(`Kategori "${nama}" ditambahkan ✓`);
});
$('kList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-delkat]');
  if (!b) return;
  if (!guardUbah()) return;
  const id = b.dataset.delkat;
  const n = db.transaksi.filter((t) => t.kategori === id).length;
  if (n) return toast(`Tidak bisa dihapus: dipakai ${n} transaksi`);
  if (db.tagihan.some((b) => b.kategori === id)) return toast('Tidak bisa dihapus: dipakai tagihan rutin');
  const k = kat(id);
  const idx = db.kategori.findIndex((x) => x.id === id);
  db.kategori.splice(idx, 1);
  save();
  render();
  toast(`Kategori "${k.nama}" dihapus`, 'Batalkan', () => { db.kategori.splice(idx, 0, k); save(); render(); });
});

/* ---------- Backup / Restore JSON & CSV ---------- */
async function unduh(nama, isi, type, tanpaShare = false) {
  const file = new File([isi], nama, { type });
  // Di HP, buka menu share (simpan ke Drive / WhatsApp / Files) bila didukung
  if (!tanpaShare && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nama }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = nama;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('btnBackup').addEventListener('click', () =>
  unduh(`backup-attaawun-${localDate()}.json`, JSON.stringify(db, null, 2), 'application/json'));
$('btnRestore').addEventListener('click', () => guardUbah() && $('restore').click());
$('restore').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!valid(d)) throw new Error('format');
    lengkapi(d);
    const ikut = sync.id ? '\n\nHP ini terhubung ke grup pengurus, jadi data di HP pengurus lain juga akan ikut berubah.' : '';
    if (confirm(`Timpa semua data di perangkat ini dengan backup (${d.transaksi.length} transaksi, ${d.yatim.length} data anak)?${ikut}`)) {
      migrasiPos(d); db = d; save(); render(); toast('Data berhasil dipulihkan ✓');
    }
  } catch (err) { toast('File backup tidak valid'); }
});
$('btnCSV').addEventListener('click', () => {
  const q = (s) => '"' + String(s).replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
  const rows = ofMonth(bulan).sort((x, y) => x.tanggal.localeCompare(y.tanggal))
    .map((t) => [t.tanggal, t.jenis === 'in' ? 'Pemasukan' : 'Pengeluaran', q(kat(t.kategori).nama), q((rinc(t.kategori, t.rincian) || {}).nama || ''), t.jumlah, q(t.catatan || '')].join(','));
  if (!rows.length) return toast('Tidak ada transaksi di bulan ini');
  unduh(`attaawun-${bulan}.csv`, ['Tanggal,Jenis,Pos,Rincian,Jumlah,Catatan', ...rows].join('\n'), 'text/csv');
});

/* ---------- PWA: bisa di-install & offline ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  // Versi baru aktif (setelah deploy): muat ulang sekali agar menu & fitur baru langsung tampil
  if (navigator.serviceWorker.controller) {
    let sudah = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!sudah) { sudah = true; location.reload(); } });
  }
}

/* =====================================================================
 * Sinkronisasi antar HP pengurus
 * - Semua HP dalam satu grup memegang "kode yayasan" (100 bit acak).
 * - id penyimpanan = SHA-256(kode); kunci enkripsi = PBKDF2(kode) -> AES-GCM 256.
 *   Server (/api/sync: Vercel Function + Vercel Blob) hanya melihat id & teks terenkripsi.
 * - Penggabungan per record (kategori/transaksi/tagihan): perubahan paling baru menang,
 *   penghapusan dicatat sebagai "batu nisan" agar ikut terhapus di HP lain.
 * ===================================================================== */
const SYNC_KEY = 'attaawun-sync';
const COLS = { k: 'kategori', t: 'transaksi', b: 'tagihan', y: 'yatim', p: 'pantau' };
let sync = loadSync();
let snap = null;
let cryptoKey = null;
let syncBusy = false, syncAgain = false, syncTimer = null;
let syncState = { s: 'idle', msg: '' };

function loadSync() {
  try {
    const s = JSON.parse(localStorage.getItem(SYNC_KEY));
    if (s && typeof s === 'object') return { ubah: {}, hapus: {}, ...s };
  } catch (e) { /* abaikan */ }
  return { ubah: {}, hapus: {} };
}
function saveSync() { localStorage.setItem(SYNC_KEY, JSON.stringify(sync)); }

function snapshot(d) {
  const m = new Map();
  for (const [p, c] of Object.entries(COLS)) (d[c] || []).forEach((r) => m.set(p + ':' + r.id, JSON.stringify(r)));
  return m;
}
function trackChanges() {
  const now = Date.now();
  const cur = snapshot(db);
  let changed = false;
  if (snap) {
    for (const [k, v] of cur) if (snap.get(k) !== v) { sync.ubah[k] = now; delete sync.hapus[k]; changed = true; }
    for (const k of snap.keys()) if (!cur.has(k)) { sync.hapus[k] = now; delete sync.ubah[k]; changed = true; }
  }
  if (changed) sync.belumTerkirim = true;
  snap = cur;
  saveSync();
}
function scheduleSync() {
  if (!sync.id && !serverMode()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => sinkron(), serverMode() ? 4000 : 1500);   // server: hemat kuota tulis
}

/* ---- Kriptografi (Web Crypto, bawaan browser) ---- */
const te = new TextEncoder(), td = new TextDecoder();
const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const normKode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const fmtKode = (k) => k.match(/.{1,4}/g).join('-');
const KODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 karakter, tanpa 0/O/1/I
const newKode = () => [...crypto.getRandomValues(new Uint8Array(20))].map((x) => KODE_CHARS[x % 32]).join('');
const deriveId = async (k) => hex(await crypto.subtle.digest('SHA-256', te.encode('attaawun-id:' + k)));
async function getKey() {
  if (cryptoKey) return cryptoKey;
  const base = await crypto.subtle.importKey('raw', te.encode(sync.kode), 'PBKDF2', false, ['deriveKey']);
  cryptoKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: te.encode('attaawun-salt:' + sync.id), iterations: 200000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return cryptoKey;
}
async function encrypt(obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getKey(), te.encode(JSON.stringify(obj)));
  return b64(iv) + '.' + b64(ct);
}
async function decrypt(s) {
  const [iv, ct] = String(s).split('.');
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await getKey(), unb64(ct));
    return JSON.parse(td.decode(pt));
  } catch (e) { throw new Error('kode'); }
}

/* ---- API server ---- */
async function apiGet(id) {
  const r = await fetch(`/api/sync?id=${id}`, { cache: 'no-store' });
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('noserver');
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('http');
  return r.json();
}
async function apiPut(id, data) {
  const r = await fetch(`/api/sync?id=${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data }) });
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('noserver');
  if (!r.ok) throw new Error('http');
}

/* ---- Penggabungan data ---- */
function merge(remote) {
  const out = { versi: 1 };
  const meta = { ubah: {}, hapus: {} };
  const rU = (remote.meta && remote.meta.ubah) || {};
  const rH = (remote.meta && remote.meta.hapus) || {};
  for (const [p, c] of Object.entries(COLS)) {
    const lr = new Map((db[c] || []).map((r) => [String(r.id), r]));
    const rr = new Map(((remote.data && remote.data[c]) || []).map((r) => [String(r.id), r]));
    const tomb = [...Object.keys(sync.hapus), ...Object.keys(rH)].filter((k) => k.startsWith(p + ':')).map((k) => k.slice(p.length + 1));
    const order = [...new Set([...lr.keys(), ...rr.keys(), ...tomb])];
    const res = [];
    for (const id of order) {
      const key = p + ':' + id;
      const lu = lr.has(id) ? sync.ubah[key] || 0 : -1;
      const ru = rr.has(id) ? rU[key] || 0 : -1;
      const del = Math.max(sync.hapus[key] ?? -1, rH[key] ?? -1);
      const best = Math.max(lu, ru);
      if (del >= 0 && del >= best) { meta.hapus[key] = del; continue; }
      if (best < 0) continue;
      res.push(ru > lu ? rr.get(id) : lr.get(id));
      if (best > 0) meta.ubah[key] = best;
    }
    out[c] = res;
  }
  return { data: out, meta };
}
function applyMerged(m) {
  if (!valid(m.data)) throw new Error('data');
  db = m.data;
  sync.ubah = m.meta.ubah;
  sync.hapus = m.meta.hapus;
  localStorage.setItem(KEY, JSON.stringify(db));
  snap = snapshot(db);
  saveSync();
  // Data dari HP yang belum diperbarui bisa masih memakai kategori lama
  lengkapi(db);
  if (migrasiPos(db)) { localStorage.setItem(KEY, JSON.stringify(db)); trackChanges(); }
}
// Bentuk baku (urut per id/kunci) agar perbandingan tidak terpengaruh urutan -> tidak upload jika isi sama
function canon(p) {
  const sortObj = (o) => Object.keys(o || {}).sort().map((k) => [k, o[k]]);
  const d = p.data || {};
  return JSON.stringify([
    ...Object.values(COLS).map((c) => [...(d[c] || [])].map((r) => JSON.stringify(r)).sort()),
    sortObj(p.meta && p.meta.ubah), sortObj(p.meta && p.meta.hapus)
  ]);
}
const payloadOf = () => ({
  data: { versi: 1, kategori: db.kategori, transaksi: db.transaksi, tagihan: db.tagihan, yatim: db.yatim, pantau: db.pantau },
  meta: { ubah: sync.ubah, hapus: sync.hapus }
});

async function sinkron(manual = false) {
  if (serverMode()) return sinkronServer(manual);   // login akun (js/akun.js)
  if (!sync.id) return;
  if (syncBusy) { syncAgain = true; return; }
  if (!navigator.onLine) { setSyncState('offline'); if (manual) toast('Tidak ada koneksi internet'); return; }
  syncBusy = true;
  setSyncState('busy');
  try {
    const rec = await apiGet(sync.id);
    const remote = rec ? await decrypt(rec.data) : null;
    const before = canon(payloadOf());
    if (remote && remote.data) applyMerged(merge(remote));
    const after = payloadOf();
    const afterStr = canon(after);
    const remoteStr = remote ? canon(remote) : '';
    if (afterStr !== remoteStr) {
      await apiPut(sync.id, await encrypt({ ...after, oleh: sync.nama || 'HP', waktu: Date.now() }));
      sync.oleh = sync.nama || 'HP';
      sync.waktuData = Date.now();
    } else if (remote) {
      sync.oleh = remote.oleh; sync.waktuData = remote.waktu;
    }
    sync.terakhir = Date.now();
    sync.belumTerkirim = false;
    saveSync();
    if (afterStr !== before) render();   // ada data baru dari HP lain
    setSyncState('ok');
    if (manual) toast(afterStr !== before ? 'Data pengurus diperbarui ✓' : 'Sudah sinkron ✓');
  } catch (e) {
    const msg = e.message === 'noserver' ? 'Server sinkronisasi belum terpasang di situs ini'
      : e.message === 'kode' ? 'Kode yayasan tidak cocok dengan data di server'
      : 'Gagal sinkron, akan dicoba lagi otomatis';
    setSyncState('err', msg);
    if (manual) toast(msg);
  } finally {
    syncBusy = false;
    if (syncAgain) { syncAgain = false; setTimeout(() => sinkron(), 500); }
  }
}

/* ---- Tampilan status ---- */
const jam = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function setSyncState(s, msg = '') { syncState = { s, msg }; renderSync(); }
function renderSync() {
  if (serverMode()) return renderSyncServer();
  const on = !!sync.id;
  $('syncOff').hidden = on;
  $('syncOn').hidden = !on;
  $('syncDot').hidden = !on;
  if (!on) return;
  const { s, msg } = syncState;
  const icon = s === 'busy' ? '<b>⟳</b>' : s === 'err' ? '⚠️' : s === 'offline' ? '📴' : '☁️';
  $('syncDot').innerHTML = `${icon}<span>${s === 'ok' || s === 'idle' ? '✓' : ''}</span>`;
  $('syncDot').className = 'sync-dot ' + (s === 'err' ? 'err' : s === 'busy' ? 'busy' : '');
  const pending = sync.belumTerkirim ? ' · ada perubahan yang belum terkirim' : '';
  const main = s === 'busy' ? '⟳ Menyinkronkan…'
    : s === 'err' ? '⚠️ ' + esc(msg)
    : s === 'offline' ? '📴 Offline. Perubahan akan dikirim saat online'
    : '☁️ Tersinkron dengan pengurus';
  const detail = [
    `Perangkat ini: <b>${esc(sync.nama || 'HP')}</b>`,
    sync.terakhir ? `cek terakhir ${jam(sync.terakhir)}` : '',
    sync.oleh && sync.waktuData ? `data terakhir diubah oleh ${esc(sync.oleh)} (${jam(sync.waktuData)})` : ''
  ].filter(Boolean).join(' · ');
  $('syncStatus').innerHTML = `${main}<small>${detail}${pending}</small>`;
}

function renderSyncServer() {
  const { s, msg } = syncState;
  const icon = s === 'busy' ? '<b>⟳</b>' : s === 'err' ? '⚠️' : s === 'offline' ? '📴' : '☁️';
  $('syncDot').hidden = false;
  $('syncDot').innerHTML = `${icon}<span>${s === 'ok' || s === 'idle' ? '✓' : ''}</span>`;
  $('syncDot').className = 'sync-dot ' + (s === 'err' ? 'err' : s === 'busy' ? 'busy' : '');
  $('syncDot').dataset.scroll = 'cardAkun';
  const main = s === 'busy' ? '⟳ Menyinkronkan…' : s === 'err' ? '⚠️ ' + esc(msg)
    : s === 'offline' ? '📴 Offline. Perubahan dikirim saat online' : '☁️ Tersimpan di server yayasan';
  const detail = [sync.terakhir ? `cek terakhir ${jam(sync.terakhir)}` : '',
    sync.oleh && sync.waktuData ? `terakhir diubah oleh ${esc(sync.oleh)} (${jam(sync.waktuData)})` : '',
    sync.belumTerkirim && bisaUbah() ? 'ada perubahan yang belum terkirim' : ''].filter(Boolean).join(' · ');
  $('akStatus').innerHTML = `${main}<small>${detail}</small>`;
}

/* ---- Hubungkan / putuskan ---- */
function cryptoOK() {
  if (window.isSecureContext && crypto.subtle) return true;
  toast('Sinkronisasi butuh alamat https (buka dari alamat situs resminya)');
  return false;
}
async function connectNew() {
  if (!cryptoOK()) return;
  const nama = $('syncNama').value.trim() || 'HP';
  const kode = newKode();
  const id = await deriveId(kode);
  try { await apiGet(id); } catch (e) {
    return toast(e.message === 'noserver' ? 'Server sinkronisasi belum aktif. Deploy ke Vercel dan hubungkan Blob store dulu.' : 'Tidak bisa menghubungi server');
  }
  Object.assign(sync, { kode, id, nama });
  cryptoKey = null;
  saveSync();
  renderSync();
  await sinkron(true);
  toast('Grup pengurus dibuat ✓ Bagikan kodenya ke pengurus');
}
async function connectJoin() {
  if (!cryptoOK()) return;
  const kode = normKode($('syncKode').value);
  if (kode.length !== 20) return toast('Kode harus 20 karakter (mis. ABCD-EFGH-JKLM-NPQR-STUV)');
  const nama = $('syncNama').value.trim() || 'HP';
  const id = await deriveId(kode);
  let rec;
  try { rec = await apiGet(id); } catch (e) {
    return toast(e.message === 'noserver' ? 'Server sinkronisasi belum terpasang di situs ini' : 'Tidak bisa menghubungi server');
  }
  if (!rec) return toast('Kode tidak ditemukan. Periksa lagi kodenya');
  const prev = { ...sync };
  Object.assign(sync, { kode, id, nama });
  cryptoKey = null;
  try { await decrypt(rec.data); } catch (e) {
    sync = prev; cryptoKey = null;
    return toast('Kode tidak cocok');
  }
  if (db.transaksi.length && !confirm(
    `HP ini sudah punya ${db.transaksi.length} transaksi.\n\nOK = gabungkan dengan data yayasan\nBatal = hapus data HP ini & pakai data yayasan saja`)) {
    db = { versi: 1, kategori: [], transaksi: [], tagihan: [] };
    sync.ubah = {}; sync.hapus = {};
    localStorage.setItem(KEY, JSON.stringify(db));
    snap = snapshot(db);
  }
  saveSync();
  $('syncKode').value = '';
  renderSync();
  await sinkron(true);
}
function shareKode() {
  const link = `${location.origin}${location.pathname}#gabung=${fmtKode(sync.kode)}`;
  const text = `Gabung ke pencatatan keuangan Yayasan Attaawun di Attaawun Apps:
${link}

Atau buka Attaawun Apps → Atur → Sinkronisasi Pengurus, lalu masukkan kode:
${fmtKode(sync.kode)}

(Rahasia, hanya untuk pengurus/bendahara yayasan)`;
  if (navigator.share) navigator.share({ title: 'Kode yayasan Attaawun Apps', text }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Kode & tautan disalin ✓'));
  else prompt('Salin kode ini:', fmtKode(sync.kode));
}

function initSync() {
  $('btnSyncNew').addEventListener('click', connectNew);
  $('btnSyncJoin').addEventListener('click', connectJoin);
  $('btnSyncNow').addEventListener('click', () => sinkron(true));
  $('btnSyncShare').addEventListener('click', shareKode);
  $('btnSyncShow').addEventListener('click', () => {
    const shown = $('btnSyncShow').textContent === 'Sembunyikan';
    $('syncKodeLbl').textContent = shown ? '••••-••••-••••-••••-••••' : fmtKode(sync.kode);
    $('btnSyncShow').textContent = shown ? 'Tampilkan' : 'Sembunyikan';
  });
  $('btnSyncOff').addEventListener('click', () => {
    if (!confirm('Putuskan HP ini dari grup pengurus?\n\nData di HP ini tetap ada, tapi tidak akan sinkron lagi. Untuk bergabung kembali, masukkan kode yayasan.')) return;
    sync = { ubah: sync.ubah, hapus: sync.hapus, nama: sync.nama };
    cryptoKey = null;
    saveSync();
    setSyncState('idle');
    toast('HP ini sudah diputus dari grup');
  });
  $('syncNama').value = sync.nama || '';

  // Tautan undangan: .../#gabung=KODE (bagian # tidak pernah dikirim ke server)
  const m = location.hash.match(/^#gabung=([A-Za-z0-9-]+)$/);
  if (m) {
    history.replaceState(null, '', location.pathname);
    if (!sync.id) {
      $('syncKode').value = m[1];
      go('atur');
      setTimeout(() => $('cardSync').scrollIntoView({ behavior: 'smooth' }), 100);
      toast('Isi nama perangkat, lalu ketuk "Gabung grup"');
    }
  }

  renderSync();
  window.addEventListener('online', () => sinkron());
  window.addEventListener('offline', () => (sync.id || serverMode()) && setSyncState('offline'));
  // cek data baru: tiap 1 menit (kode yayasan) atau 10 menit (akun server, hemat kuota baca)
  setInterval(() => { if (document.visibilityState === 'visible') sinkron(); }, serverMode() ? 600000 : 60000);
  renderAkun();
  sinkron();
}

// Aplikasi dimulai dari js/akun.js (dimuat terakhir): minta login dulu bila dibuka dari situs.
