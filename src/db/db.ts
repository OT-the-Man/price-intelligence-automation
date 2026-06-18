import { DatabaseSync } from 'node:sqlite';
import { config } from 'dotenv';
import path from 'node:path';

config();

const dbPath = process.env.DB_PATH;

if (!dbPath) {
  throw new Error('DB_PATH is not set in your .env file');
}

export const db = new DatabaseSync(path.resolve(dbPath));
