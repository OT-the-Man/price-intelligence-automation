import Anthropic from '@anthropic-ai/sdk';
import { db } from '../db/db.js';
import 'dotenv/config';

function sanitiseText(text: string): string {
  return text
    .replace(/[‘’]/g, "'")   // curly single quotes → straight
    .replace(/[“”]/g, '"')   // curly double quotes → straight
    .replace(/–/g, '-')           // en dash → hyphen
    .replace(/—/g, '--')          // em dash → double hyphen
    .replace(/₵/g, 'GH¢')   // Ghana cedi ₵ → GH¢
    .normalize('NFC');
}

type QueueRow = {
  id: number;
  product_id: number;
  change_summary: string;
  detected_at: string;
};

type ProductRow = {
  name: string;
};

const client = new Anthropic();

export function getPendingItems(): (QueueRow & { product_name: string })[] {
  return db.prepare(`
    SELECT q.*, p.name AS product_name
    FROM digest_queue q
    JOIN products p ON p.id = q.product_id
    WHERE q.included_in_digest = 0
    ORDER BY q.detected_at ASC
  `).all() as (QueueRow & { product_name: string })[];
}

export async function draftDigest(items: (QueueRow & { product_name: string })[]): Promise<string> {
  if (items.length === 0) return '';

  const bulletPoints = items
    .map(i => `- [${i.product_name}] ${i.change_summary} (detected ${i.detected_at})`)
    .join('\n');

  const prompt = `You are a pricing analyst writing a weekly internal digest for a retail team. Based on the price changes listed below, write a concise, professional email body (no subject line, no greeting). Summarise the key trends, highlight anything requiring immediate attention, and end with a brief recommendation. Keep it under 200 words.

Important: Always write prices as "GHS 940" format — never use currency symbols like ₵ or GH¢.

Price changes this week:
${bulletPoints}`;

  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 500,
    messages: [{ role: 'user', content: prompt }],
  });

  const block = message.content[0];
  if (block.type !== 'text') throw new Error('Unexpected response type from Claude');

  return sanitiseText(block.text.trim());
}

export function markItemsAsSent(ids: number[]): void {
  const placeholders = ids.map(() => '?').join(', ');
  db.prepare(`
    UPDATE digest_queue SET included_in_digest = 1
    WHERE id IN (${placeholders})
  `).run(...ids);
}
