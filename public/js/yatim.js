'use strict';
/*
 * Attaawun Apps - Monitoring Anak Yatim.
 * Data tersimpan di dokumen JSON yang sama (db), jadi ikut backup penuh & sinkronisasi pengurus.
 *   db.yatim  : [{ id, nama, panggilan, jk, tempatLahir, tglLahir, nik, noKK, foto, ayah, ayahStatus, tglWafatAyah,
 *                  ibu, ibuStatus, tglWafatIbu, wali, hubWali, hpWali, kerjaWali, penghasilanWali, alamat,
 *                  jenjang, sekolah, kelas, hafalan, prestasi, goldar, kesehatan, kebutuhan,
 *                  tglMasuk, binaan, tinggal, santunanRutin, catatan, dibuat, diubah }]
 *   db.pantau : [{ id, yatimId, tanggal, jenis, isi, nilai }]   (catatan perkembangan)
 *   transaksi.yatimId : santunan/beasiswa yang ditujukan ke anak tertentu
 */
const JENJANG = ['Belum sekolah', 'PAUD/TK', 'SD/MI', 'SMP/MTs', 'SMA/SMK/MA', 'Kuliah', 'Tidak sekolah'];
const BINAAN = { aktif: 'Aktif', lulus: 'Lulus / mandiri', keluar: 'Keluar' };
const JENIS_PANTAU = [['kunjungan', '🏠', 'Kunjungan'], ['pendidikan', '📖', 'Pendidikan'], ['hafalan', '📗', 'Hafalan'],
  ['kesehatan', '💊', 'Kesehatan'], ['prestasi', '🏆', 'Prestasi'], ['bantuan', '🎁', 'Bantuan barang'], ['lainnya', '📝', 'Lainnya']];
const POS_ANAK = ['santunan', 'pendidikan', 'penyaluran-zakat'];   // pos yang bisa ditautkan ke anak
const PANTAU_HARI = 30;   // anak aktif tanpa catatan selama ini ditandai "perlu dipantau"

const yState = { q: '', st: 'semua', binaan: 'aktif', sort: 'nama' };
let yOpen = null;           // id anak yang sedang dibuka
let yNikShow = false;

/* ---------- Data & hitungan ---------- */
const yList = () => db.yatim || (db.yatim = []);
const pList = () => db.pantau || (db.pantau = []);
const anak = (id) => yList().find((a) => String(a.id) === String(id));
function statusYatim(a) {
  const ay = a.ayahStatus === 'wafat', ib = a.ibuStatus === 'wafat';
  return ay && ib ? 'Yatim Piatu' : ay ? 'Yatim' : ib ? 'Piatu' : 'Dhuafa';
}
function umur(tgl, ref = localDate()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl || '')) return null;
  const [y, m, d] = tgl.split('-').map(Number), [Y, M, D] = ref.split('-').map(Number);
  let bln = (Y - y) * 12 + (M - m) - (D < d ? 1 : 0);
  return bln < 0 ? null : { th: Math.floor(bln / 12), bln };
}
// Bila tanggal lahir belum diketahui: pakai usia yang dicatat (a.usia) pada tanggal a.usiaPer, bertambah tiap tahun
function umurAnak(a, ref = localDate()) {
  const u = umur(a.tglLahir, ref);
  if (u) return u;
  if (a.usia === undefined || a.usia === null || a.usia === '') return null;
  const per = /^\d{4}-\d{2}-\d{2}$/.test(a.usiaPer || '') ? a.usiaPer : ref;
  const tambah = Math.max(0, Math.floor(hariSejakTgl(per, ref) / 365.25));
  const th = Number(a.usia) + tambah;
  return Number.isFinite(th) ? { th, bln: th * 12, kira: true } : null;
}
const hariSejakTgl = (dari, ke) => Math.floor((new Date(ke + 'T00:00:00') - new Date(dari + 'T00:00:00')) / 864e5);
const umurTeks = (a) => { const u = umurAnak(a); return !u ? '-' : (u.kira ? '± ' : '') + (u.th ? `${u.th} th` : `${u.bln} bln`); };
// kunci urut umur: tanggal lahir, atau perkiraan dari usia
const kunciLahir = (a) => a.tglLahir || (umurAnak(a) ? `${Number(localDate().slice(0, 4)) - umurAnak(a).th}-07-01~` : '9999');
const pantauAnak = (id) => pList().filter((p) => String(p.yatimId) === String(id)).sort((x, y) => y.tanggal.localeCompare(x.tanggal) || y.id - x.id);
const santunanAnak = (id) => db.transaksi.filter((t) => String(t.yatimId) === String(id)).sort(byNewest);
const hariSejak = (tgl) => Math.floor((new Date(localDate() + 'T00:00:00') - new Date(tgl + 'T00:00:00')) / 864e5);
function perluPantau(a) {
  if ((a.binaan || 'aktif') !== 'aktif') return false;
  const p = pantauAnak(a.id)[0];
  const acuan = p ? p.tanggal : a.tglMasuk || (a.dibuat || '').slice(0, 10);
  return !acuan || hariSejak(acuan) > PANTAU_HARI;
}
const inisial = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avatar = (a, cls = '') => a.foto
  ? `<img class="y-av ${cls}" src="${esc(a.foto)}" alt="">`
  : `<span class="y-av ${cls} ${a.jk === 'P' ? 'p' : 'l'}">${esc(inisial(a.nama))}</span>`;
const maskNik = (s) => (s && s.length > 8 ? s.slice(0, 4) + '•'.repeat(s.length - 8) + s.slice(-4) : s || '');
const fmtTgl = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-');
const jenisP = (id) => { const j = JENIS_PANTAU.find((x) => x[0] === id) || JENIS_PANTAU[6]; return { ikon: j[1], nama: j[2] }; };

/* ---------- Validasi ---------- */
function validYatim(d) {
  return (d.yatim === undefined || (Array.isArray(d.yatim) && d.yatim.every((a) => a && a.id && typeof a.nama === 'string' && a.nama.trim()))) &&
    (d.pantau === undefined || (Array.isArray(d.pantau) && d.pantau.every((p) => p && p.id && p.yatimId && /^\d{4}-\d{2}-\d{2}$/.test(p.tanggal) && p.isi)));
}

