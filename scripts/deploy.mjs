// Deploy aman: hanya jalan kalau folder ini tertaut ke site Netlify "attaawun-finance".
// Mencegah menimpa site lain (mis. madiva-finance) lewat tautan bawaan di ~/.netlify/state.json.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SITE_ID = 'e5d169b3-31c4-4f8e-af74-b6b8003728f4';   // attaawun-finance
let id = '';
try { id = JSON.parse(readFileSync(new URL('../.netlify/state.json', import.meta.url))).siteId; } catch {}
if (id !== SITE_ID) {
  console.error(`DIBATALKAN: folder ini tertaut ke site ${id || '(tidak ada)'}, bukan attaawun-finance.\n` +
    `Jalankan dulu: npx netlify-cli link --id ${SITE_ID}`);
  process.exit(1);
}
const args = ['netlify-cli', 'deploy', '--site', SITE_ID, ...process.argv.slice(2)];
console.log('Deploy ke attaawun-finance:', args.slice(1).join(' '));
execFileSync('npx', args, { stdio: 'inherit' });
