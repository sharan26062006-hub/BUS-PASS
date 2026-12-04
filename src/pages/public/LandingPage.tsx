import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, QrCode, Search, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { CivicTransitIllustration } from '../../components/ui/CommonUI.tsx';
import DailyNewsFeed from '../../components/news/DailyNewsFeed.tsx';
import {
  FIXED_PASS_PRICES,
  PASS_PLAN_LABELS,
  PASS_VALIDITY_OPTIONS,
  type PassValidity,
  getFixedPassPrice,
} from '../../data/passPricing.ts';

interface RouteRow {
  id: number;
  routeCode: string;
  routeName: string;
  source: string;
  destination: string;
  stopsJson?: string;
  distanceKm: number;
  dailyPricePublic: number;
  weeklyPricePublic: number;
  monthlyPricePublic: number;
  yearlyPricePublic: number;
  dailyPriceStudent: number;
  weeklyPriceStudent: number;
  monthlyPriceStudent: number;
  yearlyPriceStudent: number;
}

export default function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<number>(0);
  const [category, setCategory] = useState<'Student' | 'Public'>('Public');
  const [validity, setValidity] = useState<PassValidity>('Monthly');
  const [verifyInput, setVerifyInput] = useState('');

  useEffect(() => {
    api
      .get('/routes')
      .then((res) => {
        const list = res.data.routes || [];
        setRoutes(list);
        if (list.length > 0) setSelectedRouteId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const activeRoute = routes.find((r) => r.id === selectedRouteId) || routes[0];
  const calculatedFare = getFixedPassPrice(validity);

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyInput.trim()) return;
    navigate(`/verify/${encodeURIComponent(verifyInput.trim())}`);
  };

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
            <a href="#routes" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Corridors
            </a>
            <a href="#workflow" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <Link to="/news" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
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

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-wide text-[#0891B2]">
              Tamil Nadu Smart Transit Pass Portal
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-[#0B1F3A] leading-[1.12] [text-wrap:balance]">
              Digital bus passes for students and daily commuters across Tamil Nadu.
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
              Apply online with document verification, pay securely in Indian Rupees, carry a tamper-evident QR pass on your phone, and monitor route updates in real time.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to={user ? '/dashboard/apply' : '/register'}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors"
              >
                <span>Apply for Bus Pass</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/verify"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                <QrCode className="w-4 h-4 text-[#0891B2]" />
                <span>Conductor QR Verification</span>
              </Link>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-3 gap-4">
              <div>
                <div className="text-xl font-bold text-[#0B1F3A] tabular-nums">2 Categories</div>
                <div className="text-xs text-slate-500 mt-0.5">Student and Public</div>
              </div>
              <div>
                <div className="text-xl font-bold text-[#0B1F3A] tabular-nums">4 Plans</div>
                <div className="text-xs text-slate-500 mt-0.5">Daily to Yearly</div>
              </div>
              <div>
                <div className="text-xl font-bold text-[#0B1F3A] tabular-nums">QR Verified</div>
                <div className="text-xs text-slate-500 mt-0.5">Instant conductor check</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-stretch">
            <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-[#0B1F3A]">
              <CivicTransitIllustration />
            </div>
          </div>
        </div>
      </section>

      {/* Conductor Quick Verification + Live Fare Estimator */}
      <section id="routes" className="bg-white border-y border-slate-200 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Dynamic Fare Estimator */}
          <div className="lg:col-span-7 border border-slate-200 rounded-xl p-6 bg-[#F8FAFC]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-[#0B1F3A]">TN Digital Pass Pricing &amp; Routes</h2>
              <span className="text-[11px] text-slate-500">
                Project-defined proposed prices (not official government fares)
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              Fixed pass rates apply consistently across all bus corridors.
            </p>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PASS_VALIDITY_OPTIONS.map((plan) => (
                <button
                  key={plan}
                  type="button"
                  onClick={() => setValidity(plan)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    validity === plan
                      ? 'border-[#1D4ED8] bg-blue-50 text-[#0B1F3A]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-700">{PASS_PLAN_LABELS[plan]}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-[#0B1F3A] mt-0.5">
                    ₹{FIXED_PASS_PRICES[plan]}
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Bus Corridor</label>
                <select
                  value={selectedRouteId}
                  onChange={(e) => setSelectedRouteId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.routeCode} — {r.routeName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Category</label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(['Student', 'Public'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                        category === cat ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Pass Plan</label>
                <select
                  value={validity}
                  onChange={(e) => setValidity(e.target.value as PassValidity)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {PASS_VALIDITY_OPTIONS.map((plan) => (
                    <option key={plan} value={plan}>
                      {PASS_PLAN_LABELS[plan]} – ₹{FIXED_PASS_PRICES[plan]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeRoute && (() => {
              let routeStops: Array<{ name: string; order: number }> = [];
              try {
                if (activeRoute.stopsJson) {
                  const parsed = JSON.parse(activeRoute.stopsJson) as Array<{ name: string; order?: number }>;
                  routeStops = parsed
                    .map((s, idx) => ({
                      name: s.name,
                      order: typeof s.order === 'number' ? s.order : idx + 1,
                    }))
                    .sort((a, b) => a.order - b.order);
                }
              } catch {
                routeStops = [];
              }
              return (
                <div className="mt-5 pt-5 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {activeRoute.routeCode} — {activeRoute.routeName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {activeRoute.distanceKm} km
                        {routeStops.length > 0 ? ` · ${routeStops.length} individual stops` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">
                        {PASS_PLAN_LABELS[validity]} ({category})
                      </div>
                      <div className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
                        ₹{calculatedFare}
                      </div>
                    </div>
                  </div>
                  {routeStops.length > 0 && (
                    <div className="pt-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                        Route Stops (In Route Order)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {routeStops.map((s) => (
                          <div
                            key={`${s.order}-${s.name}`}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded text-xs text-slate-700"
                          >
                            <span className="font-mono font-bold text-[#0891B2] tabular-nums shrink-0">
                              {String(s.order).padStart(2, '0')}
                            </span>
                            <span className="truncate">{s.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Public QR Lookup */}
          <div className="lg:col-span-5 border border-slate-200 rounded-xl p-6 bg-white flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]">
                <ShieldCheck className="w-5 h-5 text-[#0891B2]" />
                <span>Conductor Pass Verification</span>
              </div>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Verify any issued TN Digital Pass ID directly against PostgreSQL pass records and expiry dates.
              </p>

              <form onSubmit={handleVerifySubmit} className="mt-5 flex gap-2">
                <input
                  type="text"
                  value={verifyInput}
                  onChange={(e) => setVerifyInput(e.target.value)}
                  placeholder="Enter Pass ID (e.g. TNDP-2026-...)"
                  className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 shrink-0"
                >
                  <Search className="w-4 h-4" />
                  <span>Check</span>
                </button>
              </form>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Server-side expiry & status validation</span>
              <Link to="/verify" className="text-[#1D4ED8] font-semibold hover:underline">
                Open Full Verifier
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Civic Workflow */}
      <section id="workflow" className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-12">
        <h2 className="text-2xl font-bold text-[#0B1F3A]">Digital Pass Issuance Workflow</h2>
        <p className="text-sm text-slate-600 mt-1">
          Transparent four-stage lifecycle from application to conductor QR boarding.
        </p>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              step: '01. Submit Application',
              desc: 'Choose Student or Public category, upload your photo and ID document if Student, and select your route.',
            },
            {
              step: '02. Complete Payment',
              desc: 'Pay the dynamically calculated fare through Razorpay test checkout with cryptographic signature verification.',
            },
            {
              step: '03. Authority Approval',
              desc: 'Transit Administrators verify uploaded credentials and approve eligible applications.',
            },
            {
              step: '04. Board with QR Pass',
              desc: 'Download your official PDF pass card or present the live QR code for instant conductor scanning.',
            },
          ].map((item) => (
            <div key={item.step} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
                <CheckCircle2 className="w-4 h-4 text-[#0891B2] shrink-0" />
                <span>{item.step}</span>
              </div>
              <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Daily News Section */}
      <section id="daily-news" className="bg-white border-t border-slate-200 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-[#0B1F3A]">Daily News &amp; Transit Updates</h2>
              <p className="text-sm text-slate-600 mt-1">
                Verified daily news across Bus &amp; Transport, Tamil Nadu, India &amp; World, Sports, Cinema, General, and Tech.
              </p>
            </div>
            <Link
              to="/news"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              <span>Open Dedicated Daily News View</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <DailyNewsFeed compactHeader={true} />
        </div>
      </section>

      <footer className="mt-auto bg-[#0B1F3A] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-semibold text-white">TN Digital Pass</span>
            <span className="mx-2 text-slate-500">·</span>
            <span>Smart Bus Pass Management System for Tamil Nadu Commuters</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/news" className="hover:text-white transition-colors">
              Daily News
            </Link>
            <Link to="/login" className="hover:text-white transition-colors">
              Passenger Sign In
            </Link>
            <Link to="/register" className="hover:text-white transition-colors">
              Register
            </Link>
            <Link to="/verify" className="hover:text-white transition-colors">
              Verify QR Pass
            </Link>
            <Link to="/admin/login" className="hover:text-white transition-colors">
              Admin Portal
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