/* ---------- Halaman daftar ---------- */
function renderYatim() {
  if (!$('tab-yatim')) return;
  const all = yList(), aktif = all.filter((a) => (a.binaan || 'aktif') === 'aktif');
  const cnt = (s) => aktif.filter((a) => statusYatim(a) === s).length;
  const perlu = aktif.filter(perluPantau);
  const bln = localDate().slice(0, 7);
  const sBulan = sum(db.transaksi.filter((t) => t.yatimId && t.tanggal.startsWith(bulan)));
  const ultah = aktif.filter((a) => (a.tglLahir || '').slice(5, 7) === bln.slice(5, 7));
  $('yStats').innerHTML = `
    <div class="y-stat big"><small>Anak binaan aktif</small><b>${aktif.length}</b><em>${aktif.filter((a) => a.jk === 'L').length} laki-laki · ${aktif.filter((a) => a.jk === 'P').length} perempuan</em></div>
    <div class="y-stat"><small>Yatim</small><b>${cnt('Yatim')}</b></div>
    <div class="y-stat"><small>Piatu</small><b>${cnt('Piatu')}</b></div>
    <div class="y-stat"><small>Yatim Piatu</small><b>${cnt('Yatim Piatu')}</b></div>
    <div class="y-stat"><small>Dhuafa</small><b>${cnt('Dhuafa')}</b></div>
    <div class="y-stat wide"><small>Santunan tercatat · ${esc(mLabel(bulan))}</small><b>${rp(sBulan)}</b></div>
    <div class="y-stat wide ${perlu.length ? 'warn' : ''}"><small>Perlu dipantau (&gt;${PANTAU_HARI} hari)</small><b>${perlu.length}</b></div>
    ${ultah.length ? `<div class="y-note">🎂 Ulang tahun bulan ini: ${ultah.map((a) => esc(a.panggilan || a.nama.split(' ')[0])).join(', ')}</div>` : ''}
    ${aktif.length ? `<div class="y-jenjang">${JENJANG.map((j) => [j, aktif.filter((a) => a.jenjang === j).length]).filter((x) => x[1])
      .map(([j, n]) => `<span>${esc(j)} <b>${n}</b></span>`).join('')}</div>` : ''}`;

  document.querySelectorAll('#yF button').forEach((b) => b.classList.toggle('on', b.dataset.st === yState.st));
  const q = yState.q.toLowerCase();
  const rows = yFilterRows();
  $('yCount').textContent = `${rows.length} dari ${all.length} anak${yState.q || yState.st !== 'semua' || yState.binaan !== 'aktif' ? ' (sesuai filter, juga untuk ekspor)' : ''}`;
  $('yList').innerHTML = rows.length ? `<div class="y-tbl-wrap"><table class="y-tbl">
    <thead><tr><th class="c-no">No</th><th class="c-nama">Nama</th><th>L/P</th><th>Umur</th><th>Status</th><th>Pendidikan</th>
      <th>Orang tua / wali</th><th>No. HP</th><th>Alamat</th><th>Pantauan terakhir</th></tr></thead>
    <tbody>${rows.map((a, i) => {
      const p = pantauAnak(a.id)[0], st = statusYatim(a);
      return `<tr data-yid="${a.id}" tabindex="0" class="${(a.binaan || 'aktif') !== 'aktif' ? 'off' : ''}">
        <td class="c-no">${i + 1}</td>
        <td class="c-nama"><b>${esc(a.nama)}</b>${(a.binaan || 'aktif') !== 'aktif' ? `<small>${esc(BINAAN[a.binaan])}</small>` : ''}</td>
        <td>${esc(a.jk || '-')}</td>
        <td class="nw">${esc(umurTeks(a))}</td>
        <td><span class="y-tag ${st.replace(' ', '-').toLowerCase()}">${st}</span>${perluPantau(a) ? ' <span class="y-tag warn">Pantau</span>' : ''}</td>
        <td>${esc([a.jenjang, a.kelas && 'kls ' + a.kelas].filter(Boolean).join(' ') || '-')}${a.sekolah ? `<small>${esc(a.sekolah)}</small>` : ''}</td>
        <td>${esc(a.wali || a.ibu || '-')}${a.hubWali ? `<small>${esc(a.hubWali)}</small>` : ''}</td>
        <td class="nw">${a.hpWali ? `<a href="https://wa.me/${esc(waNo(a.hpWali))}" target="_blank" rel="noopener" data-stop>${esc(a.hpWali)}</a>` : '-'}</td>
        <td class="c-alamat">${esc(a.alamat || '-')}</td>
        <td class="c-pantau">${p ? `${jenisP(p.jenis).ikon} ${esc(fmtTanggal(p.tanggal))}<small>${esc(p.isi)}</small>` : '<span class="mut">Belum ada</span>'}</td></tr>`;
    }).join('')}</tbody></table></div>` : `<div class="empty"><div class="e">🧒</div><p>${all.length ? 'Tidak ada anak yang cocok dengan filter.' : 'Belum ada data yatim.'}</p>
      ${all.length ? '' : '<button class="btn p sm" data-yadd>＋ Tambah anak</button> <button class="btn s sm" data-yimport>⬆ Import CSV</button>'}</div>`;
}
// Daftar sesuai pencarian, filter status, status binaan & urutan yang sedang dipilih
function yFilterRows() {
  const q = yState.q.toLowerCase();
  const rows = yList().filter((a) => (yState.binaan === 'semua' || (a.binaan || 'aktif') === yState.binaan) &&
    (yState.st === 'semua' || statusYatim(a) === yState.st) &&
    (!q || [a.nama, a.panggilan, a.wali, a.ibu, a.sekolah, a.alamat, a.jenjang, a.nik, a.hpWali].some((v) => String(v || '').toLowerCase().includes(q))));
  const lastP = (a) => (pantauAnak(a.id)[0] || {}).tanggal || '';
  return rows.sort(yState.sort === 'umur' ? (x, y) => kunciLahir(x).localeCompare(kunciLahir(y))
    : yState.sort === 'pantau' ? (x, y) => lastP(x).localeCompare(lastP(y)) || x.nama.localeCompare(y.nama)
      : (x, y) => x.nama.localeCompare(y.nama, 'id'));
}
const keteranganFilter = () => [yState.binaan === 'semua' ? 'semua status binaan' : 'binaan ' + BINAAN[yState.binaan].toLowerCase(),
  yState.st !== 'semua' && yState.st, yState.q && `cari "${yState.q}"`].filter(Boolean).join(' · ');

/* ---------- Sheet (detail / form) ---------- */
function ySheet(html) {
  $('yS').innerHTML = `<div class="grab"></div>${html}`;
  $('ovY').classList.add('show');
  document.body.classList.add('lock');
  $('yS').scrollTop = 0;
}
function yClose() {
  $('ovY').classList.remove('show');
  document.body.classList.remove('lock');
  yOpen = null; yNikShow = false;
}
const head = (judul, back) => `<div class="sheet-h">${back ? `<button type="button" class="icon-btn" data-yback="${back}" aria-label="Kembali">‹</button>` : ''}
  <h3>${judul}</h3><button type="button" class="icon-btn" data-yclose aria-label="Tutup">✕</button></div>`;
const kv = (l, v) => (v || v === 0 ? `<div class="y-kv"><span>${l}</span><b>${v}</b></div>` : '');

