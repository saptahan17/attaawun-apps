// Cloudflare Pages Function: /api/sync (sinkronisasi pengurus terenkripsi). Penyimpanan: D1 binding DB.
import { handleSync } from '../../lib/sync-core.mjs';
import { cfStore } from '../../lib/cf-store.mjs';

export async function onRequest({ request, env }) {
  if (!env.DB) return Response.json({ error: 'Database D1 belum terhubung (binding DB)' }, { status: 503 });
  return handleSync(request, cfStore({ db: env.DB, kv: env.FILES, prefix: 'sync/' }));
}
