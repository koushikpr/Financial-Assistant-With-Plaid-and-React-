import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from 'plaid';
import { env } from '../env.js';

export function isPlaidConfigured(): boolean {
  return Boolean(env.plaidClientId && env.plaidSecret);
}

export function requirePlaid(): PlaidApi {
  if (!isPlaidConfigured()) {
    throw Object.assign(new Error('Plaid is not configured. Add PLAID_CLIENT_ID and PLAID_SECRET.'), {
      statusCode: 501,
    });
  }
  return new PlaidApi(
    new Configuration({
      basePath: PlaidEnvironments[env.plaidEnv],
      baseOptions: {
        headers: {
          'PLAID-CLIENT-ID': env.plaidClientId,
          'PLAID-SECRET': env.plaidSecret,
        },
      },
    }),
  );
}

export async function createSandboxPublicToken(): Promise<string> {
  const client = requirePlaid();
  const response = await client.sandboxPublicTokenCreate({
    institution_id: 'ins_109508',
    initial_products: [Products.Transactions],
  });
  return response.data.public_token;
}

export async function createPlaidLinkToken(userId: string): Promise<{ linkToken: string }> {
  const client = requirePlaid();
  const request = {
    user: { client_user_id: userId },
    client_name: 'Finance OS',
    products: [Products.Transactions],
    transactions: { days_requested: 365 },
    country_codes: [CountryCode.Us],
    language: 'en',
    ...(env.plaidEnv !== 'sandbox'
      ? { redirect_uri: env.plaidRedirectUri.replace(/\/?$/, '/') }
      : {}),
  };
  try {
    const response = await client.linkTokenCreate(request);
    return { linkToken: response.data.link_token };
  } catch (error) {
    if (env.plaidEnv !== 'sandbox' && request.redirect_uri) {
      const { redirect_uri: _redirect, ...withoutRedirect } = request;
      const response = await client.linkTokenCreate(withoutRedirect);
      return { linkToken: response.data.link_token };
    }
    throw error;
  }
}

export async function exchangePlaidPublicToken(publicToken: string) {
  const client = requirePlaid();
  const response = await client.itemPublicTokenExchange({ public_token: publicToken });
  return {
    accessToken: response.data.access_token,
    itemId: response.data.item_id,
  };
}

export async function fetchPlaidAccounts(accessToken: string) {
  const client = requirePlaid();
  const response = await client.accountsGet({ access_token: accessToken });
  return {
    accounts: response.data.accounts,
    institutionId: response.data.item.institution_id ?? null,
  };
}

export async function fetchPlaidTransactionsPage(
  accessToken: string,
  cursor?: string | null,
  daysRequested = 365,
) {
  const client = requirePlaid();
  const response = await client.transactionsSync({
    access_token: accessToken,
    cursor: cursor || undefined,
    count: 500,
    ...(!cursor ? { options: { days_requested: daysRequested } } : {}),
  });
  return {
    added: response.data.added,
    modified: response.data.modified,
    nextCursor: response.data.next_cursor,
    hasMore: response.data.has_more,
  };
}

export async function fetchPlaidTransactionsRange(accessToken: string, days = 365) {
  const client = requirePlaid();
  const end = new Date();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - Math.max(30, Math.min(days, 730)));
  const start_date = start.toISOString().slice(0, 10);
  const end_date = end.toISOString().slice(0, 10);
  const collected: Array<{
    transaction_id: string;
    account_id: string;
    name: string;
    merchant_name?: string | null;
    amount: number;
    date: string;
    pending?: boolean;
    iso_currency_code?: string | null;
    personal_finance_category?: { primary?: string | null } | null;
  }> = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  while (offset < total) {
    const response = await client.transactionsGet({
      access_token: accessToken,
      start_date,
      end_date,
      options: { count: 500, offset },
    });
    collected.push(...response.data.transactions);
    total = response.data.total_transactions;
    offset += response.data.transactions.length;
    if (response.data.transactions.length === 0) break;
  }
  return collected;
}

export async function removePlaidItem(accessToken: string): Promise<void> {
  const client = requirePlaid();
  await client.itemRemove({ access_token: accessToken });
}
