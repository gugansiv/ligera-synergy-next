import {records} from '../lib/record-store.js';
import {query, closeDatabase} from '../lib/database.js';
try {
  await records.prune();
  await query("DELETE FROM signage_usage WHERE bucket < now()-interval '31 days'");
} finally { await closeDatabase(); }
