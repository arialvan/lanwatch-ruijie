// Penjelajah API eWeb Ruijie Reyee (hanya baca). Password diambil dari .env, tidak pernah dicetak.
// Pakai: node scripts/ruijie-explore.mjs [login|bundles|call <path> <json>|fetch <path> <file>]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash, createCipheriv, randomBytes } from 'node:crypto';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const HOST = env.RUIJIE_HOST || 'http://192.168.110.1';
if (!env.RUIJIE_PASSWORD) { console.error('RUIJIE_PASSWORD di .env masih kosong'); process.exit(2); }
const OUT = new URL('../data/explore/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// GibberishAES.enc: format OpenSSL "Salted__", AES-256-CBC, EVP_BytesToKey(MD5)
function gibberishEnc(text, pass) {
  const salt = randomBytes(8);
  let d = Buffer.alloc(0), prev = Buffer.alloc(0);
  while (d.length < 48) { prev = createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), salt])).digest(); d = Buffer.concat([d, prev]); }
  const c = createCipheriv('aes-256-cbc', d.subarray(0, 32), d.subarray(32, 48));
  return Buffer.concat([Buffer.from('Salted__'), salt, c.update(text, 'utf8'), c.final()]).toString('base64');
}

let COOKIE = '';
function keepCookie(r) {
  const sc = r.headers.getSetCookie?.() ?? [];
  if (sc.length) COOKIE = sc.map((c) => c.split(';')[0]).join('; ');
}
async function get(path) {
  const r = await fetch(HOST + path, { headers: COOKIE ? { cookie: COOKIE } : {}, redirect: 'manual' });
  keepCookie(r);
  return r;
}
async function post(path, body) {
  const r = await fetch(HOST + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(COOKIE ? { cookie: COOKIE } : {}) }, body: JSON.stringify(body) });
  keepCookie(r);
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { _raw: t.slice(0, 500), _status: r.status }; }
}

async function login() {
  const page = await (await get('/cgi-bin/luci/')).text();
  const key = page.match(/GibberishAES\.enc\([^,]+,\s*"([0-9a-f]+)"/)?.[1];
  if (!key) { console.error('Kunci login tidak ditemukan di halaman'); process.exit(1); }
  const res = await post('/cgi-bin/luci/api/auth', {
    method: 'login',
    params: { username: env.RUIJIE_USER || 'admin', time: String(Math.floor(Date.now() / 1000)), encry: true,
      pwd: gibberishEnc(env.RUIJIE_PASSWORD, key), isCheckReadAgreement: 'true' },
  });
  const data = res.data ?? res;
  if (!data?.sid) { console.error('Login gagal:', JSON.stringify(res).replace(/"(sid|token)":"[^"]+"/g, '"$1":"***"')); process.exit(1); }
  return { sid: data.sid, token: data.token, keys: Object.keys(data) };
}

const [cmd = 'login', ...args] = process.argv.slice(2);
const s = await login();
console.log('Login OK (sid & token disembunyikan). field:', s.keys.join(','), 'cookie:', COOKIE ? COOKIE.replace(/=[^;]+/g, '=***') : 'tidak ada');

if (cmd === 'bundles') {
  const r = await get(`/cgi-bin/luci/;stok=${s.token}`);
  const html = await r.text();
  console.log('status', r.status, 'location', r.headers.get('location'));
  writeFileSync(new URL('main.html', OUT), html);
  const srcs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|json)[^"]*)"/g)].map((m) => m[1]);
  console.log('aset:', srcs);
  for (const src of srcs) {
    if (src.startsWith('http')) continue;
    const t = await (await get((src.startsWith('/') ? '' : '/') + src)).text();
    writeFileSync(new URL(src.split('/').pop().split('?')[0], OUT), t);
    console.log(src, t.length);
  }
} else if (cmd === 'call') {
  const [path, json = '{}'] = args;
  const res = await post(`${path}${path.includes('?') ? '&' : '?'}auth=${s.sid}`, JSON.parse(json));
  const out = JSON.stringify(res, null, 1);
  console.log(out.length > 8000 ? out.slice(0, 8000) + `\n... (${out.length} karakter)` : out);
  writeFileSync(new URL('last-call.json', OUT), out);
} else if (cmd === 'fetch') {
  const r = await get(args[0].replace('{stok}', s.token));
  const t = await r.text();
  writeFileSync(new URL(args[1] || 'fetch.txt', OUT), t);
  console.log('status', r.status, 'location', r.headers.get('location'), 'tersimpan', t.length);
}
