export type TokenStore = {
  getAccessToken: () => Promise<string | null> | string | null;
  setTokens?: (tokens: { accessToken: string; refreshToken?: string }) => Promise<void> | void;
  clear?: () => Promise<void> | void;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function createApiClient(input: {
  baseUrl: string;
  tokenStore?: TokenStore;
  credentials?: RequestCredentials;
}) {
  const baseUrl = input.baseUrl.replace(/\/$/, '');

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = input.tokenStore ? await input.tokenStore.getAccessToken() : null;
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials: input.credentials ?? 'include',
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new ApiError(response.status, data?.error ?? response.statusText, data);
    }
    return data as T;
  }

  return {
    request,
    register: (body: { email: string; password: string; displayName: string }) =>
      request('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
    login: (body: { email: string; password: string }) =>
      request('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    logout: () => request('/auth/logout', { method: 'POST' }),
    me: () => request('/auth/me'),
    getDashboard: (month?: string) =>
      request(`/analytics/dashboard${month ? `?month=${month}` : ''}`),
    getSpending: (input?: string | { month?: string; range?: string; includeIncome?: boolean; accountIds?: string[] }) => {
      const query =
        typeof input === 'string'
          ? { month: input }
          : input ?? {};
      const params = new URLSearchParams();
      if (query.month) params.set('month', query.month);
      if (query.range) params.set('range', query.range);
      if (query.includeIncome) params.set('includeIncome', 'true');
      if (query.accountIds?.length) params.set('accountIds', query.accountIds.join(','));
      const suffix = params.toString() ? `?${params}` : '';
      return request(`/analytics/spending${suffix}`);
    },
    getBudgetAnalytics: (month?: string) =>
      request(`/analytics/budgets${month ? `?month=${month}` : ''}`),
    getSavingsAnalytics: () => request('/analytics/savings'),
    getWidgets: (month?: string) =>
      request(`/analytics/widgets${month ? `?month=${month}` : ''}`),
    getTax: (month?: string) =>
      request(`/analytics/tax${month ? `?month=${month}` : ''}`),
    listAccounts: () => request('/accounts'),
    getAccount: (id: string) => request(`/accounts/${id}`),
    createAccount: (body: unknown) => request('/accounts', { method: 'POST', body: JSON.stringify(body) }),
    patchAccount: (id: string, body: unknown) =>
      request(`/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    deleteAccount: (id: string) => request(`/accounts/${id}`, { method: 'DELETE' }),
    listTransactions: (
      query: string | { month?: string; range?: string; category?: string; type?: string; accountIds?: string[] } = '',
    ) => {
      if (typeof query === 'string') return request(`/transactions${query}`);
      const params = new URLSearchParams();
      if (query.month) params.set('month', query.month);
      if (query.range) params.set('range', query.range);
      if (query.category) params.set('category', query.category);
      if (query.type) params.set('type', query.type);
      if (query.accountIds?.length) params.set('accountIds', query.accountIds.join(','));
      const suffix = params.toString() ? `?${params}` : '';
      return request(`/transactions${suffix}`);
    },
    getTransaction: (id: string) => request(`/transactions/${id}`),
    createTransaction: (body: unknown) =>
      request('/transactions', { method: 'POST', body: JSON.stringify(body) }),
    patchTransaction: (id: string, body: unknown) =>
      request(`/transactions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    deleteTransaction: (id: string) => request(`/transactions/${id}`, { method: 'DELETE' }),
    importTransactions: (file: Blob, filename = 'import.csv') => {
      const form = new FormData();
      form.append('file', file, filename);
      return request('/transactions/import', { method: 'POST', body: form });
    },
    autoCategorizeTransactions: () =>
      request<{
        eligible: number;
        categorized: number;
        lowConfidence: number;
        failed: number;
        remaining: number;
        provider: string;
      }>('/transactions/auto-categorize', { method: 'POST' }),
    confirmCategory: (id: string, categoryId: string) =>
      request(`/transactions/${id}/confirm-category`, {
        method: 'POST',
        body: JSON.stringify({ categoryId }),
      }),
    listCategories: () => request('/categories'),
    createCategory: (body: unknown) =>
      request('/categories', { method: 'POST', body: JSON.stringify(body) }),
    patchCategory: (id: string, body: unknown) =>
      request(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    deleteCategory: (id: string, reassignToId?: string) =>
      request(`/categories/${id}${reassignToId ? `?reassignToId=${reassignToId}` : ''}`, {
        method: 'DELETE',
      }),
    listBudgets: (month?: string) => request(`/budgets${month ? `?month=${month}` : ''}`),
    getBudgetOverview: (month?: string) => request(`/budgets/overview${month ? `?month=${month}` : ''}`),
    copyBudgets: (body: { fromMonth: string; toMonth: string }) =>
      request<{ copied: number; skipped: number }>('/budgets/copy', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    createBudget: (body: unknown) => request('/budgets', { method: 'POST', body: JSON.stringify(body) }),
    patchBudget: (id: string, body: unknown) =>
      request(`/budgets/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    deleteBudget: (id: string) => request(`/budgets/${id}`, { method: 'DELETE' }),
    listGoals: () => request('/savings/goals'),
    createGoal: (body: unknown) =>
      request('/savings/goals', { method: 'POST', body: JSON.stringify(body) }),
    patchGoal: (id: string, body: unknown) =>
      request(`/savings/goals/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    previewAllocations: (month?: string) =>
      request('/savings/allocations/preview', {
        method: 'POST',
        body: JSON.stringify({ month }),
      }),
    acceptAllocation: (body: unknown) =>
      request('/savings/allocations', { method: 'POST', body: JSON.stringify(body) }),
    listWishlist: () => request('/wishlist'),
    createWishlistItem: (body: unknown) =>
      request('/wishlist', { method: 'POST', body: JSON.stringify(body) }),
    patchWishlistItem: (id: string, body: unknown) =>
      request(`/wishlist/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    deleteWishlistItem: (id: string) => request(`/wishlist/${id}`, { method: 'DELETE' }),
    getAffordability: (id: string) => request(`/wishlist/${id}/affordability`),
    listSubscriptions: () => request('/subscriptions'),
    confirmSubscription: (id: string) => request(`/subscriptions/${id}/confirm`, { method: 'POST' }),
    patchSubscription: (id: string, body: unknown) =>
      request(`/subscriptions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    listTransfers: () => request('/transfers'),
    createTransfer: (body: unknown) =>
      request('/transfers', { method: 'POST', body: JSON.stringify(body) }),
    chat: (body: unknown) => request('/ai/chat', { method: 'POST', body: JSON.stringify(body) }),
    applyAssistantAction: (action: unknown) =>
      request('/ai/actions/apply', { method: 'POST', body: JSON.stringify({ action }) }),
    categorizeAi: (body: unknown) =>
      request('/ai/categorize', { method: 'POST', body: JSON.stringify(body) }),
    monthlyReview: (month?: string) =>
      request(`/ai/monthly-review${month ? `?month=${month}` : ''}`),
    getSettings: () => request('/settings'),
    patchSettings: (body: unknown) =>
      request('/settings', { method: 'PATCH', body: JSON.stringify(body) }),
    listIntegrations: () => request('/integrations'),
    createPlaidLinkToken: () =>
      request<{ linkToken: string }>('/integrations/plaid/link-token', { method: 'POST' }),
    connectPlaidSandbox: () => request('/integrations/plaid/sandbox', { method: 'POST' }),
    exchangePlaidToken: (body: {
      publicToken: string;
      institution?: { name?: string; institutionId?: string };
    }) => request('/integrations/plaid/exchange', { method: 'POST', body: JSON.stringify(body) }),
    syncPlaidConnection: (connectionId: string) =>
      request(`/integrations/plaid/${connectionId}/sync`, { method: 'POST' }),
    disconnectPlaid: (connectionId: string) =>
      request(`/integrations/plaid/${connectionId}`, { method: 'DELETE' }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
