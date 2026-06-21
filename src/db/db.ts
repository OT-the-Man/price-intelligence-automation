import { DatabaseSync } from 'node:sqlite';
import { config } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Load .env from project root regardless of working directory
config({ path: path.join(projectRoot, '.env') });

const dbPath = process.env.DB_PATH
  ? path.resolve(projectRoot, process.env.DB_PATH)
  : path.join(projectRoot, 'data', 'price_intel.db');

export const db = new DatabaseSync(dbPath);
