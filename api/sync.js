// Vercel Function: /api/sync (sinkronisasi pengurus terenkripsi). Penyimpanan: Vercel Blob (private).
import * as blob from '@vercel/blob';
import { makeHandlers } from '../lib/vercel-handler.mjs';

const h = makeHandlers(blob);
export const GET = (req) => h.sync(req);
export const PUT = (req) => h.sync(req);
