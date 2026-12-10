import { env } from '../env.js';

export interface AiCategoryGuess {
  categoryId: string;
  categoryName: string;
  confidence: number;
  estimate: true;
  /** Set when the model call failed and this guess came from the offline heuristic. */
  fallback?: boolean;
}

export interface AiProvider {
  name: string;
  /** True only when categorize() is backed by a real model rather than the offline heuristic. */
  readonly canCategorize: boolean;
  categorize(input: {
    merchant: string;
    description?: string | null;
    categories: Array<{ id: string; name: string }>;
  }): Promise<AiCategoryGuess | null>;
  chat(input: { question: string; facts: Record<string, unknown> }): Promise<{
    reply: string;
    model: string;
    usedFacts: string[];
  }>;
  monthlyReview(input: { facts: Record<string, unknown> }): Promise<{
    narrative: string;
    model: string;
  }>;
}

export class MockAiProvider implements AiProvider {
  name = 'mock';
  readonly canCategorize = false;

  async categorize(input: {
    merchant: string;
    description?: string | null;
    categories: Array<{ id: string; name: string }>;
  }): Promise<AiCategoryGuess | null> {
    const haystack = `${input.merchant} ${input.description ?? ''}`.toLowerCase();
    const match =
      input.categories.find((category) => haystack.includes(category.name.toLowerCase().split(' ')[0] ?? '')) ??
      input.categories.find((category) => category.name === 'Other');
    if (!match) return null;
    return {
      categoryId: match.id,
      categoryName: match.name,
      confidence: 0.42,
      estimate: true,
    };
  }

  async chat(input: { question: string; facts: Record<string, unknown> }) {
    const spending = input.facts.monthlySpending ?? '0.00';
    const income = input.facts.monthlyIncome ?? '0.00';
    const leftover = input.facts.leftoverSpend ?? '0.00';
    const review = input.facts.budgetReview as
      | {
          overBudget?: Array<{ category: string; overBy: string }>;
          underBudget?: Array<{ category: string; leftUnderBudget: string }>;
        }
      | undefined;
    const over = review?.overBudget?.map((item) => `${item.category} (over by $${item.overBy})`) ?? [];
    const under = review?.underBudget?.slice(0, 3).map((item) => `${item.category} ($${item.leftUnderBudget} left)`) ?? [];
    return {
      reply: [
        `Based on your application data (not an estimate of missing history): income this period is ${income} and spending is ${spending}.`,
        over.length ? `Over budget: ${over.join(', ')}.` : '',
        under.length ? `Under budget: ${under.join(', ')}.` : '',
        `About ${leftover} looks safely flexible after reserved expenses and planned savings.`,
        input.facts.note ? String(input.facts.note) : 'If a figure is missing, I will not invent it.',
      ]
        .filter(Boolean)
        .join(' '),
      model: 'mock-finance-os',
      usedFacts: Object.keys(input.facts),
    };
  }

  async monthlyReview(input: { facts: Record<string, unknown> }) {
    return {
      narrative: [
        `Monthly review for ${input.facts.month ?? 'this period'}.`,
        `Income ${input.facts.income ?? '0.00'}; spending ${input.facts.spending ?? '0.00'} (India transfers excluded unless requested).`,
        `Budget wins: ${JSON.stringify(input.facts.wins ?? [])}. Overruns: ${JSON.stringify(input.facts.overruns ?? [])}.`,
        `Savings added ${input.facts.savingsAdded ?? '0.00'}. India transfers ${input.facts.indiaUsd ?? '0.00'}.`,
        'Suggested next-month adjustments are estimates based only on these facts.',
      ].join(' '),
      model: 'mock-finance-os',
    };
  }
}

export class OpenAiProvider implements AiProvider {
  name = 'openai';
  readonly canCategorize = false;

  async categorize(input: Parameters<AiProvider['categorize']>[0]) {
    return new MockAiProvider().categorize(input);
  }

  async chat(input: Parameters<AiProvider['chat']>[0]) {
    if (!env.openaiApiKey) return new MockAiProvider().chat(input);
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.openaiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'You are a financially responsible assistant. Use only the provided facts. Never invent balances or transactions. Label estimates.',
          },
          { role: 'user', content: JSON.stringify({ question: input.question, facts: input.facts }) },
        ],
      }),
    });
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return {
      reply: data.choices?.[0]?.message?.content ?? 'I could not generate a reply from the model.',
      model: 'gpt-4o-mini',
      usedFacts: Object.keys(input.facts),
    };
  }

  async monthlyReview(input: Parameters<AiProvider['monthlyReview']>[0]) {
    if (!env.openaiApiKey) return new MockAiProvider().monthlyReview(input);
    const chat = await this.chat({
      question: 'Write a monthly financial review from these facts only.',
      facts: input.facts,
    });
    return { narrative: chat.reply, model: chat.model };
  }
}

