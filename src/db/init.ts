import fs from 'fs';
import path from 'path';
import { pool, withTransaction } from './pool';
import { config } from '../config';

export async function ensureDatabaseInitialized(): Promise<void> {
  if (!config.databaseUrl) {
    console.warn('[DB] Skipping DB init because DATABASE_URL is empty.');
    return;
  }

  const schemaPath = path.resolve(process.cwd(), 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  await pool.query(sql);

  await withTransaction(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM users WHERE is_root_admin = TRUE'
    );
    if (parseInt(rows[0].count, 10) === 0) {
      await client.query(
        `INSERT INTO users (
          telegram_id, full_name, phone, referral_code, curator_id,
          direct_count, current_level, is_root_admin
        ) VALUES ($1, $2, $3, $4, NULL, 0, 5, TRUE)
        ON CONFLICT (referral_code) DO NOTHING`,
        [
          config.rootAdmin.telegramId,
          config.rootAdmin.name,
          config.rootAdmin.phone,
          config.rootAdmin.refCode,
        ]
      );
      console.log(`[DB] Seeded Root Admin (${config.rootAdmin.refCode}).`);
    }
  });

  console.log('[DB] Schema & Root Admin verified.');
}

if (require.main === module) {
  ensureDatabaseInitialized()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[DB] Init failed:', err);
      process.exit(1);
    });
}
