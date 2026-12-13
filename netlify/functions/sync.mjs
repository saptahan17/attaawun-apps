// Attaawun Apps - /api/sync untuk Netlify (cadangan). Utama: Cloudflare Pages (functions/api/sync.js).
import { getStore } from '@netlify/blobs';
import { handleSync } from '../../lib/sync-core.mjs';

export default (req) => handleSync(req, getStore({ name: 'attaawun-sync', consistency: 'strong', region: 'ap-southeast-1' }));
export const config = { path: '/api/sync' };
