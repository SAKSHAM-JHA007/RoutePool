'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Building2,
  Bus,
  Download,
  GitMerge,
  LayoutDashboard,
  MapPin,
  Package,
  ReceiptIndianRupee,
  Route,
  Search,
} from 'lucide-react';
import { CorridorMap } from './CorridorMap';
import { RoutePoolLogo } from './RoutePoolLogo';
import { StatusBadge } from './StatusBadge';
import { formatInrFromPaise, formatIstDateTime, formatIstTime } from '@/lib/time';
import type { getAdminOverview } from '@/lib/store';
import { downloadCsvFile } from '@/lib/utils';

type AdminData = ReturnType<typeof getAdminOverview>;
type Tab =
  'overview' | 'companies' | 'zones' | 'demands' | 'trips' | 'fleet' | 'finance' | 'outbox';

export function AdminPortalClient({ initial }: { initial: AdminData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [zoneLat, setZoneLat] = useState('12.9784');
  const [zoneLng, setZoneLng] = useState('77.6408');
  const [vehTypeId, setVehTypeId] = useState(initial.state.vehicleTypes[0]?.id ?? '');
  const [vehReg, setVehReg] = useState('');
  const [vehIns, setVehIns] = useState('2027-12-31');
  const [vehPerm, setVehPerm] = useState('2027-12-31');
  const [assignSelections, setAssignSelections] = useState<
    Record<string, { vehicleId: string; driverId: string }>
  >({});

  const { kpis, savingsByCompany, state } = initial;
  const zoneById = new Map(state.zones.map((z) => [z.id, z]));
  const companyById = new Map(state.companies.map((c) => [c.id, c]));
  const hubById = new Map(state.hubs.map((h) => [h.id, h]));
  const vehicleById = new Map(state.vehicles.map((v) => [v.id, v]));
  const vehicleTypeById = new Map(state.vehicleTypes.map((v) => [v.id, v]));
  const driverById = new Map(state.drivers.map((d) => [d.id, d]));
  const mapTrips = useMemo(() => {
    const vehicles = new Map(initial.state.vehicles.map((vehicle) => [vehicle.id, vehicle]));
    const vehicleTypes = new Map(
      initial.state.vehicleTypes.map((vehicleType) => [vehicleType.id, vehicleType]),
    );
    return initial.state.trips.map((trip) => {
      const vehicle = trip.vehicleId ? vehicles.get(trip.vehicleId) : undefined;
      const vehicleType = vehicleTypes.get(trip.vehicleTypeId);
      return {
        ...trip,
        passengerCapacity:
          vehicle?.passengerCapacity ?? vehicleType?.passengerCapacity ?? trip.totalPassengers,
        twoWheelerCapacity:
          vehicle?.twoWheelerCapacity ?? vehicleType?.twoWheelerCapacity ?? trip.totalTwoWheelers,
      };
    });
  }, [initial.state]);

  async function apiPost(url: string, body: unknown, successText: string) {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ kind: 'err', text: data.error ?? 'Operation failed' });
        return;
      }
      setToast({ kind: 'ok', text: successText });
      router.refresh();
    } catch {
      setToast({ kind: 'err', text: 'Network error while performing action' });
    } finally {
      setBusy(false);
    }
  }

  function exportSavingsCsv() {
    downloadCsvFile(
      'routepool-savings-report.csv',
      ['Company', 'ActualINR', 'BaselineINR', 'SavingsINR', 'SavingsPercent', 'Label'],
      savingsByCompany.map((r) => [
        r.companyName,
        (r.actualPaise / 100).toFixed(2),
        r.baselinePaise !== null ? (r.baselinePaise / 100).toFixed(2) : 'N/A',
        r.savingsPaise !== null ? (r.savingsPaise / 100).toFixed(2) : 'N/A',
        r.savingsPercent ?? 'N/A',
        r.label,
      ]),
    );
  }

  const proposals = state.trips.filter((t) => t.status === 'PROPOSED');
  const filteredTrips = state.trips.filter(
    (t) =>
      !search ||
      t.tripCode.toLowerCase().includes(search.toLowerCase()) ||
      (zoneById.get(t.zoneId)?.name ?? '').toLowerCase().includes(search.toLowerCase()),
  );
  const seenDelayTripIds = new Set<string>();
  const activeDelayAlerts = state.tripEvents.flatMap((event) => {
    if (!event.note.startsWith('DELAY / ISSUE:') || seenDelayTripIds.has(event.tripId)) return [];
    const trip = state.trips.find(
      (candidate) =>
        candidate.id === event.tripId &&
        ['DRIVER_ASSIGNED', 'IN_PROGRESS', 'RETURN_JOURNEY'].includes(candidate.status),
    );
    if (!trip) return [];
    seenDelayTripIds.add(trip.id);
    return [{ event, trip }];
  });

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      id: 'companies',
      label: 'Companies',
      icon: <Building2 className="h-4 w-4" />,
      badge: kpis.pendingCompanies || undefined,
    },
    { id: 'zones', label: 'Hubs & Zones', icon: <MapPin className="h-4 w-4" /> },
    { id: 'demands', label: 'Delivery Demands', icon: <Package className="h-4 w-4" /> },
    {
      id: 'trips',
      label: 'Proposals & Trips',
      icon: <Route className="h-4 w-4" />,
      badge: kpis.pendingProposals || undefined,
    },
    { id: 'fleet', label: 'Vehicles & Drivers', icon: <Bus className="h-4 w-4" /> },
    { id: 'finance', label: 'Finance & Savings', icon: <ReceiptIndianRupee className="h-4 w-4" /> },
    { id: 'outbox', label: 'Outbox & Audit', icon: <Activity className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-white">
      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-primary p-4 text-on-primary lg:flex">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-2 py-1">
            <RoutePoolLogo showWordmark={false} size="sm" />
            <div>
              <p className="text-sm font-bold tracking-tight">RoutePool</p>
              <p className="text-xs text-slate-300">Admin Control Tower</p>
            </div>
          </div>

          <nav aria-label="Admin navigation" className="flex flex-col gap-1">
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
          Signed in as <span className="font-semibold text-white">RoutePool Control Admin</span>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Operations Control Tower
            </h1>
            <StatusBadge status="ACTIVE" />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative hidden items-center md:flex">
              <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter trip code or zone..."
                className="rp-input w-64 py-2 pl-10 pr-3"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                apiPost('/api/admin/matching/run', {}, 'Route matching run completed.')
              }
              className="rp-btn inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary-container disabled:opacity-60"
            >
              <GitMerge className="h-4 w-4 text-[#00C896]" aria-hidden="true" />
              <span>Run Route Matcher</span>
            </button>
          </div>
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

          {activeDelayAlerts.length > 0 && (
            <section
              aria-label="Active trip delay alerts"
              className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm"
            >
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold">Active Trip Delay Alert</h2>
                <button
                  type="button"
                  onClick={() => setTab('outbox')}
                  className="rp-btn rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Open Outbox &amp; Audit
                </button>
              </div>
              <ul className="divide-y divide-amber-200">
                {activeDelayAlerts.map(({ event, trip }) => {
                  const zone = zoneById.get(trip.zoneId);
                  const driver = trip.driverId ? driverById.get(trip.driverId) : undefined;
                  const firstHub = trip.pickupSequence[0]?.hubName ?? 'Pickup hub';
                  return (
                    <li
                      key={event.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold">
                          {trip.tripCode} · {driver?.fullName ?? 'Driver unassigned'} · {firstHub} →{' '}
                          {zone?.name ?? 'Delivery zone'}
                        </p>
                        <p className="mt-0.5 text-xs">
                          {event.note.replace(/^DELAY \/ ISSUE:\s*/, '')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(trip.tripCode);
                          setTab('trips');
                        }}
                        className="rp-btn shrink-0 rounded-full bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900"
                      >
                        View trip
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <div key={tab} className="rp-panel-enter flex flex-col gap-8">
            {tab === 'overview' && (
              <>
                {/* Unified Cardless Metric Strip */}
                <section className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 pb-6 sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:grid-cols-6">
                  <div className="py-2 pr-4">
                    <p className="text-xs font-medium text-slate-500">Active Shared Routes</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.activeSharedRoutes}
                    </p>
                    <p className="mt-1 text-xs text-secondary">Live computed count</p>
                  </div>
                  <div className="py-2 sm:px-6">
                    <p className="text-xs font-medium text-slate-500">Pending Proposals</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.pendingProposals}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Awaiting admin review</p>
                  </div>
                  <div className="py-2 sm:px-6">
                    <p className="text-xs font-medium text-slate-500">Trips In Transit</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.tripsInTransit}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-slate-500">
                      {kpis.avgOccupancyPercent}% avg occupancy
                    </p>
                  </div>
                  <div className="py-2 sm:pl-6">
                    <p className="text-xs font-medium text-slate-500">Total Billed Volume</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {formatInrFromPaise(kpis.monthlyBilledPaise)}
                    </p>
                    <p className="mt-1 text-xs text-secondary">Includes 18% GST</p>
                  </div>
                  <div className="py-2 sm:px-6">
                    <p className="text-xs font-medium text-slate-500">Solo Vehicles Removed</p>
                    <p className="mt-1.5 text-3xl font-extrabold tabular-nums text-primary">
                      {kpis.soloVehiclesRemoved}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Dispatched pooled riders minus shuttles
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

                <section className="grid grid-cols-1 gap-8 xl:grid-cols-12">
                  <div className="flex flex-col gap-3 xl:col-span-7">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Bengaluru Hub &amp; Route Network
                      </h2>
                      <p className="text-xs text-slate-500">
                        Live geometry across {state.hubs.length} hubs and {state.zones.length} zones
                      </p>
                    </div>
                    <CorridorMap zones={state.zones} hubs={state.hubs} trips={mapTrips} />
                  </div>

                  <div className="flex flex-col gap-4 xl:col-span-5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h2 className="text-base font-bold text-slate-900">
                        Pending Proposals ({proposals.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('trips')}
                        className="rp-btn text-xs font-semibold text-secondary hover:underline"
                      >
                        Manage all trips →
                      </button>
                    </div>

                    {proposals.length === 0 ? (
                      <p className="py-6 text-sm text-slate-500">
                        No unreviewed proposals. Click <strong>Run Route Matcher</strong> to cluster
                        pending company demands.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {proposals.map((prop) => {
                          const zone = zoneById.get(prop.zoneId);
                          return (
                            <article key={prop.id} className="flex flex-col gap-3 py-4 first:pt-0">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="text-sm font-bold text-primary">
                                    {prop.tripCode}
                                  </h3>
                                  <p className="text-xs tabular-nums text-slate-500">
                                    {zone?.name} · {prop.shiftDate} · {prop.totalPassengers} riders
                                    · {prop.plannedDistanceKm} km ({prop.detourPercent}% detour)
                                  </p>
                                </div>
                                <StatusBadge status={prop.status} />
                              </div>
                              <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                                {prop.matchingChecks.slice(0, 4).map((chk) => (
                                  <li key={chk.name}>
                                    ✓{' '}
                                    <span className="font-medium text-slate-800">{chk.name}:</span>{' '}
                                    {chk.detail}
                                  </li>
                                ))}
                              </ul>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    apiPost(
                                      '/api/admin/trips',
                                      { action: 'REJECT', tripId: prop.id },
                                      `Proposal ${prop.tripCode} rejected.`,
                                    )
                                  }
                                  className="rp-btn rounded-full border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    apiPost(
                                      '/api/admin/trips',
                                      { action: 'APPROVE', tripId: prop.id },
                                      `Proposal ${prop.tripCode} approved and sent to companies.`,
                                    )
                                  }
                                  className="rp-btn rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary-container"
                                >
                                  Approve Route
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </>
            )}

            {tab === 'companies' && (
              <section>
                <h2 className="mb-4 text-base font-bold text-slate-900">Registered Companies</h2>
                <div className="overflow-x-auto border-t border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="py-3 pr-4">Company</th>
                        <th className="px-4 py-3">GSTIN</th>
                        <th className="px-4 py-3">Contact</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="py-3 pl-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {state.companies.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/60">
                          <td className="py-3.5 pr-4">
                            <p className="font-semibold text-slate-900">{c.tradeName}</p>
                            <p className="text-xs text-slate-500">{c.legalName}</p>
                          </td>
                          <td className="px-4 py-3.5 text-xs tabular-nums text-slate-600">
                            {c.gstin ?? '—'}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600">{c.contactEmail}</td>
                          <td className="px-4 py-3.5">
                            <StatusBadge status={c.status} />
                          </td>
                          <td className="space-x-2 py-3.5 pl-4 text-right">
                            {c.status !== 'APPROVED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/companies',
                                    {
                                      companyId: c.id,
                                      status: 'APPROVED',
                                      reason: 'Admin verified',
                                    },
                                    `${c.tradeName} approved.`,
                                  )
                                }
                                className="rp-btn rounded-full bg-secondary px-3.5 py-1 text-xs font-semibold text-white"
                              >
                                Approve
                              </button>
                            )}
                            {c.status === 'APPROVED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/companies',
                                    {
                                      companyId: c.id,
                                      status: 'SUSPENDED',
                                      reason: 'Suspended by ops review',
                                    },
                                    `${c.tradeName} suspended.`,
                                  )
                                }
                                className="rp-btn rounded-full border border-rose-200 px-3.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                Suspend
                              </button>
                            )}
                            {c.status === 'PENDING' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/companies',
                                    {
                                      companyId: c.id,
                                      status: 'REJECTED',
                                      reason: 'Incomplete KYC',
                                    },
                                    `${c.tradeName} rejected.`,
                                  )
                                }
                                className="rp-btn rounded-full border border-slate-200 px-3.5 py-1 text-xs font-medium text-slate-700"
                              >
                                Reject
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'zones' && (
              <section className="grid gap-10 lg:grid-cols-2">
                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Add Bengaluru Delivery Zone
                  </h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      apiPost(
                        '/api/admin/zones',
                        {
                          code: zoneCode,
                          name: zoneName,
                          centroidLat: Number(zoneLat),
                          centroidLng: Number(zoneLng),
                          radiusKm: 3.0,
                          adjacentZoneCodes: [],
                        },
                        `Zone ${zoneCode} added.`,
                      );
                      setZoneCode('');
                      setZoneName('');
                    }}
                    className="grid gap-3"
                  >
                    <input
                      required
                      placeholder="Zone code (e.g. BLR-IND-01)"
                      value={zoneCode}
                      onChange={(e) => setZoneCode(e.target.value)}
                      className="rp-input"
                    />
                    <input
                      required
                      placeholder="Zone name (e.g. Indiranagar 100ft Rd)"
                      value={zoneName}
                      onChange={(e) => setZoneName(e.target.value)}
                      className="rp-input"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        required
                        type="number"
                        step="0.0001"
                        value={zoneLat}
                        onChange={(e) => setZoneLat(e.target.value)}
                        className="rp-input tabular-nums"
                      />
                      <input
                        required
                        type="number"
                        step="0.0001"
                        value={zoneLng}
                        onChange={(e) => setZoneLng(e.target.value)}
                        className="rp-input tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rp-btn w-fit rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-container"
                    >
                      Create Delivery Zone
                    </button>
                  </form>
                </div>

                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Active Zones ({state.zones.length})
                  </h2>
                  <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
                    {state.zones.map((z) => (
                      <li key={z.id} className="flex items-center justify-between py-3">
                        <div>
                          <p className="font-semibold text-slate-900">{z.name}</p>
                          <p className="text-xs tabular-nums text-slate-500">
                            {z.code} · {z.centroidLat.toFixed(4)}, {z.centroidLng.toFixed(4)}
                          </p>
                        </div>
                        <StatusBadge status={z.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {tab === 'demands' && (
              <section>
                <h2 className="mb-4 text-base font-bold text-slate-900">All Company Demands</h2>
                <div className="overflow-x-auto border-t border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="py-3 pr-4">Company</th>
                        <th className="px-4 py-3">Hub → Zone</th>
                        <th className="px-4 py-3">Shift Date</th>
                        <th className="px-4 py-3">Window (IST)</th>
                        <th className="px-4 py-3">Riders</th>
                        <th className="py-3 pl-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {state.demands.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/60">
                          <td className="py-3 pr-4 font-semibold text-slate-900">
                            {companyById.get(d.companyId)?.tradeName}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {hubById.get(d.hubId)?.name} → {zoneById.get(d.zoneId)?.name}
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                            {d.shiftDate}
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                            {formatIstTime(d.earliestPickupUtc)}–{formatIstTime(d.latestPickupUtc)}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-900">
                            {d.passengerCount}
                            {d.twoWheelerCount > 0 ? ` (+${d.twoWheelerCount} bikes)` : ''}
                          </td>
                          <td className="py-3 pl-4">
                            <StatusBadge status={d.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'trips' && (
              <section className="divide-y divide-slate-200 border-t border-slate-200">
                {filteredTrips.map((t) => {
                  const zone = zoneById.get(t.zoneId);
                  const veh = t.vehicleId ? vehicleById.get(t.vehicleId) : null;
                  const drv = t.driverId ? driverById.get(t.driverId) : null;
                  const sel = assignSelections[t.id] ?? {
                    vehicleId: state.vehicles[0]?.id ?? '',
                    driverId: state.drivers[0]?.id ?? '',
                  };

                  return (
                    <article key={t.id} className="py-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-base font-bold text-primary">{t.tripCode}</span>
                            <StatusBadge status={t.status} />
                          </div>
                          <p className="mt-1 text-xs tabular-nums text-slate-500">
                            {zone?.name} · {t.shiftDate} · Riders {t.totalPassengers}/
                            {veh?.passengerCapacity ??
                              vehicleTypeById.get(t.vehicleTypeId)?.passengerCapacity ??
                              '—'}{' '}
                            · 2-Wheelers {t.totalTwoWheelers}/
                            {veh?.twoWheelerCapacity ??
                              vehicleTypeById.get(t.vehicleTypeId)?.twoWheelerCapacity ??
                              '—'}{' '}
                            racks · {t.plannedDistanceKm} km · Est{' '}
                            {formatInrFromPaise(t.estimatedTotalCostPaise)}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">
                            Vehicle:{' '}
                            <span className="font-medium">{veh?.regNumber ?? 'Unassigned'}</span> ·
                            Driver:{' '}
                            <span className="font-medium">{drv?.fullName ?? 'Unassigned'}</span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {t.status === 'PROPOSED' && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/trips',
                                    { action: 'APPROVE', tripId: t.id },
                                    `Approved ${t.tripCode}.`,
                                  )
                                }
                                className="rp-btn rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white"
                              >
                                Approve Proposal
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/trips',
                                    { action: 'REJECT', tripId: t.id },
                                    `Rejected ${t.tripCode}.`,
                                  )
                                }
                                className="rp-btn rounded-full border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-700"
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {t.status === 'CONFIRMED' && (
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={sel.vehicleId}
                                onChange={(e) =>
                                  setAssignSelections({
                                    ...assignSelections,
                                    [t.id]: { ...sel, vehicleId: e.target.value },
                                  })
                                }
                                className="rp-input py-1.5 text-xs"
                              >
                                {state.vehicles.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.regNumber} ({v.passengerCapacity}s)
                                  </option>
                                ))}
                              </select>
                              <select
                                value={sel.driverId}
                                onChange={(e) =>
                                  setAssignSelections({
                                    ...assignSelections,
                                    [t.id]: { ...sel, driverId: e.target.value },
                                  })
                                }
                                className="rp-input py-1.5 text-xs"
                              >
                                {state.drivers.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.fullName} ({d.username})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/trips',
                                    {
                                      action: 'ASSIGN_FLEET',
                                      tripId: t.id,
                                      vehicleId: sel.vehicleId,
                                      driverId: sel.driverId,
                                    },
                                    `Assigned fleet to ${t.tripCode}.`,
                                  )
                                }
                                className="rp-btn rounded-full bg-secondary px-4 py-1.5 text-xs font-semibold text-white"
                              >
                                Assign Vehicle &amp; Driver
                              </button>
                            </div>
                          )}

                          {t.status !== 'PROPOSED' &&
                            t.status !== 'COMPLETED' &&
                            t.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/trips',
                                    { action: 'CANCEL', tripId: t.id },
                                    `Cancelled trip ${t.tripCode}.`,
                                  )
                                }
                                className="rp-btn rounded-full border border-rose-200 px-4 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                Cancel Trip
                              </button>
                            )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

            {tab === 'fleet' && (
              <section className="grid gap-10 lg:grid-cols-2">
                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">Add Fleet Vehicle</h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      apiPost(
                        '/api/admin/fleet',
                        {
                          vehicleTypeId: vehTypeId,
                          regNumber: vehReg,
                          insuranceExpiresOn: vehIns,
                          permitExpiresOn: vehPerm,
                        },
                        `Vehicle ${vehReg} added.`,
                      );
                      setVehReg('');
                    }}
                    className="grid gap-3"
                  >
                    <select
                      value={vehTypeId}
                      onChange={(e) => setVehTypeId(e.target.value)}
                      className="rp-input"
                    >
                      {state.vehicleTypes.map((vt) => (
                        <option key={vt.id} value={vt.id}>
                          {vt.name} ({vt.passengerCapacity} pax / {vt.twoWheelerCapacity} bikes)
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Reg number (e.g. KA-05-MN-2211)"
                      value={vehReg}
                      onChange={(e) => setVehReg(e.target.value)}
                      className="rp-input uppercase"
                    />
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Insurance Expiry
                        <input
                          type="date"
                          value={vehIns}
                          onChange={(e) => setVehIns(e.target.value)}
                          className="rp-input py-2"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-slate-600">
                        Permit Expiry
                        <input
                          type="date"
                          value={vehPerm}
                          onChange={(e) => setVehPerm(e.target.value)}
                          className="rp-input py-2"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rp-btn w-fit rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-container"
                    >
                      Register Vehicle
                    </button>
                  </form>
                </div>

                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Vehicles &amp; Drivers
                  </h2>
                  <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
                    {state.vehicles.map((v) => (
                      <li key={v.id} className="flex items-center justify-between py-3">
                        <div>
                          <p className="font-semibold text-slate-900">{v.regNumber}</p>
                          <p className="text-xs tabular-nums text-slate-500">
                            {v.passengerCapacity} seats · Ins exp {v.insuranceExpiresOn}
                          </p>
                        </div>
                        <StatusBadge status={v.status} />
                      </li>
                    ))}
                    {state.drivers.map((d) => (
                      <li key={d.id} className="flex items-center justify-between py-3">
                        <div>
                          <p className="font-semibold text-slate-900">{d.fullName}</p>
                          <p className="text-xs tabular-nums text-slate-500">{d.licenseNumber}</p>
                        </div>
                        <StatusBadge status={d.status} />
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {tab === 'finance' && (
              <section className="flex flex-col gap-8">
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">
                      Savings Report &amp; Invoice Generation
                    </h2>
                    <button
                      type="button"
                      onClick={exportSavingsCsv}
                      className="rp-btn inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Export Savings CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto border-t border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="py-3 pr-4">Company</th>
                          <th className="px-4 py-3">Actual Cost</th>
                          <th className="px-4 py-3">Baseline</th>
                          <th className="px-4 py-3">Savings</th>
                          <th className="px-4 py-3">Verification</th>
                          <th className="py-3 pl-4 text-right">Billing</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {savingsByCompany.map((row) => (
                          <tr key={row.companyId} className="hover:bg-slate-50/60">
                            <td className="py-3 pr-4 font-semibold text-slate-900">
                              {row.companyName}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium tabular-nums text-slate-700">
                              {formatInrFromPaise(row.actualPaise)}
                            </td>
                            <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                              {row.baselinePaise !== null
                                ? formatInrFromPaise(row.baselinePaise)
                                : 'Not Available'}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium tabular-nums text-slate-800">
                              {row.savingsPaise !== null
                                ? `${formatInrFromPaise(row.savingsPaise)} (${row.savingsPercent}%)`
                                : 'Not Available'}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={row.label} />
                            </td>
                            <td className="py-3 pl-4 text-right">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  apiPost(
                                    '/api/admin/billing',
                                    { action: 'GENERATE_INVOICE', companyId: row.companyId },
                                    `Generated GST invoice for ${row.companyName}.`,
                                  )
                                }
                                className="rp-btn rounded-full bg-primary px-3.5 py-1 text-xs font-semibold text-white"
                              >
                                Generate Invoice
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid gap-10 border-t border-slate-200 pt-8 lg:grid-cols-2">
                  <div>
                    <h3 className="mb-3 text-sm font-bold text-slate-900">GST Invoices</h3>
                    <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
                      {state.invoices.map((inv) => (
                        <li key={inv.id} className="flex items-center justify-between py-3">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {inv.invoiceNumber} · {companyById.get(inv.companyId)?.tradeName}
                            </p>
                            <p className="text-xs tabular-nums text-slate-500">
                              Total {formatInrFromPaise(inv.totalPaise)} (GST{' '}
                              {formatInrFromPaise(inv.cgstPaise + inv.sgstPaise)})
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={inv.status} />
                            {inv.status !== 'PAID' && inv.status !== 'VOID' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  const paidSoFar = state.payments
                                    .filter((p) => p.invoiceId === inv.id)
                                    .reduce((s, p) => s + p.amountPaise, 0);
                                  const remaining = Math.max(0, inv.totalPaise - paidSoFar);
                                  apiPost(
                                    '/api/admin/billing',
                                    {
                                      action: 'RECORD_PAYMENT',
                                      invoiceId: inv.id,
                                      amountPaise: remaining,
                                      reference: `NEFT-${Date.now().toString().slice(-6)}`,
                                    },
                                    `Recorded payment for ${inv.invoiceNumber}.`,
                                  );
                                }}
                                className="rp-btn rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-white"
                              >
                                Mark Paid
                              </button>
                            )}
                            <a
                              href={`/api/company/invoices/${inv.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-secondary hover:underline"
                            >
                              PDF
                            </a>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="mb-3 text-sm font-bold text-slate-900">
                      Baseline Cost Verification
                    </h3>
                    <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
                      {state.baselineCosts.map((b) => (
                        <li key={b.id} className="flex items-center justify-between py-3">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {companyById.get(b.companyId)?.tradeName} · {b.periodLabel}
                            </p>
                            <p className="text-xs text-slate-500">
                              {b.costPerPassengerPaise
                                ? `${formatInrFromPaise(b.costPerPassengerPaise)}/rider`
                                : 'Per trip'}{' '}
                              · {b.source} ({b.supportingDocRef ?? 'No doc'})
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              apiPost(
                                '/api/admin/billing',
                                {
                                  action: 'VERIFY_BASELINE',
                                  baselineId: b.id,
                                  verified: !b.verifiedByAdmin,
                                },
                                `Updated baseline verification.`,
                              )
                            }
                            className="rp-btn rounded-full border border-slate-200 px-3.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {b.verifiedByAdmin ? 'Verified ✓' : 'Verify Baseline'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            )}

            {tab === 'outbox' && (
              <section className="grid gap-10 lg:grid-cols-2">
                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Outbox Events (n8n Deferred)
                  </h2>
                  <ul className="divide-y divide-slate-200 border-t border-slate-200 text-xs">
                    {state.outboxEvents.slice(0, 15).map((evt) => (
                      <li key={evt.id} className="flex items-center justify-between gap-2 py-3">
                        <div>
                          <p className="font-semibold text-slate-900">{evt.eventType}</p>
                          <p className="text-slate-500">
                            {formatIstDateTime(evt.createdAt)} · retries: {evt.retryCount}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={evt.status} />
                          <button
                            type="button"
                            onClick={() =>
                              apiPost(
                                '/api/admin/billing',
                                { action: 'OUTBOX', outboxId: evt.id, outboxAction: 'RETRY' },
                                'Queued outbox retry.',
                              )
                            }
                            className="rp-btn rounded-full border border-slate-200 px-2.5 py-1 text-slate-700"
                          >
                            Retry
                          </button>
                          {evt.status !== 'SENT' && (
                            <button
                              type="button"
                              onClick={() =>
                                apiPost(
                                  '/api/admin/billing',
                                  { action: 'OUTBOX', outboxId: evt.id, outboxAction: 'MARK_SENT' },
                                  'Marked outbox event as SENT.',
                                )
                              }
                              className="rp-btn rounded-full border border-emerald-200 px-2.5 py-1 text-emerald-700"
                            >
                              Sent
                            </button>
                          )}
                          {evt.status !== 'DEAD_LETTER' && (
                            <button
                              type="button"
                              onClick={() =>
                                apiPost(
                                  '/api/admin/billing',
                                  {
                                    action: 'OUTBOX',
                                    outboxId: evt.id,
                                    outboxAction: 'DEAD_LETTER',
                                  },
                                  'Moved outbox event to DEAD_LETTER.',
                                )
                              }
                              className="rp-btn rounded-full border border-rose-200 px-2.5 py-1 text-rose-700"
                            >
                              DLQ
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h2 className="mb-4 text-base font-bold text-slate-900">Audit Log</h2>
                  <ul className="divide-y divide-slate-200 border-t border-slate-200 text-xs">
                    {state.auditLogs.slice(0, 20).map((log) => (
                      <li key={log.id} className="py-2.5">
                        <p className="font-semibold text-slate-900">
                          {log.action.replaceAll('_', ' ')} ·{' '}
                          <span className="text-secondary">{log.actorUsername}</span>
                        </p>
                        <p className="text-slate-500">
                          {log.entityType} ({log.entityId}) · {formatIstDateTime(log.createdAt)}
                          {log.reason ? ` · ${log.reason}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
