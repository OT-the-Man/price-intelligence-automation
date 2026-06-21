import { logger, schedules } from "@trigger.dev/sdk/v3";
import { chromium } from "playwright";
import { db } from "../src/db/db.js";
import { getDiff } from "../src/diff/diff.js";
import { generateInsight } from "../src/diff/insight.js";
import { sendSlackAlert } from "../src/alerts/slack.js";

const PRODUCT = {
  name: "Green Lion Urban X Smart Eyewear",
  competitor_url:
    "https://www.jumia.com.gh/green-lion-urban-x-smart-eyewear-black-audio-sunglasses-bluetooth-v5.4-uv400-anti-blue-lens-dual-mic-enc-ipx4-waterproof-5h-playtime-300755948.html",
};

const DEFAULT_THRESHOLD = parseFloat(
  process.env.DEFAULT_DROP_THRESHOLD ?? "0.10"
);

export const scrapeJob = schedules.task({
  id: "scrape-competitor-prices",
  // Run every 6 hours
  cron: "0 */6 * * *",
  maxDuration: 120,
  run: async () => {
    logger.log("Starting price scrape", { product: PRODUCT.name });

    // Ensure product exists in DB
    db.prepare(`
      INSERT OR IGNORE INTO products (name, competitor_url)
      VALUES (?, ?)
    `).run(PRODUCT.name, PRODUCT.competitor_url);

    const product = db.prepare(`
      SELECT id, price_threshold_pct FROM products WHERE competitor_url = ?
    `).get(PRODUCT.competitor_url) as { id: number; price_threshold_pct: number };

    // Scrape
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    await page.setExtraHTTPHeaders({
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    });

    await page.goto(PRODUCT.competitor_url, { waitUntil: "networkidle" });
    await page.waitForSelector(".-b.-fs24", { timeout: 20000 });

    const priceText = await page.$eval(".-b.-fs24", (el) => el.textContent?.trim() ?? null);
    const stockText = await page.$eval(".-df.-i-ctr.-fs12.-pbm.-rd5", (el) => el.textContent?.trim() ?? null).catch(() => null);

    const price = priceText ? parseFloat(priceText.replace(/[^\d.]/g, "")) : null;
    const stock_status = stockText?.toLowerCase().includes("left") ? "in_stock" : "out_of_stock";

    await browser.close();

    // Save to price_history
    db.prepare(`
      INSERT INTO price_history (product_id, price, stock_status)
      VALUES (?, ?, ?)
    `).run(product.id, price, stock_status);

    logger.log("Scraped successfully", { price, stock_status });

    // Diff and triage
    const diff = getDiff(product.id);
    if (!diff || !diff.price_changed) {
      logger.log("No price change detected");
      return;
    }

    const insight = await generateInsight(diff, PRODUCT.name);
    logger.log("Insight generated", { insight });

    const threshold = product.price_threshold_pct ?? DEFAULT_THRESHOLD;
    const isSignificantDrop =
      diff.direction === "drop" &&
      Math.abs(diff.price_delta_pct!) / 100 >= threshold;

    if (isSignificantDrop) {
      await sendSlackAlert(insight, PRODUCT.name, diff.price_delta_pct!);
      logger.log("Slack alert sent");
    } else {
      db.prepare(`
        INSERT INTO digest_queue (product_id, change_summary)
        VALUES (?, ?)
      `).run(product.id, insight);
      logger.log("Change queued for digest");
    }
  },
});
