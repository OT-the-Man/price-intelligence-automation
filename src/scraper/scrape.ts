import { chromium } from 'playwright';
import { db } from '../db/db.js';
import { getDiff } from '../diff/diff.js';
import { generateInsight } from '../diff/insight.js';
import { sendSlackAlert } from '../alerts/slack.js';
import 'dotenv/config';

const PRODUCT = {
  name: 'Green Lion Urban X Smart Eyewear',
  competitor_url: 'https://www.jumia.com.gh/green-lion-urban-x-smart-eyewear-black-audio-sunglasses-bluetooth-v5.4-uv400-anti-blue-lens-dual-mic-enc-ipx4-waterproof-5h-playtime-300755948.html',
};

const DEFAULT_THRESHOLD = parseFloat(process.env.DEFAULT_DROP_THRESHOLD ?? '0.10');

export async function runScrape(): Promise<string> {
  db.prepare(`
    INSERT OR IGNORE INTO products (name, competitor_url)
    VALUES (?, ?)
  `).run(PRODUCT.name, PRODUCT.competitor_url);

  const product = db.prepare(`
    SELECT id, price_threshold_pct FROM products WHERE competitor_url = ?
  `).get(PRODUCT.competitor_url) as { id: number; price_threshold_pct: number };

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.setExtraHTTPHeaders({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });

  console.log('Visiting page...');
  await page.goto(PRODUCT.competitor_url, { waitUntil: 'networkidle' });
  await page.waitForSelector('.-b.-fs24', { timeout: 20000 });

  const priceText = await page.$eval('.-b.-fs24', el => el.textContent?.trim() ?? null);
  const stockText = await page.$eval('.-df.-i-ctr.-fs12.-pbm.-rd5', el => el.textContent?.trim() ?? null).catch(() => null);

  const price = priceText ? parseFloat(priceText.replace(/[^\d.]/g, '')) : null;
  const stock_status = stockText?.toLowerCase().includes('left') ? 'in_stock' : 'out_of_stock';

  await browser.close();

  db.prepare(`
    INSERT INTO price_history (product_id, price, stock_status)
    VALUES (?, ?, ?)
  `).run(product.id, price, stock_status);

  console.log(`Saved — Price: GHS ${price}, Stock: ${stock_status}`);

  const diff = getDiff(product.id);

  if (!diff || !diff.price_changed) {
    console.log('No price change detected.');
    return 'no_change';
  }

  const insight = await generateInsight(diff, PRODUCT.name);
  console.log('Insight:', insight);

  const threshold = product.price_threshold_pct ?? DEFAULT_THRESHOLD;
  const isSignificantDrop = diff.direction === 'drop' && Math.abs(diff.price_delta_pct!) / 100 >= threshold;

  if (isSignificantDrop) {
    console.log('Significant drop detected — sending Slack alert...');
    await sendSlackAlert(insight, PRODUCT.name, diff.price_delta_pct!);
    return 'alert_sent';
  } else {
    db.prepare(`
      INSERT INTO digest_queue (product_id, change_summary)
      VALUES (?, ?)
    `).run(product.id, insight);
    console.log('Change queued for weekly digest.');
    return 'queued';
  }
}

// Allow running directly: npm run scrape
if (process.argv[1]?.endsWith('scrape.ts') || process.argv[1]?.endsWith('scrape.js')) {
  runScrape().then(result => {
    console.log('Done:', result);
    process.exit(0);
  }).catch(err => {
    console.error(err);
    process.exit(1);
  });
}
