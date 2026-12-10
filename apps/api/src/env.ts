import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 7000),
  host: process.env.HOST ?? '0.0.0.0',
  databaseUrl: required('DATABASE_URL', 'postgresql://finance:finance@localhost:5433/finance_os'),
  jwtAccessSecret: required('JWT_ACCESS_SECRET', 'dev-access-secret-change-me-min-32-chars'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me-min-32'),
  cookieSecret: required('COOKIE_SECRET', 'dev-cookie-secret-change-me-min-32-ch'),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  aiProvider: process.env.AI_PROVIDER ?? 'mock',
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  openrouterApiKey: process.env.OPENROUTER_API_KEY ?? '',
  openrouterModel: process.env.OPENROUTER_MODEL ?? 'openai/gpt-4o-mini',
  openrouterBaseUrl: process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1',
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
  plaidClientId: process.env.PLAID_CLIENT_ID ?? '',
  plaidSecret: process.env.PLAID_SECRET ?? '',
  plaidEnv: (process.env.PLAID_ENV ?? 'sandbox') as 'sandbox' | 'development' | 'production',
  plaidRedirectUri: process.env.PLAID_REDIRECT_URI ?? process.env.WEB_ORIGIN ?? 'http://localhost:5173/',
  bankTokenSecret: process.env.BANK_TOKEN_SECRET ?? process.env.JWT_ACCESS_SECRET ?? 'dev-bank-token-secret-min-32-chars',
};
