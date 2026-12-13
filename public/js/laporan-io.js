'use strict';
// Attaawun Apps - Laporan: ekspor Excel/CSV (bulan, tahun, semua) dan impor transaksi dari CSV/Excel.
// Dua format dikenali: (1) standar aplikasi: Tanggal, Jenis, Pos, Rincian, Jumlah, Catatan
// (2) buku arus kas: No, Tanggal, Pemasukan, Pengeluaran, Saldo, Keterangan (pos ditebak dari keterangan).
// Dimuat setelah app.js dan yatim.js (memakai db, kat, rinc, RINCIAN, unduh, save, render, parseCSVTeks, tglISO).

const LAP_KOL = ['Tanggal', 'Jenis', 'Pos', 'Rincian', 'Jumlah', 'Catatan'];
const lapNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function lapRentang() {
  const v = ($('lapRentang') && $('lapRentang').value) || 'bulan';
  const tahun = bulan.slice(0, 4);
  const list = v === 'semua' ? db.transaksi.slice() : db.transaksi.filter((t) => t.tanggal.startsWith(v === 'tahun' ? tahun : bulan));
  list.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id - b.id);
  return { list, label: v === 'semua' ? 'Semua data' : v === 'tahun' ? 'Tahun ' + tahun : mLabel(bulan), kode: v === 'semua' ? 'semua' : v === 'tahun' ? tahun : bulan, awal: list[0] ? list[0].tanggal : '' };
}
const lapFormat = () => (($('lapFormat') && $('lapFormat').value) || 'standar');
const lapBaris = (list) => list.map((t) => [t.tanggal, t.jenis === 'in' ? 'Pemasukan' : 'Pengeluaran', kat(t.kategori).nama, (rinc(t.kategori, t.rincian) || {}).nama || '', t.jumlah, t.catatan || '']);
const lapTglID = (iso) => iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
const lapRp = (n) => 'Rp' + Math.round(n).toLocaleString('en-US');
// Format arus kas: saldo berjalan dihitung dari seluruh transaksi sebelum rentang yang diekspor
function lapArusKas(list, awal) {
  let saldo = awal ? db.transaksi.filter((t) => t.tanggal < awal).reduce((s, t) => s + (t.jenis === 'in' ? t.jumlah : -t.jumlah), 0) : 0;
  return list.map((t, i) => {
    saldo += t.jenis === 'in' ? t.jumlah : -t.jumlah;
    return { no: i + 1, tgl: lapTglID(t.tanggal), masuk: t.jenis === 'in' ? t.jumlah : 0, keluar: t.jenis === 'out' ? t.jumlah : 0, saldo, ket: t.catatan || kat(t.kategori).nama, pos: kat(t.kategori).nama };
  });
}

