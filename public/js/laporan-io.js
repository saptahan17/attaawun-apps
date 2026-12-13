'use strict';
// Attaawun Apps - Laporan: ekspor Excel/CSV (bulan, tahun, semua) dan impor transaksi dari CSV/Excel.
// Dimuat setelah app.js dan yatim.js (memakai db, kat, rinc, RINCIAN, unduh, save, render, parseCSVTeks, tglISO).

const LAP_KOL = ['Tanggal', 'Jenis', 'Pos', 'Rincian', 'Jumlah', 'Catatan'];
const lapNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function lapRentang() {
  const v = ($('lapRentang') && $('lapRentang').value) || 'bulan';
  const tahun = bulan.slice(0, 4);
  const list = v === 'semua' ? db.transaksi.slice() : db.transaksi.filter((t) => t.tanggal.startsWith(v === 'tahun' ? tahun : bulan));
  list.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id - b.id);
  return { list, label: v === 'semua' ? 'Semua data' : v === 'tahun' ? 'Tahun ' + tahun : mLabel(bulan), kode: v === 'semua' ? 'semua' : v === 'tahun' ? tahun : bulan };
}
const lapBaris = (list) => list.map((t) => [t.tanggal, t.jenis === 'in' ? 'Pemasukan' : 'Pengeluaran', kat(t.kategori).nama, (rinc(t.kategori, t.rincian) || {}).nama || '', t.jumlah, t.catatan || '']);

function lapCSV() {
  const { list, kode } = lapRentang();
  if (!list.length) return toast('Tidak ada transaksi untuk diekspor');
  // Teks berawalan = + - @ diberi tanda petik agar tidak dijalankan sebagai rumus Excel
  const q = (s) => '"' + String(s).replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
  const rows = lapBaris(list).map((r) => [r[0], r[1], q(r[2]), q(r[3]), r[4], q(r[5])].join(','));
  unduh(`attaawun-${kode}.csv`, '\ufeff' + [LAP_KOL.join(','), ...rows].join('\n'), 'text/csv');
}
function lapExcel() {
  if (!window.LK || !LK.xlsx) return toast('Pembuat Excel belum termuat, muat ulang aplikasi');
  const { list, label, kode } = lapRentang();
  if (!list.length) return toast('Tidak ada transaksi untuk diekspor');
  const masuk = list.filter((t) => t.jenis === 'in').reduce((s, t) => s + t.jumlah, 0), keluar = list.filter((t) => t.jenis === 'out').reduce((s, t) => s + t.jumlah, 0);
  const blob = LK.xlsx({ sheet: 'Transaksi', judul: `Laporan Keuangan Yayasan Attaawun - ${label} (masuk ${rp(masuk)}, keluar ${rp(keluar)}, saldo ${rp(masuk - keluar)})`,
    kolom: [{ h: 'Tanggal', w: 12 }, { h: 'Jenis', w: 12 }, { h: 'Pos', w: 26 }, { h: 'Rincian', w: 20 }, { h: 'Jumlah', w: 15, angka: true }, { h: 'Catatan', w: 40 }],
    baris: lapBaris(list) });
  unduh(`laporan-attaawun-${kode}.xlsx`, blob, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function lapTemplate() {
  const pin = db.kategori.find((k) => k.jenis === 'in'), pout = db.kategori.find((k) => k.jenis === 'out');
  const h = localDate();
  const rows = [LAP_KOL.join(','), `${h},Pemasukan,"${pin ? pin.nama : 'Infaq & Sedekah'}",,500000,"Contoh pemasukan"`, `${h},Pengeluaran,"${pout ? pout.nama : 'Operasional'}",,150000,"Contoh pengeluaran"`];
  unduh('template-transaksi-attaawun.csv', '\ufeff' + rows.join('\n'), 'text/csv');
}

/* ---------- impor ---------- */
const LAP_ALIAS = { tanggal: ['tanggal', 'tgl', 'date'], jenis: ['jenis', 'tipe', 'type'], pos: ['pos', 'kategori'], rincian: ['rincian', 'subpos'],
  jumlah: ['jumlah', 'nominal', 'nilai', 'amount'], catatan: ['catatan', 'keterangan', 'uraian'] };
function lapTanggal(s) {
  const v = String(s || '').trim().replace(/^'/, '');
  let iso = '';
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) iso = v.slice(0, 10);
  else if (/^\d{5}(\.\d+)?$/.test(v)) iso = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 864e5).toISOString().slice(0, 10);
  else iso = tglISO(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const d = new Date(iso + 'T00:00:00Z');
  return d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100 && d.toISOString().slice(0, 10) === iso ? iso : '';
}
function lapJumlah(s) {
  let v = String(s ?? '').replace(/rp\.?/i, '').replace(/\s/g, '');
  if (!v || /^-/.test(v)) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)) v = v.replace(/,/g, '');
  else v = v.replace(',', '.');
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n < 1e12 ? n : 0;
}
const lapJenis = (s) => { const v = lapNorm(s); return /^(masuk|pemasukan|in|income|kredit)/.test(v) ? 'in' : /^(keluar|pengeluaran|out|expense|debit)/.test(v) ? 'out' : ''; };

