import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

function resolveAdminPostLoginTarget(fromState: unknown): string {
  const from = fromState as { pathname?: string; search?: string } | undefined;
  if (from?.pathname && from.pathname.startsWith('/admin') && from.pathname !== '/admin/login') {
    return `${from.pathname}${from.search || ''}`;
  }
  return '/admin';
}

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading, authError, clearAuthError, setSessionFromAuth, loginWithGoogle } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(
        user.role === 'ADMIN' ? resolveAdminPostLoginTarget((location.state as any)?.from) : '/dashboard',
        { replace: true }
      );
    }
  }, [user, navigate, location.state]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { email, password, portal: 'ADMIN' });
      setSessionFromAuth(res.data.user, res.data.token, res.data.profile ?? null);
      showToast('Admin authenticated', 'Welcome to Transit Authority Console.', 'success');
      navigate(resolveAdminPostLoginTarget((location.state as any)?.from), { replace: true });
    } catch (err: any) {
      showToast('Access denied', err?.response?.data?.error || 'Invalid administrator credentials.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdmin = async () => {
    clearAuthError();
    setGoogleLoading(true);
    try {
      const authed = await loginWithGoogle('ADMIN');
      if (!authed) return;
      setGoogleLoading(false);
      if (authed.role !== 'ADMIN') {
        showToast('Insufficient role', 'Your Google account has Passenger privileges only.', 'error');
        navigate('/dashboard', { replace: true });
        return;
      }
      navigate(resolveAdminPostLoginTarget((location.state as any)?.from), { replace: true });
    } catch (err: any) {
      showToast('Google Sign-In failed', err?.message || 'Authentication failed.', 'error');
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#071529] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 shadow-xl">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B1F3A]">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Public Portal</span>
        </Link>

        <div className="mt-4 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0B1F3A] text-cyan-300 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0B1F3A]">Transit Admin Portal</h1>
            <p className="text-xs text-slate-500">Role-based access protected by backend RBAC</p>
          </div>
        </div>

        {authError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start justify-between gap-2"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-red-600 hover:text-red-900 font-semibold shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Administrator Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@tndigitalpass.gov.in"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60"
          >
            {loading ? 'Authenticating...' : 'Sign In to Admin Console'}
          </button>
        </form>

        <button
          type="button"
          onClick={handleGoogleAdmin}
          disabled={googleLoading || authLoading}
          className="mt-3 w-full py-2.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60"
        >
          {authLoading
            ? 'Checking Google session...'
            : googleLoading
              ? 'Connecting to Google...'
              : 'Sign In with Authorized Admin Google Account'}
        </button>

        <div className="mt-5 pt-4 border-t border-slate-200 text-xs text-slate-500 text-center">
          Looking for the passenger portal?{' '}
          <Link to="/login" className="text-[#1D4ED8] font-semibold hover:underline">
            Passenger Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
