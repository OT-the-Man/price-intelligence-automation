import Anthropic from '@anthropic-ai/sdk';
import { PriceDiff } from './diff.js';
import 'dotenv/config';

const client = new Anthropic();

export async function generateInsight(diff: PriceDiff, productName: string): Promise<string> {
  const prompt = `You are a pricing analyst assistant. Given a price change on a competitor product, write one clear, terse sentence summarising what happened and why it might matter. No fluff, no greetings. Always write prices as "GHS 940" format -- never use currency symbols like GH¢ or the cedi sign.

Product: ${productName}
Previous price: GH₵ ${diff.previous.price}
Current price: GH₵ ${diff.current.price}
Change: ${diff.price_delta !== null ? (diff.price_delta > 0 ? '+' : '') + diff.price_delta.toFixed(2) : 'unknown'} (${diff.price_delta_pct !== null ? diff.price_delta_pct.toFixed(1) : '?'}%)
Direction: ${diff.direction}
Previous stock status: ${diff.previous.stock_status}
Current stock status: ${diff.current.stock_status}
Detected at: ${diff.current.scraped_at}`;

  const message = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 120,
    messages: [{ role: 'user', content: prompt }],
  });

  const block = message.content[0];
  if (block.type !== 'text') throw new Error('Unexpected response type from Claude');

  return block.text.trim();
}
