// Klien API eWeb Ruijie Reyee (diuji pada EG310GH-E, ReyeeOS 2.430).
// Login: POST /cgi-bin/luci/api/auth {method:"login"}, password dienkripsi GibberishAES dengan kunci dari halaman login.
// Perintah: POST /cgi-bin/luci/api/cmd?auth=<sid> {method:"devSta.get"|"devConfig.get|add|del|update", params:{module,data}}.
import { createCipheriv, createHash, randomBytes } from 'node:crypto';

export class RouterError extends Error {}

/** Format OpenSSL "Salted__" AES-256-CBC + EVP_BytesToKey(MD5) — sama dengan GibberishAES.enc di eWeb. */
export function gibberishEnc(text: string, pass: string, salt = randomBytes(8)) {
  let d = Buffer.alloc(0);
  let prev = Buffer.alloc(0);
  while (d.length < 48) {
    prev = createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), salt])).digest();
    d = Buffer.concat([d, prev]);
  }
  const c = createCipheriv('aes-256-cbc', d.subarray(0, 32), d.subarray(32, 48));
  return Buffer.concat([Buffer.from('Salted__'), salt, c.update(text, 'utf8'), c.final()]).toString('base64');
}

type Method = 'devSta.get' | 'devSta.set' | 'devConfig.get' | 'devConfig.add' | 'devConfig.del' | 'devConfig.update' | 'devConfig.set';

export class RuijieClient {
  private sid = '';
  private cookie = '';
  private loginBlockedUntil = 0;
  lastOkAt = 0;
  lastError: string | null = null;

  constructor(private host: string, private user: string, private password: string, private timeoutMs = 15_000) {}

  get configured() {
    return Boolean(this.password);
  }

  private keepCookie(r: Response) {
    const sc = r.headers.getSetCookie?.() ?? [];
    if (sc.length) this.cookie = sc.map((c) => c.split(';')[0]).join('; ');
  }

  private async req(path: string, body?: unknown) {
    const r = await fetch(this.host + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this.keepCookie(r);
    return r;
  }

  async login() {
    if (!this.password) throw new RouterError('RUIJIE_PASSWORD belum diisi di .env');
    if (Date.now() < this.loginBlockedUntil) throw new RouterError('Login router ditahan sementara setelah gagal (cegah penguncian akun admin)');
    const page = await (await this.req('/cgi-bin/luci/')).text();
    const key = page.match(/GibberishAES\.enc\([^,]+,\s*"([0-9a-f]+)"/)?.[1];
    if (!key) throw new RouterError('Kunci enkripsi login tidak ditemukan di halaman router');
    const r = await this.req('/cgi-bin/luci/api/auth', {
      method: 'login',
      params: {
        username: this.user,
        time: String(Math.floor(Date.now() / 1000)),
        encry: true,
        pwd: gibberishEnc(this.password, key),
        isCheckReadAgreement: 'true',
      },
    });
    const j = (await r.json().catch(() => null)) as { data?: { sid?: string; msg?: string; lockTime?: number } } | null;
    if (!j?.data?.sid) {
      // Router mengunci 1 menit setelah 5 gagal — tahan 5 menit agar tidak memperpanjang penguncian.
      this.loginBlockedUntil = Date.now() + 5 * 60_000;
      throw new RouterError(`Login router gagal: ${j?.data?.msg ?? (j?.data?.lockTime ? 'akun terkunci' : 'password salah?')}`);
    }
    this.sid = j.data.sid;
  }

  /** Panggil satu perintah; login ulang sekali bila sesi kedaluwarsa. */
  async call<T = any>(method: Method, module: string, data?: unknown): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.sid) await this.login();
      let r: Response;
      try {
        r = await this.req(`/cgi-bin/luci/api/cmd?auth=${encodeURIComponent(this.sid)}`, {
          method,
          params: data === undefined ? { module } : { module, data },
        });
      } catch (e) {
        this.lastError = `Router tidak terjangkau: ${(e as Error).message}`;
        throw new RouterError(this.lastError);
      }
      const text = await r.text();
      let j: any;
      try {
        j = JSON.parse(text);
      } catch {
        j = null;
      }
      // Sesi habis → respons bukan JSON / HTTP 4xx / error di amplop.
      if (!j || r.status === 401 || r.status === 403 || (j.error && /auth|login|sid/i.test(JSON.stringify(j.error)))) {
        this.sid = '';
        if (attempt === 0) continue;
        this.lastError = `Respons router tidak valid (HTTP ${r.status})`;
        throw new RouterError(this.lastError);
      }
      if (j.error) throw new RouterError(`Router menolak ${module}: ${JSON.stringify(j.error)}`);
      const d = j.data;
      // Modul tak dikenal mengembalikan amplop kosong {code,id,data:"",error}.
      if (d && typeof d === 'object' && 'rcode' in d && d.rcode !== '00000000' && d.rmsg) {
        throw new RouterError(`Router menolak ${module}: ${d.rmsg}`);
      }
      if (d && typeof d === 'object' && typeof d.code === 'number' && d.code !== 0 && d.msg) {
        throw new RouterError(`Router menolak ${module}: ${d.msg}`);
      }
      this.lastOkAt = Date.now();
      this.lastError = null;
      return d as T;
    }
    throw new RouterError('Gagal memanggil router');
  }

  sta<T = any>(module: string, data?: unknown) {
    return this.call<T>('devSta.get', module, data);
  }
}

// ---------- bentuk data router ----------
export interface RTerminal {
  ip: string; mac: string; name: string; product: string; type: string; mfr: string; wire: string;
  switch: string; port: string; dev_name: string; state: string; online_ts: number; offline_ts: number;
}
export interface RArp { hardware: string; intf: string; address: string }
export interface RLease { ip: string; hostname: string; mac: string }
export interface RIpRate { ip: string; up: string; down: string; onlineTime: string; session?: string }
export interface RApp { group: string; app: string; up: string; down: string }
export interface RIpApps { userName: string; appInfo: { appName: string; up: string; down: string; onlineTime?: string }[] }
export interface RAclRule {
  uuid: string; ruleid?: string; ruleName: string; enable: string; by: 'mac' | 'ip' | string; mac?: string;
  srcIP?: string; destIP?: string; src: string; dest: string; target: string; proto: string; netProto: string;
  state: string; type: string; tmngtName: string;
}

export const normMac = (m: string) => m.trim().toLowerCase().replace(/-/g, ':');
