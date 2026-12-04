import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, Mail } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { CivicTransitIllustration } from '../../components/ui/CommonUI.tsx';

function resolvePostLoginTarget(fromState: unknown, role: string): string {
  const defaultTarget = role === 'ADMIN' ? '/admin' : '/dashboard';
  const from = fromState as { pathname?: string; search?: string } | undefined;
  if (!from?.pathname || !from.pathname.startsWith('/') || from.pathname.startsWith('//')) {
    return defaultTarget;
  }
  if (from.pathname.startsWith('/admin') && role !== 'ADMIN') {
    return '/dashboard';
  }
  if (from.pathname === '/login' || from.pathname === '/admin/login' || from.pathname === '/register') {
    return defaultTarget;
  }
  return `${from.pathname}${from.search || ''}`;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading, authError, clearAuthError, setSessionFromAuth, loginWithGoogle } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(resolvePostLoginTarget((location.state as any)?.from, user.role), { replace: true });
    }
  }, [user, navigate, location.state]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setSubmitting(true);
    try {
      const res = await api.post('/auth/login', { email, password, portal: 'USER' });
      setSessionFromAuth(res.data.user, res.data.token, res.data.profile ?? null);
      showToast('Welcome back', `Signed in as ${res.data.user.fullName}`, 'success');
      navigate(resolvePostLoginTarget((location.state as any)?.from, res.data.user.role), { replace: true });
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.requiresVerification) {
        showToast('Verification required', 'Please enter the OTP sent to your email.', 'info');
        navigate('/register', { state: { verifyEmail: data.email } });
      } else {
        showToast('Sign in failed', data?.error || 'Invalid credentials.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearAuthError();
    setGoogleLoading(true);
    try {
      const authedUser = await loginWithGoogle('USER');
      if (!authedUser) return;
      setGoogleLoading(false);
      showToast('Signed in with Google', `Welcome, ${authedUser.fullName}`, 'success');
      navigate(resolvePostLoginTarget((location.state as any)?.from, authedUser.role), { replace: true });
    } catch (err: any) {
      showToast('Google Sign-In failed', err?.message || 'Could not authenticate with Google.', 'error');
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12">
      <div className="lg:col-span-6 bg-[#0B1F3A] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-cyan-300 hover:text-white">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <h1 className="mt-8 text-3xl font-bold tracking-tight">TN Digital Pass</h1>
          <p className="mt-3 text-slate-300 text-sm max-w-md leading-relaxed">
            Sign in to apply for Student or Public bus passes, access your QR digital card, track routes, and view payment history.
          </p>
        </div>

        <div className="my-8 max-w-lg rounded-xl overflow-hidden border border-white/10">
          <CivicTransitIllustration />
        </div>

        <div className="text-xs text-slate-400">
          Tamil Nadu Smart Transit Pass Portal · Secure Citizen Authentication
        </div>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7">
          <h2 className="text-2xl font-bold text-[#0B1F3A]">Passenger Sign In</h2>
          <p className="text-sm text-slate-600 mt-1">Access your digital pass and commuter dashboard.</p>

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

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || authLoading}
            className="mt-6 w-full flex items-center justify-center gap-2.5 px-4 py-2.5 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>
              {authLoading ? 'Checking Google session...' : googleLoading ? 'Connecting to Google...' : 'Continue with Google'}
            </span>
          </button>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px bg-slate-200 flex-1" />
            <span className="text-xs text-slate-400">or sign in with email</span>
            <div className="h-px bg-slate-200 flex-1" />
          </div>

          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="commuter@example.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700">Password</label>
                <Link to="/forgot-password" className="text-xs font-medium text-[#1D4ED8] hover:underline">
                  Forgot password?
                </Link>
              </div>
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
              disabled={submitting}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              New passenger?{' '}
              <Link to="/register" className="font-semibold text-[#1D4ED8] hover:underline">
                Create account
              </Link>
            </span>
            <Link to="/admin/login" className="font-semibold text-[#0B1F3A] hover:underline">
              Admin Portal
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
