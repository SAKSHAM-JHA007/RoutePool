'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Download,
  LayoutDashboard,
  Package,
  Plus,
  ReceiptIndianRupee,
  Route,
  Warehouse,
} from 'lucide-react';
import { RoutePoolLogo } from './RoutePoolLogo';
import { StatusBadge } from './StatusBadge';
import { CorridorMap } from './CorridorMap';
import { formatInrFromPaise, formatIstTime, todayIstDateString } from '@/lib/time';
import type { getCompanyOverview } from '@/lib/store';
import { downloadCsvFile } from '@/lib/utils';

type CompanyData = ReturnType<typeof getCompanyOverview>;
type Tab = 'overview' | 'hubs' | 'demands' | 'trips' | 'billing';

export function CompanyPortalClient({ initial }: { initial: CompanyData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [hubName, setHubName] = useState('');
  const [hubAddr, setHubAddr] = useState('');
  const [hubLat, setHubLat] = useState('12.9698');
  const [hubLng, setHubLng] = useState('77.7499');

  const [demHubId, setDemHubId] = useState(initial.hubs[0]?.id ?? '');
  const [demZoneId, setDemZoneId] = useState(initial.zones[0]?.id ?? '');
  const [demDate, setDemDate] = useState(todayIstDateString(new Date(Date.now() + 86400_000)));
  const [demPax, setDemPax] = useState('6');
  const [demBikes, setDemBikes] = useState('0');
  const [demEarliest, setDemEarliest] = useState('06:30');
  const [demPreferred, setDemPreferred] = useState('06:45');
  const [demLatest, setDemLatest] = useState('07:15');
  const [demRetEarliest, setDemRetEarliest] = useState('');
  const [demRetLatest, setDemRetLatest] = useState('');
  const [demNotes, setDemNotes] = useState('');

  const [baseZoneId, setBaseZoneId] = useState<string>('');
  const [basePeriod, setBasePeriod] = useState('2026-Q4');
  const [baseCostInr, setBaseCostInr] = useState('90');
  const [baseSource, setBaseSource] = useState<'INVOICE' | 'CONTRACT' | 'DECLARATION'>('INVOICE');
  const [baseDocRef, setBaseDocRef] = useState('');

  const [paxForm, setPaxForm] = useState<
    Record<string, { riderCode: string; firstName: string; phone: string }>
  >({});

  const { company, kpis, hubs, zones, demands, sharedTrips, invoices, baselines } = initial;
  const hubById = new Map(hubs.map((h) => [h.id, h]));
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const activeHubId = hubs.some((h) => h.id === demHubId) ? demHubId : (hubs[0]?.id ?? '');
  const activeZoneId = zones.some((z) => z.id === demZoneId) ? demZoneId : (zones[0]?.id ?? '');
  const mapZones = useMemo(
    () =>
      zones.map((zone) => ({
        id: zone.id,
        code: zone.code,
        name: zone.name,
        centroidLat: zone.centroidLat,
        centroidLng: zone.centroidLng,
        radiusKm: zone.radiusKm,
        standardDwellMins: zone.standardDwellMins,
      })),
    [zones],
  );
  const mapTrips = useMemo(() => [], []);

  async function apiCall(
    url: string,
    method: 'POST' | 'PATCH',
    body: unknown,
    successText: string,
  ) {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ kind: 'err', text: data.error ?? 'Action failed' });
        return false;
      }
      setToast({ kind: 'ok', text: successText });
      router.refresh();
      return true;
    } catch {
      setToast({ kind: 'err', text: 'Network error while performing action' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function exportCompanySavingsCsv() {
    downloadCsvFile(
      `${company.code}-savings.csv`,
      [
        'TripCode',
        'ShiftDate',
        'Zone',
        'AllocatedRiders',
        'ActualINR',
        'BaselineINR',
        'SavingsINR',
        'Label',
      ],
      sharedTrips.map((t) => [
        t.tripCode,
        t.shiftDate,
        t.zoneName,
        t.allocation.allocatedPassengers,
        (t.savings.actualPaise / 100).toFixed(2),
        t.savings.baselinePaise !== null ? (t.savings.baselinePaise / 100).toFixed(2) : 'N/A',
        t.savings.savingsPaise !== null ? (t.savings.savingsPaise / 100).toFixed(2) : 'N/A',
        t.savings.label,
      ]),
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Company Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'hubs', label: 'My Hubs', icon: <Warehouse className="h-4 w-4" /> },
    { id: 'demands', label: 'Delivery Demands', icon: <Package className="h-4 w-4" /> },
    {
      id: 'trips',
      label: 'Shared Trips',
      icon: <Route className="h-4 w-4" />,
      badge:
        sharedTrips.filter((t) => t.allocation.confirmStatus === 'PENDING').length || undefined,
    },
    { id: 'billing', label: 'Billing & Savings', icon: <ReceiptIndianRupee className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-white">
      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-primary p-4 text-on-primary lg:flex">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-2 py-1">
            <RoutePoolLogo showWordmark={false} size="sm" />
            <div>
              <p className="text-sm font-bold tracking-tight">RoutePool</p>
              <p className="text-xs text-slate-300">Company Portal</p>
            </div>
          </div>

          <nav aria-label="Company navigation" className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={
                  tab === item.id
                    ? 'rp-btn flex items-center justify-between rounded-xl bg-white/15 px-3 py-2.5 text-left text-sm font-semibold text-white'
                    : 'rp-btn flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white'
                }
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="rounded-full bg-[#00C896] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#050507]">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
        </div>

        <div className="border-t border-white/10 px-2 pt-3 text-xs text-slate-300">
          <p className="font-semibold text-white">{company.tradeName}</p>
          <p className="mt-0.5 text-slate-400">{company.billingModel.replaceAll('_', ' ')}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {company.tradeName} — Overview
            </h1>
            <StatusBadge status={company.status} />
          </div>
          <button
            type="button"
            onClick={() => setTab('demands')}
            className="rp-btn inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary-container"
          >
            <Plus className="h-4 w-4 text-[#00C896]" aria-hidden="true" />
            <span>Submit New Demand</span>
          </button>
        </header>

        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 px-4 py-2.5 lg:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={
                tab === item.id
                  ? 'rp-btn shrink-0 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-white'
                  : 'rp-btn shrink-0 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-700'
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex flex-col gap-8 p-6 lg:p-8">
          {toast && (
            <div
              className={
                toast.kind === 'ok'
                  ? 'rp-toast-enter rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900'
                  : 'rp-toast-enter rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900'
              }
            >
              {toast.text}
            </div>
          )}

          {company.status !== 'APPROVED' && (
            <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              Your company status is <strong>{company.status}</strong>. Operational mutations (hubs,
              demands, confirmations) are blocked until approved by RoutePool Ops.
            </div>
          )}

          <div key={tab} className="rp-panel-enter flex flex-col gap-8">
            {tab === 'overview' && (
              <>
                <section className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 pb-6 sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:grid-cols-6">
                  <div className="py-2 pr-4">
                    <p className="text-xs font-medium text-slate-500">Registered Hubs</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.registeredHubs}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Bengaluru depots</p>
                  </div>
                  <div className="py-2 sm:px-6">
                    <p className="text-xs font-medium text-slate-500">Active Demands</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.activeDemands}
                    </p>
                    <p className="mt-1 text-xs text-secondary">
                      {kpis.matchedDemands} matched · {kpis.pendingDemands} pending
                    </p>
                  </div>
                  <div className="py-2 sm:px-6">
                    <p className="text-xs font-medium text-slate-500">Shared Trips</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.sharedTripsCount}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-slate-500">
                      {kpis.totalRidersMoved} partner seats booked
                    </p>
                  </div>
                  <div className="py-2 sm:pl-6">
                    <p className="text-xs font-medium text-slate-500">Pooling Savings</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.totalSavingsPaise !== null
                        ? formatInrFromPaise(kpis.totalSavingsPaise)
                        : 'Not Available'}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <StatusBadge status={kpis.savingsLabel} />
                      {kpis.totalSavingsPercent !== null && (
                        <span className="text-xs font-medium text-secondary">
                          {kpis.totalSavingsPercent}% saved
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="py-2 sm:px-6">
                    <p className="text-xs font-medium text-slate-500">Solo Vehicles Removed</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.soloVehiclesRemoved}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Your confirmed pooled riders minus shared shuttles
                    </p>
                  </div>
                  <div className="py-2 sm:pl-6">
                    <p className="text-xs font-medium text-slate-500">Est. CO₂ Saved (kg)</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.estimatedCo2SavedKg.toFixed(1)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Rack bikes × trip km × 0.057 + other removed vehicles × trip km × 0.192 kg
                      CO₂; one way, excluding shuttle emissions.
                    </p>
                  </div>
                </section>

                <section className="grid gap-8 xl:grid-cols-12">
                  <div className="xl:col-span-7">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-base font-bold text-slate-900">
                        Shared Trips &amp; Confirmations
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('trips')}
                        className="rp-btn text-xs font-semibold text-secondary hover:underline"
                      >
                        Manage all trips →
                      </button>
                    </div>
                    <div className="overflow-x-auto border-t border-slate-200">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                          <tr>
                            <th className="py-3 pr-3">Trip</th>
                            <th className="px-3 py-3">Zone</th>
                            <th className="px-3 py-3">Your Seats</th>
                            <th className="px-3 py-3">Trip Status</th>
                            <th className="py-3 pl-3 text-right">Allocation</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sharedTrips.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                                No shared trips allocated yet.
                              </td>
                            </tr>
                          ) : (
                            sharedTrips.map((t) => (
                              <tr key={t.tripId} className="hover:bg-slate-50/60">
                                <td className="py-3.5 pr-3 text-xs font-bold text-primary">
                                  {t.tripCode}
                                </td>
                                <td className="px-3 py-3.5 text-xs text-slate-700">{t.zoneName}</td>
                                <td className="px-3 py-3.5 text-xs tabular-nums text-slate-700">
                                  {t.allocation.allocatedPassengers} riders ({t.otherSharedSeats}{' '}
                                  other shared)
                                </td>
                                <td className="px-3 py-3.5">
                                  <StatusBadge status={t.status} />
                                </td>
                                <td className="py-3.5 pl-3 text-right">
                                  {t.allocation.confirmStatus === 'PENDING' &&
                                  t.status === 'AWAITING_COMPANY_CONFIRMATION' ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        apiCall(
                                          '/api/company/allocations',
                                          'POST',
                                          {
                                            type: 'DECIDE',
                                            allocationId: t.allocation.id,
                                            action: 'CONFIRM',
                                          },
                                          `Confirmed allocation on ${t.tripCode}.`,
                                        )
                                      }
                                      className="rp-btn rounded-full bg-primary px-3.5 py-1 text-xs font-semibold text-white"
                                    >
                                      Confirm
                                    </button>
                                  ) : (
                                    <StatusBadge status={t.allocation.confirmStatus} />
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 xl:col-span-5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h2 className="text-base font-bold text-slate-900">
                        My Hubs ({hubs.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('hubs')}
                        className="rp-btn text-xs font-semibold text-secondary hover:underline"
                      >
                        + Add Hub
                      </button>
                    </div>
                    <ul className="divide-y divide-slate-200">
                      {hubs.map((h) => (
                        <li key={h.id} className="py-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-slate-900">{h.name}</h3>
                            <span className="text-xs tabular-nums text-slate-500">
                              {h.lat.toFixed(3)}, {h.lng.toFixed(3)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">{h.address}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              </>
            )}

            {tab === 'hubs' && (
              <section className="grid gap-10 lg:grid-cols-2">
                <div className="lg:col-span-2">
                  <CorridorMap compact zones={mapZones} hubs={hubs} trips={mapTrips} />
                </div>
                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Register Company Pickup Hub
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await apiCall(
                        '/api/company/hubs',
                        'POST',
                        {
                          name: hubName,
                          address: hubAddr,
                          lat: Number(hubLat),
                          lng: Number(hubLng),
                        },
                        `Hub "${hubName}" created.`,
                      );
                      if (ok) {
                        setHubName('');
                        setHubAddr('');
                      }
                    }}
                    className="grid gap-3"
                  >
                    <input
                      required
                      placeholder="Hub name (e.g. Electronic City Hub)"
                      value={hubName}
                      onChange={(e) => setHubName(e.target.value)}
                      className="rp-input"
                    />
                    <input
                      required
                      placeholder="Full Bengaluru street address"
                      value={hubAddr}
                      onChange={(e) => setHubAddr(e.target.value)}
                      className="rp-input"
                    />
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Latitude
                        <input
                          type="number"
                          step="0.0001"
                          value={hubLat}
                          onChange={(e) => setHubLat(e.target.value)}
                          className="rp-input tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Longitude
                        <input
                          type="number"
                          step="0.0001"
                          value={hubLng}
                          onChange={(e) => setHubLng(e.target.value)}
                          className="rp-input tabular-nums"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rp-btn w-fit rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-container"
                    >
                      Save Hub
                    </button>
                  </form>
                </div>

                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">Your Hubs</h2>
                  <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
                    {hubs.map((h) => (
                      <li key={h.id} className="py-3">
                        <p className="font-semibold text-slate-900">{h.name}</p>
                        <p className="text-xs text-slate-500">{h.address}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {tab === 'demands' && (
              <section className="grid gap-10 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Submit Shift Demand (IST)
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiCall(
                        '/api/company/demands',
                        'POST',
                        {
                          hubId: activeHubId,
                          zoneId: activeZoneId,
                          shiftDate: demDate,
                          passengerCount: Number(demPax),
                          twoWheelerCount: Number(demBikes),
                          earliestPickupIst: demEarliest,
                          preferredPickupIst: demPreferred,
                          latestPickupIst: demLatest,
                          returnEarliestIst: demRetEarliest,
                          returnLatestIst: demRetLatest,
                          notes: demNotes,
                        },
                        'Shift demand submitted.',
                      );
                    }}
                    className="grid gap-3 text-xs"
                  >
                    <label className="flex flex-col gap-1 font-medium text-slate-600">
                      Pickup Hub
                      <select
                        value={activeHubId}
                        onChange={(e) => setDemHubId(e.target.value)}
                        className="rp-input"
                      >
                        {hubs.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 font-medium text-slate-600">
                      Delivery Zone
                      <select
                        value={activeZoneId}
                        onChange={(e) => setDemZoneId(e.target.value)}
                        className="rp-input"
                      >
                        {zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} ({z.code})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Shift Date
                        <input
                          type="date"
                          value={demDate}
                          onChange={(e) => setDemDate(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Riders
                        <input
                          type="number"
                          min={1}
                          value={demPax}
                          onChange={(e) => setDemPax(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        2-Wheelers
                        <input
                          type="number"
                          min={0}
                          value={demBikes}
                          onChange={(e) => setDemBikes(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Earliest (IST)
                        <input
                          type="time"
                          value={demEarliest}
                          onChange={(e) => setDemEarliest(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Preferred (IST)
                        <input
                          type="time"
                          value={demPreferred}
                          onChange={(e) => setDemPreferred(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Latest (IST)
                        <input
                          type="time"
                          value={demLatest}
                          onChange={(e) => setDemLatest(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Return Earliest (Optional IST)
                        <input
                          type="time"
                          value={demRetEarliest}
                          onChange={(e) => setDemRetEarliest(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Return Latest (Optional IST)
                        <input
                          type="time"
                          value={demRetLatest}
                          onChange={(e) => setDemRetLatest(e.target.value)}
                          className="rp-input px-2.5 py-2"
                        />
                      </label>
                    </div>
                    <input
                      placeholder="Optional notes"
                      value={demNotes}
                      onChange={(e) => setDemNotes(e.target.value)}
                      className="rp-input"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rp-btn w-fit rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-container"
                    >
                      Submit Demand
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-7">
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Your Submitted Demands
                  </h2>
                  <div className="overflow-x-auto border-t border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="py-3 pr-3">Hub → Zone</th>
                          <th className="px-3 py-3">Date / IST</th>
                          <th className="px-3 py-3">Riders</th>
                          <th className="px-3 py-3">Status</th>
                          <th className="py-3 pl-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {demands.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50/60">
                            <td className="py-3 pr-3 text-slate-800">
                              {hubById.get(d.hubId)?.name} → {zoneById.get(d.zoneId)?.name}
                            </td>
                            <td className="px-3 py-3 tabular-nums text-slate-600">
                              {d.shiftDate} · {formatIstTime(d.earliestPickupUtc)}–
                              {formatIstTime(d.latestPickupUtc)}
                            </td>
                            <td className="px-3 py-3 tabular-nums font-medium">
                              {d.passengerCount}
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge status={d.status} />
                            </td>
                            <td className="space-x-1.5 py-3 pl-3 text-right">
                              {(d.status === 'PENDING' || d.status === 'UNDER_REVIEW') && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      const nextCount = d.passengerCount + 1;
                                      apiCall(
                                        '/api/company/demands',
                                        'PATCH',
                                        {
                                          demandId: d.id,
                                          action: 'EDIT',
                                          passengerCount: nextCount,
                                        },
                                        `Updated riders to ${nextCount}.`,
                                      );
                                    }}
                                    className="rp-btn rounded-full border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                                  >
                                    +1 Rider
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      apiCall(
                                        '/api/company/demands',
                                        'PATCH',
                                        { demandId: d.id, action: 'CANCEL' },
                                        'Demand cancelled.',
                                      )
                                    }
                                    className="rp-btn rounded-full border border-rose-200 px-2.5 py-1 text-rose-700 hover:bg-rose-50"
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {tab === 'trips' && (
              <section className="divide-y divide-slate-200 border-t border-slate-200">
                {sharedTrips.map((t) => {
                  const pf = paxForm[t.allocation.id] ?? {
                    riderCode: '',
                    firstName: '',
                    phone: '',
                  };
                  return (
                    <article key={t.tripId} className="py-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-base font-bold text-primary">{t.tripCode}</span>
                            <StatusBadge status={t.status} />
                            <StatusBadge status={t.allocation.confirmStatus} />
                          </div>
                          <p className="mt-1 text-xs tabular-nums text-slate-500">
                            Zone: {t.zoneName} · Your seats: {t.allocation.allocatedPassengers}{' '}
                            (Total shuttle occupancy: {t.totalTripPassengers}/{t.vehicleCapacity},
                            competitors anonymized) · Share:{' '}
                            {formatInrFromPaise(t.allocation.allocatedCostPaise)}
                          </p>
                        </div>

                        {t.allocation.confirmStatus === 'PENDING' &&
                          t.status === 'AWAITING_COMPANY_CONFIRMATION' && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    '/api/company/allocations',
                                    'POST',
                                    {
                                      type: 'DECIDE',
                                      allocationId: t.allocation.id,
                                      action: 'CONFIRM',
                                    },
                                    `Confirmed ${t.tripCode}.`,
                                  )
                                }
                                className="rp-btn rounded-full bg-secondary px-4 py-1.5 text-xs font-semibold text-white"
                              >
                                Confirm Allocation
                              </button>
                              {t.allocation.allocatedPassengers > 1 && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    apiCall(
                                      '/api/company/allocations',
                                      'POST',
                                      {
                                        type: 'DECIDE',
                                        allocationId: t.allocation.id,
                                        action: 'REDUCE',
                                        newPassengerCount: t.allocation.allocatedPassengers - 1,
                                        reason: 'Reduced by 1 seat',
                                      },
                                      `Reduced ${t.tripCode} by 1 seat & revalidated.`,
                                    )
                                  }
                                  className="rp-btn rounded-full border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-700"
                                >
                                  -1 Seat
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    '/api/company/allocations',
                                    'POST',
                                    {
                                      type: 'DECIDE',
                                      allocationId: t.allocation.id,
                                      action: 'REJECT',
                                      reason: 'Shift cancelled',
                                    },
                                    `Rejected ${t.tripCode}; revalidation triggered.`,
                                  )
                                }
                                className="rp-btn rounded-full border border-rose-200 px-4 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                      </div>

                      {t.allocation.confirmStatus === 'CONFIRMED' && (
                        <div className="mt-4 rounded-2xl bg-slate-50/80 p-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Your Rider Manifest ({t.riders.length})
                          </h3>
                          <ul className="mt-2.5 flex flex-wrap gap-2">
                            {t.riders.map((r) => (
                              <li
                                key={r.id}
                                className="rounded-full bg-white px-3.5 py-1.5 text-xs text-slate-700 shadow-sm ring-1 ring-slate-200"
                              >
                                <span className="font-semibold text-slate-900">{r.riderCode}</span>{' '}
                                · {r.firstName} ({r.maskedPhone}) · PIN{' '}
                                <span className="font-bold text-primary">{r.boardingPin}</span>
                              </li>
                            ))}
                          </ul>

                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const ok = await apiCall(
                                '/api/company/allocations',
                                'POST',
                                {
                                  type: 'ADD_PASSENGER',
                                  allocationId: t.allocation.id,
                                  ...pf,
                                },
                                'Rider added to manifest.',
                              );
                              if (ok) {
                                setPaxForm({
                                  ...paxForm,
                                  [t.allocation.id]: { riderCode: '', firstName: '', phone: '' },
                                });
                              }
                            }}
                            className="mt-3 flex flex-wrap gap-2"
                          >
                            <input
                              required
                              placeholder="Rider ID (e.g. SC-5011)"
                              value={pf.riderCode}
                              onChange={(e) =>
                                setPaxForm({
                                  ...paxForm,
                                  [t.allocation.id]: { ...pf, riderCode: e.target.value },
                                })
                              }
                              className="rp-input bg-white py-1.5 text-xs"
                            />
                            <input
                              required
                              placeholder="First name"
                              value={pf.firstName}
                              onChange={(e) =>
                                setPaxForm({
                                  ...paxForm,
                                  [t.allocation.id]: { ...pf, firstName: e.target.value },
                                })
                              }
                              className="rp-input bg-white py-1.5 text-xs"
                            />
                            <input
                              required
                              placeholder="Phone (+91...)"
                              value={pf.phone}
                              onChange={(e) =>
                                setPaxForm({
                                  ...paxForm,
                                  [t.allocation.id]: { ...pf, phone: e.target.value },
                                })
                              }
                              className="rp-input bg-white py-1.5 text-xs"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              className="rp-btn rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white"
                            >
                              + Add Rider
                            </button>
                          </form>
                        </div>
                      )}
                    </article>
                  );
                })}
              </section>
            )}

            {tab === 'billing' && (
              <section className="grid gap-10 lg:grid-cols-2">
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">GST Invoices</h2>
                    <button
                      type="button"
                      onClick={exportCompanySavingsCsv}
                      className="rp-btn inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Savings CSV
                    </button>
                  </div>
                  {invoices.length === 0 ? (
                    <p className="text-sm text-slate-500">No invoices issued yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
                      {invoices.map((inv) => (
                        <li key={inv.id} className="flex items-center justify-between py-3">
                          <div>
                            <p className="font-semibold text-slate-900">{inv.invoiceNumber}</p>
                            <p className="text-xs tabular-nums text-slate-500">
                              Total {formatInrFromPaise(inv.totalPaise)} (SAC {inv.sacCode})
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={inv.status} />
                            <a
                              href={`/api/company/invoices/${inv.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rp-btn rounded-full border border-slate-200 px-3.5 py-1 text-xs font-semibold text-secondary hover:bg-slate-50"
                            >
                              View / PDF
                            </a>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Documented Baseline Costs
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiCall(
                        '/api/company/baselines',
                        'POST',
                        {
                          zoneId: baseZoneId || null,
                          periodLabel: basePeriod,
                          costPerPassengerInr: Number(baseCostInr),
                          source: baseSource,
                          supportingDocRef: baseDocRef,
                        },
                        'Baseline cost submitted for admin verification.',
                      );
                    }}
                    className="mb-5 grid gap-2.5 text-xs"
                  >
                    <select
                      value={baseZoneId}
                      onChange={(e) => setBaseZoneId(e.target.value)}
                      className="rp-input py-2"
                    >
                      <option value="">All Bengaluru Zones (Default)</option>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name} ({z.code})
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        required
                        placeholder="Period (2026-Q4)"
                        value={basePeriod}
                        onChange={(e) => setBasePeriod(e.target.value)}
                        className="rp-input py-2"
                      />
                      <input
                        required
                        type="number"
                        min={1}
                        placeholder="INR / rider"
                        value={baseCostInr}
                        onChange={(e) => setBaseCostInr(e.target.value)}
                        className="rp-input py-2"
                      />
                      <select
                        value={baseSource}
                        onChange={(e) =>
                          setBaseSource(e.target.value as 'INVOICE' | 'CONTRACT' | 'DECLARATION')
                        }
                        className="rp-input py-2"
                      >
                        <option value="INVOICE">Invoice</option>
                        <option value="CONTRACT">Contract</option>
                        <option value="DECLARATION">Declaration</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <input
                        placeholder="Supporting doc reference"
                        value={baseDocRef}
                        onChange={(e) => setBaseDocRef(e.target.value)}
                        className="rp-input flex-1 py-2"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="rp-btn rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white"
                      >
                        Submit Baseline
                      </button>
                    </div>
                  </form>

                  {baselines.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No baseline cost submitted yet — savings display as Not Available.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 border-t border-slate-200 text-xs">
                      {baselines.map((b) => (
                        <li key={b.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {b.periodLabel} ·{' '}
                              {b.costPerPassengerPaise
                                ? `${formatInrFromPaise(b.costPerPassengerPaise)}/rider`
                                : 'Per trip'}
                            </p>
                            <p className="text-slate-500">
                              {b.source} · {b.supportingDocRef ?? 'No attachment'}
                            </p>
                          </div>
                          <StatusBadge status={b.verifiedByAdmin ? 'ACTUAL' : 'ESTIMATED'} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
