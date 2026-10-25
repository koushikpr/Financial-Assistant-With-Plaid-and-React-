import { FormEvent, useState } from 'react';
import { useAuth } from '../auth';

export function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState('');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');
    const displayName = String(data.get('displayName') ?? 'Owner');
    try {
      setError('');
      if (mode === 'login') await login(email, password);
      else await register(email, password, displayName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  }

  return (
    <div className="auth">
      <div className="card auth-card">
        <h1 className="page-title">Personal Finance OS</h1>
        <p className="muted">Private-first money tracking. Demo: demo@finance.local / Demo1234!</p>
        <form className="stack" onSubmit={onSubmit}>
          {mode === 'register' && (
            <label>
              Name
              <input name="displayName" required />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required defaultValue="demo@finance.local" />
          </label>
          <label>
            Password
            <input name="password" type="password" required defaultValue="Demo1234!" />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="primary" type="submit">
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
          <button className="secondary" type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Need an account?' : 'Have an account?'}
          </button>
        </form>
      </div>
    </div>
  );
}
