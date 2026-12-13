'use strict';
// Attaawun Apps - admin: Program donasi (kampanye) & verifikasi Donasi masuk. Dimuat setelah admin.js.
const PROG_NAMA = { pendidikan: 'Pendidikan', santunan: 'Santunan Yatim & Dhuafa', pembangunan: 'Pembangunan', dakwah: 'Dakwah', kemanusiaan: 'Kemanusiaan', zakat: 'Zakat' };
const POS_NAMA = { infaq: 'Infaq & Sedekah', zakat: 'Zakat', wakaf: 'Wakaf', 'donatur-tetap': 'Donatur Tetap', hibah: 'Hibah & Sponsor', 'masuk-lain': 'Pemasukan Lain' };
const JENIS_NAMA = { 'zakat-maal': 'Zakat Maal', 'zakat-profesi': 'Zakat Penghasilan', 'zakat-fitrah': 'Zakat Fitrah', infaq: 'Infaq', sedekah: 'Sedekah', wakaf: 'Wakaf', kampanye: 'Donasi Program' };
const rpA = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const angkaA = (s) => Number(String(s ?? '').replace(/\D/g, '')) || 0;
const fmtA = (n) => (n ? Number(n).toLocaleString('id-ID') : '');
const D = { program: [], donasi: [], boleh: false, f: { st: 'menunggu', q: '' } };

async function muatDonasi() {
  const [k, d] = await Promise.all([api('/admin/kampanye'), api('/admin/donasi')]);
  D.program = k.items; D.donasi = d.list; D.boleh = d.bolehVerifikasi;
  renderProgram(); renderDonasiList();
}

