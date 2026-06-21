import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { db } from '../src/db/db.js';
import 'dotenv/config';

const server = new McpServer({
  name: 'price-intelligence',
  version: '1.0.0',
});

// Tool 1: Get price history for a product
server.tool(
  'get_price_history',
  'Returns price history for a tracked product over the last N days',
  {
    product_name: z.string().describe('The name of the product to look up'),
    days: z.number().default(30).describe('How many days of history to return'),
  },
  async ({ product_name, days }) => {
    const rows = db.prepare(`
      SELECT ph.price, ph.stock_status, ph.scraped_at, p.name
      FROM price_history ph
      JOIN products p ON p.id = ph.product_id
      WHERE p.name LIKE ?
      AND ph.scraped_at >= datetime('now', ? || ' days')
      ORDER BY ph.scraped_at DESC
    `).all(`%${product_name}%`, `-${days}`);

    if (rows.length === 0) {
      return { content: [{ type: 'text', text: `No price history found for "${product_name}" in the last ${days} days.` }] };
    }

    const text = (rows as any[]).map(r =>
      `${r.scraped_at} — GHS ${r.price} (${r.stock_status})`
    ).join('\n');

    return { content: [{ type: 'text', text: `Price history for ${product_name} (last ${days} days):\n\n${text}` }] };
  }
);

// Tool 2: Get recent price changes
server.tool(
  'get_price_changes',
  'Returns products that had a price change detected recently',
  {
    days: z.number().default(7).describe('How many days back to look'),
  },
  async ({ days }) => {
    const rows = db.prepare(`
      SELECT p.name, dq.change_summary, dq.detected_at, dq.included_in_digest
      FROM digest_queue dq
      JOIN products p ON p.id = dq.product_id
      WHERE dq.detected_at >= datetime('now', ? || ' days')
      ORDER BY dq.detected_at DESC
    `).all(`-${days}`) as any[];

    if (rows.length === 0) {
      return { content: [{ type: 'text', text: `No price changes detected in the last ${days} days.` }] };
    }

    const text = rows.map(r =>
      `[${r.included_in_digest ? 'sent' : 'pending'}] ${r.detected_at} — ${r.name}: ${r.change_summary}`
    ).join('\n\n');

    return { content: [{ type: 'text', text: `Price changes in the last ${days} days:\n\n${text}` }] };
  }
);

// Tool 3: Get pending digest queue items
server.tool(
  'get_digest_queue',
  'Returns all price changes currently waiting to be included in the next digest',
  {},
  async () => {
    const rows = db.prepare(`
      SELECT p.name, dq.change_summary, dq.detected_at
      FROM digest_queue dq
      JOIN products p ON p.id = dq.product_id
      WHERE dq.included_in_digest = 0
      ORDER BY dq.detected_at ASC
    `).all() as any[];

    if (rows.length === 0) {
      return { content: [{ type: 'text', text: 'The digest queue is empty — no pending items.' }] };
    }

    const text = rows.map(r =>
      `• ${r.name} (${r.detected_at}): ${r.change_summary}`
    ).join('\n');

    return { content: [{ type: 'text', text: `${rows.length} item(s) pending in digest queue:\n\n${text}` }] };
  }
);

// Tool 4: Get engagement stats
server.tool(
  'get_engagement_stats',
  'Returns open and click rates for sent digests',
  {},
  async () => {
    const rows = db.prepare(`
      SELECT
        sl.week_sent,
        COUNT(sl.id) AS total_sent,
        COUNT(el.opened_at) AS total_opens,
        COUNT(el.clicked_at) AS total_clicks
      FROM send_log sl
      LEFT JOIN engagement_log el ON el.send_log_id = sl.id
      WHERE sl.status = 'sent'
      GROUP BY sl.week_sent
      ORDER BY sl.week_sent DESC
    `).all() as any[];

    if (rows.length === 0) {
      return { content: [{ type: 'text', text: 'No digest engagement data found yet.' }] };
    }

    const text = rows.map(r => {
      const openRate = r.total_sent > 0 ? ((r.total_opens / r.total_sent) * 100).toFixed(0) : 0;
      return `Week ${r.week_sent}: ${r.total_sent} sent, ${r.total_opens} opens (${openRate}% open rate), ${r.total_clicks} clicks`;
    }).join('\n');

    return { content: [{ type: 'text', text: `Digest engagement stats:\n\n${text}` }] };
  }
);

const transport = new StdioServerTransport();

try {
  await server.connect(transport);
} catch (err) {
  process.stderr.write(`MCP server error: ${err}\n`);
  process.exit(1);
}
