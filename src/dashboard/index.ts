import http from 'node:http';
import 'dotenv/config';
import { getPendingItems, draftDigest, markItemsAsSent } from '../digest/draft.js';
import { sendDigestEmail } from '../email/send.js';
import { db } from '../db/db.js';
import { runScrape } from '../scraper/scrape.js';

type SendGridEvent = {
  event: string;
  email: string;
  timestamp: number;
  sg_message_id: string;
};

let currentDraft = '';
let pendingIds: number[] = [];

async function prepareDraft() {
  const items = getPendingItems();
  pendingIds = items.map(i => i.id);

  if (items.length === 0) {
    currentDraft = '(No pending items in the digest queue this week.)';
    return;
  }

  console.log(`Drafting digest from ${items.length} pending item(s)...`);
  currentDraft = await draftDigest(items);
  console.log('Draft ready. Open http://localhost:3000 to review.');
}

const server = http.createServer(async (req, res) => {
  // Approve and send
  if (req.method === 'POST' && req.url === '/approve') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      const params = new URLSearchParams(body);
      const finalText = params.get('digest') ?? currentDraft;

      const weekSent = new Date().toISOString().slice(0, 10);

      // Fetch all active recipients
      const recipients = db.prepare(`SELECT id, name, email FROM recipients WHERE active = 1`).all() as { id: number; name: string; email: string }[];

      // Send to each recipient and log to send_log
      for (const recipient of recipients) {
        try {
          const messageId = await sendDigestEmail(recipient, finalText, weekSent);
          db.prepare(`
            INSERT OR REPLACE INTO send_log (recipient_id, week_sent, status, email_message_id)
            VALUES (?, ?, 'sent', ?)
          `).run(recipient.id, weekSent, messageId);
        } catch (err) {
          console.error(`Failed to send to ${recipient.email}:`, err);
          db.prepare(`
            INSERT OR REPLACE INTO send_log (recipient_id, week_sent, status)
            VALUES (?, ?, 'failed')
          `).run(recipient.id, weekSent);
        }
      }

      // Mark digest items as sent
      if (pendingIds.length > 0) markItemsAsSent(pendingIds);

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<html><body style="font-family:sans-serif;max-width:700px;margin:60px auto;padding:0 20px">
        <h2>Digest sent.</h2>
        <p>Emailed to ${recipients.length} recipient(s). Check your inbox.</p>
        <pre style="background:#f4f4f4;padding:16px;border-radius:6px;white-space:pre-wrap">${finalText}</pre>
      </body></html>`);
    });
    return;
  }

  // Cron-triggered scrape endpoint
  if (req.method === 'POST' && req.url === '/scrape') {
    const authHeader = req.headers['x-scrape-secret'];
    if (authHeader !== process.env.SCRAPE_SECRET) {
      res.writeHead(401);
      res.end('unauthorized');
      return;
    }
    res.writeHead(202);
    res.end('scrape started');
    runScrape().catch(err => console.error('Scrape error:', err));
    return;
  }

  // Webhook receiver for SendGrid open/click events
  if (req.method === 'POST' && req.url === '/webhook/email') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const events: SendGridEvent[] = JSON.parse(body);
        for (const event of events) {
          const messageId = event.sg_message_id?.split('.')[0];
          if (!messageId) continue;

          const logRow = db.prepare(`
            SELECT id FROM send_log WHERE email_message_id = ?
          `).get(messageId) as { id: number } | undefined;

          if (!logRow) continue;

          const timestamp = new Date(event.timestamp * 1000).toISOString();

          if (event.event === 'open') {
            db.prepare(`INSERT INTO engagement_log (send_log_id, opened_at) VALUES (?, ?)`).run(logRow.id, timestamp);
            console.log(`Open recorded for message ${messageId}`);
          }
          if (event.event === 'click') {
            db.prepare(`INSERT INTO engagement_log (send_log_id, clicked_at) VALUES (?, ?)`).run(logRow.id, timestamp);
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
    return;
  }

  // Main review page
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`<html><body style="font-family:sans-serif;max-width:700px;margin:60px auto;padding:0 20px">
    <h2>Weekly Digest Review</h2>
    <p>Edit the draft below if needed, then click <strong>Approve & Send</strong>.</p>
    <form method="POST" action="/approve">
      <textarea name="digest" rows="20" style="width:100%;font-size:14px;padding:12px;border:1px solid #ccc;border-radius:6px">${currentDraft}</textarea>
      <br><br>
      <button type="submit" style="background:#1a73e8;color:white;padding:10px 24px;border:none;border-radius:6px;font-size:15px;cursor:pointer">
        Approve &amp; Send
      </button>
    </form>
  </body></html>`);
});

await prepareDraft();

server.listen(3000);
