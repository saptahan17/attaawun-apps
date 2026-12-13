'use strict';
/*
 * Attaawun Apps - login pengguna & data bersama di server.
 * - Saat dibuka dari situs (https), aplikasi meminta login (username + password).
 * - Setelah login, data keuangan & anak yatim disimpan di server (/api/media/admin/data) dan
 *   digabung per record dengan data di HP (logika merge yang sama dengan sinkronisasi kode).
 * - Peran: admin & bendahara bisa mengubah; tim media & pengurus hanya melihat.
 * - Data tetap tersimpan di HP, jadi aplikasi tetap bisa dibuka saat offline.
 * Dimuat TERAKHIR (setelah app.js & yatim.js) dan memulai aplikasi lewat mulai().
 */
const AUTH_KEY = 'attaawun-auth';
const PERAN_NAMA = { admin: 'Admin', bendahara: 'Bendahara', media: 'Tim Media', pengurus: 'Pengurus' };
let auth = (() => { try { const a = JSON.parse(localStorage.getItem(AUTH_KEY)); return a && a.token ? a : null; } catch { return null; } })();
let serverEtag = null;

const situsOnline = () => /^https?:$/.test(location.protocol);
const serverMode = () => !!(auth && auth.token);
const bisaUbah = () => !serverMode() || ['admin', 'bendahara'].includes(auth.user.role);
function guardUbah() {
  if (bisaUbah()) return true;
  toast(`Akun ${PERAN_NAMA[auth.user.role] || ''} hanya bisa melihat data`);
  return false;
}
function simpanAuth(a) { auth = a; if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a)); else localStorage.removeItem(AUTH_KEY); }

/* ---------- layar login ---------- */
function tampilLogin(pesan = '') {
  document.body.classList.add('need-login');
  $('loginGate').hidden = false;
  $('lgMsg').textContent = pesan;
  setTimeout(() => ($('lgUser').value ? $('lgPw') : $('lgUser')).focus(), 50);
}
function tutupLogin() { document.body.classList.remove('need-login'); $('loginGate').hidden = true; }
$('lgForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('lgForm').querySelector('button[type=submit]');
  btn.disabled = true; $('lgMsg').textContent = 'Memeriksa…';
  try {
    const r = await fetch('/api/media/login', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: $('lgUser').value.trim(), password: $('lgPw').value }) });
    if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('Server belum aktif di situs ini');
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Gagal masuk');
    const ganti = auth && auth.user && auth.user.id !== d.user.id;
    simpanAuth({ token: d.token, user: d.user, exp: Date.now() + d.berlaku * 3600e3 });
    $('lgPw').value = '';
    if (ganti) gantiPengguna();
    tutupLogin();
    if (!db) await init(); else { renderAkun(); await sinkron(true); }
    toast(`Assalamu'alaikum, ${d.user.nama} ✓`);
  } catch (err) { $('lgMsg').textContent = err.message; }
  finally { btn.disabled = false; }
});
// Pengguna lain masuk di HP ini: jangan campur data HP dengan akun sebelumnya
function gantiPengguna() {
  sync.ubah = {}; sync.hapus = {}; sync.belumTerkirim = false; serverEtag = null;
  saveSync();
}

