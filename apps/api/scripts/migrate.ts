import { sql } from '../src/db.js';
import { runMigrations } from '../src/lib/migrate.js';

await runMigrations();
console.log('migrasi selesai');
await sql.end();
