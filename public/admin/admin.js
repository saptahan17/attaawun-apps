'use strict';
// Attaawun Apps - panel admin Media Syiar, Donatur, Template & Broadcast WhatsApp.
const $ = (id) => document.getElementById(id);
const API = '/api/media';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KAT = { dokumentasi: 'Dokumentasi Kegiatan', syiar: 'Syiar & Artikel', kajian: 'Kajian', pengumuman: 'Pengumuman', laporan: 'Laporan Penyaluran' };
const IKON = { dokumentasi: '📸', syiar: '📖', kajian: '🎙', pengumuman: '📢', laporan: '🧾' };
const SAPAAN = ['Bapak/Ibu', 'Bapak', 'Ibu', 'Saudara', 'Saudari', 'Kak', ''];
const KAT_D = { tetap: 'Tetap', insidental: 'Insidental', korporat: 'Korporat', lembaga: 'Lembaga' };
const PH = ['nama', 'sapaan', 'yayasan', 'judul', 'ringkasan', 'link', 'rekening', 'wa', 'tanggal'];
let MAX_FILE = 4.5 * 1024 * 1024;   // diperbarui dari server (/profil)
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fmtTgl = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const fmtHp = (h) => (h ? '0' + String(h).replace(/^62/, '') : '');
let S = { konten: [], crm: { donatur: [], template: [], broadcast: [], profil: {} } };
// Sesi bersama dengan aplikasi utama (js/akun.js)
const AUTH_KEY = 'attaawun-auth';
let AUTH = (() => { try { return JSON.parse(localStorage.getItem(AUTH_KEY)) || null; } catch { return null; } })();
let token = (AUTH && AUTH.token) || '';
let ME = null;
const PERAN = { admin: 'Admin', bendahara: 'Bendahara', media: 'Tim Media', pengurus: 'Pengurus (lihat saja)' };

/* ---------- utilitas ---------- */
let toastT;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
async function api(path, { method = 'GET', body, raw, headers = {} } = {}) {
  const h = { ...headers, authorization: 'Bearer ' + token };
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(API + path, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('Server media belum aktif. Buka halaman ini dari situs resminya (Vercel).');
  const d = await r.json();
  if (r.status === 401 && path !== '/login') { keluar(); throw new Error(d.error || 'Sesi berakhir'); }
  if (!r.ok) throw new Error(d.error || 'Gagal');
  return d;
}
const coba = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message); } };
function sheet(html) { $('sheet').innerHTML = html; $('ov').classList.add('show'); document.body.style.overflow = 'hidden'; $('sheet').scrollTop = 0; }
function tutup() { $('ov').classList.remove('show'); document.body.style.overflow = ''; }
$('ov').addEventListener('click', (e) => { if (e.target === $('ov')) tutup(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tutup(); });
const head = (j) => `<div class="sh"><h3>${j}</h3><button type="button" class="ib" data-act="tutup" aria-label="Tutup">✕</button></div>`;
const fld = (id, l, v, a = '') => `<label class="f"><span>${l}</span><input id="${id}" value="${esc(v ?? '')}" ${a}></label>`;
const area = (id, l, v, rows = 3, a = '') => `<label class="f wide"><span>${l}</span><textarea id="${id}" rows="${rows}" ${a}>${esc(v ?? '')}</textarea></label>`;
const sel = (id, l, opts, v) => `<label class="f"><span>${l}</span><select id="${id}">${opts.map(([k, n]) => `<option value="${esc(k)}" ${String(v ?? '') === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;

/* ---------- login ---------- */
$('fLogin').onsubmit = async (e) => {
  e.preventDefault();
  $('loginMsg').textContent = 'Memeriksa…';
  try {
    const d = await api('/login', { method: 'POST', body: { username: $('un').value.trim(), password: $('pw').value } });
    token = d.token; AUTH = { token, user: d.user, exp: Date.now() + d.berlaku * 3600e3 };
    localStorage.setItem(AUTH_KEY, JSON.stringify(AUTH)); $('pw').value = ''; $('loginMsg').textContent = '';
    await mulai();
  } catch (err) { $('loginMsg').textContent = err.message; }
};
function keluar() { token = ''; AUTH = null; localStorage.removeItem(AUTH_KEY); $('vApp').hidden = true; $('vLogin').hidden = false; tutup(); }
$('btnLogout').onclick = keluar;
async function mulai() {
  ME = await api('/admin/me');
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => { b.hidden = ['pengguna', 'akundonatur'].includes(b.dataset.tab) ? !ME.izin.users : !ME.izin.media; });
  $('vLogin').hidden = true; $('vApp').hidden = false;
  if (ME.izin.users) { await muatUsers(); muatAkunDonatur().catch((x) => toast(x.message)); }
  if (!ME.izin.media) {
    if (ME.izin.users) return keTab('pengguna');
    $('vApp').hidden = true; $('vLogin').hidden = false;
    $('loginMsg').innerHTML = `Akun ${esc(ME.nama)} (${esc(PERAN[ME.role])}) tidak punya akses admin. <a href="/">Kembali ke aplikasi</a>`;
    return;
  }
  const [k, c] = await Promise.all([api('/admin/konten'), api('/admin/crm')]);
  S.konten = k.items; S.crm = c;
  try { const p = await (await fetch(API + '/profil')).json(); if (p.maxFile) MAX_FILE = p.maxFile; } catch { /* pakai bawaan */ }
  $('vLogin').hidden = true; $('vApp').hidden = false;
  renderSemua();
  try { await muatDonasi(); renderProfilBayar(); } catch (x) { toast(x.message); }
  keTab('program');
}
function renderSemua() { renderKonten(); renderDonatur(); renderTemplate(); renderProfil(); renderBroadcastForm(); renderRiwayat(); }
document.getElementById('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + b.dataset.tab));
  window.scrollTo(0, 0);
});
const keTab = (t) => document.querySelector(`#tabs [data-tab="${t}"]`).click();

