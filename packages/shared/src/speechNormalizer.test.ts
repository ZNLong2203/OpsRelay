import { describe, expect, it } from 'vitest';
import { normalizeForSpeech } from './speechNormalizer.js';

describe('normalizeForSpeech', () => {
  it('strips markdown formatting and expands technical tokens for TTS', () => {
    const input =
      '**Alert:** `checkout-api` `v2.15.0` is spiking at `18.4%` HTTP 503 with p99 at 4820ms ($4,200/min).';
    const output = normalizeForSpeech(input);

    expect(output).not.toContain('**');
    expect(output).not.toContain('`');
    expect(output).toContain('checkout API');
    expect(output).toContain('version 2 point 15 point 0');
    expect(output).toContain('18 point 4 percent');
    expect(output).toContain('HTTP 5 0 3');
    expect(output).toContain('P 99');
    expect(output).toContain('4820 milliseconds');
    expect(output).toContain('4200 dollars per minute');
  });

  it('normalizes regions and bullet lists', () => {
    const input = '- `payment-worker` in eu-west failing over to us-east';
    expect(normalizeForSpeech(input)).toBe(
      'payment worker in EU West failing over to US East',
    );
  });

  it('does not duplicate the word version when already prefixed', () => {
    expect(normalizeForSpeech('Roll back version v2.15.0 to version 2.14.2')).toBe(
      'Roll back version 2 point 15 point 0 to version 2 point 14 point 2',
    );
  });
});
