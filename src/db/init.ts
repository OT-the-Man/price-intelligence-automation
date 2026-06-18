import { readFileSync } from 'node:fs';
import { db } from './db.js';
import path from 'node:path';

const schema = readFileSync(path.resolve('src/db/schema.sql'), 'utf-8');

db.exec(schema);

console.log('Database initialised successfully.');
