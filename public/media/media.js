'use strict';
// Attaawun Apps - halaman publik Dokumentasi & Syiar. Data dari /api/media (Vercel Function + Vercel Blob).
const $ = (id) => document.getElementById(id);
const API = '/api/media';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IKON = { dokumentasi: '📸', syiar: '📖', kajian: '🎙', pengumuman: '📢', laporan: '🧾' };
const fmtTgl = (s) => new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const fileUrl = (id) => `${API}/file/${id}`;
const ytId = (u) => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([\w-]{11})/); return m ? m[1] : ''; };
const st = { kat: '', q: '', hal: 1, items: [], total: 0, kategori: {}, profil: {} };
let toastT;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
async function api(p) {
  const r = await fetch(API + p);
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('noserver');
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Gagal memuat');
  return d;
}

/* ---------- teks isi: aman (di-escape), paragraf, tautan, *tebal* ---------- */
function isiHTML(s) {
  return String(s || '').split(/\n{2,}/).map((par) => '<p>' + esc(par)
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener nofollow">$1</a>')
    .replace(/\n/g, '<br>') + '</p>').join('');
}

/* ---------- daftar ---------- */
function kartu(k) {
  const cv = k.cover ? `<img src="${fileUrl(k.cover)}" alt="" loading="lazy">` : ytId(k.video) ? `<img src="https://i.ytimg.com/vi/${ytId(k.video)}/hqdefault.jpg" alt="" loading="lazy">` : IKON[k.kategori] || '🕌';
  return `<a class="kartu" href="?id=${encodeURIComponent(k.slug)}" data-slug="${esc(k.slug)}">
    <div class="cv">${cv}${k.video ? '<span class="play">▶ Video</span>' : k.nMedia > 1 ? `<span class="play">📷 ${k.nMedia}</span>` : ''}</div>
    <div class="bd"><div class="meta"><span class="badge">${esc(IKON[k.kategori] || '')} ${esc(st.kategori[k.kategori] || k.kategori)}</span><span>${esc(fmtTgl(k.tanggal))}</span>${k.lokasi ? `<span>· ${esc(k.lokasi)}</span>` : ''}</div>
    <h3>${esc(k.judul)}</h3>${k.ringkas ? `<p>${esc(k.ringkas)}</p>` : ''}</div></a>`;
}
async function muat(tambah = false) {
  if (!tambah) { st.hal = 1; $('grid').innerHTML = '<div class="empty"><b>⏳</b>Memuat…</div>'; }
  try {
    const d = await api(`/konten?hal=${st.hal}&kategori=${encodeURIComponent(st.kat)}&q=${encodeURIComponent(st.q)}`);
    st.kategori = d.kategori; st.total = d.total;
    st.items = tambah ? st.items.concat(d.items) : d.items;
    renderKat();
    $('grid').innerHTML = st.items.length ? st.items.map(kartu).join('')
      : `<div class="empty"><b>🕌</b>${st.q || st.kat ? 'Belum ada konten yang cocok.' : 'Belum ada konten. Insya Allah segera kami bagikan.'}</div>`;
    $('more').hidden = st.items.length >= st.total;
  } catch (e) {
    $('grid').innerHTML = `<div class="empty"><b>📡</b>${e.message === 'noserver' ? 'Halaman ini perlu dibuka dari situs resminya.' : 'Gagal memuat konten. Periksa koneksi, lalu muat ulang.'}</div>`;
  }
}
function renderKat() {
  $('kat').innerHTML = [['', 'Semua'], ...Object.entries(st.kategori)].map(([k, n]) =>
    `<button role="tab" data-k="${k}" class="${st.kat === k ? 'on' : ''}" aria-selected="${st.kat === k}">${k ? IKON[k] + ' ' : ''}${esc(n)}</button>`).join('');
}