/* =================== PROGRAM =================== */
function renderProgram() {
  $('pgList').innerHTML = D.program.length ? [...D.program].sort((a, b) => (b.status === 'aktif') - (a.status === 'aktif') || b.dibuat - a.dibuat).map((k) => `
    <div class="row" data-act="progEdit" data-id="${k.id}" role="button" tabindex="0">
      <div class="th">${k.cover ? `<img src="${API}/file/${k.cover}" alt="" loading="lazy">` : '🎯'}</div>
      <div class="mid"><div class="t">${k.unggulan ? '⭐ ' : ''}${esc(k.judul)}</div>
        <small>${esc(PROG_NAMA[k.program] || k.program)} · ${rpA(k.terkumpul)}${k.target ? ` dari ${rpA(k.target)} (${k.persen}%)` : ''} · ${k.nDonasi} donatur</small>
        <div class="prog-bar" style="margin-top:6px"><i style="width:${k.target ? Math.max(2, k.persen) : 100}%"></i></div></div>
      <div class="side"><span class="badge ${k.status === 'aktif' ? '' : k.status === 'draft' ? 'draft' : 'off'}">${k.status === 'aktif' ? (k.berakhir ? 'Berakhir' : 'Aktif') : k.status === 'draft' ? 'Draft' : 'Selesai'}</span></div></div>`).join('')
    : '<div class="empty"><b>🎯</b>Belum ada program. Buat program seperti "Beasiswa Santri Yatim" atau "Santunan Ramadhan".</div>';
}
function progForm(id) {
  const k = D.program.find((x) => x.id === id) || { program: 'santunan', status: 'draft', pos: 'infaq', nominalPilihan: [50000, 100000, 250000, 500000], media: [] };
  kMedia = (k.media || []).map((m) => ({ ...m })); kCover = k.cover || '';
  sheet(`${head(k.id ? 'Ubah Program' : 'Program Donasi Baru')}
  <form id="fProg" novalidate><div class="fgrid">
    ${fld('pfJudul', 'Judul program *', k.judul, 'maxlength="140" required placeholder="mis. Beasiswa 59 Santri Yatim 2027"')}
    ${sel('pfProg', 'Kategori', Object.entries(PROG_NAMA), k.program)}
    ${fld('pfTarget', 'Target dana (Rp, 0 = tanpa target)', fmtA(k.target), 'inputmode="numeric" data-rp')}
    ${fld('pfSelesai', 'Batas waktu (kosong = tanpa batas)', k.selesai, 'type="date"')}
    ${sel('pfPos', 'Masuk ke pos keuangan', Object.entries(POS_NAMA), k.pos)}
    ${sel('pfSt', 'Status', [['draft', 'Draft (belum tampil)'], ['aktif', 'Aktif (menerima donasi)'], ['selesai', 'Selesai (tampil, tidak menerima)']], k.status)}
    ${fld('pfPen', 'Penerima manfaat', k.penerima, 'maxlength="120" placeholder="mis. 59 anak yatim binaan RW 06"')}
    ${fld('pfNom', 'Pilihan nominal (pisahkan koma)', (k.nominalPilihan || []).map(fmtA).join(', '), 'placeholder="50.000, 100.000, 250.000"')}
    ${area('pfRingkas', 'Ringkasan (tampil di kartu)', k.ringkas, 2, 'maxlength="300"')}
    ${area('pfIsi', 'Cerita program', k.isi, 8, 'maxlength="20000" placeholder="Latar belakang, rencana penggunaan dana, dan laporan. Paragraf dipisah baris kosong."')}
    ${fld('pfAwal', 'Dana terkumpul sebelumnya / offline (Rp)', fmtA(k.terkumpulAwal), 'inputmode="numeric" data-rp')}
    ${fld('pfDAwal', 'Jumlah donatur sebelumnya', k.donaturAwal || '', 'inputmode="numeric"')}
    <label class="chk wide"><input type="checkbox" id="pfUng" ${k.unggulan ? 'checked' : ''}> ⭐ Tampilkan sebagai program pilihan di beranda</label>
    <div class="f wide"><span>Foto program (foto pertama/⭐ jadi sampul)</span>
      <label class="drop" id="drop">📷 Ketuk untuk pilih foto, atau seret ke sini<input type="file" id="kfFile" accept="image/*" multiple hidden></label>
      <div class="up-list" id="upList"></div></div>
  </div>
  <div class="sa">${k.id ? `<button type="button" class="btn danger" data-act="progHapus" data-id="${k.id}">Hapus</button>
    ${k.status !== 'draft' ? `<a class="btn g" href="/media/#/program/${encodeURIComponent(k.slug)}" target="_blank" rel="noopener">👁</a>` : ''}` : ''}
    <button type="submit" class="btn p">💾 Simpan</button></div></form>`);
  $('fProg').querySelectorAll('[data-rp]').forEach((i) => i.addEventListener('input', () => { i.value = fmtA(angkaA(i.value)); }));
  pasangUnggah();
  $('fProg').onsubmit = coba(async (e) => {
    e.preventDefault();
    if (kMedia.some((m) => !m.id)) return toast('Tunggu unggahan selesai');
    const b = { judul: $('pfJudul').value, program: $('pfProg').value, target: angkaA($('pfTarget').value), selesai: $('pfSelesai').value, pos: $('pfPos').value,
      status: $('pfSt').value, penerima: $('pfPen').value, ringkas: $('pfRingkas').value, isi: $('pfIsi').value, terkumpulAwal: angkaA($('pfAwal').value),
      donaturAwal: angkaA($('pfDAwal').value), unggulan: $('pfUng').checked, cover: kCover,
      nominalPilihan: $('pfNom').value.split(',').map(angkaA).filter(Boolean), media: kMedia.filter((m) => m.type.startsWith('image/')).map(({ id, type, ket }) => ({ id, type, ket })) };
    await api('/admin/kampanye' + (k.id ? '/' + k.id : ''), { method: k.id ? 'PUT' : 'POST', body: b });
    tutup(); await muatDonasi(); toast(b.status === 'aktif' ? 'Program tersimpan & tayang ✓' : 'Program tersimpan ✓');
  });
}
// unggah foto: pakai kotak unggah & daftar file yang sama dengan form konten
function pasangUnggah() {
  renderUp();
  $('kfFile').onchange = (e) => { unggah([...e.target.files]); e.target.value = ''; };
  const dr = $('drop');
  dr.addEventListener('dragover', (e) => { e.preventDefault(); dr.classList.add('hover'); });
  dr.addEventListener('dragleave', () => dr.classList.remove('hover'));
  dr.addEventListener('drop', (e) => { e.preventDefault(); dr.classList.remove('hover'); unggah([...e.dataTransfer.files]); });
  $('upList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-up]'); if (!b) return;
    const m = kMedia.find((x) => x.id === b.dataset.id); if (!m) return;
    if (b.dataset.up === 'cover') kCover = m.id;
    if (b.dataset.up === 'hapus') { kMedia = kMedia.filter((x) => x !== m); if (kCover === m.id) kCover = ''; }
    if (b.dataset.up === 'kiri') { const i = kMedia.indexOf(m); if (i > 0) [kMedia[i - 1], kMedia[i]] = [kMedia[i], kMedia[i - 1]]; }
    renderUp();
  });
  $('upList').addEventListener('input', (e) => { const i = e.target.closest('[data-ket]'); if (i) { const m = kMedia.find((x) => x.id === i.dataset.ket); if (m) m.ket = i.value; } });
}
const hapusProg = coba(async (id) => {
  const k = D.program.find((x) => x.id === id);
  if (!k || !confirm(`Hapus program "${k.judul}"?`)) return;
  await api('/admin/kampanye/' + id, { method: 'DELETE' });
  tutup(); await muatDonasi(); toast('Program dihapus');
});

