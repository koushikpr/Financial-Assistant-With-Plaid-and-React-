import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, clearSession, persistSession } from './api';

type User = { id: string; email: string; displayName: string };

const AuthContext = createContext<{
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
} | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .me()
      .then((value) => setUser(value as User))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login: async (email, password) => {
          const result = (await api.login({ email, password })) as { user: User; accessToken: string };
          persistSession(result);
          setUser(result.user);
        },
        register: async (email, password, displayName) => {
          const result = (await api.register({ email, password, displayName })) as {
            user: User;
            accessToken: string;
          };
          persistSession(result);
          setUser(result.user);
        },
        logout: async () => {
          await api.logout();
          clearSession();
          setUser(null);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}
