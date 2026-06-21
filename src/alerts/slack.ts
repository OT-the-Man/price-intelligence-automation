import 'dotenv/config';

export async function sendSlackAlert(insight: string, productName: string, priceDeltaPct: number): Promise<void> {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;

  if (!webhookUrl) throw new Error('SLACK_WEBHOOK_URL is not set in your .env file');

  const emoji = priceDeltaPct < 0 ? '📉' : '📈';
  const message = {
    text: `${emoji} *Price Alert — ${productName}*\n${insight}`,
  };

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });

  if (!response.ok) {
    throw new Error(`Slack responded with status ${response.status}`);
  }

  console.log('Slack alert sent.');
}