function yDetail(id) {
  const a = anak(id);
  if (!a) return yClose();
  yOpen = a.id;
  const ps = pantauAnak(a.id), ss = santunanAnak(a.id);
  const ortu = (nama, st, tgl) => (nama || st ? `${esc(nama || '-')}${st ? ` · ${st === 'wafat' ? 'wafat' + (tgl ? ' ' + esc(fmtTgl(tgl)) : '') : 'masih hidup'}` : ''}` : '');
  const nik = a.nik ? `${esc(yNikShow ? a.nik : maskNik(a.nik))} <button type="button" class="link" data-ynik>${yNikShow ? 'Sembunyikan' : 'Tampilkan'}</button>` : '';
  ySheet(`${head('Profil Anak')}
    <div class="y-hero">${avatar(a, 'lg')}<div><h2>${esc(a.nama)}</h2>
      <p>${esc([a.panggilan && `"${a.panggilan}"`, a.jk === 'P' ? 'Perempuan' : 'Laki-laki', umurTeks(a)].filter(Boolean).join(' · '))}</p>
      <div class="y-tags"><span class="y-tag ${statusYatim(a).replace(' ', '-').toLowerCase()}">${statusYatim(a)}</span>
        <span class="y-tag ${(a.binaan || 'aktif') === 'aktif' ? 'ok' : 'mute'}">${esc(BINAAN[a.binaan || 'aktif'])}</span>
        ${perluPantau(a) ? '<span class="y-tag warn">Perlu dipantau</span>' : ''}</div></div></div>
    <div class="y-act">
      <button type="button" class="btn p" data-ypantau="${a.id}">📝 Catat perkembangan</button>
      <button type="button" class="btn s" data-yedit="${a.id}">✏ Ubah data</button>
      <button type="button" class="btn s" data-yshare="${a.id}">📤 Bagikan</button>
      <button type="button" class="btn s" data-ypdf="${a.id}">📄 PDF profil</button>
    </div>
    <div class="y-sec"><h4>Identitas</h4>
      ${kv('Tempat, tgl lahir', esc([a.tempatLahir, a.tglLahir && fmtTgl(a.tglLahir)].filter(Boolean).join(', ')))}
      ${kv('NIK', nik)}${kv('No. KK', esc(a.noKK ? (yNikShow ? a.noKK : maskNik(a.noKK)) : ''))}
      ${kv('Alamat', esc(a.alamat || ''))}${kv('Tinggal', esc(a.tinggal === 'asrama' ? 'Asrama / pondok' : a.tinggal === 'keluarga' ? 'Bersama keluarga/wali' : ''))}</div>
    <div class="y-sec"><h4>Orang tua &amp; wali</h4>
      ${kv('Ayah', ortu(a.ayah, a.ayahStatus, a.tglWafatAyah))}${kv('Ibu', ortu(a.ibu, a.ibuStatus, a.tglWafatIbu))}
      ${kv('Wali', esc([a.wali, a.hubWali && `(${a.hubWali})`].filter(Boolean).join(' ')))}
      ${kv('HP wali', a.hpWali ? `<a href="https://wa.me/${esc(waNo(a.hpWali))}" target="_blank" rel="noopener">${esc(a.hpWali)}</a>` : '')}
      ${kv('Pekerjaan wali', esc(a.kerjaWali || ''))}${kv('Penghasilan wali', a.penghasilanWali ? rp(a.penghasilanWali) + '/bulan' : '')}</div>
    <div class="y-sec"><h4>Pendidikan</h4>
      ${kv('Jenjang', esc([a.jenjang, a.kelas && `kelas ${a.kelas}`].filter(Boolean).join(', ')))}${kv('Sekolah', esc(a.sekolah || ''))}
      ${kv('Hafalan', esc(a.hafalan || ''))}${kv('Prestasi', esc(a.prestasi || ''))}</div>
    <div class="y-sec"><h4>Kesehatan</h4>
      ${kv('Gol. darah', esc(a.goldar || ''))}${kv('Riwayat kesehatan', esc(a.kesehatan || ''))}${kv('Kebutuhan khusus', esc(a.kebutuhan || ''))}</div>
    <div class="y-sec"><h4>Program binaan</h4>
      ${kv('Mulai dibina', a.tglMasuk ? esc(fmtTgl(a.tglMasuk)) : '')}${kv('Santunan rutin', a.santunanRutin ? rp(a.santunanRutin) + '/bulan' : '')}
      ${kv('Catatan', esc(a.catatan || ''))}</div>
    <div class="y-sec"><div class="card-h"><h4>Perkembangan (${ps.length})</h4><button type="button" class="link" data-ypantau="${a.id}">＋ Catat</button></div>
      ${ps.length ? ps.map((p) => `<div class="y-log" data-pid="${p.id}" role="button" tabindex="0"><span class="ic">${jenisP(p.jenis).ikon}</span>
        <div class="mid"><div class="t">${esc(jenisP(p.jenis).nama)}${p.nilai ? ` · ${esc(p.nilai)}` : ''}</div><small>${esc(fmtTgl(p.tanggal))}</small><p>${esc(p.isi)}</p></div></div>`).join('')
        : '<p class="mut">Belum ada catatan. Catat kunjungan, nilai rapor, hafalan, atau kondisi kesehatan.</p>'}</div>
    <div class="y-sec"><h4>Santunan diterima (${ss.length}) · ${rp(sum(ss))}</h4>
      ${ss.length ? ss.slice(0, 12).map((t) => `<div class="y-kv"><span>${esc(fmtTgl(t.tanggal))} · ${esc((rinc(t.kategori, t.rincian) || kat(t.kategori)).nama)}</span><b>${rp(t.jumlah)}</b></div>`).join('')
        : '<p class="mut">Belum ada. Saat mencatat pengeluaran Santunan, Pendidikan, atau Penyaluran Zakat, pilih nama anak di form transaksi.</p>'}</div>
    <button type="button" class="btn danger y-del" data-ydel="${a.id}">🗑 Hapus data anak</button>
    <p class="mut small">Diperbarui ${a.diubah ? esc(new Date(a.diubah).toLocaleString('id-ID')) : '-'}</p>`);
}

/* ---------- Form anak ---------- */
const opt = (list, v) => list.map(([val, lbl]) => `<option value="${esc(val)}" ${String(v || '') === val ? 'selected' : ''}>${esc(lbl)}</option>`).join('');
const fld = (id, label, val, attr = '') => `<label class="y-f"><span>${label}</span><input id="${id}" value="${esc(val || '')}" ${attr}></label>`;
const sel = (id, label, list, val) => `<label class="y-f"><span>${label}</span><select id="${id}">${opt(list, val)}</select></label>`;
const area = (id, label, val, ph = '') => `<label class="y-f wide"><span>${label}</span><textarea id="${id}" rows="2" maxlength="500" placeholder="${ph}">${esc(val || '')}</textarea></label>`;
const ST_ORTU = [['', '-'], ['hidup', 'Masih hidup'], ['wafat', 'Wafat']];
let yFoto = '';