/* ---------- detail ---------- */
let galeri = [], gi = 0;
async function detail(slug) {
  $('vList').hidden = true; $('vDet').hidden = false; window.scrollTo(0, 0);
  $('det').innerHTML = '<div class="empty"><b>⏳</b>Memuat…</div>';
  try {
    const k = await api('/konten/' + encodeURIComponent(slug));
    document.title = `${k.judul} · Yayasan Attaawun`;
    galeri = k.media.filter((m) => m.type.startsWith('image/'));
    const vid = k.media.filter((m) => m.type === 'video/mp4'), pdf = k.media.filter((m) => m.type === 'application/pdf');
    const yt = ytId(k.video);
    $('det').innerHTML = `<button class="btn g sm back" data-home>‹ Semua konten</button>
      <div class="kartu-meta"><span class="badge">${esc(IKON[k.kategori] || '')} ${esc(st.kategori[k.kategori] || k.kategori)}</span>
      <span class="mut small"> ${esc(fmtTgl(k.tanggal))}${k.lokasi ? ' · ' + esc(k.lokasi) : ''}</span></div>
      <h1>${esc(k.judul)}</h1>${k.ringkas ? `<p class="lead">${esc(k.ringkas)}</p>` : ''}
      ${yt ? `<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" title="Video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>` : ''}
      ${galeri.length ? `<div class="galeri">${galeri.map((m, i) => `<button data-g="${i}" aria-label="Lihat foto ${i + 1}"><img src="${fileUrl(m.id)}" alt="${esc(m.ket)}" loading="lazy"></button>`).join('')}</div>` : ''}
      ${vid.map((m) => `<div class="galeri"><video src="${fileUrl(m.id)}" controls preload="metadata" playsinline></video></div>`).join('')}
      <div class="isi">${isiHTML(k.isi)}</div>
      ${pdf.map((m) => `<a class="file-row" href="${fileUrl(m.id)}" target="_blank" rel="noopener">📄 <span>${esc(m.ket || 'Dokumen PDF')}</span></a>`).join('')}
      <div class="share"><button class="btn wa" data-share="wa">💬 Bagikan ke WhatsApp</button><button class="btn s" data-share="native">📤 Bagikan</button><button class="btn g" data-share="copy">🔗 Salin tautan</button></div>`;
    $('det').dataset.judul = k.judul;
  } catch (e) {
    $('det').innerHTML = `<button class="btn g sm back" data-home>‹ Semua konten</button><div class="empty"><b>🔍</b>Konten tidak ditemukan atau belum diterbitkan.</div>`;
  }
}
function keList() { $('vDet').hidden = true; $('vList').hidden = false; document.title = 'Dokumentasi & Syiar · Yayasan Attaawun'; if (!st.items.length) muat(); }
function rute() { const id = new URLSearchParams(location.search).get('id'); if (id) detail(id); else keList(); }

/* ---------- lightbox ---------- */
function lb(i) {
  if (!galeri.length) return;
  gi = (i + galeri.length) % galeri.length;
  $('lbImg').src = fileUrl(galeri[gi].id); $('lbKet').textContent = galeri[gi].ket || `${gi + 1} / ${galeri.length}`;
  $('lbP').hidden = $('lbN').hidden = galeri.length < 2;
  $('lb').classList.add('show');
}
const lbTutup = () => $('lb').classList.remove('show');
$('lbX').onclick = lbTutup; $('lbP').onclick = () => lb(gi - 1); $('lbN').onclick = () => lb(gi + 1);
$('lb').addEventListener('click', (e) => { if (e.target === $('lb')) lbTutup(); });
let sx = 0;
$('lb').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
$('lb').addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) lb(gi + (dx < 0 ? 1 : -1)); });
document.addEventListener('keydown', (e) => {
  if (!$('lb').classList.contains('show')) return;
  if (e.key === 'Escape') lbTutup(); if (e.key === 'ArrowRight') lb(gi + 1); if (e.key === 'ArrowLeft') lb(gi - 1);
});

/* ---------- klik ---------- */
document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-slug]');
  if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); history.pushState(null, '', '?id=' + encodeURIComponent(a.dataset.slug)); return detail(a.dataset.slug); }
  if (e.target.closest('[data-home]')) { e.preventDefault(); history.pushState(null, '', '/media/'); return keList(); }
  const k = e.target.closest('[data-k]'); if (k) { st.kat = k.dataset.k; return muat(); }
  const g = e.target.closest('[data-g]'); if (g) return lb(Number(g.dataset.g));
  const s = e.target.closest('[data-share]');
  if (s) {
    const url = location.href, judul = $('det').dataset.judul || document.title, text = `${judul}\n${url}`;
    if (s.dataset.share === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    else if (s.dataset.share === 'native' && navigator.share) navigator.share({ title: judul, url }).catch(() => {});
    else { try { await navigator.clipboard.writeText(url); toast('Tautan disalin ✓'); } catch { prompt('Salin tautan ini:', url); } }
  }
});
$('more').onclick = () => { st.hal++; muat(true); };
let qT; $('q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { st.q = $('q').value.trim(); muat(); }, 300); });
window.addEventListener('popstate', rute);

/* ---------- profil yayasan ---------- */
api('/profil').then((p) => {
  st.profil = p;
  if (p.nama) $('pNama').textContent = p.nama;
  if (p.tagline) $('pTag').textContent = p.tagline;
  if (p.alamat) $('pAlamat').textContent = p.alamat;
  if (p.rekening) $('pRek').textContent = p.rekening;
  if (p.wa) {
    const u = `https://wa.me/${p.wa}?text=` + encodeURIComponent(`Assalamu'alaikum ${p.nama}, saya ingin konfirmasi donasi.`);
    $('pWa').href = u; $('pWa').hidden = false;
    $('pWaTop').href = `https://wa.me/${p.wa}`; $('pWaTop').target = '_blank'; $('pWaTop').rel = 'noopener';
  }
  if (p.instagram) { $('pIg').href = 'https://instagram.com/' + encodeURIComponent(p.instagram); $('pIg').hidden = false; }
  if (/^https:\/\//.test(p.youtube || '')) { $('pYt').href = p.youtube; $('pYt').hidden = false; }
}).catch(() => {});
rute();
