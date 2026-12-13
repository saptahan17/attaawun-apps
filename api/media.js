// Vercel Function: /api/media dan /api/media/* (lewat rewrite di vercel.json).
// Konten syiar, file, donatur, broadcast. Penyimpanan: Vercel Blob (private).
// Environment Variables: ADMIN_PASSWORD (wajib), SESSION_SECRET (opsional), BLOB_READ_WRITE_TOKEN (otomatis dari Blob store).
import * as blob from '@vercel/blob';
import { makeHandlers } from '../lib/vercel-handler.mjs';

const h = makeHandlers(blob);
export const GET = (req) => h.media(req);
export const POST = (req) => h.media(req);
export const PUT = (req) => h.media(req);
export const DELETE = (req) => h.media(req);