function yForm(id) {
  if (!guardUbah()) return;
  const a = (id && anak(id)) || {};
  yFoto = a.foto || '';
  ySheet(`${head(a.id ? 'Ubah Data Anak' : 'Tambah Anak', a.id ? 'detail:' + a.id : '')}
  <form id="yForm" novalidate>
    <div class="y-foto"><div id="yFotoPrev">${avatar({ ...a, foto: yFoto, nama: a.nama || '?' }, 'lg')}</div>
      <div><label class="btn s sm">📷 Pilih foto<input type="file" id="yFotoIn" accept="image/*" hidden></label>
      <button type="button" class="link" id="yFotoDel" ${yFoto ? '' : 'hidden'}>Hapus foto</button><p class="mut small">Opsional. Foto diperkecil otomatis.</p></div></div>
    <fieldset><legend>Identitas anak</legend><div class="y-grid">
      ${fld('yNama', 'Nama lengkap *', a.nama, 'maxlength="80" required autocomplete="off"')}
      ${fld('yPanggil', 'Nama panggilan', a.panggilan, 'maxlength="30"')}
      ${sel('yJk', 'Jenis kelamin *', [['', 'Pilih'], ['L', 'Laki-laki'], ['P', 'Perempuan']], a.jk)}
      ${fld('yTmpLahir', 'Tempat lahir', a.tempatLahir, 'maxlength="40"')}
      ${fld('yTglLahir', 'Tanggal lahir *', a.tglLahir, 'type="date"')}
      ${fld('yUsia', 'Usia (tahun) bila tgl lahir belum diketahui', a.tglLahir ? '' : umurAnak(a) ? umurAnak(a).th : '', 'inputmode="numeric" maxlength="2"')}
      ${fld('yNik', 'NIK', a.nik, 'inputmode="numeric" maxlength="16" placeholder="16 digit"')}
      ${fld('yKK', 'No. KK', a.noKK, 'inputmode="numeric" maxlength="16"')}
      ${area('yAlamat', 'Alamat', a.alamat)}
      ${sel('yTinggal', 'Tempat tinggal', [['', '-'], ['keluarga', 'Bersama keluarga/wali'], ['asrama', 'Asrama / pondok']], a.tinggal)}
    </div></fieldset>
    <fieldset><legend>Orang tua &amp; wali</legend><div class="y-grid">
      ${fld('yAyah', 'Nama ayah', a.ayah, 'maxlength="80"')}${sel('yAyahSt', 'Status ayah', ST_ORTU, a.ayahStatus)}
      ${fld('yAyahWafat', 'Tgl wafat ayah', a.tglWafatAyah, 'type="date"')}
      ${fld('yIbu', 'Nama ibu', a.ibu, 'maxlength="80"')}${sel('yIbuSt', 'Status ibu', ST_ORTU, a.ibuStatus)}
      ${fld('yIbuWafat', 'Tgl wafat ibu', a.tglWafatIbu, 'type="date"')}
      <p class="y-st wide" id="yStatusLbl"></p>
      ${fld('yWali', 'Nama wali', a.wali, 'maxlength="80"')}${fld('yHubWali', 'Hubungan wali', a.hubWali, 'maxlength="30" placeholder="mis. Ibu, Paman, Nenek"')}
      ${fld('yHpWali', 'No. HP/WA wali', a.hpWali, 'inputmode="tel" maxlength="16" placeholder="08..."')}
      ${fld('yKerjaWali', 'Pekerjaan wali', a.kerjaWali, 'maxlength="40"')}
      ${fld('yHasilWali', 'Penghasilan wali / bulan (Rp)', fmtNum(a.penghasilanWali), 'inputmode="numeric" data-rp')}
    </div></fieldset>
    <fieldset><legend>Pendidikan</legend><div class="y-grid">
      ${sel('yJenjang', 'Jenjang', [['', '-'], ...JENJANG.map((j) => [j, j])], a.jenjang)}
      ${fld('yKelas', 'Kelas / semester', a.kelas, 'maxlength="10"')}
      ${fld('ySekolah', 'Nama sekolah', a.sekolah, 'maxlength="80"')}
      ${fld('yHafalan', 'Hafalan Al-Qur\'an', a.hafalan, 'maxlength="60" placeholder="mis. Juz 30, 2 juz"')}
      ${area('yPrestasi', 'Prestasi', a.prestasi)}
    </div></fieldset>
    <fieldset><legend>Kesehatan</legend><div class="y-grid">
      ${sel('yGoldar', 'Golongan darah', [['', '-'], ['A', 'A'], ['B', 'B'], ['AB', 'AB'], ['O', 'O']], a.goldar)}
      ${area('yKesehatan', 'Riwayat kesehatan / alergi', a.kesehatan)}
      ${area('yKebutuhan', 'Kebutuhan khusus', a.kebutuhan)}
    </div></fieldset>
    <fieldset><legend>Program binaan</legend><div class="y-grid">
      ${fld('yMasuk', 'Mulai dibina', a.tglMasuk || localDate(), 'type="date"')}
      ${sel('yBinaanSt', 'Status binaan', Object.entries(BINAAN), a.binaan || 'aktif')}
      ${fld('yRutin', 'Santunan rutin / bulan (Rp)', fmtNum(a.santunanRutin), 'inputmode="numeric" data-rp')}
      ${area('yCatatan', 'Catatan', a.catatan)}
    </div></fieldset>
    <div class="sheet-actions"><button type="submit" class="btn p">💾 Simpan data anak</button></div>
  </form>`);
  const f = $('yForm');
  f.dataset.id = a.id || '';
  const upd = () => {
    const tmp = { ayahStatus: $('yAyahSt').value, ibuStatus: $('yIbuSt').value };
    $('yStatusLbl').innerHTML = `Status anak: <b>${statusYatim(tmp)}</b>`;
    $('yAyahWafat').closest('label').hidden = tmp.ayahStatus !== 'wafat';
    $('yIbuWafat').closest('label').hidden = tmp.ibuStatus !== 'wafat';
  };
  upd();
  $('yAyahSt').onchange = upd; $('yIbuSt').onchange = upd;
  f.querySelectorAll('[data-rp]').forEach((i) => i.addEventListener('input', () => { i.value = fmtNum(digits(i.value)); }));
  ['yNik', 'yKK'].forEach((k) => $(k).addEventListener('input', () => { $(k).value = $(k).value.replace(/\D/g, '').slice(0, 16); }));
  $('yFotoIn').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { yFoto = await kecilkanFoto(file); fotoPrev(); } catch (err) { toast('Foto tidak bisa dibaca'); }
  };
  $('yFotoDel').onclick = () => { yFoto = ''; fotoPrev(); };
  function fotoPrev() {
    $('yFotoPrev').innerHTML = avatar({ foto: yFoto, nama: $('yNama').value || '?', jk: $('yJk').value }, 'lg');
    $('yFotoDel').hidden = !yFoto;
  }
  f.onsubmit = (e) => { e.preventDefault(); ySimpan(); };
  if (!a.id && matchMedia('(pointer:fine)').matches) setTimeout(() => $('yNama').focus(), 250);
}
function kecilkanFoto(file, maks = 320) {
  return new Promise((ok, gagal) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maks / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = gagal;
    img.src = URL.createObjectURL(file);
  });
}
function yBaca() {
  const v = (id) => $(id).value.trim();
  const st = (id, tgl) => (v(id) === 'wafat' ? v(tgl) : '');
  return {
    nama: v('yNama').replace(/\s+/g, ' '), panggilan: v('yPanggil'), jk: v('yJk'), tempatLahir: v('yTmpLahir'), tglLahir: v('yTglLahir'),
    usia: v('yTglLahir') || v('yUsia') === '' ? '' : Number(digits(v('yUsia'))), usiaPer: v('yTglLahir') || v('yUsia') === '' ? '' : localDate(),
    nik: v('yNik'), noKK: v('yKK'), alamat: v('yAlamat'), tinggal: v('yTinggal'), foto: yFoto,
    ayah: v('yAyah'), ayahStatus: v('yAyahSt'), tglWafatAyah: st('yAyahSt', 'yAyahWafat'),
    ibu: v('yIbu'), ibuStatus: v('yIbuSt'), tglWafatIbu: st('yIbuSt', 'yIbuWafat'),
    wali: v('yWali'), hubWali: v('yHubWali'), hpWali: v('yHpWali'), kerjaWali: v('yKerjaWali'), penghasilanWali: Number(digits(v('yHasilWali'))) || 0,
    jenjang: v('yJenjang'), kelas: v('yKelas'), sekolah: v('ySekolah'), hafalan: v('yHafalan'), prestasi: v('yPrestasi'),
    goldar: v('yGoldar'), kesehatan: v('yKesehatan'), kebutuhan: v('yKebutuhan'),
    tglMasuk: v('yMasuk'), binaan: v('yBinaanSt') || 'aktif', santunanRutin: Number(digits(v('yRutin'))) || 0, catatan: v('yCatatan')
  };
}
function cekAnak(o, id) {
  const hari = localDate();
  if (o.nama.length < 2) return ['yNama', 'Nama lengkap wajib diisi'];
  if (!o.jk) return ['yJk', 'Pilih jenis kelamin'];
  if (o.tglLahir ? (!/^\d{4}-\d{2}-\d{2}$/.test(o.tglLahir) || o.tglLahir > hari) : !(o.usia >= 0 && o.usia <= 25 && o.usia !== ''))
    return ['yTglLahir', 'Isi tanggal lahir, atau usia bila tanggal lahir belum diketahui'];
  if (o.nik && o.nik.length !== 16) return ['yNik', 'NIK harus 16 digit'];
  if (o.noKK && o.noKK.length !== 16) return ['yKK', 'No. KK harus 16 digit'];
  if (o.nik && yList().some((a) => a.nik === o.nik && String(a.id) !== String(id))) return ['yNik', 'NIK ini sudah dipakai anak lain'];
  if (o.hpWali && !/^(\+?62|0)8\d{7,12}$/.test(o.hpWali.replace(/[\s-]/g, ''))) return ['yHpWali', 'No. HP wali belum benar (08...)'];
  for (const k of ['tglWafatAyah', 'tglWafatIbu', 'tglMasuk']) if (o[k] && o[k] > hari) return [null, 'Tanggal tidak boleh di masa depan'];
  return null;
}
function ySimpan() {
  if (!guardUbah()) return;
  const id = $('yForm').dataset.id;
  const o = yBaca();
  const err = cekAnak(o, id);
  if (err) { if (err[0]) { $(err[0]).focus(); $(err[0]).classList.add('bad'); setTimeout(() => $(err[0]).classList.remove('bad'), 1500); } return toast(err[1]); }
  Object.keys(o).forEach((k) => { if (o[k] === '' || (o[k] === 0 && k !== 'usia')) delete o[k]; });
  o.binaan = o.binaan || 'aktif';
  const now = new Date().toISOString();
  let a = id && anak(id);
  if (a) { Object.keys(a).forEach((k) => { if (!['id', 'dibuat'].includes(k)) delete a[k]; }); Object.assign(a, o, { diubah: now }); }
  else { a = { id: newId(), ...o, dibuat: now, diubah: now }; yList().push(a); }
  save(); render();
  toast(id ? 'Data anak diperbarui ✓' : 'Anak ditambahkan ✓');
  yDetail(a.id);
}
function yHapus(id) {
  if (!guardUbah()) return;
  const a = anak(id);
  if (!a) return;
  const ps = pantauAnak(id), ts = santunanAnak(id);
  if (!confirm(`Hapus data ${a.nama}?\n\n${ps.length} catatan perkembangan ikut terhapus. ${ts.length} transaksi santunan tetap ada di laporan keuangan, tanpa nama anak.`)) return;
  db.yatim = yList().filter((x) => x !== a);
  db.pantau = pList().filter((p) => !ps.includes(p));
  ts.forEach((t) => delete t.yatimId);
  save(); render(); yClose();
  toast('Data anak dihapus', 'Batalkan', () => {
    yList().push(a); pList().push(...ps); ts.forEach((t) => { t.yatimId = a.id; }); save(); render();
  });
}

