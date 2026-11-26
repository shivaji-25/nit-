import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth, ROLE_HOME } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const QUICK_ACCOUNTS = [
  { label: 'Salesman A', email: 'salesman.a@kaverisnacks.in' },
  { label: 'Salesman B', email: 'salesman.b@kaverisnacks.in' },
  { label: 'Admin', email: 'admin@kaverisnacks.in' },
  { label: 'Production', email: 'production@kaverisnacks.in' },
  { label: 'Accountant', email: 'accountant@kaverisnacks.in' },
  { label: 'Owner', email: 'owner@kaverisnacks.in' },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={ROLE_HOME[user.role] || '/'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      toast.success(`Signed in as ${loggedIn.name}`);
      navigate(ROLE_HOME[loggedIn.role] || '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed');
      toast.error(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="card p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-card bg-primary text-lg font-bold text-white">
              K
            </div>
            <div>
              <h1 className="text-xl font-bold text-ink">Kaveri Traditional Snacks</h1>
              <p className="text-sm text-muted">Order-to-Audit System &middot; Tamil Nadu</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-ink">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="role@kaverisnacks.in"
                className="w-full min-h-[44px]"
                autoComplete="email"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full min-h-[44px]"
                autoComplete="current-password"
              />
            </div>

            {error && (
              <div className="rounded-input border border-red-200 bg-red-50 px-3 py-2 text-sm text-status-flag">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full min-h-[48px] text-base"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 border-t border-gray-100 pt-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
              Demo Logins (Password: Pass@123)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('Pass@123');
                  }}
                  className="rounded-input border border-gray-200 px-2.5 py-1.5 text-left text-xs hover:bg-gray-50"
                >
                  <div className="font-semibold text-ink">{acc.label}</div>
                  <div className="truncate text-muted">{acc.email}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
