import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import DailyNewsFeed from '../../components/news/DailyNewsFeed.tsx';

export default function DailyNewsPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* 3-Zone Top Navigation Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-lg font-bold tracking-tight text-[#0B1F3A] whitespace-nowrap shrink-0"
          >
            TN Digital Pass
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link to="/#routes" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Corridors
            </Link>
            <Link to="/news" className="text-[#0B1F3A] font-semibold whitespace-nowrap shrink-0">
              Daily News
            </Link>
            <Link to="/verify" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Verify Pass
            </Link>
            <Link to="/admin/login" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Admin Portal
            </Link>
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              to={user ? (user.role === 'ADMIN' ? '/admin' : '/dashboard') : '/login'}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Passenger Sign In'}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        <DailyNewsFeed />
      </main>

      <footer className="mt-auto bg-[#0B1F3A] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-semibold text-white">TN Digital Pass</span>
            <span className="mx-2 text-slate-500">·</span>
            <span>Smart Bus Pass Management System for Tamil Nadu Commuters</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/" className="hover:text-white transition-colors">
              Home
            </Link>
            <Link to="/news" className="hover:text-white transition-colors">
              Daily News
            </Link>
            <Link to="/verify" className="hover:text-white transition-colors">
              Verify QR Pass
            </Link>
            <Link to="/login" className="hover:text-white transition-colors">
              Passenger Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