function lapCSV() {
  const { list, kode, awal } = lapRentang();
  if (!list.length) return toast('Tidak ada transaksi untuk diekspor');
  // Teks berawalan = + - @ diberi tanda petik agar tidak dijalankan sebagai rumus Excel
  const q = (s) => '"' + String(s).replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
  if (lapFormat() === 'aruskas') {
    const rows = lapArusKas(list, awal).map((r) => [r.no, r.tgl, q(lapRp(r.masuk)), q(lapRp(r.keluar)), q(lapRp(r.saldo)), q(r.ket), q(r.pos)].join(','));
    return unduh(`arus-kas-attaawun-${kode}.csv`, '\ufeff' + ['LAPORAN KEUANGAN YAYASAN PONDOK ATTAAWUN CITAYAM,,,,,,', ',,,,,,', 'No,Tanggal,Pemasukan,Pengeluaran,Saldo,Keterangan,Pos', ...rows].join('\n'), 'text/csv');
  }
  const rows = lapBaris(list).map((r) => [r[0], r[1], q(r[2]), q(r[3]), r[4], q(r[5])].join(','));
  unduh(`attaawun-${kode}.csv`, '\ufeff' + [LAP_KOL.join(','), ...rows].join('\n'), 'text/csv');
}
function lapExcel() {
  if (!window.LK || !LK.xlsx) return toast('Pembuat Excel belum termuat, muat ulang aplikasi');
  const { list, label, kode, awal } = lapRentang();
  if (!list.length) return toast('Tidak ada transaksi untuk diekspor');
  const masuk = list.filter((t) => t.jenis === 'in').reduce((s, t) => s + t.jumlah, 0), keluar = list.filter((t) => t.jenis === 'out').reduce((s, t) => s + t.jumlah, 0);
  const judul = `Laporan Keuangan Yayasan Attaawun - ${label} (masuk ${rp(masuk)}, keluar ${rp(keluar)}, saldo ${rp(masuk - keluar)})`;
  const tipe = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lapFormat() === 'aruskas') {
    const blob = LK.xlsx({ sheet: 'Arus Kas', judul: 'LAPORAN KEUANGAN YAYASAN PONDOK ATTAAWUN CITAYAM - ' + label,
      kolom: [{ h: 'No', w: 6, angka: true }, { h: 'Tanggal', w: 12 }, { h: 'Pemasukan', w: 15, angka: true }, { h: 'Pengeluaran', w: 15, angka: true }, { h: 'Saldo', w: 15, angka: true }, { h: 'Keterangan', w: 50 }, { h: 'Pos', w: 24 }],
      baris: lapArusKas(list, awal).map((r) => [r.no, r.tgl, r.masuk, r.keluar, r.saldo, r.ket, r.pos]) });
    return unduh(`arus-kas-attaawun-${kode}.xlsx`, blob, tipe);
  }
  const blob = LK.xlsx({ sheet: 'Transaksi', judul,
    kolom: [{ h: 'Tanggal', w: 12 }, { h: 'Jenis', w: 12 }, { h: 'Pos', w: 26 }, { h: 'Rincian', w: 20 }, { h: 'Jumlah', w: 15, angka: true }, { h: 'Catatan', w: 40 }],
    baris: lapBaris(list) });
  unduh(`laporan-attaawun-${kode}.xlsx`, blob, tipe);
}
function lapTemplate() {
  const pin = db.kategori.find((k) => k.jenis === 'in'), pout = db.kategori.find((k) => k.jenis === 'out');
  const h = localDate();
  const rows = [LAP_KOL.join(','), `${h},Pemasukan,"${pin ? pin.nama : 'Infaq & Sedekah'}",,500000,"Contoh pemasukan"`, `${h},Pengeluaran,"${pout ? pout.nama : 'Operasional'}",,150000,"Contoh pengeluaran"`];
  unduh('template-transaksi-attaawun.csv', '\ufeff' + rows.join('\n'), 'text/csv');
}

/* ---------- impor ---------- */
const LAP_ALIAS = { tanggal: ['tanggal', 'tgl', 'date'], jenis: ['jenis', 'tipe', 'type'], pos: ['pos', 'kategori'], rincian: ['rincian', 'subpos'],
  jumlah: ['jumlah', 'nominal', 'nilai', 'amount'], catatan: ['catatan', 'keterangan', 'uraian'],
  masuk: ['pemasukan', 'masuk', 'penerimaan', 'kredit'], keluar: ['pengeluaran', 'keluar', 'pembayaran', 'debit'], saldo: ['saldo'] };
function lapTanggal(s) {
  let v = String(s || '').trim().replace(/^'/, '');
  // Perbaiki salah ketik umum: "25//03/2023", "05/082022", tahun 5 digit "9/4/20232", tahun 2 digit "5/3/23"
  v = v.replace(/([\/.-])[\/.-]+/g, '$1');
  let m = v.match(/^(\d{1,2})[\/.-](\d{2})(\d{4})$/); if (m) v = `${m[1]}/${m[2]}/${m[3]}`;
  m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d{2})\d$/); if (m) v = `${m[1]}/${m[2]}/${m[3]}`;
  m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2})$/); if (m) v = `${m[1]}/${m[2]}/20${m[3]}`;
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