/* =================== DONASI =================== */
const stNama = { menunggu: '⏳ Menunggu', lunas: '✅ Diterima', batal: '✖ Batal' };
function terfilterD() {
  const q = D.f.q.toLowerCase();
  return D.donasi.filter((d) => (D.f.st === 'semua' || d.status === D.f.st) &&
    (!q || [d.kode, d.nama, d.hp, d.kampanye, d.jenisNama, String(d.total)].some((v) => String(v || '').toLowerCase().includes(q))));
}
function renderDonasiList() {
  const all = D.donasi, lunas = all.filter((d) => d.status === 'lunas');
  const bln = new Date().toISOString().slice(0, 7);
  $('dnStat').innerHTML = `<div class="dn-s"><small>Menunggu verifikasi</small><b>${all.filter((d) => d.status === 'menunggu').length}</b></div>
    <div class="dn-s"><small>Diterima bulan ini</small><b>${rpA(lunas.filter((d) => new Date(d.lunasPada).toISOString().slice(0, 7) === bln).reduce((s, d) => s + d.total, 0))}</b></div>
    <div class="dn-s"><small>Total diterima</small><b>${rpA(lunas.reduce((s, d) => s + d.total, 0))}</b></div>
    <div class="dn-s"><small>Zakat diterima</small><b>${rpA(lunas.filter((d) => d.jenis.startsWith('zakat')).reduce((s, d) => s + d.total, 0))}</b></div>`;
  document.querySelectorAll('#dnF button').forEach((b) => b.classList.toggle('on', b.dataset.st === D.f.st));
  const list = terfilterD();
  $('dnInfo').textContent = `${list.length} donasi${D.boleh ? '' : ' · akun Anda hanya bisa melihat (verifikasi oleh admin/bendahara)'}`;
  $('dnList').innerHTML = list.length ? list.map((d) => `<div class="row" data-act="dnBuka" data-id="${d.id}" role="button" tabindex="0">
    <div class="th">${d.jenis.startsWith('zakat') ? '🕋' : d.jenis === 'wakaf' ? '🕌' : d.jenis === 'kampanye' ? '🎯' : '🤲'}</div>
    <div class="mid"><div class="t">${esc(d.namaTampil)}${d.anonim && d.nama ? ` <small style="display:inline">(${esc(d.nama)})</small>` : ''} · ${rpA(d.total)}</div>
      <small>${esc(d.kode)} · ${esc(d.kampanye || d.jenisNama)} · ${d.metode === 'qris' ? 'QRIS' : d.metode === 'transfer' ? 'Transfer' : 'Tunai'} · ${esc(new Date(d.dibuat).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small></div>
    <div class="side"><span class="badge ${d.status === 'lunas' ? '' : d.status === 'batal' ? 'off' : 'draft'}">${stNama[d.status]}</span></div></div>`).join('')
    : '<div class="empty"><b>💳</b>Tidak ada donasi di daftar ini.</div>';
}
function dnBuka(id) {
  const d = D.donasi.find((x) => x.id === id); if (!d) return;
  const wa = d.hp ? `https://wa.me/${d.hp}?text=${encodeURIComponent(`Assalamu'alaikum ${d.nama || 'Bapak/Ibu'}, terima kasih atas ${d.jenisNama.toLowerCase()} sebesar ${rpA(d.total)} (kode ${d.kode})${d.status === 'lunas' ? ' yang sudah kami terima. Bukti donasi: ' + location.origin + '/media/#/status/' + d.kode : '. Kami menunggu konfirmasi pembayarannya.'}\n\nJazaakumullahu khairan. 🤲`)}` : '';
  const rz = d.rincianZakat ? Object.entries(d.rincianZakat).filter(([, v]) => v).map(([k, v]) => `${k}: ${typeof v === 'number' && v > 1000 ? rpA(v) : esc(v)}`).join(' · ') : '';
  sheet(`${head('Donasi ' + esc(d.kode))}
    <div class="dn-det">
      <div class="st-r"><span>Status</span><b>${stNama[d.status]}</b></div>
      <div class="st-r"><span>Jenis</span><b>${esc(d.kampanye || d.jenisNama)}</b></div>
      <div class="st-r"><span>Nominal + kode unik</span><b>${rpA(d.nominal)} + ${d.kodeUnik}</b></div>
      <div class="st-r tot"><span>Total harus masuk</span><b>${rpA(d.total)}</b></div>
      <div class="st-r"><span>Metode</span><b>${d.metode === 'qris' ? 'QRIS' : d.metode === 'transfer' ? 'Transfer bank' : 'Tunai'}</b></div>
      <div class="st-r"><span>Donatur</span><b>${esc(d.nama || '-')}${d.anonim ? ' (tampil Hamba Allah)' : ''}</b></div>
      <div class="st-r"><span>WhatsApp</span><b>${d.hp ? esc('0' + d.hp.replace(/^62/, '')) : '-'}</b></div>
      ${d.email ? `<div class="st-r"><span>Email</span><b>${esc(d.email)}</b></div>` : ''}
      ${d.jiwa ? `<div class="st-r"><span>Jiwa (fitrah)</span><b>${d.jiwa}</b></div>` : ''}
      ${d.doa ? `<p class="mut">💬 “${esc(d.doa)}”</p>` : ''}${rz ? `<p class="mut small">🧮 ${rz}</p>` : ''}
      <p class="mut small">Dibuat ${esc(new Date(d.dibuat).toLocaleString('id-ID'))}${d.lunasPada ? ` · diterima ${esc(new Date(d.lunasPada).toLocaleString('id-ID'))} oleh ${esc(d.oleh || '-')}` : ''}${d.trxId ? ' · sudah tercatat di Keuangan' : ''}</p>
      ${D.boleh ? `<label class="f"><span>Tanggal dana masuk</span><input type="date" id="dnTgl" value="${esc(d.tanggalLunas || new Date().toISOString().slice(0, 10))}"></label>` : ''}
    </div>
    <div class="sa">${wa ? `<a class="btn wa" href="${esc(wa)}" target="_blank" rel="noopener">💬</a>` : ''}
      ${D.boleh && d.status !== 'batal' ? `<button class="btn danger" data-act="dnSet" data-id="${d.id}" data-st="batal">Batalkan</button>` : ''}
      ${D.boleh && d.status === 'batal' ? `<button class="btn s" data-act="dnSet" data-id="${d.id}" data-st="menunggu">Buka lagi</button>` : ''}
      ${D.boleh && d.status !== 'lunas' ? `<button class="btn p" data-act="dnSet" data-id="${d.id}" data-st="lunas">✅ Dana sudah masuk</button>` : ''}</div>`);
}
const dnSet = coba(async (id, status) => {
  const d = D.donasi.find((x) => x.id === id);
  if (status === 'lunas' && !confirm(`Pastikan dana ${rpA(d.total)} sudah masuk di mutasi ${d.metode === 'qris' ? 'QRIS' : 'rekening'}.\n\nDonasi akan tampil di program & otomatis dicatat sebagai pemasukan di Keuangan.`)) return;
  if (status === 'batal' && !confirm(d.status === 'lunas' ? 'Batalkan donasi yang sudah diterima? Catatan pemasukannya di Keuangan ikut dihapus.' : 'Batalkan donasi ini?')) return;
  await api('/admin/donasi/' + id, { method: 'PUT', body: { status, tanggal: $('dnTgl') ? $('dnTgl').value : '' } });
  tutup(); await muatDonasi(); toast(status === 'lunas' ? 'Donasi diterima & tercatat di Keuangan ✓' : 'Status diperbarui');
});
function dnTunai() {
  sheet(`${head('Catat Donasi Tunai / Offline')}<form id="fTunai" novalidate><div class="fgrid">
    ${sel('tnJenis', 'Jenis', [['', '- Pilih -'], ...Object.entries(JENIS_NAMA).filter(([k]) => k !== 'kampanye'), ...D.program.filter((k) => k.status !== 'draft').map((k) => ['p:' + k.id, '🎯 ' + k.judul])], '')}
    ${fld('tnNom', 'Nominal (Rp) *', '', 'inputmode="numeric" data-rp')}
    ${fld('tnNama', 'Nama donatur (kosong = Hamba Allah)', '', 'maxlength="80"')}
    ${fld('tnHp', 'No. WhatsApp (opsional)', '', 'inputmode="tel" maxlength="18"')}
    ${sel('tnMet', 'Diterima lewat', [['tunai', 'Tunai / kotak amal'], ['transfer', 'Transfer (tanpa kode unik)'], ['qris', 'QRIS']], 'tunai')}
    ${fld('tnTgl', 'Tanggal', new Date().toISOString().slice(0, 10), 'type="date"')}
    ${area('tnDoa', 'Catatan / doa', '', 2, 'maxlength="300"')}
  </div><div class="sa"><button type="submit" class="btn p">💾 Simpan sebagai diterima</button></div></form>`);
  $('tnNom').addEventListener('input', () => { $('tnNom').value = fmtA(angkaA($('tnNom').value)); });
  $('fTunai').onsubmit = coba(async (e) => {
    e.preventDefault();
    const j = $('tnJenis').value; if (!j) return toast('Pilih jenis donasi');
    const b = { jenis: j.startsWith('p:') ? 'kampanye' : j, kampanyeId: j.startsWith('p:') ? j.slice(2) : '', nominal: angkaA($('tnNom').value), nama: $('tnNama').value.trim(),
      hp: $('tnHp').value, metode: $('tnMet').value, tanggal: $('tnTgl').value, doa: $('tnDoa').value.trim() };
    await api('/admin/donasi', { method: 'POST', body: b });
    tutup(); await muatDonasi(); toast('Donasi dicatat & masuk ke Keuangan ✓');
  });
}
function dnExcel() {
  const list = terfilterD();
  if (!list.length) return toast('Tidak ada data untuk diekspor');
  const kol = [['Kode', 'kode', 12], ['Tanggal', (d) => new Date(d.dibuat).toLocaleString('id-ID'), 18], ['Status', (d) => ({ menunggu: 'Menunggu', lunas: 'Diterima', batal: 'Batal' })[d.status], 10],
    ['Jenis', 'jenisNama', 16], ['Program', 'kampanye', 28], ['Nama', 'nama', 22], ['Tampil', 'namaTampil', 16], ['No. WA', (d) => (d.hp ? '0' + d.hp.replace(/^62/, '') : ''), 15],
    ['Email', 'email', 20], ['Metode', 'metode', 9], ['Nominal', 'nominal', 13, true], ['Kode Unik', 'kodeUnik', 9, true], ['Total', 'total', 13, true],
    ['Tanggal Diterima', 'tanggalLunas', 13], ['Diverifikasi Oleh', 'oleh', 16], ['Doa / Catatan', 'doa', 36]];
  const blob = LK.xlsx({ sheet: 'Donasi', judul: `Donasi Online - ${S.crm.profil.nama || 'Yayasan Attaawun'} (per ${new Date().toLocaleDateString('id-ID')})`,
    kolom: kol.map(([h, , w, angka]) => ({ h, w, angka })), baris: list.map((d) => kol.map(([, f]) => (typeof f === 'function' ? f(d) : d[f]) ?? '')) });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `donasi-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
}

/* ---------- profil pembayaran & zakat ---------- */
function renderProfilBayar() {
  const p = S.crm.profil || {};
  $('prQris').value = p.qris || ''; $('prQrisNama').value = p.qrisNama || '';
  $('prEmas').value = fmtA(p.hargaEmas); $('prEmasTgl').value = p.tglHargaEmas || ''; $('prFitrah').value = fmtA(p.fitrah);
  const bank = (p.bank || []).concat([{}, {}, {}]).slice(0, Math.max(3, (p.bank || []).length + 1));
  $('prBank').innerHTML = bank.map((b, i) => `<div class="bank-row"><input data-bk="bank" placeholder="Bank (mis. BSI)" value="${esc(b.bank || '')}" maxlength="40">
    <input data-bk="norek" placeholder="No. rekening" inputmode="numeric" value="${esc(b.norek || '')}" maxlength="40"><input data-bk="an" placeholder="Atas nama" value="${esc(b.an || '')}" maxlength="80"></div>`).join('');
}
function bacaProfilBayar() {
  return { qris: $('prQris').value.trim(), qrisNama: $('prQrisNama').value.trim(), hargaEmas: angkaA($('prEmas').value), tglHargaEmas: $('prEmasTgl').value, fitrah: angkaA($('prFitrah').value),
    bank: [...document.querySelectorAll('#prBank .bank-row')].map((r) => ({ bank: r.querySelector('[data-bk=bank]').value, norek: r.querySelector('[data-bk=norek]').value, an: r.querySelector('[data-bk=an]').value })).filter((b) => b.bank && b.norek) };
}
['prEmas', 'prFitrah'].forEach((id) => $(id).addEventListener('input', () => { $(id).value = fmtA(angkaA($(id).value)); }));

/* ---------- aksi ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id;
  ({ progBaru: () => progForm(), progEdit: () => progForm(id), progHapus: () => hapusProg(id), dnBuka: () => dnBuka(id), dnSet: () => dnSet(id, b.dataset.st),
    dnTunai, dnExcel, dnMuat: () => muatDonasi().then(() => toast('Diperbarui ✓')).catch((x) => toast(x.message)) }[b.dataset.act] || (() => {}))();
});
$('dnF').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b) { D.f.st = b.dataset.st; renderDonasiList(); } });
$('dnQ').addEventListener('input', () => { D.f.q = $('dnQ').value.trim(); renderDonasiList(); });

/* ---------- akun donatur (admin saja) ---------- */
let AD = [];
async function muatAkunDonatur() { AD = (await api('/admin/donatur-akun')).list; renderAkunDonatur(); }
function renderAkunDonatur() {
  const q = ($('adQ').value || '').trim().toLowerCase();
  const list = AD.filter((a) => !q || [a.nama, a.hp, a.email].some((v) => String(v || '').toLowerCase().includes(q)));
  $('adList').innerHTML = list.length ? list.map((a) => `<div class="row" data-act="adEdit" data-id="${a.id}" role="button" tabindex="0"><div class="th">🙋</div>
    <div class="mid"><div class="t">${esc(a.nama)}</div><small>${esc(a.hp)}${a.email ? ' · ' + esc(a.email) : ''} · ${a.nDonasi} donasi · ${rpA(a.total)}</small></div>
    <div class="side">${a.aktif ? '' : '<span class="badge off">Nonaktif</span>'}</div></div>`).join('')
    : `<div class="empty"><b>🙋</b>${AD.length ? 'Tidak ada yang cocok.' : 'Belum ada donatur yang mendaftar.'}</div>`;
}
function adForm(id) {
  const a = AD.find((x) => x.id === id); if (!a) return;
  sheet(`${head('Akun Donatur')}
  <form id="fAd" novalidate autocomplete="off"><div class="fgrid">
    ${fld('adNama', 'Nama *', a.nama, 'maxlength="80" required')}
    ${fld('adHp', 'No. WhatsApp (tidak bisa diubah)', a.hp, 'disabled')}
    ${fld('adEmail', 'Email', a.email, 'maxlength="120" type="email"')}
    ${fld('adPw', 'Reset password (kosongkan bila tidak diganti)', '', 'type="password" autocomplete="new-password" maxlength="100"')}
    <label class="chk wide"><input type="checkbox" id="adAktif" ${a.aktif ? 'checked' : ''}> Akun aktif (bisa masuk)</label>
  </div><div class="sa"><button type="button" class="btn danger" data-act="adHapus" data-id="${a.id}">Hapus</button><button type="submit" class="btn p">💾 Simpan</button></div></form>`);
  $('fAd').onsubmit = coba(async (e) => {
    e.preventDefault();
    const b = { nama: $('adNama').value, email: $('adEmail').value, aktif: $('adAktif').checked };
    if ($('adPw').value) b.password = $('adPw').value;
    const d = await api('/admin/donatur-akun/' + id, { method: 'PUT', body: b });
    AD = AD.map((x) => (x.id === id ? { ...x, ...d } : x)); tutup(); renderAkunDonatur(); toast('Akun donatur diperbarui ✓');
  });
}
const adHapus = coba(async (id) => {
  const a = AD.find((x) => x.id === id);
  if (!a || !confirm(`Hapus akun ${a.nama}? Riwayat donasinya tetap tersimpan.`)) return;
  await api('/admin/donatur-akun/' + id, { method: 'DELETE' });
  AD = AD.filter((x) => x.id !== id); tutup(); renderAkunDonatur(); toast('Akun donatur dihapus');
});
$('adQ').addEventListener('input', renderAkunDonatur);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'adEdit') adForm(b.dataset.id); else if (b.dataset.act === 'adHapus') adHapus(b.dataset.id);
});
