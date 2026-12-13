// Penghubung Vercel Functions (Web standard Request/Response) -> logika bersama di lib/.
// Dipakai oleh api/sync.js dan api/media.js. sdk = modul '@vercel/blob' (bisa diganti tiruan saat diuji).
import { createApp } from './media-core.mjs';
import { handleSync } from './sync-core.mjs';
import { vercelBlobStore } from './vercel-blob-store.mjs';

export const MAX_FILE = 4 * 1024 * 1024;   // batas body Vercel Function 4,5 MB (sisakan ruang header)
const json = (o, s) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8' } });

export function makeHandlers(sdk, env = process.env) {
  let app = null, kunci = '';
  const siap = () => !!(env.BLOB_READ_WRITE_TOKEN || env.VERCEL_OIDC_TOKEN || env.BLOB_STORE_ID);

  async function sync(req) {
    if (!siap()) return json({ error: 'Vercel Blob belum terhubung ke project' }, 503);
    return handleSync(req, vercelBlobStore(sdk, { prefix: 'sync/' }));
  }

  // vercel.json menulis ulang /api/media/<path> -> /api/media?__p=<path>; pulihkan path aslinya
  function pulihkan(req) {
    const u = new URL(req.url);
    const p = u.searchParams.get('__p');
    if (p === null || u.pathname.replace(/\/+$/, '') !== '/api/media') return req;
    u.searchParams.delete('__p');
    u.pathname = '/api/media/' + p.replace(/^\/+/, '');
    const init = { method: req.method, headers: req.headers };
    if (!['GET', 'HEAD'].includes(req.method)) { init.body = req.body; init.duplex = 'half'; }
    return new Request(u, init);
  }

  async function media(req) {
    if (!siap()) return json({ error: 'Vercel Blob belum terhubung ke project' }, 503);
    const k = `${env.ADMIN_PASSWORD || ''}|${env.SESSION_SECRET || ''}`;
    if (!app || k !== kunci) {
      app = createApp({ store: vercelBlobStore(sdk, { prefix: 'media/' }),
        env: { ADMIN_PASSWORD: env.ADMIN_PASSWORD, SESSION_SECRET: env.SESSION_SECRET }, maxFile: MAX_FILE });
      kunci = k;
    }
    try {
      const r = pulihkan(req);
      const ip = (r.headers.get('x-forwarded-for') || '').split(',')[0].trim() || r.headers.get('x-real-ip') || '';
      const res = await app.handle(r, { ip });
      // file media tidak pernah berubah (id acak): biarkan CDN Vercel menyimpannya, hemat kuota Blob
      if (r.method === 'GET' && /\/api\/media\/file\//.test(new URL(r.url).pathname) && res.status === 200) {
        res.headers.set('CDN-Cache-Control', 'public, max-age=31536000, immutable');
      }
      return res;
    } catch (e) {
      console.error('media error', (e && e.stack) || e);
      return json({ error: 'Terjadi kesalahan di server' }, 500);
    }
  }
  return { sync, media };
}
