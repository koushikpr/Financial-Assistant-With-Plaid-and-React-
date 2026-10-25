import { env } from '../env.js';

export interface AiCategoryGuess {
  categoryId: string;
  categoryName: string;
  confidence: number;
  estimate: true;
}

export interface AiProvider {
  name: string;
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
    return {
      reply: [
        `Based on your application data (not an estimate of missing history): income this period is ${income} and spending is ${spending}.`,
        `About ${leftover} looks safely flexible after reserved expenses and planned savings.`,
        input.facts.note ? String(input.facts.note) : 'If a figure is missing, I will not invent it.',
      ].join(' '),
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

export function createAiProvider(): AiProvider {
  return env.aiProvider === 'openai' ? new OpenAiProvider() : new MockAiProvider();
}

export const aiProvider = createAiProvider();