// Tebak pos dari keterangan (untuk file tanpa kolom Pos). Urutan aturan penting.
const LAP_ATURAN = {
  in: [['masuk-lain', /saldo|pengembalian|pinjam|titipan dana/], ['zakat', /zakat|fitrah|\bmaal\b/], ['wakaf', /wakaf/], ['hibah', /hibah|sponsor|\bcsr\b|bantuan pemerintah/],
    ['donatur-tetap', /donatur tetap|donasi bulanan|iuran/], ['infaq', /infaq|infak|sedekah|sadakoh|shodaqoh|donasi|donatur|kencleng|kleng|kotak/],
    ['usaha', /rompi|bordir|madu|aqiqah|penjualan|jualan|sewa/]],
  out: [['penyaluran-zakat', /zakat|fitrah|fakir|amil/], ['honor', /mukafa|mukafah|honor|gaji|pemateri|pengajar|ustadz|ustazah|transport/],
    ['dakwah', /konsumsi|snack|nasi|makan|air |aqua|yasmin|yasmine|kajian|pengajian|acara|ramadhan|qurban/], ['santunan', /santunan|yatim|dhuafa|beasiswa|bantuan|sembako/],
    ['pembangunan', /bangun|renovasi|perbaikan|cat |semen|pembangunan/], ['operasional', /cetak|print|kwitansi|amplop|banner|atk|buku|listrik|internet|pulsa|kertas|rim|fotokopi|bordir|rompi|sewa|pembelian|pembayaran|bayar/]]
};
function lapPosOtomatis(jenis, teks) {
  const t = ' ' + String(teks || '').toLowerCase() + ' ';
  const hit = (LAP_ATURAN[jenis].find(([, re]) => re.test(t)) || [])[0] || (jenis === 'in' ? 'infaq' : 'lainnya');
  const ada = (id) => db.kategori.find((k) => k.id === id && k.jenis === jenis);
  return ada(hit) || ada(jenis === 'in' ? 'masuk-lain' : 'lainnya') || db.kategori.find((k) => k.jenis === jenis) || null;
}

