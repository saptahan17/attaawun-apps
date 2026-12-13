// Penyimpanan Cloudflare paket GRATIS (tanpa kartu): D1 untuk data JSON, Workers KV untuk file.
// Antarmuka sama dengan Netlify Blobs (get, getWithMetadata, set, setJSON, delete), dipakai lib/*-core.mjs.
//
// D1 (konsisten kuat, mendukung transaksi): dokumen JSON. Satu baris D1 maks ~2 MB, jadi teks dipecah
// per 900 KB ke tabel doc_part. Tiap versi punya etag sendiri; penunjuk versi (tabel doc) baru diganti
// setelah semua bagian tertulis, dengan syarat etag lama masih sama (compare-and-swap). Pembaca memakai
// satu query JOIN, jadi selalu melihat versi yang utuh.
// KV: file biner (maks 25 MB per nilai). Kunci file acak & tidak pernah ditimpa, jadi sifat KV yang
// "konsisten akhirnya" tidak masalah.
const PART = 900_000;
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS doc (k TEXT PRIMARY KEY, etag TEXT NOT NULL, parts INTEGER NOT NULL, t INTEGER)',
  'CREATE TABLE IF NOT EXISTS doc_part (k TEXT NOT NULL, etag TEXT NOT NULL, i INTEGER NOT NULL, v TEXT NOT NULL, PRIMARY KEY (k, etag, i))'
];
const siap = new WeakMap();
const etagBaru = () => [...crypto.getRandomValues(new Uint8Array(10))].map((x) => x.toString(16).padStart(2, '0')).join('');

export function cfStore({ db, kv, prefix = '' }) {
  const k = (key) => prefix + key;
  const isFile = (key) => key.startsWith('file/');
  async function skema() {
    if (!siap.has(db)) siap.set(db, db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { siap.delete(db); throw e; }));
    await siap.get(db);
  }
  async function bacaDoc(key) {
    await skema();
    const { results } = await db.prepare(
      'SELECT d.etag AS etag, d.parts AS parts, p.v AS v FROM doc d JOIN doc_part p ON p.k = d.k AND p.etag = d.etag WHERE d.k = ? ORDER BY p.i'
    ).bind(k(key)).all();
    if (!results.length || results.length !== results[0].parts) return null;
    return { text: results.map((r) => r.v).join(''), etag: results[0].etag };
  }
  async function tulisDoc(key, text, o = {}) {
    await skema();
    const kk = k(key), baru = etagBaru(), t = Date.now();
    const bagian = [];
    for (let i = 0; i < text.length || i === 0; i += PART) bagian.push(text.slice(i, i + PART));
    await db.batch(bagian.map((v, i) => db.prepare('INSERT INTO doc_part (k, etag, i, v) VALUES (?, ?, ?, ?)').bind(kk, baru, i, v)));
    let lama = o.onlyIfMatch;
    for (let coba = 0; coba < 8; coba++) {
      let res;
      if (o.onlyIfNew) {
        res = await db.prepare('INSERT INTO doc (k, etag, parts, t) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO NOTHING').bind(kk, baru, bagian.length, t).run();
      } else {
        if (!o.onlyIfMatch) { const r = await db.prepare('SELECT etag FROM doc WHERE k = ?').bind(kk).first(); lama = r ? r.etag : null; }
        res = lama
          ? await db.prepare('UPDATE doc SET etag = ?, parts = ?, t = ? WHERE k = ? AND etag = ?').bind(baru, bagian.length, t, kk, lama).run()
          : await db.prepare('INSERT INTO doc (k, etag, parts, t) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO NOTHING').bind(kk, baru, bagian.length, t).run();
      }
      if (res.meta.changes === 1) {
        if (lama) await db.prepare('DELETE FROM doc_part WHERE k = ? AND etag = ?').bind(kk, lama).run();
        return { modified: true, etag: baru };
      }
      if (o.onlyIfNew || o.onlyIfMatch) break;   // syarat tidak terpenuhi
    }
    await db.prepare('DELETE FROM doc_part WHERE k = ? AND etag = ?').bind(kk, baru).run();
    return { modified: false };
  }
  return {
    async get(key, { type } = {}) {
      if (isFile(key)) return kv.get(k(key), type === 'json' ? 'json' : type === 'text' ? 'text' : 'arrayBuffer');
      const d = await bacaDoc(key);
      return d ? (type === 'json' ? JSON.parse(d.text) : d.text) : null;
    },
    async getWithMetadata(key, { type } = {}) {
      if (isFile(key)) {
        const r = await kv.getWithMetadata(k(key), type === 'json' ? 'json' : 'arrayBuffer');
        return r && r.value != null ? { data: r.value, etag: undefined, metadata: r.metadata || {} } : null;
      }
      const d = await bacaDoc(key);
      return d ? { data: type === 'json' ? JSON.parse(d.text) : d.text, etag: d.etag, metadata: {} } : null;
    },
    async setJSON(key, data, o = {}) { return tulisDoc(key, JSON.stringify(data), o); },
    async set(key, value, o = {}) {
      if (!isFile(key)) return tulisDoc(key, typeof value === 'string' ? value : new TextDecoder().decode(value), o);
      await kv.put(k(key), value, o.metadata ? { metadata: o.metadata } : undefined);
      return { modified: true };
    },
    async delete(key) {
      if (isFile(key)) return kv.delete(k(key));
      await skema();
      await db.batch([db.prepare('DELETE FROM doc WHERE k = ?').bind(k(key)), db.prepare('DELETE FROM doc_part WHERE k = ?').bind(k(key))]);
    }
  };
}
