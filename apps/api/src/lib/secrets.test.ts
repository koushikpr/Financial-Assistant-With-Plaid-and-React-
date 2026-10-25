import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './secrets.js';

describe('secret encryption', () => {
  it('round-trips a token without storing plaintext in the payload shape', () => {
    const token = 'access-sandbox-example';
    const stored = encryptSecret(token);
    expect(stored).not.toContain(token);
    expect(decryptSecret(stored)).toBe(token);
  });
});