async function lapImport(file) {
  if (!guardUbah()) return;
  let rows;
  try {
    rows = /\.xlsx$/i.test(file.name || '') ? await LK.bacaXlsx(await file.arrayBuffer()) : parseCSVTeks(await file.text());
  } catch (e) { return toast(e && e.message ? e.message : 'File tidak bisa dibaca'); }
  let hi = -1, ix = {};
  for (let i = 0; i < Math.min(10, rows.length) && hi < 0; i++) {
    const hd = rows[i].map(lapNorm);
    const m = Object.fromEntries(Object.entries(LAP_ALIAS).map(([k, al]) => [k, hd.findIndex((h) => al.includes(h))]).filter(([, j]) => j >= 0));
    if (m.tanggal !== undefined && m.jumlah !== undefined && m.pos !== undefined) { hi = i; ix = m; }
  }
  if (hi < 0) return toast('Kolom Tanggal, Pos, dan Jumlah tidak ditemukan. Unduh template untuk contoh formatnya.');
  const data = rows.slice(hi + 1);
  if (data.length > 5000) return toast('Maksimal 5.000 baris per impor');

  const sel = (r, k) => (ix[k] === undefined ? '' : String(r[ix[k]] ?? '').trim());
  const kunci = (t) => [t.tanggal, t.jenis, t.kategori, t.jumlah, String(t.catatan || '').toLowerCase()].join('|');
  const ada = new Set(db.transaksi.map(kunci));
  const baru = [], lewat = [], pakai = new Set(db.transaksi.map((t) => t.id)); let dup = 0; const posTak = new Set();
  data.forEach((r, i) => {
    const no = hi + i + 2;
    const tanggal = lapTanggal(sel(r, 'tanggal')); if (!tanggal) return lewat.push(`baris ${no}: tanggal tidak dikenal`);
    const jumlah = lapJumlah(sel(r, 'jumlah')); if (!jumlah) return lewat.push(`baris ${no}: jumlah kosong atau tidak valid`);
    const jenis = lapJenis(sel(r, 'jenis'));
    const nmPos = lapNorm(sel(r, 'pos').replace(/^'/, ''));
    const cocok = db.kategori.filter((k) => lapNorm(k.nama) === nmPos);
    const k = cocok.find((x) => !jenis || x.jenis === jenis) || null;
    if (!k) { if (cocok.length) return lewat.push(`baris ${no}: jenis tidak cocok dengan pos`); posTak.add(sel(r, 'pos') || '(kosong)'); return lewat.push(`baris ${no}: pos "${sel(r, 'pos') || '-'}" belum ada`); }
    let catatan = sel(r, 'catatan').replace(/^'(?=[=+\-@])/, '').slice(0, 200);
    const nmR = lapNorm(sel(r, 'rincian').replace(/^'/, ''));
    const rin = nmR ? (RINCIAN[k.id] || []).find((x) => lapNorm(x[2]) === nmR) : null;
    if (nmR && !rin) catatan = [sel(r, 'rincian'), catatan].filter(Boolean).join(' - ').slice(0, 200);
    const t = { tanggal, jenis: k.jenis, kategori: k.id, jumlah, catatan };
    if (ada.has(kunci(t))) { dup++; return; }
    if (rin) t.rincian = rin[0];
    baru.push(t);
  });
  if (!baru.length) return toast(dup ? `Semua ${dup} transaksi sudah ada, tidak ada yang ditambahkan` : `Tidak ada transaksi yang bisa diimpor. ${lewat[0] || ''}`);
  const masuk = baru.filter((t) => t.jenis === 'in'), keluar = baru.filter((t) => t.jenis === 'out');
  const tot = (l) => l.reduce((s, t) => s + t.jumlah, 0);
  const ket = [`Impor ${baru.length} transaksi baru?`, `Pemasukan: ${masuk.length} (${rp(tot(masuk))})`, `Pengeluaran: ${keluar.length} (${rp(tot(keluar))})`];
  if (dup) ket.push(`${dup} transaksi sudah ada (dilewati)`);
  if (lewat.length) ket.push(`${lewat.length} baris dilewati:`, ...lewat.slice(0, 5).map((x) => '- ' + x), lewat.length > 5 ? '- ...' : '');
  if (posTak.size) ket.push('', 'Tambahkan pos yang belum ada di menu Atur, lalu impor ulang. Transaksi yang sudah masuk tidak akan ganda.');
  if (!confirm(ket.filter((x) => x !== undefined).join('\n'))) return;
  baru.forEach((t) => { let id = newId(); while (pakai.has(id)) id++; pakai.add(id); db.transaksi.push({ id, ...t }); });
  bulan = baru.map((t) => t.tanggal).sort().pop().slice(0, 7);
  save(); render();
  toast(`${baru.length} transaksi berhasil diimpor ✓`);
}

$('btnCSV').addEventListener('click', lapCSV);
$('btnXLSX').addEventListener('click', lapExcel);
$('btnLapTemplate').addEventListener('click', lapTemplate);
$('btnLapImport').addEventListener('click', () => guardUbah() && $('lapImportIn').click());
$('lapImportIn').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) lapImport(f); });
