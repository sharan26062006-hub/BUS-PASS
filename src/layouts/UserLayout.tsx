import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  Award,
  Bus,
  CreditCard,
  FilePlus2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Newspaper,
  QrCode,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/dashboard/apply', label: 'Apply Bus Pass', icon: FilePlus2 },
  { to: '/dashboard/my-pass', label: 'My Digital Pass', icon: QrCode },
  { to: '/dashboard/history', label: 'Pass History', icon: History },
  { to: '/dashboard/tracking', label: 'Live Bus Tracking', icon: Bus },
  { to: '/dashboard/sos', label: 'SOS Emergency', icon: AlertOctagon },
  { to: '/dashboard/news', label: 'Daily News', icon: Newspaper },
  { to: '/dashboard/wallet', label: 'Digital Wallet', icon: CreditCard },
  { to: '/dashboard/rewards', label: 'Rewards and Offers', icon: Award },
  { to: '/dashboard/profile', label: 'Profile Settings', icon: UserCog },
];

export default function UserLayout() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const currentItem =
    navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || navItems[0];

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setLogoutModalOpen(false);
      setMobileOpen(false);
      showToast('Signed out', 'Your TN BUS SEVAI session has ended.', 'info');
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1F3A] text-slate-100">
      <div className="px-5 py-5 border-b border-white/10">
        <Link to="/" className="text-lg font-bold tracking-tight text-white block whitespace-nowrap">
          TN Digital Pass
        </Link>
        <p className="text-xs text-cyan-300 mt-0.5">Passenger Portal</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div>
          <div className="text-xs text-slate-300 truncate font-medium">{user?.fullName}</div>
          <div className="text-xs text-slate-400 truncate">{user?.email}</div>
        </div>
        {user?.role === 'ADMIN' && (
          <Link
            to="/admin"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Open Admin Portal</span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => setLogoutModalOpen(true)}
          className="w-full flex items-center justify-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-red-400 bg-red-500/10 border border-red-500/25 hover:bg-red-600 hover:text-white hover:border-red-600 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-[260px] max-w-[82vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
              className="absolute top-4 right-3 text-slate-300 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Logout Confirmation Popup */}
      {logoutModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-logout-dialog-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h2 id="user-logout-dialog-title" className="text-base font-bold text-[#0B1F3A]">
                  Are you sure you want to logout?
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  You will need to sign in again to access your passenger dashboard and digital passes.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleConfirmLogout}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-60"
              >
                {loggingOut ? 'Logging out...' : 'Logout'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
              <span className="hidden sm:inline">TN Digital Pass</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/verify"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5 text-[#0891B2]" />
              <span>Verify Pass</span>
            </Link>
            <Link
              to="/dashboard/apply"
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
            >
              Apply Bus Pass
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
