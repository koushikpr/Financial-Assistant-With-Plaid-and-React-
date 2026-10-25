import { describe, expect, it, vi } from 'vitest';
import { StubBankProvider } from './providers/bank.js';
import { authenticateRequest } from './auth.js';

describe('authorization helpers', () => {
  it('rejects requests without a token', async () => {
    await expect(
      authenticateRequest({
        headers: {},
        cookies: {},
      } as never),
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('allocation never moves money at the bank', () => {
  it('bank provider methods stay unimplemented in Phase 1', async () => {
    const provider = new StubBankProvider();
    const spy = vi.spyOn(provider, 'connectAccount');
    await expect(provider.connectAccount('user')).rejects.toMatchObject({ statusCode: 501 });
    expect(spy).toHaveBeenCalledTimes(1);
    await expect(provider.fetchTransactions('x')).rejects.toMatchObject({ statusCode: 501 });
  });
});