const SYSTEM_PROMPT = [
  'You are a financially responsible assistant. Use only the provided facts. Never invent balances or transactions. Label estimates.',
  'When facts include budgetReview, use it to explain spending: name the categories that went over budget and by how much (overBudget),',
  'the ones on pace to exceed (onPaceToExceedBudget), and the ones still under budget or saving money (underBudget),',
  'then point out the biggest spending categories and how they changed versus last month (topSpendingCategories).',
  'If monthStatus is in progress, say "so far" and treat under-budget amounts as remaining room, not final savings.',
  'If no budgets are set, say so and describe spending only. Be concise, use dollar amounts, and end with one practical suggestion.',
].join(' ');

type ChatMessage = { role: 'system' | 'user'; content: string };

export class OpenRouterProvider implements AiProvider {
  name = 'openrouter';
  get canCategorize() {
    return Boolean(env.openrouterApiKey);
  }
  private fallback = new MockAiProvider();
  private categoryCache = new Map<string, AiCategoryGuess | null>();

  private async complete(messages: ChatMessage[], options: { temperature?: number } = {}) {
    const response = await fetch(`${env.openrouterBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.openrouterApiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': env.webOrigin,
        'X-Title': 'Personal Finance OS',
      },
      body: JSON.stringify({ model: env.openrouterModel, messages, ...options }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      throw new Error(`OpenRouter ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('OpenRouter returned an empty reply');
    return { content, model: data.model ?? env.openrouterModel };
  }

  async categorize(input: Parameters<AiProvider['categorize']>[0]): Promise<AiCategoryGuess | null> {
    if (!env.openrouterApiKey) return this.fallback.categorize(input);
    const cacheKey = `${input.merchant.trim().toLowerCase()}|${(input.description ?? '').trim().toLowerCase()}|${input.categories
      .map((category) => category.id)
      .join(',')}`;
    if (this.categoryCache.has(cacheKey)) return this.categoryCache.get(cacheKey) ?? null;

    try {
      const { content } = await this.complete(
        [
          {
            role: 'system',
            content:
              'You categorize personal finance transactions. Pick exactly one category from the provided list, or null if none fit. ' +
              'Reply with only JSON: {"categoryId": string | null, "confidence": number between 0 and 1}.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              merchant: input.merchant,
              description: input.description ?? null,
              categories: input.categories,
            }),
          },
        ],
        { temperature: 0 },
      );
      const parsed = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1)) as {
        categoryId?: string | null;
        confidence?: number;
      };
      const match = input.categories.find((category) => category.id === parsed.categoryId);
      const guess: AiCategoryGuess | null = match
        ? {
            categoryId: match.id,
            categoryName: match.name,
            confidence: Math.min(Math.max(Number(parsed.confidence) || 0, 0), 1),
            estimate: true,
          }
        : null;
      this.categoryCache.set(cacheKey, guess);
      return guess;
    } catch (error) {
      console.warn('[ai] OpenRouter categorize failed, using fallback:', error instanceof Error ? error.message : error);
      const guess = await this.fallback.categorize(input);
      return guess && { ...guess, fallback: true };
    }
  }

  async chat(input: Parameters<AiProvider['chat']>[0]) {
    if (!env.openrouterApiKey) return this.fallback.chat(input);
    try {
      const { content, model } = await this.complete([
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify({ question: input.question, facts: input.facts }) },
      ]);
      return { reply: content, model, usedFacts: Object.keys(input.facts) };
    } catch (error) {
      console.warn('[ai] OpenRouter chat failed, using fallback:', error instanceof Error ? error.message : error);
      return this.fallback.chat(input);
    }
  }

  async monthlyReview(input: Parameters<AiProvider['monthlyReview']>[0]) {
    if (!env.openrouterApiKey) return this.fallback.monthlyReview(input);
    try {
      const { content, model } = await this.complete([
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: JSON.stringify({
            question: 'Write a monthly financial review from these facts only.',
            facts: input.facts,
          }),
        },
      ]);
      return { narrative: content, model };
    } catch (error) {
      console.warn('[ai] OpenRouter review failed, using fallback:', error instanceof Error ? error.message : error);
      return this.fallback.monthlyReview(input);
    }
  }
}

export function createAiProvider(): AiProvider {
  if (env.aiProvider === 'openrouter') {
    if (!env.openrouterApiKey) {
      console.warn('[ai] AI_PROVIDER=openrouter but OPENROUTER_API_KEY is empty; using the mock provider.');
    }
    return new OpenRouterProvider();
  }
  return env.aiProvider === 'openai' ? new OpenAiProvider() : new MockAiProvider();
}

export const aiProvider = createAiProvider();
