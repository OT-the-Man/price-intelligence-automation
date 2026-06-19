import http from 'node:http';
import { db } from '../db/db.js';
import 'dotenv/config';

type SendGridEvent = {
  event: string;
  email: string;
  timestamp: number;
  sg_message_id: string;
};

const server = http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/webhook/email') {
    res.writeHead(404);
    res.end();
    return;
  }

  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    try {
      const events: SendGridEvent[] = JSON.parse(body);

      for (const event of events) {
        const messageId = event.sg_message_id?.split('.')[0];
        if (!messageId) continue;

        // Find the send_log row that matches this message ID
        const logRow = db.prepare(`
          SELECT id FROM send_log WHERE email_message_id = ?
        `).get(messageId) as { id: number } | undefined;

        if (!logRow) continue;

        const timestamp = new Date(event.timestamp * 1000).toISOString();

        if (event.event === 'open') {
          db.prepare(`
            INSERT INTO engagement_log (send_log_id, opened_at)
            VALUES (?, ?)
            ON CONFLICT DO NOTHING
          `).run(logRow.id, timestamp);
          console.log(`Open recorded for message ${messageId}`);
        }

        if (event.event === 'click') {
          db.prepare(`
            INSERT INTO engagement_log (send_log_id, clicked_at)
            VALUES (?, ?)
            ON CONFLICT DO NOTHING
          `).run(logRow.id, timestamp);
          console.log(`Click recorded for message ${messageId}`);
        }
      }

      res.writeHead(200);
      res.end('ok');
    } catch (err) {
      console.error('Webhook parse error:', err);
      res.writeHead(400);
      res.end('bad request');
    }
  });
});

server.listen(3001);
console.log('Webhook receiver running on port 3001');