async function lapImport(file) {
  if (!guardUbah()) return;
  let rows;
  try {
    rows = /\.xlsx$/i.test(file.name || '') ? await LK.bacaXlsx(await file.arrayBuffer()) : parseCSVTeks(await file.text());
  } catch (e) { return toast(e && e.message ? e.message : 'File tidak bisa dibaca'); }
  let hi = -1, ix = {}, aruskas = false;
  for (let i = 0; i < Math.min(15, rows.length) && hi < 0; i++) {
    const hd = rows[i].map(lapNorm);
    const m = Object.fromEntries(Object.entries(LAP_ALIAS).map(([k, al]) => [k, hd.findIndex((h) => al.includes(h))]).filter(([, j]) => j >= 0));
    if (m.tanggal !== undefined && m.jumlah !== undefined && m.pos !== undefined) { hi = i; ix = m; }
    else if (m.tanggal !== undefined && (m.masuk !== undefined || m.keluar !== undefined) && m.jenis === undefined) { hi = i; ix = m; aruskas = true; }
  }
  if (hi < 0) return toast('Kolom Tanggal dan Jumlah (atau Pemasukan/Pengeluaran) tidak ditemukan. Unduh template untuk contoh formatnya.');
  const data = rows.slice(hi + 1);
  if (data.length > 5000) return toast('Maksimal 5.000 baris per impor');

  const sel = (r, k) => (ix[k] === undefined ? '' : String(r[ix[k]] ?? '').trim());
  const kunci = (t) => [t.tanggal, t.jenis, t.kategori, t.jumlah, String(t.catatan || '').toLowerCase()].join('|');
  const ada = new Set(db.transaksi.map(kunci));
  const baru = [], lewat = [], pakai = new Set(db.transaksi.map((t) => t.id)); let dup = 0, kosong = 0, saldoAwal = 0, otomatis = 0; const posTak = new Set();
  const tambah = (t, rin, no) => { if (ada.has(kunci(t))) { dup++; return; } if (rin) t.rincian = rin; baru.push(t); };
  data.forEach((r, i) => {
    const no = hi + i + 2;
    const catatanMentah = sel(r, 'catatan').replace(/^'(?=[=+\-@])/, '');
    if (aruskas) {
      const tgMentah = sel(r, 'tanggal'), masuk = lapJumlah(sel(r, 'masuk')), keluar = lapJumlah(sel(r, 'keluar'));
      const awalSaldo = !masuk && !keluar && !baru.length && /saldo/i.test(catatanMentah) ? lapJumlah(sel(r, 'saldo')) : 0;
      if (!masuk && !keluar && !awalSaldo) { kosong++; return; }
      const tanggal = lapTanggal(tgMentah);
      if (!tanggal) return lewat.push(`baris ${no}: tanggal "${tgMentah || '-'}" tidak dikenal (${catatanMentah.slice(0, 30)})`);
      const pos = ix.pos !== undefined && sel(r, 'pos') ? db.kategori.filter((k) => lapNorm(k.nama) === lapNorm(sel(r, 'pos'))) : [];
      const buat = (jenis, jumlah, ket) => {
        const k = pos.find((x) => x.jenis === jenis) || (otomatis++, lapPosOtomatis(jenis, ket));
        if (!k) return lewat.push(`baris ${no}: belum ada pos ${jenis === 'in' ? 'pemasukan' : 'pengeluaran'}`);
        tambah({ tanggal, jenis, kategori: k.id, jumlah, catatan: ket.slice(0, 200) });
      };
      if (awalSaldo) { saldoAwal = awalSaldo; return buat('in', awalSaldo, catatanMentah || 'Saldo awal'); }
      if (masuk) buat('in', masuk, catatanMentah);
      if (keluar) buat('out', keluar, catatanMentah);
      return;
    }
    const tanggal = lapTanggal(sel(r, 'tanggal')); if (!tanggal) return lewat.push(`baris ${no}: tanggal tidak dikenal`);
    const jumlah = lapJumlah(sel(r, 'jumlah')); if (!jumlah) return lewat.push(`baris ${no}: jumlah kosong atau tidak valid`);
    const jenis = lapJenis(sel(r, 'jenis'));
    const nmPos = lapNorm(sel(r, 'pos').replace(/^'/, ''));
    const cocok = db.kategori.filter((k) => lapNorm(k.nama) === nmPos);
    const k = cocok.find((x) => !jenis || x.jenis === jenis) || null;
    if (!k) { if (cocok.length) return lewat.push(`baris ${no}: jenis tidak cocok dengan pos`); posTak.add(sel(r, 'pos') || '(kosong)'); return lewat.push(`baris ${no}: pos "${sel(r, 'pos') || '-'}" belum ada`); }
    let catatan = catatanMentah.slice(0, 200);
    const nmR = lapNorm(sel(r, 'rincian').replace(/^'/, ''));
    const rin = nmR ? (RINCIAN[k.id] || []).find((x) => lapNorm(x[2]) === nmR) : null;
    if (nmR && !rin) catatan = [sel(r, 'rincian'), catatan].filter(Boolean).join(' - ').slice(0, 200);
    tambah({ tanggal, jenis: k.jenis, kategori: k.id, jumlah, catatan }, rin && rin[0]);
  });
  if (!baru.length) return toast(dup ? `Semua ${dup} transaksi sudah ada, tidak ada yang ditambahkan` : `Tidak ada transaksi yang bisa diimpor. ${lewat[0] || ''}`);
  const masuk = baru.filter((t) => t.jenis === 'in'), keluar = baru.filter((t) => t.jenis === 'out');
  const tot = (l) => l.reduce((s, t) => s + t.jumlah, 0);
  const perPos = {}; baru.forEach((t) => { const p = (perPos[t.kategori] ||= { n: 0, v: 0 }); p.n++; p.v += t.jumlah; });
  const ket = [`Impor ${baru.length} transaksi baru${aruskas ? ' (format arus kas)' : ''}?`, `Pemasukan: ${masuk.length} (${rp(tot(masuk))})`, `Pengeluaran: ${keluar.length} (${rp(tot(keluar))})`, '', 'Per pos:',
    ...Object.entries(perPos).sort((a, b) => b[1].v - a[1].v).slice(0, 10).map(([id, p]) => `- ${kat(id).nama}: ${p.n} (${rp(p.v)})`)];
  if (otomatis) ket.push('', `Pos ${otomatis} transaksi ditebak dari keterangan. Bisa diubah satu per satu di menu Transaksi setelah impor.`);
  if (saldoAwal) ket.push(`Saldo awal ${rp(saldoAwal)} dicatat sebagai Pemasukan Lain.`);
  if (dup) ket.push(`${dup} transaksi sudah ada (dilewati)`);
  if (kosong) ket.push(`${kosong} baris tanpa jumlah diabaikan`);
  if (lewat.length) ket.push(`${lewat.length} baris dilewati:`, ...lewat.slice(0, 8).map((x) => '- ' + x), lewat.length > 8 ? '- ...' : '');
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
