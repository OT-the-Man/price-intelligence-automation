import 'dotenv/config';

type Recipient = {
  id: number;
  name: string;
  email: string;
};

export async function sendDigestEmail(recipient: Recipient, digestText: string, weekSent: string): Promise<string> {
  const apiKey = process.env.EMAIL_API_KEY;
  const fromAddress = process.env.EMAIL_FROM_ADDRESS;

  if (!apiKey) throw new Error('EMAIL_API_KEY is not set in your .env file');
  if (!fromAddress) throw new Error('EMAIL_FROM_ADDRESS is not set in your .env file');

  // Normalise unicode then convert markdown to HTML
  const normalised = digestText.normalize('NFC');
  const bodyContent = normalised
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');

  const htmlBody = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f6f8;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:40px 0">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">

        <!-- Header -->
        <tr><td style="background:#1a73e8;padding:32px 40px">
          <p style="margin:0;color:#ffffff;font-size:11px;letter-spacing:2px;text-transform:uppercase">Price Intelligence</p>
          <h1 style="margin:8px 0 0;color:#ffffff;font-size:24px;font-weight:700">Weekly Digest</h1>
          <p style="margin:6px 0 0;color:#c8deff;font-size:13px">Week of ${weekSent}</p>
        </td></tr>

        <!-- Body -->
        <tr><td style="padding:36px 40px;color:#333333;font-size:15px;line-height:1.7">
          <p style="margin:0 0 16px">${bodyContent}</p>
        </td></tr>

        <!-- Footer -->
        <tr><td style="background:#f4f6f8;padding:20px 40px;border-top:1px solid #e0e0e0">
          <p style="margin:0;color:#888888;font-size:12px">This digest was reviewed and approved before sending. Prices are sourced from competitor pages and may vary.</p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const payload = {
    personalizations: [
      {
        to: [{ email: recipient.email, name: recipient.name }],
      },
    ],
    from: { email: fromAddress, name: 'Price Intelligence' },
    subject: `Price Intelligence Digest — Week of ${weekSent}`,
    content: [
      { type: 'text/plain', value: digestText },
      { type: 'text/html', value: htmlBody },
    ],
    tracking_settings: {
      click_tracking: { enable: true },
      open_tracking: { enable: true },
    },
  };

  const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`SendGrid error ${response.status}: ${error}`);
  }

  // SendGrid returns the message ID in the header
  const messageId = response.headers.get('x-message-id') ?? 'unknown';
  console.log(`Email sent to ${recipient.email} — message ID: ${messageId}`);
  return messageId;
}
