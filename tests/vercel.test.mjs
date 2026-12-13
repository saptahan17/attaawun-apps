// Uji jalur Vercel (api/ + lib/vercel-*.mjs) dengan tiruan @vercel/blob yang meniru perilakunya:
// etag per versi, ifMatch -> BlobPreconditionFailedError, allowOverwrite:false -> "already exists",
// get(private) -> { statusCode, stream, blob }.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandlers } from '../lib/vercel-handler.mjs';

class BlobPreconditionFailedError extends Error { constructor() { super('Precondition failed: ETag mismatch'); this.name = 'BlobPreconditionFailedError'; } }
function fakeSdk() {
  const m = new Map(); let v = 0; const ops = { put: 0, get: 0 };
  const toBuf = async (b) => (typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(await new Response(b).arrayBuffer()));
  return {
    m, ops,
    async put(path, body, o) {
      ops.put++;
      assert.equal(o.access, 'private');
      const ada = m.get(path);
      if (ada && o.allowOverwrite === false) throw new Error('Vercel Blob: This blob already exists, use `allowOverwrite: true` if you want to overwrite it.');
      if (o.ifMatch && (!ada || ada.etag !== o.ifMatch)) throw new BlobPreconditionFailedError();
      await new Promise((r) => setTimeout(r, Math.random() * 3));   // jeda acak: memicu balapan
      const cur = m.get(path);   // cek ulang secara atomik, seperti di server Vercel
      if (cur && o.allowOverwrite === false) throw new Error('Vercel Blob: This blob already exists, use `allowOverwrite: true` if you want to overwrite it.');
      if (o.ifMatch && (!cur || cur.etag !== o.ifMatch)) throw new BlobPreconditionFailedError();
      const rec = { buf: await toBuf(body), etag: `"e${++v}"`, contentType: o.contentType };
      m.set(path, rec);
      return { pathname: path, etag: rec.etag };
    },
    async get(path, o) {
      ops.get++;
      assert.equal(o.access, 'private'); assert.equal(o.useCache, false);
      const r = m.get(path); if (!r) return null;
      return { statusCode: 200, stream: new Response(r.buf.slice()).body, headers: new Headers(), blob: { etag: r.etag, contentType: r.contentType, size: r.buf.length } };
    },
    async del(path) { m.delete(path); }
  };
}
const ENV = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_test', ADMIN_PASSWORD: 'pw-vercel-123' };
const req = (method, path, body, tok, h = {}) => {
  const headers = { ...h }; if (tok) headers.authorization = 'Bearer ' + tok;
  if (body !== undefined && !(body instanceof Uint8Array)) headers['content-type'] = 'application/json';
  return new Request('https://attaawun.vercel.app' + path, { method, headers, body: body instanceof Uint8Array ? body : body !== undefined ? JSON.stringify(body) : undefined });
};
const rd = async (res) => ({ s: res.status, res, d: (res.headers.get('content-type') || '').includes('json') ? await res.json() : null });

test('tanpa Blob store: 503 dengan pesan jelas', async () => {
  const h = makeHandlers(fakeSdk(), { ADMIN_PASSWORD: 'x' });
  assert.equal((await h.sync(req('GET', '/api/sync?id=' + 'a'.repeat(64)))).status, 503);
  assert.equal((await h.media(req('GET', '/api/media?__p=konten'))).status, 503);
});

test('sync: simpan & baca di Vercel Blob', async () => {
  const sdk = fakeSdk(), h = makeHandlers(sdk, ENV), id = 'c'.repeat(64), data = 'QUJDREVGR0hJSktMTU5PUA==.UVJTVFVWV1hZWjEyMzQ1Njc4';
  assert.equal((await h.sync(req('GET', '/api/sync?id=' + id))).status, 404);
  assert.equal((await h.sync(req('PUT', '/api/sync?id=' + id, { data }))).status, 200);
  assert.equal((await rd(await h.sync(req('GET', '/api/sync?id=' + id)))).d.data, data);
  assert.ok(sdk.m.has('sync/' + id));
});

test('media lewat rewrite: login, unggah, konten, file, donatur bersamaan, hapus', async () => {
  const sdk = fakeSdk(), h = makeHandlers(sdk, ENV);
  const M = async (m, p, b, t, hd) => rd(await h.media(req(m, '/api/media?__p=' + encodeURIComponent(p).replace(/%2F/g, '/') + (p.includes('?') ? '' : ''), b, t, hd)));
  assert.equal((await M('POST', 'login', { password: 'salah' })).s, 401);
  const tok = (await M('POST', 'login', { password: ENV.ADMIN_PASSWORD })).d.token;
  assert.ok(tok);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const up = await M('POST', 'admin/upload', jpg, tok, { 'content-type': 'image/jpeg' });
  assert.equal(up.s, 201);
  assert.equal(sdk.m.get('media/file/' + up.d.id).contentType, 'image/jpeg');
  const f = await h.media(req('GET', '/api/media?__p=file/' + up.d.id));
  assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'image/jpeg');
  assert.match(f.headers.get('cdn-cache-control') || '', /immutable/);
  assert.deepEqual(new Uint8Array(await f.arrayBuffer()), jpg);
  const big = new Uint8Array(4.2 * 1024 * 1024); big.set([0xff, 0xd8, 0xff]);
  assert.equal((await M('POST', 'admin/upload', big, tok, { 'content-type': 'image/jpeg' })).s, 413, 'batas 4 MB Vercel');
  const k = await M('POST', 'admin/konten', { judul: 'Kajian Ahad', kategori: 'kajian', tanggal: '2026-12-13', status: 'terbit', media: [{ id: up.d.id, type: 'image/jpeg' }] }, tok);
  assert.equal(k.s, 201);
  assert.equal((await M('PUT', 'admin/konten/' + k.d.id, { ...k.d, judul: 'Kajian Ahad Pagi' }, tok)).d.judul, 'Kajian Ahad Pagi');
  // query string asli ikut terbawa setelah rewrite
  const pub = await rd(await h.media(req('GET', '/api/media?__p=konten&kategori=kajian')));
  assert.equal(pub.d.total, 1); assert.equal(pub.d.items[0].judul, 'Kajian Ahad Pagi');
  // path asli (tanpa rewrite) juga dilayani
  assert.equal((await rd(await h.media(req('GET', '/api/media/konten')))).d.total, 1);
  const hasil = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => M('POST', 'admin/donatur', { nama: 'Donatur ' + i, hp: '08120000040' + i }, tok)));
  assert.ok(hasil.every((x) => x.s === 201));
  assert.equal((await M('GET', 'admin/crm', undefined, tok)).d.donatur.length, 6, 'ifMatch: simpanan bersamaan tidak hilang');
  assert.equal((await M('DELETE', 'admin/konten/' + k.d.id, undefined, tok)).s, 200);
  assert.ok(!sdk.m.has('media/file/' + up.d.id));
});

test('dua instance (cold start berbeda) menulis bersamaan: etag mencegah hilang data', async () => {
  const sdk = fakeSdk();
  const a = makeHandlers(sdk, ENV), b = makeHandlers(sdk, ENV);
  const tok = (await rd(await a.media(req('POST', '/api/media?__p=login', { password: ENV.ADMIN_PASSWORD })))).d.token;
  await Promise.all([a, b, a, b, a, b].map((h, i) => h.media(req('POST', '/api/media?__p=admin/donatur', { nama: 'X' + i, hp: '08120000050' + i }, tok))));
  assert.equal((await rd(await a.media(req('GET', '/api/media?__p=admin/crm', undefined, tok)))).d.donatur.length, 6);
});