/* =================== KONTEN =================== */
$('kKat').innerHTML += Object.entries(KAT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
['kQ', 'kKat', 'kSt'].forEach((id) => $(id).addEventListener('input', renderKonten));
function renderKonten() {
  const q = $('kQ').value.trim().toLowerCase(), kat = $('kKat').value, st = $('kSt').value;
  const list = S.konten.filter((k) => (!kat || k.kategori === kat) && (!st || k.status === st) && (!q || k.judul.toLowerCase().includes(q)));
  $('kList').innerHTML = list.length ? list.map((k) => `<div class="row" data-act="kontenEdit" data-id="${k.id}" role="button" tabindex="0">
    <div class="th">${k.cover ? `<img src="${API}/file/${k.cover}" alt="" loading="lazy">` : IKON[k.kategori]}</div>
    <div class="mid"><div class="t">${esc(k.judul)}</div><small>${esc(KAT[k.kategori])} · ${esc(fmtTgl(k.tanggal))} · ${k.media.length} file${k.video ? ' · video' : ''}</small></div>
    <div class="side"><span class="badge ${k.status === 'draft' ? 'draft' : ''}">${k.status === 'terbit' ? 'Terbit' : 'Draft'}</span></div></div>`).join('')
    : `<div class="empty"><b>📸</b>${S.konten.length ? 'Tidak ada yang cocok.' : 'Belum ada konten. Tekan "＋ Konten baru".'}</div>`;
}
let kMedia = [], kCover = '';
function kontenForm(id) {
  const k = S.konten.find((x) => x.id === id) || { kategori: 'dokumentasi', tanggal: today(), status: 'draft', media: [] };
  kMedia = k.media.map((m) => ({ ...m })); kCover = k.cover || '';
  sheet(`${head(k.id ? 'Ubah Konten' : 'Konten Baru')}
  <form id="fKonten" novalidate><div class="fgrid">
    ${fld('kfJudul', 'Judul *', k.judul, 'maxlength="140" required')}
    ${sel('kfKat', 'Kategori *', Object.entries(KAT), k.kategori)}
    ${fld('kfTgl', 'Tanggal kegiatan *', k.tanggal, 'type="date" required')}
    ${fld('kfLok', 'Lokasi', k.lokasi, 'maxlength="120" placeholder="mis. Aula Pondok"')}
    ${area('kfRingkas', 'Ringkasan (tampil di kartu & broadcast)', k.ringkas, 2, 'maxlength="300"')}
    ${area('kfIsi', 'Isi / cerita kegiatan', k.isi, 8, 'maxlength="20000" placeholder="Paragraf dipisah baris kosong. *teks* untuk tebal."')}
    ${fld('kfVideo', 'Tautan video YouTube', k.video, 'inputmode="url" placeholder="https://youtu.be/..."')}
    ${sel('kfSt', 'Status', [['draft', 'Draft (belum tampil)'], ['terbit', 'Terbit (tampil di publik)']], k.status)}
    <div class="f wide"><span>Foto, video pendek (MP4), atau PDF · maks ${(MAX_FILE / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB per file</span>
      <label class="drop" id="drop">📷 Ketuk untuk pilih file, atau seret ke sini<input type="file" id="kfFile" accept="image/*,video/mp4,application/pdf" multiple hidden></label>
      <div class="up-list" id="upList"></div><p class="mut small">Ketuk ⭐ untuk jadikan foto sampul. Foto diperkecil otomatis sebelum diunggah.</p></div>
  </div>
  <div class="sa">${k.id ? `<button type="button" class="btn danger" data-act="kontenHapus" data-id="${k.id}">Hapus</button>` : ''}
    ${k.id && k.status === 'terbit' ? `<a class="btn g" href="/media/?id=${encodeURIComponent(k.slug)}" target="_blank" rel="noopener">👁</a>` : ''}
    <button type="submit" class="btn p">💾 Simpan</button></div></form>`);
  $('fKonten').dataset.id = k.id || '';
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
  $('fKonten').onsubmit = (e) => { e.preventDefault(); simpanKonten(); };
}
function renderUp() {
  $('upList').innerHTML = kMedia.map((m) => `<div class="up ${m.id === kCover ? 'cover' : ''}">
    <div class="pv">${m.id && m.type.startsWith('image/') ? `<img src="${m.prev || API + '/file/' + m.id}" alt="">` : m.type === 'video/mp4' ? '🎬' : m.type === 'application/pdf' ? '📄' : '⏳'}</div>
    ${m.prog != null ? `<i class="prog" style="width:${m.prog}%"></i>` : ''}
    ${m.id ? `<div class="acts">${m.type.startsWith('image/') ? `<button type="button" data-up="cover" data-id="${m.id}" aria-label="Jadikan sampul">⭐</button>` : ''}
      <button type="button" data-up="kiri" data-id="${m.id}" aria-label="Geser ke depan">←</button><button type="button" data-up="hapus" data-id="${m.id}" aria-label="Lepas">✕</button></div>
      <input data-ket="${m.id}" value="${esc(m.ket || '')}" placeholder="Keterangan" maxlength="200">` : ''}</div>`).join('');
}
// Perkecil foto (maks 1600 px, JPEG) agar cepat dibuka di HP dan muat batas unggah
function kecilkan(file, maks = 1600) {
  return new Promise((ok, gagal) => {
    if (file.type === 'image/gif') return ok(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maks / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
      c.toBlob((b) => (b ? ok(b) : gagal(new Error('foto'))), 'image/jpeg', 0.82);
    };
    img.onerror = () => gagal(new Error('Foto tidak bisa dibaca'));
    img.src = URL.createObjectURL(file);
  });
}
async function unggah(files) {
  for (const f of files) {
    const item = { id: '', type: f.type, ket: '', prog: 5 };
    kMedia.push(item); renderUp();
    try {
      const isImg = /^image\/(jpeg|png|webp|heic|heif)$/.test(f.type) || (f.type.startsWith('image/') && f.type !== 'image/gif');
      const blob = isImg ? await kecilkan(f) : f;
      const type = isImg ? 'image/jpeg' : f.type;
      if (!['image/jpeg', 'image/gif', 'image/png', 'image/webp', 'video/mp4', 'application/pdf'].includes(type)) throw new Error(`${f.name}: jenis file tidak didukung`);
      if (blob.size > MAX_FILE) throw new Error(`${f.name} terlalu besar (${(blob.size / 1048576).toFixed(1)} MB). Video panjang unggah ke YouTube.`);
      item.prog = 40; renderUp();
      const d = await api('/admin/upload', { method: 'POST', raw: blob, headers: { 'content-type': type, 'x-nama': encodeURIComponent(f.name.slice(0, 90)) } });
      Object.assign(item, { id: d.id, type: d.type, prog: null, prev: isImg ? URL.createObjectURL(blob) : '' });
      if (!kCover && type.startsWith('image/')) kCover = d.id;
    } catch (e) { kMedia = kMedia.filter((x) => x !== item); toast(e.message); }
    renderUp();
  }
}
const simpanKonten = coba(async () => {
  if (kMedia.some((m) => !m.id)) return toast('Tunggu unggahan selesai');
  const id = $('fKonten').dataset.id;
  const b = { judul: $('kfJudul').value, kategori: $('kfKat').value, tanggal: $('kfTgl').value, lokasi: $('kfLok').value, ringkas: $('kfRingkas').value,
    isi: $('kfIsi').value, video: $('kfVideo').value.trim(), status: $('kfSt').value, cover: kCover, media: kMedia.map(({ id, type, ket }) => ({ id, type, ket })) };
  const d = await api('/admin/konten' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: b });
  if (id) S.konten = S.konten.map((x) => (x.id === id ? d : x)); else S.konten.unshift(d);
  S.konten.sort((a, c) => c.tanggal.localeCompare(a.tanggal));
  tutup(); renderKonten(); renderBroadcastForm();
  toast(d.status === 'terbit' ? 'Tersimpan & terbit ✓' : 'Tersimpan sebagai draft ✓');
});
const hapusKonten = coba(async (id) => {
  const k = S.konten.find((x) => x.id === id);
  if (!k || !confirm(`Hapus "${k.judul}" beserta ${k.media.length} file-nya? Tindakan ini tidak bisa dibatalkan.`)) return;
  await api('/admin/konten/' + id, { method: 'DELETE' });
  S.konten = S.konten.filter((x) => x.id !== id); tutup(); renderKonten(); renderBroadcastForm(); toast('Konten dihapus');
});

