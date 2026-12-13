'use strict';
// Attaawun Apps - portal publik: beranda, program donasi, kalkulator & bayar zakat, infaq, kabar syiar, akun donatur.
// Data dari /api/media/* (Vercel Function). Pembayaran: QRIS dinamis / transfer + kode unik, diverifikasi admin.
const $ = (id) => document.getElementById(id);
const API = '/api/media';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const rpPendek = (n) => { n = Number(n) || 0; return n >= 1e9 ? 'Rp ' + (n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M'
  : n >= 1e6 ? 'Rp ' + (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt' : rp(n); };
const angka = (s) => Number(String(s ?? '').replace(/\D/g, '')) || 0;
const fmtAngka = (n) => (n ? Number(n).toLocaleString('id-ID') : '');
const fmtTgl = (s) => new Date(s + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtWaktu = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const relatif = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`; };
const fileUrl = (id) => `${API}/file/${id}`;
const ytId = (u) => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([\w-]{11})/); return m ? m[1] : ''; };
const waLink = (no, teks) => `https://wa.me/${no}?text=${encodeURIComponent(teks)}`;
const IKON_K = { dokumentasi: '📸', syiar: '📖', kajian: '🎙', pengumuman: '📢', laporan: '🧾' };
const IKON_P = { pendidikan: '📖', santunan: '🤝', pembangunan: '🏗', dakwah: '📣', kemanusiaan: '⛑', zakat: '🕋' };
const JENIS = { 'zakat-maal': 'Zakat Maal', 'zakat-profesi': 'Zakat Penghasilan', 'zakat-fitrah': 'Zakat Fitrah', infaq: 'Infaq', sedekah: 'Sedekah', wakaf: 'Wakaf', kampanye: 'Donasi Program' };
const DKEY = 'attaawun-donatur', RIWAYAT = 'attaawun-donasi-saya';
const S = { profil: {}, zakat: null, program: null, kabarKat: {}, akun: null, bayar: null };
let donatur = (() => { try { return JSON.parse(localStorage.getItem(DKEY)) || null; } catch { return null; } })();
let toastT;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
async function api(p, { method = 'GET', body, auth } = {}) {
  const h = {}; if (body) h['content-type'] = 'application/json';
  if (auth && donatur) h.authorization = 'Bearer ' + donatur.token;
  const r = await fetch(API + p, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('Server belum aktif, coba lagi nanti');
  const d = await r.json();
  if (r.status === 401 && auth) { simpanDonatur(null); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Gagal memuat'), { status: r.status });
  return d;
}
const simpanDonatur = (d) => { donatur = d; if (d) localStorage.setItem(DKEY, JSON.stringify(d)); else localStorage.removeItem(DKEY); $('akunLbl').textContent = d ? d.akun.nama.split(' ')[0] : 'Masuk'; };
const riwayatLokal = () => { try { return JSON.parse(localStorage.getItem(RIWAYAT)) || []; } catch { return []; } };
const ingatDonasi = (kode) => localStorage.setItem(RIWAYAT, JSON.stringify([kode, ...riwayatLokal().filter((k) => k !== kode)].slice(0, 20)));
const muat = (html) => `<div class="wrap"><div class="empty"><b>⏳</b>${html || 'Memuat…'}</div></div>`;
const gagal = (e) => `<div class="wrap"><div class="empty"><b>📡</b>${esc(e.message || 'Gagal memuat')}<p><button class="btn s sm" onclick="location.reload()">Muat ulang</button></p></div></div>`;
async function program() { if (!S.program) S.program = await api('/kampanye'); return S.program; }

/* ---------- komponen ---------- */
function kartuProgram(k) {
  return `<a class="pk" href="#/program/${encodeURIComponent(k.slug)}">
    <div class="pk-cv">${k.cover ? `<img src="${fileUrl(k.cover)}" alt="" loading="lazy">` : `<span>${IKON_P[k.program] || '🤲'}</span>`}
      ${k.unggulan ? '<i class="pk-badge">⭐ Pilihan</i>' : ''}${k.berakhir ? '<i class="pk-badge off">Selesai</i>' : ''}</div>
    <div class="pk-bd"><small class="pk-kat">${esc(IKON_P[k.program] || '')} ${esc((S.program && S.program.program[k.program]) || k.program)}</small>
      <h3>${esc(k.judul)}</h3>
      ${progres(k)}
    </div></a>`;
}
function progres(k, besar = false) {
  const pct = k.persen ?? 0;
  return `<div class="prog ${besar ? 'lg' : ''}"><div class="prog-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${k.target ? Math.max(2, pct) : 100}%"></i></div>
    <div class="prog-row"><span><small>Terkumpul</small><b>${besar ? rp(k.terkumpul) : rpPendek(k.terkumpul)}</b></span>
      ${k.target ? `<span class="r"><small>dari ${besar ? rp(k.target) : rpPendek(k.target)}</small><b>${pct}%</b></span>` : ''}
    </div><div class="prog-meta"><span>👥 ${k.nDonasi} donatur</span><span>${k.berakhir ? 'Program selesai' : k.sisaHari === null ? '∞ Tanpa batas waktu' : `⏳ ${k.sisaHari} hari lagi`}</span></div></div>`;
}
function isiHTML(s) {
  return String(s || '').split(/\n{2,}/).map((par) => '<p>' + esc(par)
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener nofollow">$1</a>')
    .replace(/\n/g, '<br>') + '</p>').join('');
}
const bagikan = (judul) => `<div class="share"><button class="btn wa" data-share="wa">💬 Bagikan ke WhatsApp</button><button class="btn s" data-share="native" data-judul="${esc(judul)}">📤 Bagikan</button><button class="btn g" data-share="copy">🔗 Salin tautan</button></div>`;

/* =================== BERANDA =================== */
async function vBeranda() {
  $('view').innerHTML = muat();
  const [st, pg, kb] = await Promise.all([api('/statistik').catch(() => ({})), program().catch(() => ({ items: [] })), api('/konten?hal=1').catch(() => ({ items: [] }))]);
  S.kabarKat = kb.kategori || S.kabarKat;
  const aktif = pg.items.filter((k) => !k.berakhir);
  $('view').innerHTML = `
  <section class="hero-s"><div class="wrap hero-grid">
    <div><h1>Bersama membersamai anak yatim &amp; dhuafa</h1>
      <p id="pTag">${esc(S.profil.tagline || 'Salurkan zakat, infaq, dan sedekah Anda untuk pendidikan, santunan, dan dakwah. Amanah, transparan, langsung ke rekening yayasan.')}</p>
      <div class="btns"><a class="btn p" href="#/infaq">🤲 Donasi sekarang</a><a class="btn s" href="#/zakat">🧮 Hitung &amp; bayar zakat</a></div></div>
    <div class="stat-grid">
      <div><b>${rpPendek(st.terkumpul || 0)}</b><small>dana tersalurkan lewat donasi online</small></div>
      <div><b>${(st.nDonatur || 0).toLocaleString('id-ID')}</b><small>donatur</small></div>
      <div><b>${st.anakBinaan ?? '-'}</b><small>anak yatim binaan</small></div>
      <div><b>${st.programAktif || 0}</b><small>program aktif</small></div>
    </div></div></section>
  <div class="wrap">
    <section class="quick">
      <a href="#/zakat" class="qk"><span>🕋</span><b>Zakat</b><small>Maal, penghasilan, fitrah</small></a>
      <a href="#/infaq?jenis=infaq" class="qk"><span>🤲</span><b>Infaq</b><small>Untuk operasional &amp; santri</small></a>
      <a href="#/infaq?jenis=sedekah" class="qk"><span>💚</span><b>Sedekah</b><small>Santunan yatim &amp; dhuafa</small></a>
      <a href="#/infaq?jenis=wakaf" class="qk"><span>🕌</span><b>Wakaf</b><small>Pembangunan &amp; Al-Qur'an</small></a>
    </section>
    <div class="sec-h"><h2>Program pilihan</h2><a href="#/program">Lihat semua ›</a></div>
    <div class="pk-grid">${aktif.slice(0, 6).map(kartuProgram).join('') || '<div class="empty"><b>🎯</b>Program donasi segera hadir. Sementara itu, Anda bisa berinfaq atau membayar zakat.</div>'}</div>
    <section class="zk-cta"><div><h2>🧮 Sudah wajib zakat?</h2><p>Hitung zakat penghasilan, maal, perdagangan, atau fitrah dengan nisab terbaru, lalu tunaikan langsung.</p></div>
      <a class="btn p" href="#/zakat">Hitung zakat</a></section>
    <div class="sec-h"><h2>Kabar kebaikan</h2><a href="#/kabar">Lihat semua ›</a></div>
    <div class="grid">${(kb.items || []).slice(0, 3).map(kartuKabar).join('') || '<div class="empty"><b>📸</b>Belum ada kabar.</div>'}</div>
    ${donasiBox()}
  </div>`;
}
function donasiBox() {
  const p = S.profil, bank = p.bank || [];
  return `<section class="donasi" id="donasi"><h2>🏦 Rekening resmi yayasan</h2>
    <p class="mut">Hanya transfer ke rekening atas nama yayasan berikut. Untuk donasi yang tercatat otomatis, gunakan tombol Donasi agar mendapat kode unik &amp; bukti donasi.</p>
    ${bank.length ? `<div class="rek-list">${bank.map((b) => `<div class="rek"><small>${esc(b.bank)}</small><b>${esc(b.norek)}</b><span>a.n. ${esc(b.an)}</span>
      <button class="btn g sm" data-salin="${esc(b.norek.replace(/\D/g, ''))}">Salin</button></div>`).join('')}</div>` : `<pre>${esc(p.rekening || 'Info rekening akan segera tersedia.')}</pre>`}
    ${p.wa ? `<a class="btn wa" href="${waLink(p.wa, `Assalamu'alaikum ${p.nama || 'Yayasan Attaawun'}, saya ingin bertanya tentang donasi.`)}" target="_blank" rel="noopener">💬 Hubungi admin</a>` : ''}</section>`;
}

/* =================== PROGRAM =================== */
async function vProgram(q) {
  $('view').innerHTML = muat();
  const pg = await program();
  const kat = q.get('kat') || '';
  const list = pg.items.filter((k) => !kat || k.program === kat);
  $('view').innerHTML = `<div class="wrap"><div class="pg-h"><h1>Program kebaikan</h1><p class="mut">Pilih program yang ingin Anda dukung. Setiap donasi tercatat dan dilaporkan.</p></div>
    <div class="chips">${[['', 'Semua'], ...Object.entries(pg.program)].map(([k, n]) => `<a href="#/program${k ? '?kat=' + k : ''}" class="chip-a ${kat === k ? 'on' : ''}">${k ? IKON_P[k] + ' ' : ''}${esc(n)}</a>`).join('')}</div>
    <div class="pk-grid">${list.map(kartuProgram).join('') || '<div class="empty"><b>🎯</b>Belum ada program di kategori ini.</div>'}</div></div>`;
}
let galeri = [], gi = 0;
async function vProgramDetail(slug) {
  $('view').innerHTML = muat();
  const k = await api('/kampanye/' + encodeURIComponent(slug));
  document.title = `${k.judul} · Yayasan Attaawun`;
  galeri = k.media || [];
  $('view').innerHTML = `<div class="wrap"><article class="pd">
    <div class="pd-main">
      <a class="btn g sm" href="#/program">‹ Semua program</a>
      <div class="pd-cv">${k.cover ? `<img src="${fileUrl(k.cover)}" alt="">` : `<span>${IKON_P[k.program] || '🤲'}</span>`}</div>
      <small class="pk-kat">${esc(IKON_P[k.program] || '')} ${esc((k.daftarProgram || {})[k.program] || k.program)}</small>
      <h1>${esc(k.judul)}</h1>
      ${k.ringkas ? `<p class="lead">${esc(k.ringkas)}</p>` : ''}
      <div class="pd-side-m">${progres(k, true)}${tombolDonasi(k)}</div>
      ${k.penerima ? `<p class="mut">🎯 Penerima manfaat: <b>${esc(k.penerima)}</b></p>` : ''}
      <h2>Cerita program</h2><div class="isi">${isiHTML(k.isi) || '<p class="mut">-</p>'}</div>
      ${galeri.length > 1 ? `<div class="galeri">${galeri.map((m, i) => `<button data-g="${i}" aria-label="Foto ${i + 1}"><img src="${fileUrl(m.id)}" alt="${esc(m.ket)}" loading="lazy"></button>`).join('')}</div>` : ''}
      <h2>Doa &amp; dukungan (${k.nDonasi})</h2>
      <div class="dw">${k.donatur.map((d) => `<div class="dw-i"><span class="dw-av">${esc((d.nama[0] || '?').toUpperCase())}</span><div><b>${esc(d.nama)}</b> · ${rp(d.nominal)}<small>${esc(relatif(d.waktu))}</small>${d.doa ? `<p>“${esc(d.doa)}”</p>` : ''}</div></div>`).join('') || '<p class="mut">Jadilah donatur pertama program ini. 🤲</p>'}</div>
      ${bagikan(k.judul)}
    </div>
    <aside class="pd-side">${progres(k, true)}${tombolDonasi(k)}</aside>
  </article></div>
  ${k.berakhir ? '' : `<div class="sticky-cta"><a class="btn p" href="#/bayar?kampanye=${encodeURIComponent(k.id)}">🤲 Donasi sekarang</a></div>`}`;
  S.kampanyeAktif = k;
}
const tombolDonasi = (k) => (k.berakhir ? '<p class="mut">Program ini sudah selesai. Terima kasih kepada seluruh donatur.</p>'
  : `<div class="nom-q">${(k.nominalPilihan || []).map((n) => `<a class="chip-a" href="#/bayar?kampanye=${encodeURIComponent(k.id)}&nominal=${n}">${rpPendek(n)}</a>`).join('')}</div>
     <a class="btn p blk" href="#/bayar?kampanye=${encodeURIComponent(k.id)}">🤲 Donasi sekarang</a>`);

/* =================== ZAKAT =================== */
const TAB_Z = [['profesi', '💼', 'Penghasilan'], ['maal', '💰', 'Maal / Harta'], ['dagang', '🏪', 'Perdagangan'], ['fitrah', '🌾', 'Fitrah']];
async function vZakat(q) {
  $('view').innerHTML = muat();
  if (!S.zakat) S.zakat = await api('/zakat');
  const z = S.zakat, tab = TAB_Z.some((t) => t[0] === q.get('tab')) ? q.get('tab') : 'profesi';
  const f = (id, label, ph = '', bantu = '') => `<label class="f"><span>${label}</span><div class="rpin"><i>Rp</i><input id="${id}" inputmode="numeric" placeholder="${ph}" data-rp autocomplete="off"></div>${bantu ? `<small class="mut">${bantu}</small>` : ''}</label>`;
  const body = {
    profesi: `${f('zGaji', 'Penghasilan per bulan (gaji, honor, usaha)', '0')}${f('zLain', 'Penghasilan lain per bulan (bonus, THR dibagi 12, dll.)', '0')}
      ${f('zUtang', 'Cicilan utang / kebutuhan pokok per bulan (opsional)', '0', 'Sebagian ulama membolehkan dikurangi kebutuhan pokok. Kosongkan bila menghitung dari penghasilan kotor (pendapat BAZNAS).')}`,
    maal: `${f('zTab', 'Tabungan, deposito & uang tunai', '0')}<label class="f"><span>Emas / perak yang disimpan (gram)</span><input id="zGram" inputmode="decimal" placeholder="0" autocomplete="off"></label>
      ${f('zInv', 'Saham, reksa dana & investasi lain', '0')}${f('zPiut', 'Piutang lancar (yang yakin kembali)', '0')}${f('zUtang', 'Utang jatuh tempo', '0')}
      <label class="chk"><input type="checkbox" id="zHaul" checked> Harta sudah dimiliki 1 tahun (haul)</label>`,
    dagang: `${f('zModal', 'Modal / stok barang dagangan (nilai saat ini)', '0')}${f('zKas', 'Kas & saldo usaha', '0')}${f('zPiut', 'Piutang dagang lancar', '0')}${f('zUtang', 'Utang dagang jatuh tempo', '0')}
      <label class="chk"><input type="checkbox" id="zHaul" checked> Usaha sudah berjalan 1 tahun (haul)</label>`,
    fitrah: `<label class="f"><span>Jumlah jiwa yang dibayarkan</span><input id="zJiwa" inputmode="numeric" value="1" autocomplete="off"></label>
      ${f('zFitrah', 'Besaran zakat fitrah per jiwa', '', `Setara ${z.berasKg} kg beras. ${z.fitrah ? 'Ketetapan yayasan: ' + rp(z.fitrah) : 'Isi sesuai harga beras setempat.'}`)}`
  }[tab];
  $('view').innerHTML = `<div class="wrap zk"><div class="pg-h"><h1>Kalkulator zakat</h1><p class="mut">Hitung kewajiban zakat Anda, lalu tunaikan langsung melalui Yayasan Attaawun sebagai amil.</p></div>
    <div class="zk-tabs" role="tablist">${TAB_Z.map(([k, i, n]) => `<a role="tab" href="#/zakat?tab=${k}" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}"><span>${i}</span>${n}</a>`).join('')}</div>
    <div class="zk-grid"><form class="card zk-form" id="zForm" onsubmit="return false">${tab !== 'fitrah' ? f('zEmas', 'Harga emas per gram (acuan nisab)', '', z.hargaEmas ? `Acuan yayasan ${rp(z.hargaEmas)}/gram${z.tglHargaEmas ? ' per ' + fmtTgl(z.tglHargaEmas) : ''}. Ubah bila perlu.` : 'Isi harga emas 24 karat hari ini.') : ''}${body}</form>
      <aside class="card zk-hasil" id="zHasil" aria-live="polite"></aside></div>
    <details class="card zk-info"><summary>ℹ️ Ketentuan yang dipakai</summary>
      <ul><li><b>Nisab</b> zakat maal, penghasilan &amp; perdagangan setara <b>${z.nisabGram} gram emas</b>; kadar zakat <b>2,5%</b>.</li>
      <li><b>Zakat penghasilan</b>: nisab per bulan = ${z.nisabGram} gram × harga emas ÷ 12 (pendapat BAZNAS, dibayar tiap menerima penghasilan).</li>
      <li><b>Zakat maal &amp; perdagangan</b>: wajib bila harta bersih mencapai nisab dan sudah dimiliki 1 tahun (haul).</li>
      <li><b>Zakat fitrah</b>: ${z.berasKg} kg beras/makanan pokok per jiwa, atau senilai uangnya, dibayar sebelum shalat Idul Fitri.</li>
      <li>Perhitungan ini sebagai panduan. Untuk kondisi khusus, silakan konsultasi dengan amil kami.</li></ul></details></div>`;
  if ($('zEmas') && z.hargaEmas) $('zEmas').value = fmtAngka(z.hargaEmas);
  if ($('zFitrah') && z.fitrah) $('zFitrah').value = fmtAngka(z.fitrah);
  const hitung = () => {
    const v = (id) => ($(id) ? angka($(id).value) : 0), emas = v('zEmas');
    let total = 0, nisab = 0, wajib = false, rinci = {}, jenis = 'zakat-maal', ket = '';
    if (tab === 'profesi') {
      total = v('zGaji') + v('zLain') - v('zUtang'); nisab = Math.round((emas * z.nisabGram) / 12); jenis = 'zakat-profesi';
      rinci = { penghasilan: v('zGaji'), lain: v('zLain'), dikurangi: v('zUtang') }; ket = 'per bulan';
    } else if (tab === 'maal') {
      const gram = Number(String($('zGram').value).replace(',', '.')) || 0;
      total = v('zTab') + Math.round(gram * emas) + v('zInv') + v('zPiut') - v('zUtang'); nisab = Math.round(emas * z.nisabGram);
      rinci = { tabungan: v('zTab'), emasGram: gram, investasi: v('zInv'), piutang: v('zPiut'), utang: v('zUtang') };
    } else if (tab === 'dagang') {
      total = v('zModal') + v('zKas') + v('zPiut') - v('zUtang'); nisab = Math.round(emas * z.nisabGram);
      rinci = { modal: v('zModal'), kas: v('zKas'), piutang: v('zPiut'), utang: v('zUtang'), jenis: 'perdagangan' };
    }
    if (tab === 'fitrah') {
      const jiwa = Math.max(1, Math.min(50, angka($('zJiwa').value) || 1)), per = v('zFitrah'), zakat = jiwa * per;
      $('zHasil').innerHTML = `<small>Total zakat fitrah</small><b class="zk-n">${rp(zakat)}</b><p class="mut">${jiwa} jiwa × ${rp(per)}</p>
        ${zakat >= 10000 ? `<a class="btn p blk" href="#/bayar?jenis=zakat-fitrah&nominal=${zakat}&jiwa=${jiwa}">🌾 Tunaikan zakat fitrah</a>` : '<p class="mut">Isi besaran per jiwa untuk melanjutkan.</p>'}`;
      return;
    }
    const haulOk = tab === 'profesi' || !$('zHaul') || $('zHaul').checked;   // zakat penghasilan tanpa haul
    wajib = emas > 0 && total >= nisab && haulOk;
    const zakat = wajib ? Math.round(total * z.kadar) : 0;
    S.zakatHitung = { jenis, nominal: zakat, rinci: { ...rinci, hargaEmas: emas, nisab, hartaBersih: total, tab } };
    $('zHasil').innerHTML = emas ? `<small>Harta / penghasilan bersih ${ket}</small><b class="zk-t">${rp(Math.max(0, total))}</b>
      <div class="zk-nisab"><span>Nisab ${ket}</span><b>${rp(nisab)}</b></div>
      <div class="zk-status ${wajib ? 'ok' : ''}">${wajib ? '✅ Sudah wajib zakat' : !haulOk && total >= nisab ? '⏳ Belum haul (1 tahun)' : '🙂 Belum mencapai nisab'}</div>
      <small>Zakat yang perlu ditunaikan ${ket}</small><b class="zk-n">${rp(zakat)}</b>
      ${wajib && zakat >= 10000 ? `<button class="btn p blk" id="zBayar">🕋 Tunaikan zakat ini</button>` :
      `<p class="mut">${total > 0 ? 'Belum wajib zakat. Anda tetap bisa bersedekah atau berinfaq.' : 'Isi data di samping untuk menghitung.'}</p><a class="btn s blk" href="#/infaq?jenis=sedekah">💚 Sedekah / infaq</a>`}
      <a class="link" href="#/bayar?jenis=${jenis}">Bayar zakat dengan nominal sendiri ›</a>` : '<p class="mut">Isi harga emas per gram terlebih dahulu.</p>';
    if ($('zBayar')) $('zBayar').onclick = () => { S.bayar = { jenis, nominal: zakat, rincianZakat: S.zakatHitung.rinci }; location.hash = `#/bayar?jenis=${jenis}&nominal=${zakat}&dari=kalkulator`; };
  };
  $('zForm').addEventListener('input', (e) => { if (e.target.matches('[data-rp]')) e.target.value = fmtAngka(angka(e.target.value)); hitung(); });
  hitung();
}

/* =================== INFAQ =================== */
function vInfaq(q) {
  const jenis = ['infaq', 'sedekah', 'wakaf'].includes(q.get('jenis')) ? q.get('jenis') : 'infaq';
  const info = { infaq: ['🤲', 'Infaq untuk operasional pondok, pendidikan santri, dan kegiatan yayasan.'],
    sedekah: ['💚', 'Sedekah untuk santunan anak yatim, dhuafa, dan bantuan kemanusiaan.'], wakaf: ['🕌', "Wakaf uang untuk pembangunan, sarana belajar, dan wakaf Al-Qur'an."] };
  $('view').innerHTML = `<div class="wrap narrow"><div class="pg-h"><h1>Infaq, sedekah &amp; wakaf</h1><p class="mut">Pilih jenis kebaikan dan nominal yang ingin Anda salurkan.</p></div>
    <div class="zk-tabs">${Object.entries(info).map(([k, [i]]) => `<a href="#/infaq?jenis=${k}" class="${k === jenis ? 'on' : ''}"><span>${i}</span>${JENIS[k]}</a>`).join('')}</div>
    <div class="card"><p>${info[jenis][1]}</p>
      <div class="nom-grid">${[25000, 50000, 100000, 250000, 500000, 1000000].map((n) => `<a class="nom" href="#/bayar?jenis=${jenis}&nominal=${n}">${rp(n)}</a>`).join('')}</div>
      <a class="btn p blk" href="#/bayar?jenis=${jenis}">Nominal lainnya</a></div>
    <div class="sec-h"><h2>Atau dukung program</h2><a href="#/program">Lihat semua ›</a></div><div class="pk-grid" id="infProg"></div></div>`;
  program().then((pg) => { $('infProg').innerHTML = pg.items.filter((k) => !k.berakhir).slice(0, 3).map(kartuProgram).join(''); }).catch(() => {});
}

/* =================== FORM BAYAR =================== */
async function vBayar(q) {
  $('view').innerHTML = muat();
  let kampanye = null;
  if (q.get('kampanye')) { const pg = await program(); kampanye = pg.items.find((k) => k.id === q.get('kampanye')); if (!kampanye) throw new Error('Program tidak ditemukan'); }
  const jenis = kampanye ? 'kampanye' : JENIS[q.get('jenis')] ? q.get('jenis') : 'infaq';
  const pre = S.bayar && S.bayar.jenis === jenis ? S.bayar : {};
  const nom = angka(q.get('nominal')) || pre.nominal || '';
  const akun = donatur && donatur.akun, p = S.profil;
  const pilihan = kampanye ? kampanye.nominalPilihan : jenis.startsWith('zakat') ? [] : [50000, 100000, 250000, 500000];
  const adaQris = !!(p.qris && window.QRIS), adaBank = (p.bank || []).length > 0;
  $('view').innerHTML = `<div class="wrap narrow"><a class="btn g sm" href="${kampanye ? '#/program/' + encodeURIComponent(kampanye.slug) : jenis.startsWith('zakat') ? '#/zakat' : '#/infaq'}">‹ Kembali</a>
    <form class="card bayar" id="bForm" novalidate>
      <h1>${kampanye ? 'Donasi program' : esc(JENIS[jenis])}</h1>
      ${kampanye ? `<div class="by-prog">${kampanye.cover ? `<img src="${fileUrl(kampanye.cover)}" alt="">` : ''}<b>${esc(kampanye.judul)}</b></div>` : ''}
      ${!kampanye && !jenis.startsWith('zakat') ? `<div class="seg3">${['infaq', 'sedekah', 'wakaf'].map((j) => `<label><input type="radio" name="bJenis" value="${j}" ${j === jenis ? 'checked' : ''}><span>${JENIS[j]}</span></label>`).join('')}</div>` : ''}
      ${jenis.startsWith('zakat') ? `<div class="seg3">${['zakat-profesi', 'zakat-maal', 'zakat-fitrah'].map((j) => `<label><input type="radio" name="bJenis" value="${j}" ${j === jenis ? 'checked' : ''}><span>${JENIS[j].replace('Zakat ', '')}</span></label>`).join('')}</div>` : ''}
      <label class="f"><span>Nominal</span><div class="rpin big"><i>Rp</i><input id="bNom" inputmode="numeric" value="${fmtAngka(nom)}" placeholder="0" autocomplete="off" required></div></label>
      ${pilihan.length ? `<div class="nom-q">${pilihan.map((n) => `<button type="button" class="chip-a" data-nom="${n}">${rpPendek(n)}</button>`).join('')}</div>` : ''}
      ${q.get('jiwa') ? `<input type="hidden" id="bJiwa" value="${angka(q.get('jiwa'))}"><p class="mut small">Zakat fitrah untuk ${angka(q.get('jiwa'))} jiwa.</p>` : ''}
      <h2>Data donatur</h2>
      ${akun ? `<p class="mut small">Masuk sebagai <b>${esc(akun.nama)}</b> · ${esc(akun.hp)}. Donasi tercatat di riwayat akun Anda.</p>` : `<p class="mut small">Sudah punya akun? <a href="#/akun">Masuk</a> agar riwayat &amp; bukti donasi tersimpan.</p>`}
      <label class="f"><span>Nama lengkap</span><input id="bNama" maxlength="80" value="${esc(akun ? akun.nama : '')}" autocomplete="name"></label>
      <label class="chk"><input type="checkbox" id="bAnon"> Sembunyikan nama saya (tampil sebagai "Hamba Allah")</label>
      <label class="f"><span>No. WhatsApp *</span><input id="bHp" inputmode="tel" maxlength="18" value="${esc(akun ? '0' + String(akun.hp).replace(/^62/, '') : '')}" placeholder="08..." autocomplete="tel" required>
        <small class="mut">Untuk konfirmasi &amp; bukti donasi. Tidak ditampilkan ke publik.</small></label>
      <label class="f"><span>Email (opsional)</span><input id="bEmail" type="email" maxlength="120" value="${esc(akun ? akun.email : '')}" autocomplete="email"></label>
      <label class="f"><span>${jenis.startsWith('zakat') ? 'Niat / doa (opsional)' : 'Doa &amp; dukungan (opsional)'}</span><textarea id="bDoa" rows="2" maxlength="300" placeholder="${jenis.startsWith('zakat') ? 'Nawaitu an ukhrija zakata ...' : 'Semoga menjadi amal jariyah ...'}"></textarea></label>
      <h2>Metode pembayaran</h2>
      <div class="metode">
        ${adaQris ? `<label><input type="radio" name="bMet" value="qris" checked><span><b>QRIS</b><small>Semua m-banking &amp; e-wallet (GoPay, OVO, DANA, ShopeePay, dll.)</small></span></label>` : ''}
        ${adaBank ? `<label><input type="radio" name="bMet" value="transfer" ${adaQris ? '' : 'checked'}><span><b>Transfer bank</b><small>${esc(p.bank.map((b) => b.bank).join(', '))}</small></span></label>` : ''}
        ${!adaQris && !adaBank ? '<p class="mut">Metode pembayaran belum diatur oleh yayasan. Silakan hubungi admin.</p>' : ''}
      </div>
      <div class="by-total"><span>Total</span><b id="bTot">${rp(nom)}</b></div>
      <button class="btn p blk" type="submit" ${!adaQris && !adaBank ? 'disabled' : ''}>Lanjut bayar</button>
      <p class="mut small">🔒 Dana langsung masuk ke rekening/QRIS resmi yayasan. Kami tidak meminta data kartu atau PIN.</p>
    </form></div>`;
  const upd = () => { $('bTot').textContent = rp(angka($('bNom').value)); };
  $('bNom').addEventListener('input', () => { $('bNom').value = fmtAngka(angka($('bNom').value)); upd(); });
  $('bForm').addEventListener('click', (e) => { const b = e.target.closest('[data-nom]'); if (b) { $('bNom').value = fmtAngka(b.dataset.nom); upd(); } });
  $('bForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('bForm').querySelector('[type=submit]');
    const j = kampanye ? 'kampanye' : (document.querySelector('input[name=bJenis]:checked') || {}).value || jenis;
    const body = { jenis: j, kampanyeId: kampanye ? kampanye.id : '', nominal: angka($('bNom').value), nama: $('bNama').value.trim(), hp: $('bHp').value,
      email: $('bEmail').value.trim(), anonim: $('bAnon').checked, doa: $('bDoa').value.trim(), metode: (document.querySelector('input[name=bMet]:checked') || {}).value,
      jiwa: $('bJiwa') ? angka($('bJiwa').value) : undefined, rincianZakat: j === (pre.jenis || '') ? pre.rincianZakat : undefined };
    btn.disabled = true; btn.textContent = 'Memproses…';
    try {
      const d = await api('/donasi', { method: 'POST', body, auth: true });
      ingatDonasi(d.kode); S.bayar = null; S.program = null;
      location.hash = '#/status/' + d.kode;
    } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Lanjut bayar'; }
  };
}

/* =================== STATUS & INSTRUKSI BAYAR =================== */
let pollT;
async function vStatus(kode) {
  clearInterval(pollT);
  $('view').innerHTML = muat();
  const d = await api('/donasi/' + encodeURIComponent(kode));
  const p = S.profil, lunas = d.status === 'lunas', batal = d.status === 'batal';
  let qrSvg = '', qrisErr = '';
  if (!lunas && !batal && d.metode === 'qris' && p.qris && window.QRIS) {
    try { S.qrisPayload = QRIS.dinamis(p.qris, d.total); qrSvg = QRIS.svg(S.qrisPayload, 6); } catch (e) { qrisErr = e.message; }
  }
  const konfirmasi = p.wa ? waLink(p.wa, `Assalamu'alaikum, saya sudah membayar ${d.jenisNama}${d.kampanye ? ' untuk "' + d.kampanye + '"' : ''}.\nKode: ${d.kode}\nTotal: ${rp(d.total)}\nMetode: ${d.metode === 'qris' ? 'QRIS' : 'Transfer'}\nAtas nama: ${d.nama}`) : '';
  $('view').innerHTML = `<div class="wrap narrow"><div class="card st">
    <div class="st-h ${lunas ? 'ok' : batal ? 'off' : ''}"><span>${lunas ? '✅' : batal ? '✖' : '⏳'}</span>
      <div><b>${lunas ? 'Jazaakumullahu khairan, donasi diterima' : batal ? 'Donasi dibatalkan' : 'Menunggu pembayaran'}</b><small>Kode ${esc(d.kode)} · ${esc(fmtWaktu(d.dibuat))}</small></div></div>
    <div class="st-r"><span>${esc(d.jenisNama)}${d.kampanye ? ` · ${esc(d.kampanye)}` : ''}</span><b>${rp(d.nominal)}</b></div>
    ${d.kodeUnik ? `<div class="st-r"><span>Kode unik (ikut didonasikan)</span><b>${rp(d.kodeUnik)}</b></div>` : ''}
    <div class="st-r tot"><span>Total ${lunas ? 'diterima' : 'dibayar'}</span><b>${rp(d.total)}</b>${!lunas && !batal ? `<button class="btn g sm" data-salin="${d.total}">Salin</button>` : ''}</div>
    ${!lunas && !batal ? `
      <p class="st-warn">Mohon bayar <b>tepat ${rp(d.total)}</b> (termasuk kode unik) agar donasi Anda terverifikasi otomatis lebih cepat.
        Batas pembayaran: <b>${esc(fmtWaktu(d.batasBayar))}</b>.</p>
      ${d.metode === 'qris' ? (qrSvg ? `<div class="qris"><div class="qris-box">${qrSvg}</div><small>${esc(p.qrisNama || p.nama || '')}</small>
          <div class="btns"><button class="btn s sm" id="qrUnduh">⬇ Simpan gambar QR</button></div>
          <ol class="mut small"><li>Buka aplikasi m-banking / e-wallet, pilih <b>Scan QRIS</b>.</li><li>Pindai kode di atas (atau unggah gambar yang disimpan).</li><li>Pastikan nominal ${rp(d.total)}, lalu bayar.</li></ol></div>`
        : `<p class="st-warn">QRIS tidak bisa ditampilkan (${esc(qrisErr || 'belum diatur')}). Silakan transfer ke rekening di bawah.</p>`) : ''}
      ${d.metode === 'transfer' || !qrSvg ? `<div class="rek-list">${(p.bank || []).map((b) => `<div class="rek"><small>${esc(b.bank)}</small><b>${esc(b.norek)}</b><span>a.n. ${esc(b.an)}</span><button class="btn g sm" data-salin="${esc(b.norek.replace(/\D/g, ''))}">Salin</button></div>`).join('')}</div>` : ''}
      <div class="btns col">${konfirmasi ? `<a class="btn wa blk" href="${esc(konfirmasi)}" target="_blank" rel="noopener">💬 Saya sudah bayar, konfirmasi via WhatsApp</a>` : ''}
        <button class="btn s blk" id="stCek">⟳ Cek status pembayaran</button></div>
      <p class="mut small">Admin akan memverifikasi dana yang masuk. Status di halaman ini berubah menjadi "diterima" setelah diverifikasi.</p>`
    : lunas ? `<p>Semoga Allah memberikan pahala atas apa yang Anda berikan, menjadikannya keberkahan, dan menjadikan harta yang tersisa sebagai kesucian bagi Anda.</p>
      <div class="btns col"><button class="btn p blk" id="stKw">📄 Unduh bukti donasi (PDF)</button>${bagikanAjak(d)}</div>`
    : `<p class="mut">Hubungi admin bila Anda merasa sudah membayar.</p>`}
    <p class="small"><a href="#/akun">Lihat riwayat donasi saya ›</a></p></div></div>`;
  if ($('stCek')) $('stCek').onclick = () => vStatus(kode).catch((e) => toast(e.message));
  if ($('qrUnduh')) $('qrUnduh').onclick = () => { const a = document.createElement('a'); a.href = QRIS.png(S.qrisPayload, rp(d.total)); a.download = `qris-${d.kode}.png`; a.click(); };
  if ($('stKw')) $('stKw').onclick = () => unduhKuitansi(d);
  if (!lunas && !batal) {
    let n = 0;
    pollT = setInterval(() => {
      if (document.visibilityState !== 'visible' || !location.hash.includes(kode)) return;
      if (++n > 10) return clearInterval(pollT);
      api('/donasi/' + encodeURIComponent(kode)).then((x) => { if (x.status !== d.status) vStatus(kode); }).catch(() => {});
    }, 60000);
  }
}
const bagikanAjak = (d) => `<a class="btn wa blk" target="_blank" rel="noopener" href="${esc('https://wa.me/?text=' + encodeURIComponent(`Alhamdulillah, saya baru saja ${d.jenis.startsWith('zakat') ? 'menunaikan zakat' : 'berdonasi'}${d.kampanye ? ' untuk "' + d.kampanye + '"' : ''} melalui ${S.profil.nama || 'Yayasan Attaawun'}. Yuk ikut berbagi kebaikan: ${location.origin}/media/${d.kampanyeId ? '' : '#/infaq'}`))}">💬 Ajak teman berbagi</a>`;
function unduhKuitansi(d) {
  if (!window.LK || !LK.PDF) return toast('Pembuat PDF belum termuat');
  const pdf = new LK.PDF({ judul: 'Bukti Donasi', sub: `${d.kode} · ${fmtWaktu(d.lunasPada || d.dibuat)}`, usaha: S.profil.nama || 'Yayasan Attaawun',
    info: S.profil.alamat || "Pondok At-Ta'awun Citayam" });
  pdf.judulBagian('Rincian');
  pdf.kv('Nama donatur', d.nama); pdf.kv('Jenis', d.jenisNama); if (d.kampanye) pdf.kv('Program', d.kampanye);
  pdf.kv('Metode', d.metode === 'qris' ? 'QRIS' : d.metode === 'transfer' ? 'Transfer bank' : 'Tunai');
  pdf.kv('Tanggal diterima', fmtWaktu(d.lunasPada || d.dibuat));
  pdf.kv('Jumlah', rp(d.total), { bold: true, latar: true });
  if (d.doa) { pdf.judulBagian('Doa / niat'); pdf.teks(d.doa, { size: 9.5 }); }
  pdf.judulBagian('Doa untuk donatur');
  pdf.teks('Aajarakallahu fiima a\'thaita, wa baaraka laka fiima abqaita, wa ja\'alahu laka thahuuran.', { size: 9.5 });
  pdf.teks('Semoga Allah memberi pahala atas apa yang engkau berikan, memberkahi harta yang tersisa, dan menjadikannya penyuci bagimu.', { size: 9 });
  pdf.spasi(10); pdf.teks('Bukti ini dibuat otomatis oleh Attaawun Apps setelah donasi diverifikasi pengurus yayasan.', { size: 8 });
  const a = document.createElement('a'); a.href = URL.createObjectURL(pdf.blob()); a.download = `bukti-donasi-${d.kode}.pdf`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* =================== AKUN DONATUR =================== */
async function vAkun(q) {
  if (!donatur) {
    const mode = q.get('mode') === 'daftar' ? 'daftar' : 'masuk';
    const lokal = riwayatLokal();
    $('view').innerHTML = `<div class="wrap narrow"><div class="card ak">
      <div class="zk-tabs"><a href="#/akun" class="${mode === 'masuk' ? 'on' : ''}">Masuk</a><a href="#/akun?mode=daftar" class="${mode === 'daftar' ? 'on' : ''}">Daftar</a></div>
      <form id="akForm" novalidate>
        ${mode === 'daftar' ? '<label class="f"><span>Nama lengkap</span><input id="akNama" maxlength="80" autocomplete="name" required></label>' : ''}
        <label class="f"><span>No. WhatsApp</span><input id="akHp" inputmode="tel" maxlength="18" placeholder="08..." autocomplete="tel" required></label>
        ${mode === 'daftar' ? '<label class="f"><span>Email (opsional)</span><input id="akEmail" type="email" maxlength="120" autocomplete="email"></label>' : ''}
        <label class="f"><span>Password${mode === 'daftar' ? ' (min. 8 karakter)' : ''}</span><input id="akPw" type="password" autocomplete="${mode === 'daftar' ? 'new-password' : 'current-password'}" required></label>
        <button class="btn p blk" type="submit">${mode === 'daftar' ? 'Buat akun' : 'Masuk'}</button>
        <p class="mut small">Akun donatur menyimpan riwayat donasi &amp; zakat, bukti donasi, dan data Anda agar donasi berikutnya lebih cepat. Donasi bisa juga tanpa akun.</p>
      </form></div>
      ${lokal.length ? `<div class="card"><h2>Donasi dari perangkat ini</h2><div id="lokList">${lokal.map((k) => `<a class="row-a" href="#/status/${k}">${esc(k)} ›</a>`).join('')}</div></div>` : ''}</div>`;
    $('akForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('akForm').querySelector('[type=submit]'); btn.disabled = true;
      try {
        const d = await api('/akun/' + mode, { method: 'POST', body: { nama: $('akNama') && $('akNama').value, hp: $('akHp').value, email: $('akEmail') && $('akEmail').value, password: $('akPw').value } });
        simpanDonatur(d); toast(`Assalamu'alaikum, ${d.akun.nama} ✓`); vAkun(new URLSearchParams());
      } catch (err) { toast(err.message); btn.disabled = false; }
    };
    return;
  }
  $('view').innerHTML = muat();
  let d;
  try { d = await api('/akun/saya', { auth: true }); } catch (e) { if (e.status === 401) { toast('Silakan masuk lagi'); return vAkun(new URLSearchParams()); } throw e; }
  const bulanIni = new Date().getFullYear();
  const tahunIni = d.donasi.filter((x) => x.status === 'lunas' && new Date(x.lunasPada || x.dibuat).getFullYear() === bulanIni);
  $('view').innerHTML = `<div class="wrap narrow">
    <div class="card ak-h"><span class="dw-av lg">${esc(d.akun.nama[0].toUpperCase())}</span><div><h1>${esc(d.akun.nama)}</h1><p class="mut">${esc('0' + String(d.akun.hp).replace(/^62/, ''))}${d.akun.email ? ' · ' + esc(d.akun.email) : ''}</p></div>
      <button class="btn g sm" id="akKeluar">Keluar</button></div>
    <div class="ak-stat"><div><small>Total kebaikan</small><b>${rp(d.total)}</b></div><div><small>Zakat ditunaikan</small><b>${rp(d.zakat)}</b></div>
      <div><small>Donasi ${bulanIni}</small><b>${rp(tahunIni.reduce((s, x) => s + x.total, 0))}</b></div></div>
    <div class="btns"><a class="btn p" href="#/infaq">🤲 Donasi lagi</a><a class="btn s" href="#/zakat">🧮 Hitung zakat</a>${tahunIni.length ? `<button class="btn s" id="akRekap">📄 Rekap ${bulanIni} (PDF)</button>` : ''}</div>
    <div class="card"><h2>Riwayat donasi</h2>${d.donasi.length ? d.donasi.map((x) => `<a class="hist" href="#/status/${esc(x.kode)}">
      <div><b>${esc(x.kampanye || x.jenisNama)}</b><small>${esc(x.kode)} · ${esc(fmtWaktu(x.dibuat))}</small></div>
      <div class="r"><b>${rp(x.total)}</b><span class="badge ${x.status === 'lunas' ? '' : x.status === 'batal' ? 'off' : 'draft'}">${x.status === 'lunas' ? 'Diterima' : x.status === 'batal' ? 'Batal' : 'Menunggu'}</span></div></a>`).join('')
      : '<p class="mut">Belum ada donasi. Mulai kebaikan pertama Anda hari ini. 🤲</p>'}</div>
    <details class="card"><summary>⚙️ Ubah profil &amp; password</summary><form id="akEdit" novalidate>
      <label class="f"><span>Nama</span><input id="aeNama" value="${esc(d.akun.nama)}" maxlength="80"></label>
      <label class="f"><span>Email</span><input id="aeEmail" type="email" value="${esc(d.akun.email)}" maxlength="120"></label>
      <label class="f"><span>Password lama (bila ganti password)</span><input id="aePwL" type="password" autocomplete="current-password"></label>
      <label class="f"><span>Password baru</span><input id="aePwB" type="password" autocomplete="new-password"></label>
      <button class="btn p" type="submit">Simpan</button></form></details></div>`;
  $('akKeluar').onclick = () => { simpanDonatur(null); toast('Anda sudah keluar'); vAkun(new URLSearchParams()); };
  if ($('akRekap')) $('akRekap').onclick = () => {
    const pdf = new LK.PDF({ judul: `Rekap Donasi ${bulanIni}`, sub: d.akun.nama, usaha: S.profil.nama || 'Yayasan Attaawun' });
    pdf.judulBagian('Ringkasan'); pdf.kv('Total donasi diterima', rp(tahunIni.reduce((s, x) => s + x.total, 0)), { bold: true, latar: true });
    pdf.kv('Di antaranya zakat', rp(tahunIni.filter((x) => x.jenis.startsWith('zakat')).reduce((s, x) => s + x.total, 0)));
    pdf.judulBagian('Rincian');
    pdf.tabel([{ h: 'Tanggal', w: 0.18 }, { h: 'Kode', w: 0.16 }, { h: 'Jenis / program', w: 0.44 }, { h: 'Jumlah', w: 0.22, a: 'r' }],
      tahunIni.map((x) => [new Date(x.lunasPada || x.dibuat).toLocaleDateString('id-ID'), x.kode, x.kampanye || x.jenisNama, rp(x.total)]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(pdf.blob()); a.download = `rekap-donasi-${bulanIni}.pdf`; a.click();
  };
  $('akEdit').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/akun/saya', { method: 'PUT', auth: true, body: { nama: $('aeNama').value, email: $('aeEmail').value, passwordLama: $('aePwL').value, passwordBaru: $('aePwB').value } });
      simpanDonatur({ ...donatur, akun: r.akun }); toast('Profil disimpan ✓'); vAkun(new URLSearchParams());
    } catch (err) { toast(err.message); }
  };
}

/* =================== KABAR (konten syiar) =================== */
function kartuKabar(k) {
  const cv = k.cover ? `<img src="${fileUrl(k.cover)}" alt="" loading="lazy">` : ytId(k.video) ? `<img src="https://i.ytimg.com/vi/${ytId(k.video)}/hqdefault.jpg" alt="" loading="lazy">` : IKON_K[k.kategori] || '🕌';
  return `<a class="kartu" href="#/kabar/${encodeURIComponent(k.slug)}">
    <div class="cv">${cv}${k.video ? '<span class="play">▶ Video</span>' : k.nMedia > 1 ? `<span class="play">📷 ${k.nMedia}</span>` : ''}</div>
    <div class="bd"><div class="meta"><span class="badge">${esc(IKON_K[k.kategori] || '')} ${esc(S.kabarKat[k.kategori] || k.kategori)}</span><span>${esc(fmtTgl(k.tanggal))}</span></div>
    <h3>${esc(k.judul)}</h3>${k.ringkas ? `<p>${esc(k.ringkas)}</p>` : ''}</div></a>`;
}
const KB = { kat: '', q: '', hal: 1, items: [], total: 0 };
async function vKabar(q, tambah = false) {
  if (!tambah) { KB.kat = q.get('kat') || ''; KB.q = q.get('q') || ''; KB.hal = 1; $('view').innerHTML = muat(); }
  const d = await api(`/konten?hal=${KB.hal}&kategori=${encodeURIComponent(KB.kat)}&q=${encodeURIComponent(KB.q)}`);
  S.kabarKat = d.kategori; KB.total = d.total; KB.items = tambah ? KB.items.concat(d.items) : d.items;
  $('view').innerHTML = `<div class="wrap"><div class="pg-h"><h1>Kabar &amp; dokumentasi</h1><p class="mut">Dokumentasi kegiatan, syiar, kajian, dan laporan penyaluran amanah donatur.</p></div>
    <div class="tools"><div class="chips">${[['', 'Semua'], ...Object.entries(d.kategori)].map(([k, n]) => `<a href="#/kabar${k ? '?kat=' + k : ''}" class="chip-a ${KB.kat === k ? 'on' : ''}">${k ? IKON_K[k] + ' ' : ''}${esc(n)}</a>`).join('')}</div>
      <input type="search" id="kbQ" placeholder="🔍  Cari kegiatan atau artikel" value="${esc(KB.q)}" autocomplete="off" aria-label="Cari"></div>
    <div class="grid">${KB.items.map(kartuKabar).join('') || '<div class="empty"><b>🕌</b>Belum ada kabar yang cocok.</div>'}</div>
    <div class="more"><button class="btn s" id="kbMore" ${KB.items.length >= KB.total ? 'hidden' : ''}>Muat lebih banyak</button></div></div>`;
  let t; $('kbQ').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { location.hash = '#/kabar?' + new URLSearchParams({ ...(KB.kat ? { kat: KB.kat } : {}), q: $('kbQ').value.trim() }); }, 400); });
  $('kbMore').onclick = () => { KB.hal++; vKabar(q, true).catch((e) => toast(e.message)); };
}
async function vKabarDetail(slug) {
  $('view').innerHTML = muat();
  const k = await api('/konten/' + encodeURIComponent(slug));
  document.title = `${k.judul} · Yayasan Attaawun`;
  galeri = k.media.filter((m) => m.type.startsWith('image/'));
  const vid = k.media.filter((m) => m.type === 'video/mp4'), pdf = k.media.filter((m) => m.type === 'application/pdf'), yt = ytId(k.video);
  $('view').innerHTML = `<div class="wrap"><article class="det"><a class="btn g sm" href="#/kabar">‹ Semua kabar</a>
    <div><span class="badge">${esc(IKON_K[k.kategori] || '')} ${esc(S.kabarKat[k.kategori] || k.kategori)}</span><span class="mut small"> ${esc(fmtTgl(k.tanggal))}${k.lokasi ? ' · ' + esc(k.lokasi) : ''}</span></div>
    <h1>${esc(k.judul)}</h1>${k.ringkas ? `<p class="lead">${esc(k.ringkas)}</p>` : ''}
    ${yt ? `<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" title="Video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>` : ''}
    ${galeri.length ? `<div class="galeri">${galeri.map((m, i) => `<button data-g="${i}" aria-label="Lihat foto ${i + 1}"><img src="${fileUrl(m.id)}" alt="${esc(m.ket)}" loading="lazy"></button>`).join('')}</div>` : ''}
    ${vid.map((m) => `<div class="galeri"><video src="${fileUrl(m.id)}" controls preload="metadata" playsinline></video></div>`).join('')}
    <div class="isi">${isiHTML(k.isi)}</div>
    ${pdf.map((m) => `<a class="file-row" href="${fileUrl(m.id)}" target="_blank" rel="noopener">📄 <span>${esc(m.ket || 'Dokumen PDF')}</span></a>`).join('')}
    <section class="zk-cta"><div><h2>🤲 Ikut berbagi kebaikan</h2><p>Dukung kegiatan seperti ini melalui infaq, sedekah, atau program yayasan.</p></div><a class="btn p" href="#/infaq">Donasi sekarang</a></section>
    ${bagikan(k.judul)}</article></div>`;
}

/* ---------- lightbox ---------- */
function lb(i) { if (!galeri.length) return; gi = (i + galeri.length) % galeri.length; $('lbImg').src = fileUrl(galeri[gi].id); $('lbKet').textContent = galeri[gi].ket || `${gi + 1} / ${galeri.length}`; $('lbP').hidden = $('lbN').hidden = galeri.length < 2; $('lb').classList.add('show'); }
const lbTutup = () => $('lb').classList.remove('show');
$('lbX').onclick = lbTutup; $('lbP').onclick = () => lb(gi - 1); $('lbN').onclick = () => lb(gi + 1);
$('lb').addEventListener('click', (e) => { if (e.target === $('lb')) lbTutup(); });
let sx = 0;
$('lb').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
$('lb').addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) lb(gi + (dx < 0 ? 1 : -1)); });
document.addEventListener('keydown', (e) => { if (!$('lb').classList.contains('show')) return; if (e.key === 'Escape') lbTutup(); if (e.key === 'ArrowRight') lb(gi + 1); if (e.key === 'ArrowLeft') lb(gi - 1); });

