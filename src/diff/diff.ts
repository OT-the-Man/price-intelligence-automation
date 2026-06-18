import { db } from '../db/db.js';
import 'dotenv/config';

type PriceRow = {
  id: number;
  product_id: number;
  price: number | null;
  stock_status: string;
  scraped_at: string;
};

export type PriceDiff = {
  product_id: number;
  previous: PriceRow;
  current: PriceRow;
  price_changed: boolean;
  stock_changed: boolean;
  price_delta: number | null;       // how much the price changed in currency
  price_delta_pct: number | null;   // how much it changed as a percentage
  direction: 'drop' | 'rise' | 'unchanged' | 'unknown';
};

export function getDiff(product_id: number): PriceDiff | null {
  const rows = db.prepare(`
    SELECT * FROM price_history
    WHERE product_id = ?
    ORDER BY scraped_at DESC
    LIMIT 2
  `).all(product_id) as PriceRow[];

  // Need at least two rows to compare
  if (rows.length < 2) return null;

  const [current, previous] = rows;

  const price_changed = current.price !== previous.price;
  const stock_changed = current.stock_status !== previous.stock_status;

  let price_delta: number | null = null;
  let price_delta_pct: number | null = null;
  let direction: PriceDiff['direction'] = 'unknown';

  if (current.price !== null && previous.price !== null) {
    price_delta = current.price - previous.price;
    price_delta_pct = (price_delta / previous.price) * 100;

    if (price_delta < 0) direction = 'drop';
    else if (price_delta > 0) direction = 'rise';
    else direction = 'unchanged';
  }

  return {
    product_id,
    previous,
    current,
    price_changed,
    stock_changed,
    price_delta,
    price_delta_pct,
    direction,
  };
}
