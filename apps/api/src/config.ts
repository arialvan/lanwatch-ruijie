import path from 'node:path';

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://lanwatch:lanwatch@localhost:5582/lanwatch',
  port: num(process.env.API_PORT, 3580),
  host: process.env.API_HOST ?? '127.0.0.1',
  sessionSecret: process.env.SESSION_SECRET ?? '',
  adminEmail: process.env.ADMIN_EMAIL ?? '',
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  ruijie: {
    // Opsional (cara lama). Router kini dihubungkan dari menu Router di dashboard.
    host: (process.env.RUIJIE_HOST ?? '').replace(/\/$/, ''),
    user: process.env.RUIJIE_USER ?? 'admin',
    password: process.env.RUIJIE_PASSWORD ?? '',
  },
  pollSec: Math.max(20, num(process.env.POLL_SEC, 60)),
  dataDir: path.resolve(process.cwd(), process.env.DATA_DIR ?? '../../data'),
  webDist: process.env.WEB_DIST ? path.resolve(process.env.WEB_DIST) : '',
  secureCookie: process.env.COOKIE_SECURE === 'true',
  /** Jangan menyentuh router (uji/otomatisasi). */
  collectorOff: process.env.COLLECTOR_OFF === 'true',
};

const MB = 1024 * 1024;
export const thresholds = {
  uploadWarn: num(process.env.TH_UPLOAD_WARN_MB, 500) * MB,
  uploadCrit: num(process.env.TH_UPLOAD_CRIT_MB, 2000) * MB,
  cloudUpload: num(process.env.TH_CLOUD_UPLOAD_MB, 100) * MB,
  ratioMinUp: num(process.env.TH_RATIO_MIN_MB, 200) * MB,
  ratio: num(process.env.TH_RATIO, 2),
  sessionsWarn: num(process.env.TH_SESSIONS_WARN, 800),
};
export type Thresholds = typeof thresholds;