/* ---------- Catatan perkembangan ---------- */
function yPantauForm(yid, pid) {
  if (!guardUbah()) return;
  const a = anak(yid), p = pid ? pList().find((x) => String(x.id) === String(pid)) : null;
  if (!a) return;
  ySheet(`${head(p ? 'Ubah Catatan' : 'Catat Perkembangan', 'detail:' + a.id)}
  <form id="pForm" novalidate>
    <p class="mut">${esc(a.nama)} · ${umurTeks(a)}</p>
    <div class="lbl">Jenis</div>
    <div class="rin-grid" id="pJenis">${JENIS_PANTAU.map(([id, ik, nm]) => `<button type="button" class="rin ${(p ? p.jenis : 'kunjungan') === id ? 'on' : ''}" data-pj="${id}"><span>${ik}</span>${nm}</button>`).join('')}</div>
    <div class="y-grid">
      ${fld('pTgl', 'Tanggal', p ? p.tanggal : localDate(), 'type="date"')}
      ${fld('pNilai', 'Nilai / capaian (opsional)', p && p.nilai, 'maxlength="40" placeholder="mis. Rata-rata 85, Juz 29, BB 30 kg"')}
      ${area('pIsi', 'Catatan *', p && p.isi, 'Kondisi anak, hasil kunjungan, kebutuhan, tindak lanjut')}
    </div>
    <div class="sheet-actions">${p ? `<button type="button" class="btn danger" data-pdel="${p.id}">Hapus</button>` : ''}<button type="submit" class="btn p">Simpan catatan</button></div>
  </form>`);
  $('pJenis').onclick = (e) => {
    const b = e.target.closest('[data-pj]');
    if (!b) return;
    $('pJenis').querySelectorAll('.rin').forEach((x) => x.classList.toggle('on', x === b));
  };
  $('pForm').onsubmit = (e) => {
    e.preventDefault();
    const o = { yatimId: a.id, tanggal: $('pTgl').value, jenis: ($('pJenis').querySelector('.on') || {}).dataset?.pj || 'lainnya',
      isi: $('pIsi').value.trim(), nilai: $('pNilai').value.trim() };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.tanggal) || o.tanggal > localDate()) return toast('Tanggal belum benar');
    if (!o.isi) { $('pIsi').focus(); return toast('Isi catatan terlebih dahulu'); }
    if (!o.nilai) delete o.nilai;
    if (p) { delete p.nilai; Object.assign(p, o); } else pList().push({ id: newId(), ...o });
    save(); render(); toast('Catatan tersimpan ✓'); yDetail(a.id);
  };
}
function yPantauHapus(pid) {
  const p = pList().find((x) => String(x.id) === String(pid));
  if (!p || !confirm('Hapus catatan ini?')) return;
  db.pantau = pList().filter((x) => x !== p);
  save(); render(); yDetail(p.yatimId);
  toast('Catatan dihapus', 'Batalkan', () => { pList().push(p); save(); render(); if (yOpen) yDetail(yOpen); });
}

