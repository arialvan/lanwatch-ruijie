// Membuat file .env dari .env.example dengan password & kunci acak.
// Pakai:  node scripts/setup.mjs
//   atau (tanpa Node):  docker run --rm -v "${PWD}:/w" -w /w node:22-alpine node scripts/setup.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const root = new URL('../', import.meta.url);
const envFile = new URL('.env', root);
if (existsSync(envFile)) {
  console.log('File .env sudah ada — tidak diubah. Hapus dulu bila ingin membuat ulang.');
  process.exit(0);
}
const rand = (n) => randomBytes(n).toString('base64url');
const adminPassword = rand(12);
const dbPassword = rand(18);
let text = readFileSync(new URL('.env.example', root), 'utf8');
const set = (key, value) => {
  text = text.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);
};
set('ADMIN_PASSWORD', adminPassword);
set('SESSION_SECRET', randomBytes(32).toString('hex'));
set('POSTGRES_PASSWORD', dbPassword);
set('DATABASE_URL', `postgres://lanwatch:${dbPassword}@localhost:5582/lanwatch`);
writeFileSync(envFile, text, { mode: 0o600 });

const email = text.match(/^ADMIN_EMAIL=(.*)$/m)?.[1] ?? 'admin@lanwatch.local';
console.log(`
  ✔ File .env dibuat.

  Login dashboard LanWatch:
    Email    : ${email}
    Password : ${adminPassword}

  Simpan password ini (bisa dilihat/diubah kembali di file .env).
  Langkah berikut:  docker compose --profile app up -d --build
`);