/* =================== DONATUR =================== */
['dQ', 'dKat'].forEach((id) => $(id).addEventListener('input', renderDonatur));
const cariD = (d, q) => !q || [d.nama, d.hp, fmtHp(d.hp), d.kota, d.tag, d.catatan].some((v) => String(v || '').toLowerCase().includes(q));
function renderDonatur() {
  const q = $('dQ').value.trim().toLowerCase(), kat = $('dKat').value, D = S.crm.donatur;
  const list = D.filter((d) => (!kat || d.kategori === kat) && cariD(d, q)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  $('dInfo').textContent = `${D.length} donatur · ${D.filter((d) => d.aktif && d.optin).length} bisa menerima broadcast`;
  $('dList').innerHTML = list.length ? list.map((d) => `<div class="row" data-act="donaturEdit" data-id="${d.id}" role="button" tabindex="0">
    <div class="th">${d.kategori === 'korporat' || d.kategori === 'lembaga' ? '🏢' : '👤'}</div>
    <div class="mid"><div class="t">${esc([d.sapaan, d.nama].filter(Boolean).join(' '))}</div><small>${esc(fmtHp(d.hp))}${d.kota ? ' · ' + esc(d.kota) : ''}${d.tag ? ' · #' + esc(d.tag) : ''}</small></div>
    <div class="side"><span class="badge">${esc(KAT_D[d.kategori])}</span>${!d.aktif ? '<span class="badge off">Nonaktif</span>' : !d.optin ? '<span class="badge off">Tidak mau broadcast</span>' : ''}</div></div>`).join('')
    : `<div class="empty"><b>👥</b>${D.length ? 'Tidak ada yang cocok.' : 'Belum ada donatur. Tambah satu per satu atau import CSV.'}</div>`;
}
function donaturForm(id) {
  const d = S.crm.donatur.find((x) => x.id === id) || { sapaan: 'Bapak/Ibu', kategori: 'insidental', aktif: true, optin: true };
  sheet(`${head(d.id ? 'Ubah Donatur' : 'Donatur Baru')}
  <form id="fDon" novalidate><div class="fgrid">
    ${fld('dfNama', 'Nama *', d.nama, 'maxlength="80" required autocomplete="off"')}
    ${sel('dfSapaan', 'Sapaan', SAPAAN.map((s) => [s, s || '(tanpa sapaan)']), d.sapaan)}
    ${fld('dfHp', 'No. WhatsApp *', fmtHp(d.hp), 'inputmode="tel" maxlength="18" placeholder="08..." required')}
    ${sel('dfKat', 'Kategori', Object.entries(KAT_D), d.kategori)}
    ${fld('dfKota', 'Kota', d.kota, 'maxlength="60"')}
    ${fld('dfTag', 'Tag', d.tag, 'maxlength="60" placeholder="mis. alumni, jamaah-jumat"')}
    ${area('dfCat', 'Catatan', d.catatan, 2, 'maxlength="300"')}
    <label class="chk wide"><input type="checkbox" id="dfAktif" ${d.aktif ? 'checked' : ''}> Donatur aktif</label>
    <label class="chk wide"><input type="checkbox" id="dfOptin" ${d.optin ? 'checked' : ''}> Bersedia menerima broadcast WhatsApp</label>
  </div>
  <div class="sa">${d.id ? `<button type="button" class="btn danger" data-act="donaturHapus" data-id="${d.id}">Hapus</button>
    <a class="btn g" href="https://wa.me/${d.hp}" target="_blank" rel="noopener">💬</a>` : ''}<button type="submit" class="btn p">💾 Simpan</button></div></form>`);
  $('fDon').dataset.id = d.id || '';
  $('fDon').onsubmit = (e) => { e.preventDefault(); simpanDonatur(); };
}
const simpanDonatur = coba(async () => {
  const id = $('fDon').dataset.id;
  const b = { nama: $('dfNama').value, sapaan: $('dfSapaan').value, hp: $('dfHp').value, kategori: $('dfKat').value, kota: $('dfKota').value,
    tag: $('dfTag').value, catatan: $('dfCat').value, aktif: $('dfAktif').checked, optin: $('dfOptin').checked };
  const d = await api('/admin/donatur' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: b });
  if (id) S.crm.donatur = S.crm.donatur.map((x) => (x.id === id ? d : x)); else S.crm.donatur.push(d);
  tutup(); renderDonatur(); renderPenerima(); toast('Donatur tersimpan ✓');
});
const hapusDonatur = coba(async (id) => {
  const d = S.crm.donatur.find((x) => x.id === id);
  if (!d || !confirm(`Hapus donatur ${d.nama}?`)) return;
  await api('/admin/donatur/' + id, { method: 'DELETE' });
  S.crm.donatur = S.crm.donatur.filter((x) => x.id !== id); tutup(); renderDonatur(); renderPenerima(); toast('Donatur dihapus');
});
// CSV sederhana: dukung koma/titik koma & tanda kutip
function parseCSV(text) {
  const t = text.replace(/^\ufeff/, ''); const sep = (t.split('\n')[0].match(/;/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.filter((r) => r.some((x) => x.trim()));
  if (!clean.length) return [];
  const hd = clean[0].map((h) => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const kol = (names) => hd.findIndex((h) => names.includes(h));
  const ix = { nama: kol(['nama', 'name']), hp: kol(['hp', 'nohp', 'wa', 'nowa', 'whatsapp', 'telepon', 'phone']), sapaan: kol(['sapaan']),
    kategori: kol(['kategori']), kota: kol(['kota', 'city']), tag: kol(['tag']), catatan: kol(['catatan', 'keterangan']) };
  if (ix.nama < 0 || ix.hp < 0) throw new Error('Kolom "nama" dan "hp" wajib ada di baris pertama CSV');
  return clean.slice(1).map((r) => Object.fromEntries(Object.entries(ix).filter(([, i]) => i >= 0).map(([k, i]) => [k, (r[i] || '').trim().replace(/^'/, '')])))
    .map((o) => ({ ...o, kategori: (o.kategori || '').toLowerCase() }));
}
$('csvIn').onchange = coba(async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const rows = parseCSV(await f.text());
  if (!rows.length) return toast('CSV kosong');
  if (!confirm(`Import ${rows.length} baris donatur? Nomor yang sudah ada akan diperbarui.`)) return;
  const d = await api('/admin/donatur/import', { method: 'POST', body: { rows } });
  S.crm = await api('/admin/crm'); renderDonatur(); renderPenerima();
  alert(`Import selesai: ${d.tambah} baru, ${d.perbarui} diperbarui, ${d.nGagal} gagal.${d.gagal.length ? '\n\n' + d.gagal.join('\n') : ''}`);
});
function eksporCsv() {
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
  const rows = S.crm.donatur.map((d) => [d.nama, "'" + fmtHp(d.hp), d.sapaan, d.kategori, d.kota, d.tag, d.aktif ? 'ya' : 'tidak', d.optin ? 'ya' : 'tidak', d.catatan].map(q).join(','));
  const blob = new Blob(['\ufeffnama,hp,sapaan,kategori,kota,tag,aktif,bersedia_broadcast,catatan\n' + rows.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `donatur-attaawun-${today()}.csv`; a.click();
}

/* =================== TEMPLATE =================== */
function renderTemplate() {
  $('tList').innerHTML = S.crm.template.length ? S.crm.template.map((t) => `<div class="row" data-act="templateEdit" data-id="${t.id}" role="button" tabindex="0">
    <div class="th">📝</div><div class="mid"><div class="t">${esc(t.nama)}</div><small>${esc(t.isi.replace(/\n+/g, ' '))}</small></div></div>`).join('')
    : '<div class="empty"><b>📝</b>Belum ada template.</div>';
}
function templateForm(id) {
  const t = S.crm.template.find((x) => x.id === id) || {};
  sheet(`${head(t.id ? 'Ubah Template' : 'Template Baru')}
  <form id="fTpl" novalidate><div class="fgrid">
    ${fld('tfNama', 'Nama template *', t.nama, 'maxlength="60" required')}
    ${area('tfIsi', 'Isi pesan *', t.isi, 9, 'maxlength="3000"')}
    <div class="f wide"><span>Ketuk untuk menyisipkan</span><div class="ph" id="tfPh">${PH.map((p) => `<button type="button" data-ph="${p}">{${p}}</button>`).join('')}</div></div>
    <div class="f wide"><span>Pratinjau (contoh donatur)</span><div class="pv-wa" id="tfPv"></div></div>
  </div>
  <div class="sa">${t.id ? `<button type="button" class="btn danger" data-act="templateHapus" data-id="${t.id}">Hapus</button>` : ''}<button type="submit" class="btn p">💾 Simpan</button></div></form>`);
  $('fTpl').dataset.id = t.id || '';
  const pv = () => { $('tfPv').textContent = isiPesan($('tfIsi').value, contohDonatur(), S.konten.find((k) => k.status === 'terbit')); };
  pv(); $('tfIsi').addEventListener('input', pv);
  $('tfPh').onclick = (e) => { const b = e.target.closest('[data-ph]'); if (b) { sisip($('tfIsi'), `{${b.dataset.ph}}`); pv(); } };
  $('fTpl').onsubmit = coba(async (e) => {
    e.preventDefault();
    const id2 = $('fTpl').dataset.id;
    const d = await api('/admin/template' + (id2 ? '/' + id2 : ''), { method: id2 ? 'PUT' : 'POST', body: { nama: $('tfNama').value, isi: $('tfIsi').value } });
    if (id2) S.crm.template = S.crm.template.map((x) => (x.id === id2 ? d : x)); else S.crm.template.push(d);
    tutup(); renderTemplate(); renderBroadcastForm(); toast('Template tersimpan ✓');
  });
}
const hapusTemplate = coba(async (id) => {
  const t = S.crm.template.find((x) => x.id === id);
  if (!t || !confirm(`Hapus template "${t.nama}"?`)) return;
  await api('/admin/template/' + id, { method: 'DELETE' });
  S.crm.template = S.crm.template.filter((x) => x.id !== id); tutup(); renderTemplate(); renderBroadcastForm(); toast('Template dihapus');
});
function sisip(ta, s) { const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a; ta.value = ta.value.slice(0, a) + s + ta.value.slice(b); ta.focus(); ta.selectionStart = ta.selectionEnd = a + s.length; }

/* =================== PESAN & BROADCAST =================== */
const situs = () => (S.crm.profil.situs || location.origin).replace(/\/+$/, '');
const contohDonatur = () => S.crm.donatur[0] || { nama: 'Ahmad', sapaan: 'Bapak' };
// Isi kode {..} di template. Kode yang datanya kosong dibuang, spasi/baris ganda dirapikan.
function isiPesan(tpl, d, k) {
  const p = S.crm.profil || {};
  const nilai = { nama: d.nama, sapaan: d.sapaan, yayasan: p.nama || 'Yayasan Attaawun', judul: k ? k.judul : '', ringkasan: k ? k.ringkas || '' : '',
    link: k ? `${situs()}/media/?id=${encodeURIComponent(k.slug)}` : `${situs()}/media/`, rekening: p.rekening || '', wa: p.wa ? fmtHp(p.wa) : '', tanggal: fmtTgl(today()) };
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, key) => (key in nilai ? nilai[key] || '' : m))
    .replace(/[ \t]{2,}/g, ' ').replace(/ +([,.!?])/g, '$1').replace(/^[ \t]+|[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}
const waLink = (hp, teks) => `https://wa.me/${hp}?text=${encodeURIComponent(teks)}`;
let bPilih = new Set();
function renderBroadcastForm() {
  const tv = $('bTpl').value, kv = $('bKonten').value;
  $('bTpl').innerHTML = '<option value="">- Tulis sendiri -</option>' + S.crm.template.map((t) => `<option value="${t.id}">${esc(t.nama)}</option>`).join('');
  $('bKonten').innerHTML = '<option value="">- Tanpa konten -</option>' + S.konten.filter((k) => k.status === 'terbit').map((k) => `<option value="${k.id}">${esc(fmtTgl(k.tanggal))} · ${esc(k.judul)}</option>`).join('');
  if (S.crm.template.some((t) => t.id === tv)) $('bTpl').value = tv;
  if (S.konten.some((k) => k.id === kv)) $('bKonten').value = kv;
  $('bPh').innerHTML = PH.map((p) => `<button type="button" data-ph="${p}">{${p}}</button>`).join('');
  renderPenerima();
}
$('bTpl').onchange = () => { const t = S.crm.template.find((x) => x.id === $('bTpl').value); if (t) $('bPesan').value = t.isi; renderPv(); };
$('bKonten').onchange = renderPv; $('bPesan').addEventListener('input', renderPv);
$('bPh').onclick = (e) => { const b = e.target.closest('[data-ph]'); if (b) { sisip($('bPesan'), `{${b.dataset.ph}}`); renderPv(); } };
['bKat', 'bTag'].forEach((id) => $(id).addEventListener('input', renderPenerima));
const bisa = (d) => d.aktif && d.optin;
function terfilter() {
  const kat = $('bKat').value, q = $('bTag').value.trim().toLowerCase();
  return S.crm.donatur.filter((d) => (!kat || d.kategori === kat) && (!q || [d.tag, d.kota, d.nama].some((v) => String(v || '').toLowerCase().includes(q))))
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}
function renderPenerima() {
  const list = terfilter();
  bPilih = new Set([...bPilih].filter((id) => S.crm.donatur.some((d) => d.id === id && bisa(d))));
  $('bList').innerHTML = list.length ? list.map((d) => `<label class="pen ${bisa(d) ? '' : 'done'}"><input type="checkbox" data-pen="${d.id}" ${bPilih.has(d.id) ? 'checked' : ''} ${bisa(d) ? '' : 'disabled'} style="width:22px;height:22px;min-height:0">
    <div class="mid"><div class="t">${esc(d.nama)}</div><small class="mut">${esc(fmtHp(d.hp))} · ${esc(KAT_D[d.kategori])}${d.tag ? ' · #' + esc(d.tag) : ''}${bisa(d) ? '' : ' · tidak menerima broadcast'}</small></div></label>`).join('')
    : `<div class="empty"><b>👥</b>${S.crm.donatur.length ? 'Tidak ada donatur yang cocok dengan filter.' : 'Belum ada donatur. Tambahkan di tab Donatur.'}</div>`;
  $('bInfo').textContent = `${bPilih.size} dipilih dari ${list.filter(bisa).length} donatur yang bisa menerima`;
  renderPv();
}
$('bList').addEventListener('change', (e) => { const c = e.target.closest('[data-pen]'); if (!c) return; c.checked ? bPilih.add(c.dataset.pen) : bPilih.delete(c.dataset.pen); renderPenerima(); });
$('bAll').onclick = () => { terfilter().filter(bisa).forEach((d) => bPilih.add(d.id)); renderPenerima(); };
$('bNone').onclick = () => { bPilih.clear(); renderPenerima(); };
const kontenB = () => S.konten.find((k) => k.id === $('bKonten').value);
function renderPv() {
  const d = S.crm.donatur.find((x) => bPilih.has(x.id)) || contohDonatur();
  $('bPvNama').textContent = `Contoh untuk: ${d.nama}`;
  $('bPv').textContent = isiPesan($('bPesan').value, d, kontenB()) || '(pesan masih kosong)';
}
$('bMulai').onclick = coba(async () => {
  if ($('bPesan').value.trim().length < 5) return toast('Tulis isi pesan atau pilih template');
  if (!bPilih.size) return toast('Pilih minimal 1 penerima');
  const k = kontenB(), t = S.crm.template.find((x) => x.id === $('bTpl').value);
  const bc = await api('/admin/broadcast', { method: 'POST', body: { judul: k ? k.judul : t ? t.nama : 'Broadcast', pesan: $('bPesan').value,
    templateId: t ? t.id : '', kontenId: k ? k.id : '', penerima: [...bPilih] } });
  S.crm.broadcast.unshift(bc); renderRiwayat(); bukaKirim(bc.id);
  toast(`Daftar kirim dibuat: ${bc.penerima.length} donatur`);
});
let bAktif = null;
function bukaKirim(id) {
  bAktif = S.crm.broadcast.find((b) => b.id === id); if (!bAktif) return;
  $('bKirimCard').hidden = false; renderKirim(); $('bKirimCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function pesanUntuk(bc, pn) {
  const d = S.crm.donatur.find((x) => x.id === pn.id) || { nama: pn.nama, sapaan: '' };
  return isiPesan(bc.pesan, d, S.konten.find((k) => k.id === bc.kontenId));
}
function renderKirim() {
  const bc = bAktif, n = bc.penerima.length, sel = bc.penerima.filter((p) => p.status !== 'belum').length;
  $('bKirimJudul').textContent = `Kirim: ${bc.judul}`;
  $('bProg').style.width = (n ? (sel / n) * 100 : 0) + '%';
  $('bProgTxt').textContent = `${bc.penerima.filter((p) => p.status === 'terkirim').length} terkirim · ${bc.penerima.filter((p) => p.status === 'lewati').length} dilewati · ${n - sel} belum`;
  $('bNext').hidden = sel >= n;
  $('bKirim').innerHTML = bc.penerima.map((p) => `<div class="pen ${p.status !== 'belum' ? 'done' : ''}"><div class="mid"><div class="t">${esc(p.nama)}</div>
    <small class="mut">${esc(fmtHp(p.hp))} · ${p.status === 'terkirim' ? '✅ terkirim' : p.status === 'lewati' ? '⏭ dilewati' : 'belum'}</small></div>
    ${p.status === 'belum' ? `<button class="btn g sm" data-act="bLewati" data-id="${p.id}">Lewati</button>` : ''}
    <a class="btn wa sm" href="${esc(waLink(p.hp, pesanUntuk(bc, p)))}" target="_blank" rel="noopener" data-kirim="${p.id}">${p.status === 'terkirim' ? 'Ulang' : 'Kirim'}</a></div>`).join('');
}
const tandai = coba(async (donaturId, status) => {
  const bc = await api('/admin/broadcast/' + bAktif.id, { method: 'PUT', body: { donaturId, status } });
  S.crm.broadcast = S.crm.broadcast.map((x) => (x.id === bc.id ? bc : x)); bAktif = bc; renderKirim(); renderRiwayat();
});
$('bKirim').addEventListener('click', (e) => { const a = e.target.closest('[data-kirim]'); if (a) tandai(a.dataset.kirim, 'terkirim'); });
$('bNext').onclick = () => {
  const p = bAktif && bAktif.penerima.find((x) => x.status === 'belum'); if (!p) return;
  window.open(waLink(p.hp, pesanUntuk(bAktif, p)), '_blank', 'noopener'); tandai(p.id, 'terkirim');
};
function renderRiwayat() {
  const B = S.crm.broadcast;
  $('bRiwayat').innerHTML = B.length ? B.map((b) => {
    const ok = b.penerima.filter((p) => p.status === 'terkirim').length;
    return `<div class="row" data-act="bBuka" data-id="${b.id}" role="button" tabindex="0"><div class="th">📣</div>
      <div class="mid"><div class="t">${esc(b.judul)}</div><small>${esc(new Date(b.dibuat).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))} · ${ok}/${b.penerima.length} terkirim</small></div>
      <div class="side"><span class="badge ${ok < b.penerima.length ? 'draft' : ''}">${ok < b.penerima.length ? 'Lanjutkan' : 'Selesai'}</span></div></div>`;
  }).join('') : '<p class="mut">Belum ada broadcast.</p>';
}

/* =================== PROFIL =================== */
function renderProfil() {
  const p = S.crm.profil || {};
  $('prNama').value = p.nama || 'Yayasan Attaawun'; $('prWa').value = fmtHp(p.wa); $('prTag').value = p.tagline || ''; $('prAlamat').value = p.alamat || '';
  $('prRek').value = p.rekening || ''; $('prIg').value = p.instagram ? '@' + p.instagram : ''; $('prYt').value = p.youtube || ''; $('prSitus').value = p.situs || location.origin;
}
$('fProfil').onsubmit = coba(async (e) => {
  e.preventDefault();
  S.crm.profil = await api('/admin/profil', { method: 'PUT', body: { nama: $('prNama').value, wa: $('prWa').value, tagline: $('prTag').value, alamat: $('prAlamat').value,
    rekening: $('prRek').value, instagram: $('prIg').value, youtube: $('prYt').value, situs: $('prSitus').value, ...bacaProfilBayar() } });
  renderProfil(); renderProfilBayar(); renderPv(); toast('Profil tersimpan ✓');
});

/* ---------- aksi umum ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id;
  ({
    tutup, kontenBaru: () => kontenForm(), kontenEdit: () => kontenForm(id), kontenHapus: () => hapusKonten(id),
    donaturBaru: () => donaturForm(), donaturEdit: () => donaturForm(id), donaturHapus: () => hapusDonatur(id),
    importCsv: () => $('csvIn').click(), eksporCsv, templateBaru: () => templateForm(), templateEdit: () => templateForm(id), templateHapus: () => hapusTemplate(id),
    bBuka: () => bukaKirim(id), bLewati: () => tandai(id, 'lewati')
  }[b.dataset.act] || (() => {}))();
});
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.row[data-act]')) { e.preventDefault(); e.target.click(); } });

/* =================== PENGGUNA =================== */
let USERS = [];
async function muatUsers() { USERS = (await api('/admin/users')).list; renderUsers(); }
function renderUsers() {
  $('uList').innerHTML = `<div class="row" style="cursor:default"><div class="th">⭐</div><div class="mid"><div class="t">Administrator</div><small>@admin · akun utama (password dari ADMIN_PASSWORD)</small></div><div class="side"><span class="badge">Admin</span></div></div>` +
    USERS.map((u) => `<div class="row" data-act="userEdit" data-id="${u.id}" role="button" tabindex="0"><div class="th">👤</div>
    <div class="mid"><div class="t">${esc(u.nama)}</div><small>@${esc(u.username)}</small></div>
    <div class="side"><span class="badge">${esc(PERAN[u.role] || u.role)}</span>${u.aktif ? '' : '<span class="badge off">Nonaktif</span>'}</div></div>`).join('');
}
function userForm(id) {
  const u = USERS.find((x) => x.id === id) || { role: 'pengurus', aktif: true };
  sheet(`${head(u.id ? 'Ubah Pengguna' : 'Pengguna Baru')}
  <form id="fUser" novalidate autocomplete="off"><div class="fgrid">
    ${fld('ufNama', 'Nama *', u.nama, 'maxlength="60" required')}
    ${fld('ufUser', 'Username *', u.username, `maxlength="30" autocapitalize="none" spellcheck="false" ${u.id ? 'disabled' : 'required placeholder="mis. bendahara"'}`)}
    ${sel('ufRole', 'Peran', Object.entries(PERAN), u.role)}
    ${fld('ufPw', u.id ? 'Password baru (kosongkan bila tidak diganti)' : 'Password * (min. 8 karakter)', '', 'type="password" autocomplete="new-password" maxlength="100"')}
    <label class="chk wide"><input type="checkbox" id="ufAktif" ${u.aktif ? 'checked' : ''}> Akun aktif (bisa masuk)</label>
  </div>
  <div class="sa">${u.id ? `<button type="button" class="btn danger" data-act="userHapus" data-id="${u.id}">Hapus</button>` : ''}<button type="submit" class="btn p">💾 Simpan</button></div></form>`);
  $('fUser').onsubmit = coba(async (e) => {
    e.preventDefault();
    const b = { nama: $('ufNama').value, username: $('ufUser').value, role: $('ufRole').value, aktif: $('ufAktif').checked };
    if ($('ufPw').value) b.password = $('ufPw').value;
    const d = await api('/admin/users' + (u.id ? '/' + u.id : ''), { method: u.id ? 'PUT' : 'POST', body: b });
    if (u.id) USERS = USERS.map((x) => (x.id === u.id ? d : x)); else USERS.push(d);
    tutup(); renderUsers(); toast(u.id ? 'Pengguna diperbarui ✓' : `Akun @${d.username} dibuat ✓ Kirim username & password ke ${d.nama}`);
  });
}
const hapusUser = coba(async (id) => {
  const u = USERS.find((x) => x.id === id);
  if (!u || !confirm(`Hapus akun ${u.nama} (@${u.username})?`)) return;
  await api('/admin/users/' + id, { method: 'DELETE' });
  USERS = USERS.filter((x) => x.id !== id); tutup(); renderUsers(); toast('Pengguna dihapus');
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="userBaru"],[data-act="userEdit"],[data-act="userHapus"]'); if (!b) return;
  ({ userBaru: () => userForm(), userEdit: () => userForm(b.dataset.id), userHapus: () => hapusUser(b.dataset.id) })[b.dataset.act]();
});

if (token) mulai().then(() => { if (location.hash === '#pengguna' && ME && ME.izin.users) keTab('pengguna'); }).catch(() => keluar());
else { if (AUTH === null) $('un').value = ''; $('un').focus(); }
