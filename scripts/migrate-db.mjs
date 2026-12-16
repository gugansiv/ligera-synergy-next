import { readFile } from 'node:fs/promises';
import { query, closeDatabase } from '../lib/database.js';
try {
  await query(await readFile(new URL('../db/001-core.sql', import.meta.url), 'utf8'));
  console.log('Database schema ready');
} finally {
  await closeDatabase();
}
