'use client';

import { useMemo, useState } from 'react';
import { Bus, Flag, History, LayoutDashboard, QrCode } from 'lucide-react';
import { RoutePoolLogo } from './RoutePoolLogo';
import { StatusBadge } from './StatusBadge';
import { CorridorMap } from './CorridorMap';
import { formatIstTime } from '@/lib/time';
import type { getPartnerOverview } from '@/lib/store';

type PartnerData = ReturnType<typeof getPartnerOverview>;
type Tab = 'dashboard' | 'shuttle' | 'history';

export function PartnerPortalClient({ initial }: { initial: PartnerData }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [showPass, setShowPass] = useState(false);

  const { partner, companyName, activeRide, rideHistory } = initial;
  const activeRideMapZones = useMemo(
    () =>
      activeRide?.dropLat !== null &&
      activeRide?.dropLat !== undefined &&
      activeRide.dropLng !== null &&
      activeRide.dropLng !== undefined
        ? [
            {
              id: activeRide.zoneId,
              code: activeRide.zoneCode,
              name: activeRide.zoneName,
              centroidLat: activeRide.dropLat,
              centroidLng: activeRide.dropLng,
              radiusKm: activeRide.zoneRadiusKm,
            },
          ]
        : [],
    [activeRide],
  );
  const activeRideMapTrips = useMemo(
    () =>
      activeRide
        ? [
            {
              id: activeRide.tripId,
              tripCode: activeRide.tripCode,
              zoneId: activeRide.zoneId,
              status: activeRide.status,
              plannedDistanceKm: activeRide.plannedDistanceKm,
              pickupSequence: [
                {
                  order: 1,
                  hubName: activeRide.pickupHubName,
                  companyName,
                  passengers: 1,
                  lat: activeRide.pickupLat,
                  lng: activeRide.pickupLng,
                },
              ],
            },
          ]
        : [],
    [activeRide, companyName],
  );
  const noMapHubs = useMemo(() => [], []);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-white">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-primary px-5 py-4 text-on-primary">
        <div className="flex items-center gap-3">
          <RoutePoolLogo showWordmark={false} size="sm" />
          <div>
            <p className="text-sm font-bold leading-tight">RoutePool Partner</p>
            <p className="text-xs text-slate-300">{companyName}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
          <span className="h-2 w-2 rounded-full bg-secondary" />
          On Shift
        </span>
      </header>

      <main className="flex flex-1 flex-col gap-6 px-5 py-6 pb-24">
        <section className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Morning Commute
            </h1>
            <p className="text-xs text-slate-500">
              {partner.fullName.split(' (')[0]} · ID #{partner.riderCode}
            </p>
          </div>
          {activeRide && (
            <span className="text-xs font-bold tabular-nums text-secondary">
              {formatIstTime(activeRide.pickupTimeUtc)}
            </span>
          )}
        </section>

        <div key={tab} className="rp-panel-enter flex flex-col gap-6">
          {(tab === 'dashboard' || tab === 'shuttle') && (
            <>
              {!activeRide ? (
                <div className="border-t border-slate-200 py-10 text-center text-sm text-slate-500">
                  No active shuttle ride assigned today.
                </div>
              ) : (
                <>
                  {/* Open Shuttle Hero Strip */}
                  <section className="flex flex-col gap-4 border-y border-slate-200 py-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-secondary">
                          Shuttle #{activeRide.tripCode}
                        </span>
                        <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                          {activeRide.pickupHubName.split(' ')[0]} → {activeRide.zoneName}
                        </h2>
                      </div>
                      <StatusBadge status={activeRide.status} />
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-2xl bg-slate-50 py-3 text-center text-xs">
                      <div>
                        <p className="text-slate-500">Vehicle</p>
                        <p className="mt-0.5 font-bold text-slate-900">{activeRide.vehicleReg}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Boarding PIN</p>
                        <p className="mt-0.5 font-bold tabular-nums text-slate-900">
                          {activeRide.boardingPin}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Driver</p>
                        <p className="mt-0.5 font-bold text-slate-900">{activeRide.driverName}</p>
                      </div>
                    </div>

                    <div
                      className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                        showPass ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <div className="flex items-center justify-between rounded-2xl bg-emerald-50/80 p-4">
                          <div>
                            <p className="text-xs font-medium text-[#065F46]">Hub Boarding Pass</p>
                            <p className="text-base font-extrabold text-primary">
                              {activeRide.boardingPassCode}
                            </p>
                          </div>
                          <StatusBadge status={activeRide.boardedAt ? 'CONFIRMED' : 'ACTIVE'} />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="rp-btn flex w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-white shadow-sm hover:bg-primary-container"
                    >
                      <QrCode className="h-4 w-4 text-[#00C896]" aria-hidden="true" />
                      <span>{showPass ? 'Hide Boarding Pass' : 'Show Boarding Pass'}</span>
                    </button>
                  </section>

                  {/* Vertical Connected Route Timeline */}
                  <section className="flex flex-col gap-3">
                    <CorridorMap
                      compact
                      zones={activeRideMapZones}
                      hubs={noMapHubs}
                      trips={activeRideMapTrips}
                    />
                    <h2 className="text-sm font-bold text-slate-900">My Route Stops</h2>
                    <div className="relative flex flex-col gap-4 pl-6">
                      <span
                        aria-hidden="true"
                        className="absolute left-2 top-3 bottom-3 w-px border-l-2 border-dashed border-slate-200"
                      />
                      <div className="relative flex items-center justify-between">
                        <span
                          aria-hidden="true"
                          className="absolute -left-[21px] h-3 w-3 rounded-full border-2 border-secondary bg-white"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            Pickup: {activeRide.pickupHubName}
                          </p>
                          <p className="text-xs text-slate-500">
                            Show pass or PIN {activeRide.boardingPin} to driver
                          </p>
                        </div>
                        <span className="text-xs font-medium tabular-nums text-slate-500">
                          {formatIstTime(activeRide.pickupTimeUtc)}
                        </span>
                      </div>

                      <div className="relative flex items-center justify-between">
                        <Flag
                          aria-hidden="true"
                          className="absolute -left-[23px] h-4 w-4 bg-white text-primary"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            Drop: {activeRide.zoneName}
                          </p>
                          <p className="text-xs text-slate-500">Assigned delivery zone</p>
                        </div>
                        <span className="text-xs font-medium tabular-nums text-slate-500">
                          {formatIstTime(activeRide.dropTimeUtc)}
                        </span>
                      </div>
                    </div>
                  </section>
                </>
              )}
            </>
          )}

          {(tab === 'dashboard' || tab === 'history') && (
            <section className="flex flex-col gap-2 border-t border-slate-200 pt-5">
              <h2 className="text-sm font-bold text-slate-900">Recent Shared Rides</h2>
              <div className="divide-y divide-slate-100">
                {rideHistory.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">
                    Completed rides will appear here after your shift ends.
                  </p>
                ) : (
                  rideHistory.map((r) => (
                    <div key={r.tripId} className="flex items-center justify-between py-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {r.pickupHubName.split(' ')[0]} → {r.zoneName}
                        </p>
                        <p className="text-slate-500">
                          {r.shiftDate} · {r.tripCode}
                        </p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      <nav
        aria-label="Delivery partner navigation"
        className="fixed bottom-0 left-0 right-0 mx-auto flex max-w-md items-center justify-around border-t border-slate-200 bg-white/95 px-6 py-2.5 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() => setTab('dashboard')}
          className={
            tab === 'dashboard'
              ? 'rp-btn flex flex-col items-center gap-0.5 text-xs font-semibold text-secondary'
              : 'rp-btn flex flex-col items-center gap-0.5 text-xs font-medium text-slate-500'
          }
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Dashboard</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('shuttle')}
          className={
            tab === 'shuttle'
              ? 'rp-btn flex flex-col items-center gap-0.5 text-xs font-semibold text-secondary'
              : 'rp-btn flex flex-col items-center gap-0.5 text-xs font-medium text-slate-500'
          }
        >
          <Bus className="h-5 w-5" />
          <span>My Shuttle</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={
            tab === 'history'
              ? 'rp-btn flex flex-col items-center gap-0.5 text-xs font-semibold text-secondary'
              : 'rp-btn flex flex-col items-center gap-0.5 text-xs font-medium text-slate-500'
          }
        >
          <History className="h-5 w-5" />
          <span>Ride History</span>
        </button>
      </nav>
    </div>
  );
}
