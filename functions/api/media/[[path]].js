// Cloudflare Pages Function: /api/media dan /api/media/* (konten syiar, file, donatur, broadcast).
// Penyimpanan gratis: D1 (binding DB) untuk data, Workers KV (binding FILES) untuk file.
// Secret: ADMIN_PASSWORD (wajib), SESSION_SECRET (opsional).
import { createApp } from '../../../lib/media-core.mjs';
import { cfStore } from '../../../lib/cf-store.mjs';

const MAX_FILE = 20 * 1024 * 1024;   // KV menerima s.d. 25 MB per file
let app = null, kunci = '';

export async function onRequest({ request, env }) {
  if (!env.DB || !env.FILES) return Response.json({ error: 'D1 (DB) atau KV (FILES) belum terhubung' }, { status: 503 });
  // Satu app per isolate agar antrean simpan (per kunci) berlaku untuk permintaan bersamaan
  const k = `${env.ADMIN_PASSWORD || ''}|${env.SESSION_SECRET || ''}`;
  if (!app || k !== kunci) {
    app = createApp({ store: cfStore({ db: env.DB, kv: env.FILES, prefix: 'media/' }),
      env: { ADMIN_PASSWORD: env.ADMIN_PASSWORD, SESSION_SECRET: env.SESSION_SECRET }, maxFile: MAX_FILE });
    kunci = k;
  }
  try {
    return await app.handle(request, { ip: request.headers.get('CF-Connecting-IP') || '' });
  } catch (e) {
    console.error('media error', (e && e.stack) || e);
    return Response.json({ error: 'Terjadi kesalahan di server' }, { status: 500 });
  }
}
