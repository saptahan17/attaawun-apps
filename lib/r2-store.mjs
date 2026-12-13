// Adaptor Cloudflare R2 -> antarmuka penyimpanan yang dipakai lib/*-core.mjs
// (sama dengan Netlify Blobs: get, getWithMetadata, set, setJSON, delete).
// R2 konsisten kuat: data yang baru ditulis langsung terbaca. Penulisan bersyarat memakai etag.
export function r2Store(bucket, prefix = '') {
  const k = (key) => prefix + key;
  const baca = async (obj, type) => (type === 'json' ? obj.json() : type === 'text' ? obj.text() : obj.arrayBuffer());
  const meta = (obj) => { try { return obj.customMetadata && obj.customMetadata.m ? JSON.parse(obj.customMetadata.m) : {}; } catch { return {}; } };
  const syarat = (o = {}) => (o.onlyIfMatch ? { onlyIf: { etagMatches: o.onlyIfMatch } }
    : o.onlyIfNew ? { onlyIf: new Headers({ 'if-none-match': '*' }) } : {});
  return {
    async get(key, { type } = {}) {
      const obj = await bucket.get(k(key));
      return obj ? baca(obj, type) : null;
    },
    async getWithMetadata(key, { type } = {}) {
      const obj = await bucket.get(k(key));
      return obj ? { data: await baca(obj, type), etag: obj.etag, metadata: meta(obj) } : null;
    },
    async setJSON(key, data, o = {}) {
      const r = await bucket.put(k(key), JSON.stringify(data), { httpMetadata: { contentType: 'application/json' }, ...syarat(o) });
      return r ? { modified: true, etag: r.etag } : { modified: false };
    },
    async set(key, value, o = {}) {
      const r = await bucket.put(k(key), value, {
        httpMetadata: o.metadata && o.metadata.type ? { contentType: o.metadata.type } : undefined,
        customMetadata: o.metadata ? { m: JSON.stringify(o.metadata) } : undefined, ...syarat(o)
      });
      return r ? { modified: true, etag: r.etag } : { modified: false };
    },
    async delete(key) { await bucket.delete(k(key)); }
  };
}
