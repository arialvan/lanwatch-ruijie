// Terapkan migrasi SQL yang belum dijalankan (dipanggil saat API start & oleh scripts/migrate.ts).
import fs from 'node:fs';
import path from 'node:path';
import { sql } from '../db.js';

export async function runMigrations(log: (m: string) => void = console.log) {
  const dir = [path.resolve(import.meta.dirname, '../../migrations'), path.resolve(process.cwd(), 'migrations')].find((d) => fs.existsSync(d));
  if (!dir) throw new Error('Folder migrations tidak ditemukan');
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    log(`migrasi ${f}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(fs.readFileSync(path.join(dir, f), 'utf8'));
      await tx`insert into schema_migrations (name) values (${f})`;
    });
  }
}
