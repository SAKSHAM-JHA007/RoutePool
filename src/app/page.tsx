import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { CompanyRegisterForm } from '@/components/CompanyRegisterForm';
import { PublicHeader } from '@/components/PublicHeader';
import {
  BillingLedgerIcon,
  CorridorPoolIcon,
  HubShiftIcon,
  ShuttleDispatchIcon,
} from '@/components/RoutePoolIcons';
import { PublicRouteFinder } from '@/components/PublicRouteFinder';
import { getPublicMetrics } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  await hydrateStoreFromDb();
  const metrics = getPublicMetrics();

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <PublicHeader active="home" />

      <main className="rp-panel-enter flex-1">
        {/* Rapido-style open Hero Section */}
        <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 py-12 lg:grid-cols-12 lg:py-20">
          <div className="flex flex-col gap-7 lg:col-span-6">
            <div className="flex flex-col gap-4">
              <h1 className="text-4xl font-semibold tracking-[-0.025em] text-primary sm:text-5xl lg:leading-[1.12]">
                India&apos;s #1 Shared Transportation Platform for Logistics
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-slate-600">
                Consolidate daily shift commutes for delivery partners from company depots to shared
                Bengaluru zones. One ride, multiple companies, zero parcel mixing.
              </p>
            </div>

            <PublicRouteFinder />

            {/* Clean inline portal pills instead of cards */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="font-medium text-slate-500">Jump to portal:</span>
              <Link
                href="/admin"
                className="rp-btn rounded-full bg-slate-100 px-3.5 py-1.5 font-semibold text-primary hover:bg-primary hover:text-white"
              >
                Control Tower
              </Link>
              <Link
                href="/company"
                className="rp-btn rounded-full bg-slate-100 px-3.5 py-1.5 font-semibold text-primary hover:bg-primary hover:text-white"
              >
                Company Portal
              </Link>
              <Link
                href="/driver"
                className="rp-btn rounded-full bg-slate-100 px-3.5 py-1.5 font-semibold text-primary hover:bg-primary hover:text-white"
              >
                Driver App
              </Link>
              <Link
                href="/partner"
                className="rp-btn rounded-full bg-slate-100 px-3.5 py-1.5 font-semibold text-primary hover:bg-primary hover:text-white"
              >
                Partner Pass
              </Link>
            </div>
          </div>

          {/* Open Illustration / Route Flow Visual (no cards) */}
          <div className="relative lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-slate-200/70 bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 p-6 sm:p-8">
              <svg
                viewBox="0 0 560 360"
                className="h-auto w-full"
                role="img"
                aria-label="Bengaluru shared shuttle corridor illustration"
              >
                <defs>
                  <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0D1117" />
                    <stop offset="100%" stopColor="#00C896" />
                  </linearGradient>
                </defs>
                {/* Soft Bengaluru map rings */}
                <circle cx="430" cy="190" r="130" fill="#00C896" fillOpacity="0.1" />
                <circle cx="430" cy="190" r="80" fill="#00C896" fillOpacity="0.14" />

                {/* Connecting route paths */}
                <path
                  d="M 85 95 C 190 90, 260 175, 425 190"
                  fill="none"
                  stroke="url(#routeGrad)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <path
                  d="M 110 250 C 220 255, 290 210, 425 190"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="4.5"
                  strokeDasharray="10 8"
                  strokeLinecap="round"
                />
                <path
                  d="M 160 170 C 260 165, 330 185, 425 190"
                  fill="none"
                  stroke="#475569"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />

                {/* Hub pins */}
                <circle cx="85" cy="95" r="11" fill="#0D1117" stroke="#FFFFFF" strokeWidth="4" />
                <circle cx="160" cy="170" r="10" fill="#475569" stroke="#FFFFFF" strokeWidth="4" />
                <circle cx="110" cy="250" r="10" fill="#2563EB" stroke="#FFFFFF" strokeWidth="4" />

                {/* Destination Zone */}
                <circle cx="425" cy="190" r="15" fill="#00C896" stroke="#FFFFFF" strokeWidth="4" />

                {/* Clean labels */}
                <text
                  x="85"
                  y="68"
                  textAnchor="middle"
                  fill="#0D1117"
                  fontSize="13"
                  fontWeight="700"
                >
                  Whitefield Hub
                </text>
                <text
                  x="160"
                  y="145"
                  textAnchor="middle"
                  fill="#0D1117"
                  fontSize="12"
                  fontWeight="600"
                >
                  Hoodi Point
                </text>
                <text
                  x="110"
                  y="284"
                  textAnchor="middle"
                  fill="#0D1117"
                  fontSize="12"
                  fontWeight="600"
                >
                  Marathahalli ORR
                </text>
                <text
                  x="425"
                  y="232"
                  textAnchor="middle"
                  fill="#0D1117"
                  fontSize="14"
                  fontWeight="700"
                >
                  Koramangala &amp; HSR Zone
                </text>
              </svg>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/70 pt-4 text-xs text-slate-600">
                <span>Morning &amp; Evening Shift Pooling</span>
                <span className="font-semibold text-primary tabular-nums">
                  {metrics.avgOccupancyPercent}% Avg Seat Utilization
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Full-bleed Dark Impact Strip (no cards) */}
        <section className="bg-primary text-white">
          <div className="mx-auto grid max-w-7xl grid-cols-2 divide-y divide-white/10 px-6 py-10 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-2 sm:pl-0">
              <p className="text-3xl font-extrabold tabular-nums text-[#10E0B0]">
                {metrics.activeHubs}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-300">Active Bengaluru Hubs</p>
            </div>
            <div className="px-4 py-2 sm:px-6">
              <p className="text-3xl font-extrabold tabular-nums text-white">
                {metrics.approvedCompanies}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-300">Approved Partner Companies</p>
            </div>
            <div className="px-4 py-2 sm:px-6">
              <p className="text-3xl font-extrabold tabular-nums text-white">
                {metrics.avgOccupancyPercent}%
              </p>
              <p className="mt-1 text-xs font-medium text-slate-300">Average Shuttle Occupancy</p>
            </div>
            <div className="px-4 py-2 sm:px-6">
              <p className="text-3xl font-extrabold tabular-nums text-emerald-300">
                {metrics.totalSharedTrips}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-300">
                Active &amp; Scheduled Trips
              </p>
            </div>
          </div>
        </section>

        {/* Rapido-style Borderless "Our Services" Grid */}
        <section className="mx-auto max-w-7xl px-6 py-16 lg:py-20">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <h2 className="text-3xl font-semibold tracking-[-0.025em] text-primary">
                Our Services
              </h2>
              <span className="mt-2 block h-1 w-14 rounded-full bg-[#00C896]" />
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
                Shared commuter infrastructure for e-commerce, quick-commerce, and 3PL delivery
                teams — without ever mixing parcels or customer data.
              </p>
            </div>
            <Link
              href="/how-it-works"
              className="rp-btn inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-secondary"
            >
              <span>Explore Matching Flow</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-3">
              <HubShiftIcon />
              <h3 className="text-lg font-semibold tracking-[-0.015em] text-slate-900">
                Hub &amp; Shift Intake
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Companies register regional depots and submit shift headcounts with automatic IST
                cutoff validation.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <CorridorPoolIcon />
              <h3 className="text-lg font-semibold tracking-[-0.015em] text-slate-900">
                Smart Corridor Pooling
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Clusters overlapping shift windows within 4 km hub proximity and a strict 20% detour
                ceiling.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <ShuttleDispatchIcon />
              <h3 className="text-lg font-semibold tracking-[-0.015em] text-slate-900">
                Driver &amp; Rider Pass
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Drivers get one-handed mobile manifests while delivery partners board with 4-digit
                PIN passes.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <BillingLedgerIcon />
              <h3 className="text-lg font-semibold tracking-[-0.015em] text-slate-900">
                GST Billing &amp; Savings
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Passenger-km proportional cost splitting, printable GST invoices, and audited
                baseline savings.
              </p>
            </div>
          </div>
        </section>

        {/* Full-bleed Soft Slate Editorial Band (Company Registration) */}
        <section id="register" className="bg-slate-50 py-16 lg:py-20">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 lg:grid-cols-12">
            <div className="flex flex-col justify-center gap-4 lg:col-span-5">
              <h2 className="text-3xl font-semibold tracking-[-0.025em] text-primary">
                Onboard Your Logistics Fleet
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Join the Bengaluru pilot across Whitefield, ORR, Koramangala, and HSR Layout.
              </p>
              <ul className="mt-2 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-secondary" aria-hidden="true" />
                  <span>Strict company-level data &amp; rider isolation</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-secondary" aria-hidden="true" />
                  <span>No parcel mixing — transportation only</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-secondary" aria-hidden="true" />
                  <span>Verified baseline vs actual cost ledger</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              <CompanyRegisterForm />
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-primary px-6 py-8 text-on-primary">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-3">
            <span className="font-bold">RoutePool</span>
            <span className="text-xs text-slate-300">
              B2B Shared Transportation · Bengaluru Pilot
            </span>
          </div>
          <div className="flex items-center gap-6 text-xs text-slate-300">
            <Link href="/admin" className="hover:text-white">
              Admin Portal
            </Link>
            <Link href="/company" className="hover:text-white">
              Company Portal
            </Link>
            <Link href="/driver" className="hover:text-white">
              Driver Portal
            </Link>
            <Link href="/partner" className="hover:text-white">
              Partner Pass
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