/* ---------- Bagikan ---------- */
const waNo = (s) => String(s || '').replace(/\D/g, '').replace(/^0/, '62');
async function bagikanTeks(judul, text) {
  if (navigator.share) { try { await navigator.share({ title: judul, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}
// Teks profil untuk dibagikan: tanpa NIK, No. KK, alamat lengkap, dan nomor HP (data pribadi)
function teksProfil(a) {
  const ps = pantauAnak(a.id).slice(0, 3);
  return [`*Profil Anak Binaan - Yayasan Attaawun*`, '',
    `👤 ${a.nama}${a.panggilan ? ` (${a.panggilan})` : ''}`,
    `${a.jk === 'P' ? 'Perempuan' : 'Laki-laki'} · ${umurTeks(a)} · ${statusYatim(a)}`,
    a.jenjang && `🎒 ${a.jenjang}${a.kelas ? ` kelas ${a.kelas}` : ''}${a.sekolah ? ` - ${a.sekolah}` : ''}`,
    a.hafalan && `📗 Hafalan: ${a.hafalan}`,
    a.prestasi && `🏆 ${a.prestasi}`,
    a.wali && `👪 Wali: ${a.wali}${a.hubWali ? ` (${a.hubWali})` : ''}`,
    a.santunanRutin && `🤝 Santunan rutin: ${rp(a.santunanRutin)}/bulan`,
    ps.length && '', ps.length && '*Perkembangan terakhir:*',
    ...ps.map((p) => `• ${fmtTanggal(p.tanggal)} ${jenisP(p.jenis).nama}${p.nilai ? ` (${p.nilai})` : ''}: ${p.isi}`)
  ].filter((x) => x || x === '').join('\n');
}
function teksRingkasan() {
  const aktif = yList().filter((a) => (a.binaan || 'aktif') === 'aktif');
  const c = (s) => aktif.filter((a) => statusYatim(a) === s).length;
  return [`*Monitoring Anak Yatim - Yayasan Attaawun*`, `Per ${fmtTgl(localDate())}`, '',
    `Anak binaan aktif: ${aktif.length} (${aktif.filter((a) => a.jk === 'L').length} L / ${aktif.filter((a) => a.jk === 'P').length} P)`,
    `Yatim ${c('Yatim')} · Piatu ${c('Piatu')} · Yatim Piatu ${c('Yatim Piatu')} · Dhuafa ${c('Dhuafa')}`,
    ...JENJANG.map((j) => [j, aktif.filter((a) => a.jenjang === j).length]).filter((x) => x[1]).map(([j, n]) => `- ${j}: ${n}`),
    `Santunan ${mLabel(bulan)}: ${rp(sum(db.transaksi.filter((t) => t.yatimId && t.tanggal.startsWith(bulan))))}`,
    `Perlu dipantau: ${aktif.filter(perluPantau).length} anak`].join('\n');
}

/* ---------- PDF ---------- */
function pdfDaftar(rows = yFilterRows()) {
  const d = new LK.PDF({ judul: 'Data Yatim Binaan', sub: `Per ${fmtTgl(localDate())} · ${keteranganFilter()}`, usaha: 'Yayasan Attaawun',
    info: 'Dokumen internal - berisi data pribadi anak, jangan disebarluaskan.', landscape: true });
  const aktif = rows.filter((a) => (a.binaan || 'aktif') === 'aktif');
  d.judulBagian('Ringkasan');
  d.kv('Anak binaan aktif', `${aktif.length} anak`, { bold: true, latar: true });
  ['Yatim', 'Piatu', 'Yatim Piatu', 'Dhuafa'].forEach((s) => d.kv(s, String(aktif.filter((a) => statusYatim(a) === s).length)));
  d.kv('Laki-laki / Perempuan', `${aktif.filter((a) => a.jk === 'L').length} / ${aktif.filter((a) => a.jk === 'P').length}`);
  d.kv('Total santunan rutin per bulan', rp(aktif.reduce((s, a) => s + (Number(a.santunanRutin) || 0), 0)));
  d.judulBagian(`Daftar Anak (${rows.length})`);
  d.tabel([{ h: 'No', w: 0.035 }, { h: 'Nama', w: 0.19 }, { h: 'L/P', w: 0.035 }, { h: 'Umur', w: 0.06 }, { h: 'Status', w: 0.085 },
    { h: 'Pendidikan', w: 0.11 }, { h: 'Orang tua / wali', w: 0.14 }, { h: 'No. HP', w: 0.1 }, { h: 'Alamat', w: 0.185 }, { h: 'Binaan', w: 0.06 }],
  rows.map((a, i) => [String(i + 1), a.nama, a.jk || '-', umurTeks(a), statusYatim(a), [a.jenjang, a.kelas && 'kls ' + a.kelas].filter(Boolean).join(' ') || '-',
    (a.wali || a.ibu) ? `${a.wali || a.ibu}${a.hubWali ? ` (${a.hubWali})` : ''}` : '-', a.hpWali || '-', a.alamat || '-', BINAAN[a.binaan || 'aktif'].split(' ')[0]]), { size: 8 });
  return d.blob();
}
function pdfProfil(a) {
  const d = new LK.PDF({ judul: 'Profil Anak Binaan', sub: a.nama, usaha: 'Yayasan Attaawun', info: 'Dokumen internal - berisi data pribadi anak, jangan disebarluaskan.' });
  const blok = (judul, isi) => { const r = isi.filter((x) => x[1]); if (!r.length) return; d.judulBagian(judul); r.forEach(([l, v]) => d.kv(l, String(v))); };
  const ortu = (n, st, t) => [n, st && (st === 'wafat' ? 'wafat' + (t ? ' ' + fmtTgl(t) : '') : 'masih hidup')].filter(Boolean).join(', ');
  blok('Identitas', [['Nama lengkap', a.nama], ['Nama panggilan', a.panggilan], ['Jenis kelamin', a.jk === 'P' ? 'Perempuan' : 'Laki-laki'],
    ['Tempat, tanggal lahir', [a.tempatLahir, a.tglLahir && fmtTgl(a.tglLahir)].filter(Boolean).join(', ')], ['Umur', umurTeks(a)],
    ['Status', statusYatim(a)], ['NIK', maskNik(a.nik)], ['No. KK', maskNik(a.noKK)], ['Alamat', a.alamat]]);
  blok('Orang Tua & Wali', [['Ayah', ortu(a.ayah, a.ayahStatus, a.tglWafatAyah)], ['Ibu', ortu(a.ibu, a.ibuStatus, a.tglWafatIbu)],
    ['Wali', [a.wali, a.hubWali && `(${a.hubWali})`].filter(Boolean).join(' ')], ['HP wali', a.hpWali], ['Pekerjaan wali', a.kerjaWali],
    ['Penghasilan wali', a.penghasilanWali && rp(a.penghasilanWali) + '/bulan']]);
  blok('Pendidikan', [['Jenjang', [a.jenjang, a.kelas && 'kelas ' + a.kelas].filter(Boolean).join(', ')], ['Sekolah', a.sekolah], ['Hafalan', a.hafalan], ['Prestasi', a.prestasi]]);
  blok('Kesehatan', [['Golongan darah', a.goldar], ['Riwayat kesehatan', a.kesehatan], ['Kebutuhan khusus', a.kebutuhan]]);
  blok('Program Binaan', [['Mulai dibina', a.tglMasuk && fmtTgl(a.tglMasuk)], ['Status binaan', BINAAN[a.binaan || 'aktif']],
    ['Santunan rutin', a.santunanRutin && rp(a.santunanRutin) + '/bulan'], ['Catatan', a.catatan]]);
  const ps = pantauAnak(a.id);
  d.judulBagian(`Riwayat Perkembangan (${ps.length})`);
  if (ps.length) d.tabel([{ h: 'Tanggal', w: 0.14 }, { h: 'Jenis', w: 0.15 }, { h: 'Nilai', w: 0.16 }, { h: 'Catatan', w: 0.55 }],
    ps.map((p) => [fmtTanggal(p.tanggal) + ' ' + p.tanggal.slice(0, 4), jenisP(p.jenis).nama, p.nilai || '-', p.isi]));
  else d.teks('Belum ada catatan.', { size: 9 });
  const ss = santunanAnak(a.id);
  d.judulBagian(`Santunan Diterima (${ss.length})`);
  if (ss.length) d.tabel([{ h: 'Tanggal', w: 0.18 }, { h: 'Pos / rincian', w: 0.42 }, { h: 'Catatan', w: 0.2 }, { h: 'Jumlah', w: 0.2, a: 'r' }],
    ss.map((t) => [fmtTgl(t.tanggal), (rinc(t.kategori, t.rincian) || kat(t.kategori)).nama, t.catatan || '', rp(t.jumlah)]), { total: ['', '', 'Total', rp(sum(ss))] });
  else d.teks('Belum ada santunan tercatat.', { size: 9 });
  return d.blob();
}
const namaFile = (s) => slug(s).slice(0, 40);

/* ---------- Backup / restore / CSV khusus data anak ---------- */
function yBackup() {
  const isi = { jenis: 'attaawun-yatim', versi: 1, dibuat: new Date().toISOString(), yatim: yList(), pantau: pList() };
  unduh(`yatim-attaawun-${localDate()}.json`, JSON.stringify(isi, null, 2), 'application/json');
}
async function yRestore(file) {
  if (!guardUbah()) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.yatim) || !validYatim(d)) throw new Error('format');
    const pantau = Array.isArray(d.pantau) ? d.pantau : [];
    const baru = d.yatim.filter((a) => !anak(a.id)).length;
    if (!confirm(`Pulihkan ${d.yatim.length} data anak dan ${pantau.length} catatan?\n\n${baru} anak baru ditambahkan, ${d.yatim.length - baru} anak yang sudah ada diganti dengan versi di file. Data keuangan tidak berubah.`)) return;
    d.yatim.forEach((a) => { const i = yList().findIndex((x) => String(x.id) === String(a.id)); if (i >= 0) yList()[i] = a; else yList().push(a); });
    pantau.forEach((p) => { const i = pList().findIndex((x) => String(x.id) === String(p.id)); if (i >= 0) pList()[i] = p; else pList().push(p); });
    save(); render(); toast('Data anak dipulihkan ✓');
  } catch (e) { toast('File backup data anak tidak valid'); }
}
function yExcel(rows = yFilterRows()) {
  if (!rows.length) return toast('Tidak ada data untuk diekspor');
  const kol = [
    ['No', (a, i) => i + 1, 5, true], ['Nama', 'nama', 28], ['Panggilan', 'panggilan', 12], ['L/P', 'jk', 5], ['Tempat Lahir', 'tempatLahir', 13],
    ['Tanggal Lahir', 'tglLahir', 12], ['Usia', (a) => (umurAnak(a) ? umurAnak(a).th : ''), 6, true], ['Umur', (a) => umurTeks(a), 8],
    ['Status', (a) => statusYatim(a), 11], ['NIK', 'nik', 18], ['No KK', 'noKK', 18], ['Ayah', 'ayah', 18], ['Status Ayah', 'ayahStatus', 10],
    ['Ibu', 'ibu', 18], ['Status Ibu', 'ibuStatus', 10], ['Wali', 'wali', 18], ['Hubungan Wali', 'hubWali', 12], ['HP Wali', 'hpWali', 15],
    ['Pekerjaan Wali', 'kerjaWali', 14], ['Penghasilan Wali', (a) => Number(a.penghasilanWali) || '', 14, true], ['Alamat', 'alamat', 40],
    ['Jenjang', 'jenjang', 12], ['Kelas', 'kelas', 7], ['Sekolah', 'sekolah', 20], ['Hafalan', 'hafalan', 14], ['Prestasi', 'prestasi', 20],
    ['Gol Darah', 'goldar', 8], ['Kesehatan', 'kesehatan', 20], ['Kebutuhan Khusus', 'kebutuhan', 16], ['Mulai Dibina', 'tglMasuk', 12],
    ['Status Binaan', (a) => BINAAN[a.binaan || 'aktif'], 13], ['Santunan Rutin', (a) => Number(a.santunanRutin) || '', 13, true],
    ['Total Santunan', (a) => sum(santunanAnak(a.id)) || '', 13, true], ['Pantauan Terakhir', (a) => { const p = pantauAnak(a.id)[0]; return p ? `${p.tanggal} ${jenisP(p.jenis).nama}: ${p.isi}` : ''; }, 36],
    ['Catatan', 'catatan', 40]];
  const blob = LK.xlsx({ sheet: 'Data Yatim', judul: `Data Yatim Binaan - Yayasan Attaawun (per ${fmtTgl(localDate())}, ${keteranganFilter()})`,
    kolom: kol.map(([h, , w, angka]) => ({ h, w, angka })),
    baris: rows.map((a, i) => kol.map(([, f]) => { const v = typeof f === 'function' ? f(a, i) : a[f]; return v ?? ''; })) });
  unduh(`data-yatim-${localDate()}.xlsx`, blob, blob.type);
}
function yCSV() {
  if (!yList().length) return toast('Belum ada data anak');
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
  const kol = [['Nama', 'nama'], ['Panggilan', 'panggilan'], ['L/P', 'jk'], ['Tempat Lahir', 'tempatLahir'], ['Tanggal Lahir', 'tglLahir'],
    ['Usia', (a) => (umurAnak(a) ? umurAnak(a).th : '')], ['Umur', (a) => umurTeks(a)], ['Status', (a) => statusYatim(a)], ['NIK', 'nik'], ['No KK', 'noKK'], ['Alamat', 'alamat'], ['Ayah', 'ayah'],
    ['Status Ayah', 'ayahStatus'], ['Ibu', 'ibu'], ['Status Ibu', 'ibuStatus'], ['Wali', 'wali'], ['Hubungan Wali', 'hubWali'], ['HP Wali', 'hpWali'],
    ['Pekerjaan Wali', 'kerjaWali'], ['Penghasilan Wali', 'penghasilanWali'], ['Jenjang', 'jenjang'], ['Kelas', 'kelas'], ['Sekolah', 'sekolah'],
    ['Hafalan', 'hafalan'], ['Prestasi', 'prestasi'], ['Gol Darah', 'goldar'], ['Kesehatan', 'kesehatan'], ['Kebutuhan Khusus', 'kebutuhan'],
    ['Mulai Dibina', 'tglMasuk'], ['Status Binaan', (a) => BINAAN[a.binaan || 'aktif']], ['Santunan Rutin', 'santunanRutin'],
    ['Total Santunan', (a) => sum(santunanAnak(a.id))], ['Catatan Terakhir', (a) => (pantauAnak(a.id)[0] || {}).isi || ''], ['Catatan', 'catatan']];
  const rows = [...yList()].sort((x, y) => x.nama.localeCompare(y.nama, 'id'))
    .map((a) => kol.map(([, f]) => q(typeof f === 'function' ? f(a) : a[f])).join(','));
  // NIK & No KK diawali tanda petik agar tidak diubah jadi angka ilmiah oleh Excel
  unduh(`data-anak-yatim-${localDate()}.csv`, '\ufeff' + [kol.map((k) => k[0]).join(','), ...rows].join('\n').replace(/"(\d{16})"/g, '"\'$1"'), 'text/csv');
}

/* ---------- Import CSV (format ekspor aplikasi, atau kolom serupa) ---------- */
function parseCSVTeks(text) {
  const t = String(text).replace(/^\ufeff/, '');
  const baris1 = t.split(/\r?\n/)[0] || '';
  const sep = (baris1.match(/;/g) || []).length > (baris1.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const KOL_IMPORT = {
  nama: ['nama', 'namalengkap', 'namaanak'], panggilan: ['panggilan', 'namapanggilan'], jk: ['lp', 'jk', 'jeniskelamin', 'kelamin'],
  tempatLahir: ['tempatlahir'], tglLahir: ['tanggallahir', 'tgllahir'], usia: ['usia', 'umurtahun'], umurTeks: ['umur'],
  nik: ['nik'], noKK: ['nokk', 'kk'], alamat: ['alamat'], rt: ['rt'], ayah: ['ayah', 'namaayah'], ayahStatus: ['statusayah'],
  ibu: ['ibu', 'namaibu'], ibuStatus: ['statusibu'], wali: ['wali', 'namawali'], hubWali: ['hubunganwali'],
  hpWali: ['hpwali', 'nohp', 'hp', 'nowa', 'contactperson', 'kontak', 'telepon'], kerjaWali: ['pekerjaanwali'], penghasilanWali: ['penghasilanwali'],
  jenjang: ['jenjang'], kelas: ['kelas'], pendidikan: ['pendidikan'], sekolah: ['sekolah', 'namasekolah'], hafalan: ['hafalan'], prestasi: ['prestasi'],
  goldar: ['goldarah', 'golongandarah'], kesehatan: ['kesehatan'], kebutuhan: ['kebutuhankhusus'], tglMasuk: ['mulaidibina'],
  binaan: ['statusbinaan'], santunanRutin: ['santunanrutin'], catatan: ['catatan', 'keterangan']
};
const tglISO = (s) => {
  const v = String(s || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};
const hpBersih = (s) => { const d = String(s || '').replace(/\D/g, ''); return !d ? '' : d.startsWith('62') ? '0' + d.slice(2) : d.startsWith('8') ? '0' + d : d; };
function jenjangDari(teks) {
  const t = String(teks || '').trim(), m = t.match(/kelas\s*(\d{1,2})/i);
  if (m) { const k = Number(m[1]); return { jenjang: k <= 6 ? 'SD/MI' : k <= 9 ? 'SMP/MTs' : 'SMA/SMK/MA', kelas: String(k) }; }
  if (/^(tk|paud|ra)\b/i.test(t)) return { jenjang: 'PAUD/TK' };
  const j = JENJANG.find((x) => x.toLowerCase() === t.toLowerCase());
  return j ? { jenjang: j } : t ? { sekolah: t } : {};
}
function barisKeAnak(r, hari) {
  const jkT = String(r.jk || '').toLowerCase().replace(/[^a-z]/g, '');
  const o = {
    nama: String(r.nama || '').trim().replace(/\s+/g, ' '), panggilan: (r.panggilan || '').trim(),
    jk: /^(l|laki|lakilaki|pria)$/.test(jkT) ? 'L' : /^(p|perempuan|wanita)$/.test(jkT) ? 'P' : '',
    tempatLahir: (r.tempatLahir || '').trim(), tglLahir: tglISO(r.tglLahir),
    nik: String(r.nik || '').replace(/\D/g, ''), noKK: String(r.noKK || '').replace(/\D/g, ''),
    alamat: (r.alamat || '').trim(), ayah: (r.ayah || '').trim(), ibu: (r.ibu || '').trim(),
    ayahStatus: /wafat|meninggal|alm/i.test(r.ayahStatus || '') ? 'wafat' : /hidup/i.test(r.ayahStatus || '') ? 'hidup' : '',
    ibuStatus: /wafat|meninggal|alm/i.test(r.ibuStatus || '') ? 'wafat' : /hidup/i.test(r.ibuStatus || '') ? 'hidup' : '',
    wali: (r.wali || '').trim(), hubWali: (r.hubWali || '').trim(), hpWali: hpBersih(r.hpWali), kerjaWali: (r.kerjaWali || '').trim(),
    penghasilanWali: Number(digits(r.penghasilanWali || '')) || 0, sekolah: (r.sekolah || '').trim(), hafalan: (r.hafalan || '').trim(),
    prestasi: (r.prestasi || '').trim(), goldar: String(r.goldar || '').trim().toUpperCase(), kesehatan: (r.kesehatan || '').trim(),
    kebutuhan: (r.kebutuhan || '').trim(), tglMasuk: tglISO(r.tglMasuk),
    binaan: Object.keys(BINAAN).find((k) => k === String(r.binaan || '').toLowerCase() || BINAAN[k].toLowerCase() === String(r.binaan || '').toLowerCase()) || 'aktif',
    santunanRutin: Number(digits(r.santunanRutin || '')) || 0, catatan: (r.catatan || '').trim()
  };
  const pd = r.jenjang ? jenjangDari(r.jenjang) : jenjangDari(r.pendidikan);
  if (pd.jenjang) o.jenjang = pd.jenjang;
  o.kelas = String(r.kelas || pd.kelas || '').trim();
  if (pd.sekolah && !o.sekolah) o.sekolah = pd.sekolah;
  if (r.rt && !/\bRT\b/i.test(o.alamat)) o.alamat = [o.alamat, `RT ${String(r.rt).trim().padStart(3, '0')}`].filter(Boolean).join(', ');
  if (!o.tglLahir) {
    const u = String(r.usia || '').trim() || (String(r.umurTeks || '').match(/(\d{1,2})\s*th/) || [])[1] || '';
    if (/^\d{1,2}$/.test(u)) { o.usia = Number(u); o.usiaPer = hari; }
  }
  if (!o.wali && o.ibu && o.ibuStatus !== 'wafat') { o.wali = o.ibu; o.hubWali = o.hubWali || 'Ibu'; }
  if (o.nik.length !== 16) delete o.nik;
  if (o.noKK.length !== 16) delete o.noKK;
  if (o.hpWali && !/^08\d{7,12}$/.test(o.hpWali)) o.hpWali = '';
  Object.keys(o).forEach((k) => { if (o[k] === '' || (o[k] === 0 && k !== 'usia')) delete o[k]; });
  return o;
}
async function yImportCSV(file) {
  if (!guardUbah()) return;
  let rows;
  try { rows = parseCSVTeks(await file.text()); } catch (e) { return toast('File CSV tidak bisa dibaca'); }
  if (rows.length < 2) return toast('CSV kosong');
  const hd = rows[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const ix = Object.fromEntries(Object.entries(KOL_IMPORT).map(([k, al]) => [k, hd.findIndex((h) => al.includes(h))]).filter(([, i]) => i >= 0));
  if (ix.nama === undefined) return toast('Kolom "Nama" tidak ditemukan di baris pertama CSV');
  const hari = localDate(), now = new Date().toISOString();
  let baru = 0, ganti = 0; const lewat = [];
  const hasil = [];
  rows.slice(1).forEach((r, i) => {
    const mentah = Object.fromEntries(Object.entries(ix).map(([k, j]) => [k, r[j] || '']));
    const o = barisKeAnak(mentah, hari);
    if (!o.nama || o.nama.length < 2) { if (r.some((x) => x.trim())) lewat.push(`baris ${i + 2}: nama kosong`); return; }
    const ada = (o.nik && yList().find((a) => a.nik === o.nik)) ||
      yList().find((a) => a.nama.toLowerCase() === o.nama.toLowerCase() && (!o.tglLahir || !a.tglLahir || a.tglLahir === o.tglLahir));
    hasil.push([o, ada]);
    if (ada) ganti++; else baru++;
  });
  if (!hasil.length) return toast('Tidak ada data anak yang bisa di-import');
  if (!confirm(`Import ${hasil.length} data anak dari ${file.name}?\n\n${baru} anak baru, ${ganti} anak yang sudah ada diperbarui (kolom kosong di CSV tidak menghapus data lama).` +
    (lewat.length ? `\n${lewat.length} baris dilewati (${lewat.slice(0, 3).join('; ')}${lewat.length > 3 ? '; ...' : ''}).` : ''))) return;
  hasil.forEach(([o, ada]) => {
    if (ada) { Object.assign(ada, o, { diubah: now }); if (o.tglLahir) { delete ada.usia; delete ada.usiaPer; } }
    else yList().push({ id: newId(), ...o, dibuat: now, diubah: now });
  });
  save(); render();
  toast(`Import selesai ✓ ${baru} baru, ${ganti} diperbarui`);
}

/* ---------- Tautan santunan di form transaksi ---------- */
function yatimFormSync(yid) {
  const w = $('yatimWrap');
  if (!w) return;
  const k = (document.querySelector('input[name="kat"]:checked') || {}).value;
  const show = jenisForm() === 'out' && POS_ANAK.includes(k) && yList().length > 0;
  w.hidden = !show;
  if (yid !== undefined) {
    const list = [...yList()].filter((a) => (a.binaan || 'aktif') === 'aktif' || String(a.id) === String(yid)).sort((x, y) => x.nama.localeCompare(y.nama, 'id'));
    $('yatimSel').innerHTML = '<option value="">- Tidak untuk anak tertentu -</option>' +
      list.map((a) => `<option value="${a.id}" ${String(a.id) === String(yid) ? 'selected' : ''}>${esc(a.nama)} · ${statusYatim(a)}</option>`).join('');
  }
}
const yatimFormValue = () => { const w = $('yatimWrap'); return w && !w.hidden && $('yatimSel').value ? Number($('yatimSel').value) || $('yatimSel').value : ''; };

/* ---------- Event ---------- */
if ($('tab-yatim')) {
  $('yQ').addEventListener('input', () => { yState.q = $('yQ').value.trim(); renderYatim(); });
  $('yF').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b) { yState.st = b.dataset.st; renderYatim(); } });
  $('yBinaan').addEventListener('change', () => { yState.binaan = $('yBinaan').value; renderYatim(); });
  $('ySort').addEventListener('change', () => { yState.sort = $('ySort').value; renderYatim(); });
  $('btnYBackup').onclick = yBackup;
  $('btnYRestore').onclick = () => $('yRestoreIn').click();
  $('yRestoreIn').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) yRestore(f); };
  $('btnYCsv').onclick = yCSV;
  $('btnYImport').onclick = () => guardUbah() && $('yImportIn').click();
  $('yImportIn').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) yImportCSV(f); };
  $('btnYPdf').onclick = () => { const r = yFilterRows(); if (!r.length) return toast('Tidak ada data untuk diekspor'); unduh(`data-yatim-${localDate()}.pdf`, pdfDaftar(r), 'application/pdf'); };
  $('btnYXlsx').onclick = () => yExcel();
  $('btnYShare').onclick = () => { if (!yList().length) return toast('Belum ada data anak'); bagikanTeks('Monitoring Anak Yatim', teksRingkasan()); };
  $('ovY').addEventListener('click', (e) => { if (e.target === $('ovY')) yClose(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('ovY').classList.contains('show')) yClose();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.y-item, .y-log, tr[data-yid]')) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-stop]')) return;   // tautan WA di tabel
    if (e.target.closest('[data-yimport]')) return guardUbah() && $('yImportIn').click();
    const t = e.target.closest('[data-yadd],[data-yid],[data-yclose],[data-yback],[data-yedit],[data-ydel],[data-ypantau],[data-pid],[data-pdel],[data-yshare],[data-ypdf],[data-ynik]');
    if (!t) return;
    const d = t.dataset;
    if ('yadd' in d) yForm();
    else if (d.yid) yDetail(d.yid);
    else if ('yclose' in d) yClose();
    else if (d.yback) yDetail(d.yback.split(':')[1]);
    else if (d.yedit) yForm(d.yedit);
    else if (d.ydel) yHapus(d.ydel);
    else if (d.ypantau) yPantauForm(d.ypantau);
    else if (d.pid) yPantauForm(yOpen, d.pid);
    else if (d.pdel) yPantauHapus(d.pdel);
    else if (d.yshare) { const a = anak(d.yshare); if (a) bagikanTeks('Profil ' + a.nama, teksProfil(a)); }
    else if (d.ypdf) { const a = anak(d.ypdf); if (a) unduh(`profil-${namaFile(a.nama)}.pdf`, pdfProfil(a), 'application/pdf'); }
    else if ('ynik' in d) { yNikShow = !yNikShow; yDetail(yOpen); }
  });
  $('katGrid').addEventListener('change', () => yatimFormSync());
  document.querySelectorAll('input[name="jenis"]').forEach((r) => r.addEventListener('change', () => yatimFormSync()));
  // app.js bisa sudah merender sebelum file ini dimuat
  if (db) renderYatim();
}
