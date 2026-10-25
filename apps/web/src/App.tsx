import type { JSX, SVGProps } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { AssistantPage } from './pages/Assistant';
import { BudgetsPage } from './pages/Budgets';
import { AnalyticsPage } from './pages/Analytics';
import { DashboardPage } from './pages/Dashboard';
import { LoginPage } from './pages/Login';
import { SavingsPage } from './pages/Savings';
import { SettingsPage } from './pages/Settings';
import { SubscriptionsPage } from './pages/Subscriptions';
import { TransactionsPage } from './pages/Transactions';
import { TransfersPage } from './pages/Transfers';
import { TaxPage } from './pages/Tax';
import { WishlistPage } from './pages/Wishlist';

function Icon(props: SVGProps<SVGSVGElement> & { d: string }) {
  const { d, ...rest } = props;
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const icons: Record<string, JSX.Element> = {
  '/': <Icon d="M4 11.5 12 4l8 7.5M6 10v9a1 1 0 0 0 1 1h3v-6h4v6h3a1 1 0 0 0 1-1v-9" />,
  '/analytics': <Icon d="M4 20V10m6 10V4m6 16v-7m6 7V8" />,
  '/transactions': <Icon d="M7 8h13M7 8l-3 4 3 4M17 16H4M17 16l3-4-3-4" />,
  '/budgets': <Icon d="M12 3v3m0 12v3m9-9h-3M6 12H3m14.4-6.4-2.1 2.1M8.7 15.3l-2.1 2.1m0-10.8 2.1 2.1m6.6 6.6 2.1 2.1M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />,
  '/savings': <Icon d="M12 2v3.2M12 18.8V22M7 8.5c0-1.9 2.2-3.5 5-3.5s5 1.4 5 3.1c0 3.9-10 2-10 6.3 0 1.9 2.2 3.6 5 3.6s5-1.6 5-3.6" />,
  '/wishlist': <Icon d="M12 20.6s-7.6-4.6-10-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 10 5.6c-2.4 4.4-10 9-10 9Z" />,
  '/subscriptions': <Icon d="M17 2.1 21 6l-4 3.9M7 22l-4-3.9 4-4M3.5 6H16a5 5 0 0 1 5 5v1M20.5 18H8a5 5 0 0 1-5-5v-1" />,
  '/transfers': <Icon d="M4 7h13l-3-3m3 3-3 3M20 17H7l3 3m-3-3 3-3" />,
  '/tax': <Icon d="M4 20V6a1 1 0 0 1 1-1h9l6 6v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM14 5v5h5M8 13h8M8 17h5" />,
  '/assistant': <Icon d="M12 3a7 7 0 0 1 7 7c0 2.7-1.5 4.6-3 5.9V18a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-2.1C6.5 14.6 5 12.7 5 10a7 7 0 0 1 7-7ZM10 21h4" />,
  '/settings': <Icon d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M19.4 13.5a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.56V20a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.96 18.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.04H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.96a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.04-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.04 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.04H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.04Z" />,
};

const links = [
  ['/', 'Widgets'],
  ['/analytics', 'Analytics'],
  ['/transactions', 'Transactions'],
  ['/budgets', 'Budgets'],
  ['/savings', 'Savings'],
  ['/wishlist', 'Wishlist'],
  ['/subscriptions', 'Subscriptions'],
  ['/transfers', 'Transfers'],
  ['/tax', 'Tax'],
  ['/assistant', 'AI Assistant'],
  ['/settings', 'Settings'],
] as const;

function Shell() {
  const { logout, user } = useAuth();
  return (
    <div className="app-shell">
      <nav className="nav" aria-label="Primary">
        <div className="brand">
          <span className="brand-mark">
            <Icon d="M4 15V9a1 1 0 0 1 .4-.8l7-5.3a1 1 0 0 1 1.2 0l7 5.3a1 1 0 0 1 .4.8v6M4 15l8 6 8-6M4 15l8-6 8 6" strokeWidth={2} />
          </span>
          Finance OS
        </div>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {icons[to]}
            {label}
          </NavLink>
        ))}
        <button className="linkish" onClick={() => void logout()}>
          <Icon d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
          Sign out {user?.displayName}
        </button>
      </nav>
      <main className="content">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/budgets" element={<BudgetsPage />} />
          <Route path="/savings" element={<SavingsPage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/subscriptions" element={<SubscriptionsPage />} />
          <Route path="/transfers" element={<TransfersPage />} />
          <Route path="/tax" element={<TaxPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="content">Loading…</div>;
  if (!user) return <LoginPage />;
  return <Shell />;
}
