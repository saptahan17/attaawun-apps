// Attaawun Apps - endpoint Media Syiar, Donatur & Broadcast (Netlify Functions v2 + Netlify Blobs).
// Variabel lingkungan: ADMIN_PASSWORD (wajib untuk login admin), SESSION_SECRET (opsional).
import { getStore } from '@netlify/blobs';
import { createApp } from '../../lib/media-core.mjs';

export default async (req, context) => {
  const store = getStore({ name: 'attaawun-media', consistency: 'strong', region: 'ap-southeast-1' });
  const app = createApp({ store, env: { ADMIN_PASSWORD: Netlify.env.get('ADMIN_PASSWORD'), SESSION_SECRET: Netlify.env.get('SESSION_SECRET') } });
  try {
    return await app.handle(req, { ip: context && context.ip });
  } catch (e) {
    console.error('media error', e);
    return new Response(JSON.stringify({ error: 'Terjadi kesalahan di server' }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
};

export const config = { path: ['/api/media', '/api/media/*'] };
