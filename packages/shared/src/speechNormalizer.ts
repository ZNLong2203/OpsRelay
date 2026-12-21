const SERVICE_PHRASE_MAP: Record<string, string> = {
  'checkout-api': 'checkout API',
  'payment-worker': 'payment worker',
  'edge-gateway': 'edge gateway',
  'primary-db': 'primary database',
  'redis-cache': 'Redis cache',
  'webhook-dispatcher': 'webhook dispatcher',
};

/**
 * Normalizes LLM text into clean, natural spoken English suitable for TTS engines
 * (ElevenLabs / Google / Polly) over telephony audio.
 */
export function normalizeForSpeech(raw: string): string {
  if (!raw) return '';

  let text = raw
    // Strip markdown code blocks, inline backticks, bold/italic markers, headings, and list bullets
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '');

  // Replace known service identifiers
  for (const [slug, spoken] of Object.entries(SERVICE_PHRASE_MAP)) {
    const pattern = new RegExp(`\\b${slug}\\b`, 'gi');
    text = text.replace(pattern, spoken);
  }

  // Convert currency rates like $4,200/min or $4200
  text = text.replace(/\$(\d[\d,]*)(?:\.(\d+))?\/min\b/gi, (_, whole: string, dec?: string) => {
    const cleanWhole = whole.replace(/,/g, '');
    return dec ? `${cleanWhole} point ${dec} dollars per minute` : `${cleanWhole} dollars per minute`;
  });

  // Convert semantic versions like "version v2.15.0", "version 2.15.0", "v2.15.0", or "2.14.2"
  text = text.replace(
    /(?:\bversion\s+)?\bv?(\d+)\.(\d+)\.(\d+)\b/gi,
    'version $1 point $2 point $3',
  );

  // Convert percentages like 18.4% or 99%
  text = text.replace(/\b(\d+)\.(\d+)%/g, '$1 point $2 percent');
  text = text.replace(/\b(\d+)%/g, '$1 percent');

  // Convert HTTP status codes
  text = text.replace(/\bHTTP\s+(\d{3})\b/gi, (_, code: string) => {
    return `HTTP ${code.split('').join(' ')}`;
  });

  // Convert latency terms
  text = text.replace(/\bp99\b/gi, 'P 99');
  text = text.replace(/\b(\d+)\s*ms\b/gi, '$1 milliseconds');

  // Convert region identifiers
  text = text.replace(/\bus-east\b/gi, 'US East');
  text = text.replace(/\beu-west\b/gi, 'EU West');

  // Collapse whitespace cleanly
  return text.replace(/\s+/g, ' ').trim();
}