/* ---------- klik umum ---------- */
document.addEventListener('click', async (e) => {
  const g = e.target.closest('[data-g]'); if (g) return lb(Number(g.dataset.g));
  const c = e.target.closest('[data-salin]');
  if (c) { try { await navigator.clipboard.writeText(c.dataset.salin); toast('Disalin ✓'); } catch { prompt('Salin:', c.dataset.salin); } return; }
  const s = e.target.closest('[data-share]');
  if (s) {
    const url = location.href, judul = s.dataset.judul || document.title;
    if (s.dataset.share === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(`${judul}\n${url}`), '_blank', 'noopener');
    else if (s.dataset.share === 'native' && navigator.share) navigator.share({ title: judul, url }).catch(() => {});
    else { try { await navigator.clipboard.writeText(url); toast('Tautan disalin ✓'); } catch { prompt('Salin tautan ini:', url); } }
  }
});

/* ---------- router ---------- */
async function rute() {
  clearInterval(pollT);
  // tautan lama: /media/?id=slug -> kabar
  const lama = new URLSearchParams(location.search).get('id');
  if (lama && !location.hash) { history.replaceState(null, '', '/media/#/kabar/' + encodeURIComponent(lama)); }
  const [path, qs] = (location.hash.replace(/^#/, '') || '/').split('?');
  const seg = path.split('/').filter(Boolean), q = new URLSearchParams(qs || '');
  const nav = seg[0] === 'bayar' || seg[0] === 'status' ? '' : seg[0] || 'beranda';
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
  document.body.dataset.hal = seg[0] || 'beranda';
  if (!['program', 'kabar'].includes(seg[0]) || !seg[1]) document.title = 'Yayasan Attaawun · Donasi, Zakat & Kabar Kebaikan';
  window.scrollTo(0, 0);
  try {
    if (!seg.length) await vBeranda();
    else if (seg[0] === 'program') await (seg[1] ? vProgramDetail(decodeURIComponent(seg[1])) : vProgram(q));
    else if (seg[0] === 'zakat') await vZakat(q);
    else if (seg[0] === 'infaq') vInfaq(q);
    else if (seg[0] === 'bayar') await vBayar(q);
    else if (seg[0] === 'status' && seg[1]) await vStatus(decodeURIComponent(seg[1]));
    else if (seg[0] === 'kabar') await (seg[1] ? vKabarDetail(decodeURIComponent(seg[1])) : vKabar(q));
    else if (seg[0] === 'akun') await vAkun(q);
    else await vBeranda();
  } catch (e) { $('view').innerHTML = gagal(e); }
  $('view').focus({ preventScroll: true });
}
window.addEventListener('hashchange', rute);

/* ---------- mulai ---------- */
(async () => {
  simpanDonatur(donatur);
  try {
    S.profil = await api('/profil');
    const p = S.profil;
    if (p.nama) { $('pNama').textContent = p.nama; $('fNama').textContent = p.nama; }
    if (p.alamat) $('pAlamat').textContent = p.alamat;
    if (p.instagram) { $('pIg').href = 'https://instagram.com/' + encodeURIComponent(p.instagram); $('pIg').hidden = false; }
    if (/^https:\/\//.test(p.youtube || '')) { $('pYt').href = p.youtube; $('pYt').hidden = false; }
    if (p.wa) { $('pWaF').href = `https://wa.me/${p.wa}`; $('pWaF').hidden = false; }
  } catch { /* tetap tampil */ }
  rute();
})();
