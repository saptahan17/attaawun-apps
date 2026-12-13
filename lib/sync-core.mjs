// Attaawun Apps - sinkronisasi pengurus (dipakai Cloudflare Pages Functions & Netlify Functions).
//
// Server TIDAK bisa membaca data: HP mengenkripsi data (AES-GCM) dengan kunci yang
// diturunkan dari kode yayasan sebelum dikirim. Server hanya menyimpan teks acak.
// Kunci penyimpanan (id) = SHA-256 dari kode yayasan, jadi tidak bisa ditebak.
const ID = /^[a-f0-9]{64}$/;
const DATA = /^[A-Za-z0-9+/=]{16,}\.[A-Za-z0-9+/=]{16,}$/;
export const MAX_BYTES = 4 * 1024 * 1024;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

export async function handleSync(req, store, now = () => Date.now()) {
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'id tidak valid' }, 400);

  if (req.method === 'GET') {
    const rec = await store.get(id, { type: 'json' });
    return rec ? json(rec) : json({ error: 'not_found' }, 404);
  }
  if (req.method === 'PUT') {
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: 'data terlalu besar' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'json tidak valid' }, 400); }
    if (!body || typeof body.data !== 'string' || !DATA.test(body.data)) return json({ error: 'format tidak valid' }, 400);
    const rec = { data: body.data, t: now() };
    await store.setJSON(id, rec);
    return json({ ok: true, t: rec.t });
  }
  return json({ error: 'metode tidak didukung' }, 405);
}