/* ---------- API data ---------- */
async function apiData(method, body) {
  const r = await fetch('/api/media/admin/data', { method, cache: 'no-store',
    headers: { authorization: 'Bearer ' + auth.token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('noserver');
  const d = await r.json();
  if (r.status === 401) { const e = new Error('sesi'); e.pesan = d.error; throw e; }
  if (r.status === 409) throw new Error('bentrok');
  if (!r.ok) { const e = new Error('http'); e.pesan = d.error; throw e; }
  return d;
}
async function sinkronServer(manual) {
  if (syncBusy) { syncAgain = true; return; }
  if (!navigator.onLine) { setSyncState('offline'); if (manual) toast('Tidak ada koneksi internet'); return; }
  syncBusy = true; setSyncState('busy');
  try {
    let berubah = false;
    for (let coba = 0; coba < 4; coba++) {
      const rec = await apiData('GET');
      serverEtag = rec.etag;
      const before = canon(payloadOf());
      if (rec.data) applyMerged(merge(rec));
      const after = payloadOf(), afterStr = canon(after);
      if (afterStr !== before) berubah = true;
      if (rec.data) { sync.oleh = rec.oleh; sync.waktuData = rec.waktu; }
      if (afterStr === (rec.data ? canon(rec) : '') || !bisaUbah()) break;
      try {
        const w = await apiData('PUT', { ...after, etag: serverEtag });
        serverEtag = w.etag; sync.oleh = w.oleh; sync.waktuData = w.waktu;
        break;
      } catch (e) { if (e.message !== 'bentrok') throw e; }   // pengurus lain baru menyimpan: ambil & gabung ulang
    }
    sync.terakhir = Date.now(); sync.belumTerkirim = false; saveSync();
    if (berubah) render();
    setSyncState('ok');
    if (manual) toast(berubah ? 'Data yayasan diperbarui ✓' : 'Sudah sinkron ✓');
  } catch (e) {
    if (e.message === 'sesi') { setSyncState('err', 'Sesi berakhir, silakan masuk lagi'); tampilLogin(e.pesan || 'Sesi berakhir, silakan masuk lagi'); }
    else {
      const msg = e.message === 'noserver' ? 'Server belum aktif di situs ini' : e.pesan || 'Gagal sinkron, akan dicoba lagi otomatis';
      setSyncState('err', msg); if (manual) toast(msg);
    }
  } finally {
    syncBusy = false;
    if (syncAgain) { syncAgain = false; setTimeout(() => sinkron(), 800); }
  }
}

/* ---------- kartu akun di menu Atur ---------- */
function renderAkun() {
  const on = serverMode();
  $('cardAkun').hidden = !on;
  $('cardSync').hidden = on;
  document.body.classList.toggle('ro', on && !bisaUbah());
  if (!on) return;
  const u = auth.user;
  $('akNama').textContent = u.nama;
  $('akInfo').textContent = `@${u.username} · ${PERAN_NAMA[u.role] || u.role}${bisaUbah() ? '' : ' · hanya melihat'}`;
  $('btnAkUsers').hidden = u.role !== 'admin';
  $('btnAkMedia').hidden = !['admin', 'bendahara', 'media'].includes(u.role);
  $('btnAkPw').hidden = u.id === 'root';
  $('syncDot').hidden = false;
  if ($('akStatus')) renderSync();
}
function keluar() {
  const pending = sync.belumTerkirim && bisaUbah() ? '\n\n⚠️ Ada perubahan yang belum terkirim ke server dan akan hilang.' : '';
  if (!confirm(`Keluar dari akun ${auth.user.nama}?\n\nData yayasan di HP ini akan dihapus. Data tetap aman di server dan muncul lagi setelah masuk.${pending}`)) return;
  simpanAuth(null);
  localStorage.removeItem(KEY);
  localStorage.removeItem(SYNC_KEY);
  location.reload();
}
async function gantiPw() {
  const lama = prompt('Password lama:'); if (lama === null) return;
  const baru = prompt('Password baru (minimal 8 karakter):'); if (baru === null) return;
  if (baru.length < 8) return toast('Password baru minimal 8 karakter');
  if (prompt('Ulangi password baru:') !== baru) return toast('Password baru tidak sama');
  const r = await fetch('/api/media/admin/me/password', { method: 'PUT', headers: { authorization: 'Bearer ' + auth.token, 'content-type': 'application/json' },
    body: JSON.stringify({ lama, baru }) });
  const d = await r.json().catch(() => ({}));
  toast(r.ok ? 'Password diganti ✓' : d.error || 'Gagal mengganti password');
}
$('btnAkKeluar').addEventListener('click', keluar);
$('btnAkPw').addEventListener('click', gantiPw);
$('btnAkSync').addEventListener('click', () => sinkron(true));

/* ---------- mulai ---------- */
function mulai() {
  if (situsOnline() && !serverMode()) return tampilLogin();
  init();
}
mulai();
