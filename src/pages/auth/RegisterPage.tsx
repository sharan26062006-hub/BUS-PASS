import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Mail, Phone, User } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setSessionFromAuth } = useAuth();
  const { showToast } = useToast();

  const initialVerifyEmail = (location.state as any)?.verifyEmail || '';
  const [step, setStep] = useState<'form' | 'otp'>(initialVerifyEmail ? 'otp' : 'form');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(initialVerifyEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      showToast('Validation error', 'Passwords do not match.', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/auth/register', {
        fullName,
        phone,
        email,
        password,
        confirmPassword,
      });
      setPreviewOtp(res.data.previewOtp || null);
      setStep('otp');
      showToast('OTP Generated', res.data.message, 'success');
    } catch (err: any) {
      showToast('Registration failed', err?.response?.data?.error || 'Could not create account.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/verify-otp', { email, otp });
      setSessionFromAuth(res.data.user, res.data.token);
      showToast('Account verified', 'Welcome to TN Digital Pass.', 'success');
      navigate('/dashboard');
    } catch (err: any) {
      showToast('OTP verification failed', err?.response?.data?.error || 'Invalid OTP.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    try {
      const res = await api.post('/auth/resend-otp', { email, purpose: 'REGISTER_VERIFY' });
      setPreviewOtp(res.data.previewOtp || null);
      showToast('OTP Resent', res.data.message, 'info');
    } catch (err: any) {
      showToast('Error', err?.response?.data?.error || 'Could not resend OTP.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-7">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B1F3A]">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        {step === 'form' ? (
          <>
            <h1 className="mt-4 text-2xl font-bold text-[#0B1F3A]">Create Commuter Account</h1>
            <p className="text-sm text-slate-600 mt-1">
              Register with email OTP verification to apply for Tamil Nadu bus passes.
            </p>

            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aravind Subramanian"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Mobile Number</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full pl-9 pr-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="aravind@example.com"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Confirm Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-60"
              >
                {loading ? 'Sending Verification OTP...' : 'Register & Send OTP'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-2xl font-bold text-[#0B1F3A]">Verify Your Email</h1>
            <p className="text-sm text-slate-600 mt-1">
              Enter the 6-digit OTP issued for <span className="font-semibold text-slate-900">{email}</span>.
            </p>

            {previewOtp && (
              <div className="mt-4 p-3.5 rounded-lg bg-cyan-50 border border-cyan-200 text-xs text-cyan-950">
                <div className="font-semibold">SMTP Email Delivery Not Configured</div>
                <p className="mt-1">
                  Your 6-digit verification OTP is{' '}
                  <span className="font-mono font-bold text-sm">{previewOtp}</span> (hashed in PostgreSQL; valid for 10 minutes).
                </p>
              </div>
            )}

            <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">6-Digit OTP</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full pl-9 pr-3 py-2.5 text-base font-mono tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-60"
              >
                {loading ? 'Verifying...' : 'Verify & Activate Account'}
              </button>

              <button
                type="button"
                onClick={handleResend}
                className="w-full py-2 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Resend Verification OTP
              </button>
            </form>
          </>
        )}

        <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-600 text-center">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-[#1D4ED8] hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
