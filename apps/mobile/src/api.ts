import * as SecureStore from 'expo-secure-store';
import { createApiClient } from '@finance-os/api-client';

const TOKEN = 'finance-os-access';

export const API_URL = 'http://localhost:7000';

export const api = createApiClient({
  baseUrl: API_URL,
  credentials: 'omit',
  tokenStore: {
    getAccessToken: () => SecureStore.getItemAsync(TOKEN),
    setTokens: ({ accessToken }) => SecureStore.setItemAsync(TOKEN, accessToken),
    clear: () => SecureStore.deleteItemAsync(TOKEN),
  },
});

export async function persistMobileSession(accessToken?: string) {
  if (accessToken) await SecureStore.setItemAsync(TOKEN, accessToken);
}

export async function clearMobileSession() {
  await SecureStore.deleteItemAsync(TOKEN);
}
