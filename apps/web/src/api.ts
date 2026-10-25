import { createApiClient } from '@finance-os/api-client';

const tokenKey = 'finance-os-access';

export const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL || '/api',
  credentials: 'include',
  tokenStore: {
    getAccessToken: () => sessionStorage.getItem(tokenKey),
    setTokens: ({ accessToken }) => sessionStorage.setItem(tokenKey, accessToken),
    clear: () => sessionStorage.removeItem(tokenKey),
  },
});

export function persistSession(payload: { accessToken?: string }) {
  if (payload.accessToken) sessionStorage.setItem(tokenKey, payload.accessToken);
}

export function clearSession() {
  sessionStorage.removeItem(tokenKey);
}
