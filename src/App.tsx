import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { isNativePlatform } from './lib/platform.ts';

import UserLayout from './layouts/UserLayout.tsx';
import AdminLayout from './layouts/AdminLayout.tsx';

import LandingPage from './pages/public/LandingPage.tsx';
import DailyNewsPage from './pages/public/DailyNewsPage.tsx';
import VerifyPassPage from './pages/verification/VerifyPassPage.tsx';
import LoginPage from './pages/auth/LoginPage.tsx';
import RegisterPage from './pages/auth/RegisterPage.tsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.tsx';
import AdminLoginPage from './pages/auth/AdminLoginPage.tsx';

import UserDashboardPage from './pages/user/UserDashboardPage.tsx';
import ApplyPassPage from './pages/user/ApplyPassPage.tsx';
import MyDigitalPassPage from './pages/user/MyDigitalPassPage.tsx';
import PassHistoryPage from './pages/user/PassHistoryPage.tsx';
import LiveTrackingPage from './pages/user/LiveTrackingPage.tsx';
import SOSEmergencyPage from './pages/user/SOSEmergencyPage.tsx';
import BusNewsPage from './pages/user/BusNewsPage.tsx';
import DigitalWalletPage from './pages/user/DigitalWalletPage.tsx';
import RewardsPage from './pages/user/RewardsPage.tsx';
import ProfileSettingsPage from './pages/user/ProfileSettingsPage.tsx';

import AdminDashboardPage from './pages/admin/AdminDashboardPage.tsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.tsx';
import AdminApplicationsPage from './pages/admin/AdminApplicationsPage.tsx';
import AdminPassesPage from './pages/admin/AdminPassesPage.tsx';
import AdminRoutesPage from './pages/admin/AdminRoutesPage.tsx';
import AdminPricingPage from './pages/admin/AdminPricingPage.tsx';
import AdminPaymentsPage from './pages/admin/AdminPaymentsPage.tsx';
import AdminSOSPage from './pages/admin/AdminSOSPage.tsx';
import AdminNewsPage from './pages/admin/AdminNewsPage.tsx';
import AdminRewardsPage from './pages/admin/AdminRewardsPage.tsx';
import AdminReportsPage from './pages/admin/AdminReportsPage.tsx';
import AdminSettingsPage from './pages/admin/AdminSettingsPage.tsx';

function RequireUser({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-600">
        Loading session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-600">
        Verifying administrator session...
      </div>
    );
  }
  if (!user) return <Navigate to="/admin/login" state={{ from: location }} replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected dashboard rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[AppErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-bold text-[#0B1F3A]">Unable to load page</h1>
            <p className="text-xs text-slate-600 leading-relaxed">{this.state.message}</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
              >
                Reload Page
              </button>
              <a
                href="/login"
                className="px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Return to Sign In
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  useEffect(() => {
    if (!isNativePlatform()) return;

    void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    void StatusBar.setBackgroundColor({ color: '#0B1F3A' }).catch(() => undefined);
    void SplashScreen.hide().catch(() => undefined);

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack && window.history.length > 1) {
        window.history.back();
      } else {
        void CapacitorApp.exitApp();
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove()).catch(() => undefined);
    };
  }, []);

  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/news" element={<DailyNewsPage />} />
              <Route path="/verify" element={<VerifyPassPage />} />
              <Route path="/verify/:token" element={<VerifyPassPage />} />
              <Route path="/verify-pass" element={<VerifyPassPage />} />
              <Route path="/verify-pass/:token" element={<VerifyPassPage />} />
              <Route path="/pass-card/:token" element={<VerifyPassPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/admin/login" element={<AdminLoginPage />} />

              {/* User Dashboard Routes */}
              <Route
                path="/dashboard"
                element={
                  <RequireUser>
                    <UserLayout />
                  </RequireUser>
                }
              >
                <Route index element={<UserDashboardPage />} />
                <Route path="apply" element={<ApplyPassPage />} />
                <Route path="my-pass" element={<MyDigitalPassPage />} />
                <Route path="history" element={<PassHistoryPage />} />
                <Route path="tracking" element={<LiveTrackingPage />} />
                <Route path="sos" element={<SOSEmergencyPage />} />
                <Route path="news" element={<BusNewsPage />} />
                <Route path="wallet" element={<DigitalWalletPage />} />
                <Route path="rewards" element={<RewardsPage />} />
                <Route path="profile" element={<ProfileSettingsPage />} />
              </Route>

              {/* Admin Portal Routes */}
              <Route
                path="/admin"
                element={
                  <RequireAdmin>
                    <AdminLayout />
                  </RequireAdmin>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="applications" element={<AdminApplicationsPage />} />
                <Route path="passes" element={<AdminPassesPage />} />
                <Route path="routes" element={<AdminRoutesPage />} />
                <Route path="pricing" element={<AdminPricingPage />} />
                <Route path="payments" element={<AdminPaymentsPage />} />
                <Route path="sos" element={<AdminSOSPage />} />
                <Route path="news" element={<AdminNewsPage />} />
                <Route path="rewards" element={<AdminRewardsPage />} />
                <Route path="reports" element={<AdminReportsPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </AppErrorBoundary>
  );
}
