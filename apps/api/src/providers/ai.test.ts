import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../env.js';
import { OpenRouterProvider } from './ai.js';

const categories = [
  { id: 'cat-groc', name: 'Groceries' },
  { id: 'cat-din', name: 'Dining' },
];

function reply(content: string, init: { ok?: boolean; status?: number } = {}) {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    text: async () => content,
    json: async () => ({ model: 'openai/gpt-4o-mini', choices: [{ message: { content } }] }),
  } as Response;
}

describe('OpenRouterProvider', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    env.openrouterApiKey = 'sk-or-test';
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    env.openrouterApiKey = '';
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('calls OpenRouter with auth, attribution headers and the configured model', async () => {
    fetchMock.mockResolvedValueOnce(reply('You have $120 flexible.'));
    const result = await new OpenRouterProvider().chat({ question: 'How much can I spend?', facts: { leftoverSpend: '120' } });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-or-test');
    expect((init.headers as Record<string, string>)['X-Title']).toBe('Personal Finance OS');
    expect(JSON.parse(String(init.body)).model).toBe(env.openrouterModel);
    expect(result).toMatchObject({ reply: 'You have $120 flexible.', usedFacts: ['leftoverSpend'] });
  });

  it('parses a category guess and ignores ids that are not in the list', async () => {
    fetchMock.mockResolvedValueOnce(reply('```json\n{"categoryId":"cat-din","confidence":0.93}\n```'));
    const guess = await new OpenRouterProvider().categorize({ merchant: 'Chipotle', categories });
    expect(guess).toEqual({ categoryId: 'cat-din', categoryName: 'Dining', confidence: 0.93, estimate: true });

    fetchMock.mockResolvedValueOnce(reply('{"categoryId":"made-up","confidence":0.99}'));
    expect(await new OpenRouterProvider().categorize({ merchant: 'Zzz', categories })).toBeNull();
  });

  it('caches repeat merchants so only one request is made', async () => {
    fetchMock.mockResolvedValue(reply('{"categoryId":"cat-groc","confidence":0.8}'));
    const provider = new OpenRouterProvider();
    await provider.categorize({ merchant: 'Trader Joes', categories });
    await provider.categorize({ merchant: 'trader joes', categories });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to the mock provider when the API errors', async () => {
    fetchMock.mockResolvedValueOnce(reply('rate limited', { ok: false, status: 429 }));
    const result = await new OpenRouterProvider().chat({ question: 'hi', facts: { monthlySpending: '10.00' } });
    expect(result.model).toBe('mock-finance-os');
  });

  it('uses the mock provider without calling the network when no key is set', async () => {
    env.openrouterApiKey = '';
    const result = await new OpenRouterProvider().monthlyReview({ facts: { month: '2026-12' } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.model).toBe('mock-finance-os');
  });
});
