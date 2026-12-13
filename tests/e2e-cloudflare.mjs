// Uji ujung-ke-ujung di runtime Cloudflare lokal (wrangler pages dev + D1 & KV lokal).
// Jalankan: WRANGLER=/path/ke/wrangler node tests/e2e-cloudflare.mjs
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WR = process.env.WRANGLER || 'wrangler';
const PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const PW = 'uji-lokal-' + Math.random().toString(36).slice(2);
const persist = mkdtempSync(join(process.env.KIROCREW_SCRATCH || tmpdir(), 'wr-'));
const child = spawn(WR, ['pages', 'dev', 'public', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', persist,
  '--binding', `ADMIN_PASSWORD=${PW}`, '--log-level', 'error'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
const hasil = [];
const cek = (n, c) => { hasil.push([n, !!c]); if (!c) console.log('GAGAL:', n); };
try {
  for (let i = 0; ; i++) {
    try { const r = await fetch(BASE + '/manifest.json'); if (r.ok) break; } catch { /* belum siap */ }
    if (i > 120) throw new Error('wrangler tidak menyala:\n' + log.slice(-1500));
    await new Promise((r) => setTimeout(r, 500));
  }
  const j = async (m, p, body, tok, h = {}) => {
    const hd = { ...h }; if (tok) hd.authorization = 'Bearer ' + tok; if (body !== undefined && !(body instanceof Uint8Array)) hd['content-type'] = 'application/json';
    const r = await fetch(BASE + p, { method: m, headers: hd, body: body instanceof Uint8Array ? body : body !== undefined ? JSON.stringify(body) : undefined });
    return { s: r.status, r, d: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.arrayBuffer() };
  };
  // Halaman statis
  for (const p of ['/', '/media/', '/admin/', '/js/yatim.js', '/css/syiar.css']) cek('statis ' + p, (await fetch(BASE + p)).status === 200);
  const adm = await fetch(BASE + '/admin/');
  cek('header noindex admin', (adm.headers.get('x-robots-tag') || '').includes('noindex'));
  cek('header nosniff', (await fetch(BASE + '/')).headers.get('x-content-type-options') === 'nosniff');
  // Sinkronisasi
  const id = 'a'.repeat(64), data = 'QUJDREVGR0hJSktMTU5PUA==.UVJTVFVWV1hZWjEyMzQ1Njc4';
  cek('sync 404 awal', (await j('GET', '/api/sync?id=' + id)).s === 404);
  cek('sync PUT', (await j('PUT', '/api/sync?id=' + id, { data })).s === 200);
  cek('sync GET', (await j('GET', '/api/sync?id=' + id)).d.data === data);
  cek('sync id rusak 400', (await j('GET', '/api/sync?id=xx')).s === 400);
  // Media
  cek('login salah 401', (await j('POST', '/api/media/login', { password: 'salah' })).s === 401);
  const tok = (await j('POST', '/api/media/login', { password: PW })).d.token;
  cek('login benar', !!tok);
  cek('admin tanpa token 401', (await j('GET', '/api/media/admin/crm')).s === 401);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 2000 }, (_, i) => i % 256)]);
  const up = await j('POST', '/api/media/admin/upload', jpg, tok, { 'content-type': 'image/jpeg', 'x-nama': 'foto.jpg' });
  cek('upload 201', up.s === 201);
  const big = new Uint8Array(8 * 1024 * 1024); big.set([0xff, 0xd8, 0xff]);
  cek('upload 8 MB diterima (KV, batas 20 MB)', (await j('POST', '/api/media/admin/upload', big, tok, { 'content-type': 'image/jpeg' })).s === 201);
  const f = await fetch(BASE + '/api/media/file/' + up.d.id);
  cek('file dapat diambil', f.status === 200 && f.headers.get('content-type') === 'image/jpeg' && new Uint8Array(await f.arrayBuffer()).length === jpg.length);
  const k = await j('POST', '/api/media/admin/konten', { judul: 'Santunan Yatim', kategori: 'dokumentasi', tanggal: '2026-12-12', status: 'terbit', media: [{ id: up.d.id, type: 'image/jpeg' }] }, tok);
  cek('konten dibuat', k.s === 201);
  cek('konten ubah (etag R2)', (await j('PUT', '/api/media/admin/konten/' + k.d.id, { ...k.d, judul: 'Santunan Yatim Desember' }, tok)).d.judul === 'Santunan Yatim Desember');
  const pub = await j('GET', '/api/media/konten');
  cek('konten publik', pub.d.total === 1 && pub.d.items[0].judul === 'Santunan Yatim Desember');
  const par = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => j('POST', '/api/media/admin/donatur', { nama: 'Donatur ' + i, hp: '08120000030' + i }, tok)));
  cek('donatur bersamaan semua tersimpan', (await j('GET', '/api/media/admin/crm', undefined, tok)).d.donatur.length === 6 && par.every((x) => x.s === 201));
  // sinkronisasi besar (>900 KB) dipecah ke beberapa baris D1
  const besar = 'QUJD'.repeat(500000) + '.' + 'REVG'.repeat(10);
  cek('sync 2 MB (multi-bagian D1)', (await j('PUT', '/api/sync?id=' + 'b'.repeat(64), { data: besar })).s === 200 && (await j('GET', '/api/sync?id=' + 'b'.repeat(64))).d.data === besar);
  cek('sync timpa versi', (await j('PUT', '/api/sync?id=' + 'b'.repeat(64), { data })).s === 200 && (await j('GET', '/api/sync?id=' + 'b'.repeat(64))).d.data === data);
  cek('profil publik + maxFile 20 MB', (await j('GET', '/api/media/profil')).d.maxFile === 20 * 1024 * 1024);
  cek('hapus konten + file', (await j('DELETE', '/api/media/admin/konten/' + k.d.id, undefined, tok)).s === 200 && (await fetch(BASE + '/api/media/file/' + up.d.id)).status === 404);
} catch (e) {
  console.error(e.message); hasil.push(['jalan', false]);
} finally {
  child.kill('SIGTERM');
}
const gagal = hasil.filter((h) => !h[1]);
console.log(`LULUS ${hasil.length - gagal.length}/${hasil.length}`);
if (gagal.length) { console.log(log.slice(-1500)); process.exitCode = 1; }
setTimeout(() => process.exit(), 1500).unref();
