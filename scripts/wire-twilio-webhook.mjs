import 'dotenv/config';
import twilio from 'twilio';

function parseUrlArg(argv) {
  const idx = argv.indexOf('--url');
  if (idx >= 0 && argv[idx + 1]) {
    return argv[idx + 1].trim();
  }
  const eqArg = argv.find((a) => a.startsWith('--url='));
  if (eqArg) {
    return eqArg.slice('--url='.length).trim();
  }
  return (process.env.PUBLIC_BASE_URL || '').trim();
}

async function main() {
  const rawBaseUrl = parseUrlArg(process.argv.slice(2));
  const accountSid = process.env.TWILIO_ACCOUNT_SID || '';
  const authToken = process.env.TWILIO_AUTH_TOKEN || '';
  const phoneNumber = process.env.TWILIO_PHONE_NUMBER || '';

  if (!accountSid || !authToken || !phoneNumber) {
    console.error(
      'Missing TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, or TWILIO_PHONE_NUMBER in environment/.env',
    );
    process.exit(1);
  }

  if (!rawBaseUrl || rawBaseUrl.includes('your-domain.example.com')) {
    console.error('Provide a valid public HTTPS URL via --url https://... or PUBLIC_BASE_URL');
    process.exit(1);
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawBaseUrl);
  } catch {
    console.error(`Invalid URL: ${rawBaseUrl}`);
    process.exit(1);
  }

  if (parsedUrl.protocol !== 'https:') {
    console.error(`Twilio webhook URL must use https:// (got ${parsedUrl.protocol})`);
    process.exit(1);
  }

  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const voiceUrl = `${baseUrl}/twilio/voice`;
  const client = twilio(accountSid, authToken);

  const numbers = await client.incomingPhoneNumbers.list({ phoneNumber });
  if (numbers.length === 0) {
    console.error(`Phone number ${phoneNumber} not found in this Twilio account.`);
    process.exit(1);
  }

  const target = numbers[0];
  const updated = await client.incomingPhoneNumbers(target.sid).update({
    voiceUrl,
    voiceMethod: 'POST',
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        phoneNumber: updated.phoneNumber,
        voiceUrl: updated.voiceUrl,
        voiceMethod: updated.voiceMethod,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('Failed to wire Twilio webhook:', err?.message || err);
  process.exit(1);
});
