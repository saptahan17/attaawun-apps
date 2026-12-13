// Adaptor Vercel Blob (store PRIVATE) -> antarmuka penyimpanan lib/*-core.mjs
// (get, getWithMetadata, set, setJSON, delete), sama seperti Netlify Blobs / Cloudflare.
// sdk = { put, get, del } dari '@vercel/blob' (disuntikkan agar bisa diuji tanpa akun Vercel).
//
// - Data JSON dibaca dengan useCache:false agar selalu versi terbaru dari origin.
// - Penulisan bersyarat: ifMatch (etag) -> BlobPreconditionFailedError bila diubah orang lain;
//   onlyIfNew -> allowOverwrite:false (gagal bila sudah ada).
// - File biner disimpan dengan contentType-nya; Vercel Blob tidak punya metadata bebas, jadi
//   metadata.type diambil dari contentType.
const sudahAda = (e) => /already exists|precondition|etag/i.test(String((e && e.message) || '')) ||
  ['BlobPreconditionFailedError'].includes(e && e.name);

export function vercelBlobStore(sdk, { prefix = '', token } = {}) {
  const k = (key) => prefix + key;
  const auth = token ? { token } : {};
  async function ambil(key) {
    const r = await sdk.get(k(key), { access: 'private', useCache: false, ...auth });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return { buf: await new Response(r.stream).arrayBuffer(), blob: r.blob };
  }
  const ubahKe = (buf, type) => (type === 'json' ? JSON.parse(new TextDecoder().decode(buf))
    : type === 'text' ? new TextDecoder().decode(buf) : buf);
  async function tulis(key, body, contentType, o = {}) {
    const opsi = { access: 'private', addRandomSuffix: false, contentType, cacheControlMaxAge: 60, ...auth };
    if (o.onlyIfNew) opsi.allowOverwrite = false;
    else { opsi.allowOverwrite = true; if (o.onlyIfMatch) opsi.ifMatch = o.onlyIfMatch; }
    try {
      const r = await sdk.put(k(key), body, opsi);
      return { modified: true, etag: r && r.etag };
    } catch (e) {
      if ((o.onlyIfNew || o.onlyIfMatch) && sudahAda(e)) return { modified: false };
      throw e;
    }
  }
  return {
    async get(key, { type } = {}) {
      const r = await ambil(key);
      return r ? ubahKe(r.buf, type) : null;
    },
    async getWithMetadata(key, { type } = {}) {
      const r = await ambil(key);
      if (!r) return null;
      return { data: ubahKe(r.buf, type), etag: r.blob && r.blob.etag, metadata: { type: r.blob && r.blob.contentType } };
    },
    setJSON(key, data, o = {}) { return tulis(key, JSON.stringify(data), 'application/json', o); },
    set(key, value, o = {}) {
      const type = (o.metadata && o.metadata.type) || 'application/octet-stream';
      return tulis(key, value, type, o);
    },
    async delete(key) { await sdk.del(k(key), auth); }
  };
}
