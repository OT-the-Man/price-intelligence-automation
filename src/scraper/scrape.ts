import { chromium } from 'playwright';
import { db } from '../db/db.js';
import 'dotenv/config';

const PRODUCT = {
  name: 'Green Lion Urban X Smart Eyewear',
  competitor_url: 'https://www.jumia.com.gh/green-lion-urban-x-smart-eyewear-black-audio-sunglasses-bluetooth-v5.4-uv400-anti-blue-lens-dual-mic-enc-ipx4-waterproof-5h-playtime-300755948.html',
};

// Insert product if it doesn't exist yet
db.prepare(`
  INSERT OR IGNORE INTO products (name, competitor_url)
  VALUES (?, ?)
`).run(PRODUCT.name, PRODUCT.competitor_url);

const product = db.prepare(`
  SELECT id FROM products WHERE competitor_url = ?
`).get(PRODUCT.competitor_url) as { id: number };

// Scrape the page
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

// Pretend to be a real browser so Jumia doesn't block us
await page.setExtraHTTPHeaders({
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
});

console.log('Visiting page...');
await page.goto(PRODUCT.competitor_url, { waitUntil: 'networkidle' });
await page.waitForSelector('.-b.-fs24', { timeout: 20000 });

const priceText = await page.$eval('.-b.-fs24', el => el.textContent?.trim() ?? null);
const stockText = await page.$eval('.-df.-i-ctr.-fs12.-pbm.-rd5', el => el.textContent?.trim() ?? null);

const price = priceText ? parseFloat(priceText.replace(/[^\d.]/g, '')) : null;
const stock_status = stockText?.toLowerCase().includes('left') ? 'in_stock' : 'out_of_stock';

await browser.close();

// Save to price_history
db.prepare(`
  INSERT INTO price_history (product_id, price, stock_status)
  VALUES (?, ?, ?)
`).run(product.id, price, stock_status);

console.log(`Saved — Price: GH₵ ${price}, Stock: ${stock_status}`);
