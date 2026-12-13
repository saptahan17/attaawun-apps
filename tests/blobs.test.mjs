// Uji sekali pakai dengan server Netlify Blobs lokal (API asli @netlify/blobs). Dihapus setelah jalan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BlobsServer } from '@netlify/blobs/server';
import { getStore } from '@netlify/blobs';
import { createApp } from '../lib/media-core.mjs';

test('media-core dengan Netlify Blobs asli (server lokal)', async () => {
  const dir = (process.env.TMPDIR || '/tmp') + '/attaawun-blobs-' + Date.now();
  const server = new BlobsServer({ directory: dir, token: 'tok', port: 0 });
  const { port } = await server.start();
  try {
    const store = getStore({ name: 'attaawun-media', edgeURL: `http://127.0.0.1:${port}`, uncachedEdgeURL: `http://127.0.0.1:${port}`, token: 'tok', siteID: 'site1', consistency: 'strong' });
    const app = createApp({ store, env: { ADMIN_PASSWORD: 'pw-uji-123' } });
    const call = async (method, path, body, tok, extra = {}) => {
      const h = { ...extra }; if (tok) h.authorization = 'Bearer ' + tok;
      if (body !== undefined && !(body instanceof Uint8Array)) h['content-type'] = 'application/json';
      const r = await app.handle(new Request('https://x/api/media' + path, { method, headers: h, body: body instanceof Uint8Array ? body : body !== undefined ? JSON.stringify(body) : undefined }));
      return { status: r.status, r, d: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
    };
    const tok = (await call('POST', '/login', { password: 'pw-uji-123' })).d.token;
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6, 5]);
    const up = await call('POST', '/admin/upload', jpg, tok, { 'content-type': 'image/jpeg', 'x-nama': 'a.jpg' });
    assert.equal(up.status, 201);
    const f = await call('GET', '/file/' + up.d.id);
    assert.equal(f.r.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(new Uint8Array(await f.r.arrayBuffer()), jpg);
    const k = await call('POST', '/admin/konten', { judul: 'Kajian Ahad', kategori: 'kajian', tanggal: '2026-12-13', status: 'terbit', media: [{ id: up.d.id, type: 'image/jpeg' }] }, tok);
    assert.equal(k.status, 201);
    assert.equal((await call('PUT', '/admin/konten/' + k.d.id, { ...k.d, judul: 'Kajian Ahad Pagi' }, tok)).d.judul, 'Kajian Ahad Pagi');
    await Promise.all([1, 2, 3, 4, 5].map((i) => call('POST', '/admin/donatur', { nama: 'D' + i, hp: '08120000020' + i }, tok)));
    assert.equal((await call('GET', '/admin/crm', undefined, tok)).d.donatur.length, 5, 'etag asli: simpanan bersamaan tidak hilang');
    assert.equal((await call('GET', '/konten')).d.items[0].judul, 'Kajian Ahad Pagi');
    await call('DELETE', '/admin/konten/' + k.d.id, undefined, tok);
    assert.equal((await call('GET', '/file/' + up.d.id)).status, 404);
  } finally { await server.stop(); }
});
