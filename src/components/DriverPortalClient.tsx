'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Flag, History, LayoutDashboard, Route } from 'lucide-react';
import { RoutePoolLogo } from './RoutePoolLogo';
import { StatusBadge } from './StatusBadge';
import { CorridorMap } from './CorridorMap';
import { formatIstTime } from '@/lib/time';
import type { getDriverOverview } from '@/lib/store';

type DriverData = ReturnType<typeof getDriverOverview>;
type Tab = 'dashboard' | 'trip' | 'history';

export function DriverPortalClient({ initial }: { initial: DriverData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [delayNote, setDelayNote] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const { driver, assignedVehicle, activeTrips, completedTrips } = initial;
  const currentTrip = activeTrips.find((t) => t.id === selectedTripId) ?? activeTrips[0] ?? null;
  const currentTripMapZones = useMemo(
    () =>
      currentTrip?.zoneLat !== null &&
      currentTrip?.zoneLat !== undefined &&
      currentTrip.zoneLng !== null &&
      currentTrip.zoneLng !== undefined
        ? [
            {
              id: currentTrip.zoneId,
              code: currentTrip.zoneCode,
              name: currentTrip.zoneName,
              centroidLat: currentTrip.zoneLat,
              centroidLng: currentTrip.zoneLng,
              radiusKm: currentTrip.zoneRadiusKm,
            },
          ]
        : [],
    [currentTrip],
  );
  const currentTripMapTrips = useMemo(
    () =>
      currentTrip
        ? [
            {
              id: currentTrip.id,
              tripCode: currentTrip.tripCode,
              zoneId: currentTrip.zoneId,
              status: currentTrip.status,
              totalPassengers: currentTrip.totalPassengers,
              totalTwoWheelers: currentTrip.totalTwoWheelers,
              plannedDistanceKm: currentTrip.plannedDistanceKm,
              passengerCapacity: currentTrip.vehicleCapacity,
              twoWheelerCapacity: currentTrip.twoWheelerCapacity,
              returnPooled: currentTrip.returnPooled,
              pickupSequence: currentTrip.pickupSequence,
            },
          ]
        : [],
    [currentTrip],
  );
  const noMapHubs = useMemo(() => [], []);

  async function driverAction(
    tripId: string,
    action: 'START_TRIP' | 'RETURN_JOURNEY' | 'COMPLETE_TRIP' | 'BOARD_PASSENGER' | 'REPORT_DELAY',
    extra?: { passengerId?: string; note?: string },
  ) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/driver/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tripId, action, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: 'err', text: data.error ?? 'Update failed' });
        return;
      }
      const label =
        action === 'BOARD_PASSENGER'
          ? 'Rider marked boarded'
          : action === 'REPORT_DELAY'
            ? 'Delay / issue alert logged to Control Tower'
            : `Updated trip to ${data.trip.status.replaceAll('_', ' ')}`;
      setMessage({ kind: 'ok', text: label });
      if (action === 'REPORT_DELAY') setDelayNote('');
      router.refresh();
    } catch {
      setMessage({ kind: 'err', text: 'Network error while updating trip' });
    } finally {
      setBusy(false);
    }
  }

  function getNextStep(trip: NonNullable<typeof currentTrip>): {
    label: string;
    action: 'START_TRIP' | 'RETURN_JOURNEY' | 'COMPLETE_TRIP';
  } | null {
    if (trip.status === 'DRIVER_ASSIGNED') {
      return { label: 'Start Trip (Outbound)', action: 'START_TRIP' };
    }
    if (trip.status === 'IN_PROGRESS') {
      return trip.returnPooled
        ? { label: 'Start Return Journey', action: 'RETURN_JOURNEY' }
        : { label: 'Complete Trip', action: 'COMPLETE_TRIP' };
    }
    if (trip.status === 'RETURN_JOURNEY') {
      return { label: 'Complete Trip', action: 'COMPLETE_TRIP' };
    }
    return null;
  }

  const nextStep = currentTrip ? getNextStep(currentTrip) : null;

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-white">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-primary px-5 py-4 text-on-primary">
        <div className="flex items-center gap-3">
          <RoutePoolLogo showWordmark={false} size="sm" />
          <div>
            <p className="text-sm font-bold leading-tight">RoutePool Captain</p>
            <p className="text-xs text-slate-300">{assignedVehicle?.regNumber ?? 'No Vehicle'}</p>
          </div>
        </div>
        <StatusBadge status={driver.status} />
      </header>

      <main className="flex flex-1 flex-col gap-6 px-5 py-6 pb-24">
        <section className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Morning Shift</h1>
            <p className="text-xs text-slate-500">
              {driver.fullName} · {activeTrips.length} Active Trip(s)
            </p>
          </div>
          {currentTrip && (
            <span className="text-xs font-bold tabular-nums text-secondary">
              {formatIstTime(currentTrip.outboundStartUtc)}
            </span>
          )}
        </section>

        {activeTrips.length > 1 && (
          <div className="flex gap-2 overflow-x-auto">
            {activeTrips.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTripId(t.id)}
                className={
                  currentTrip?.id === t.id
                    ? 'rp-btn rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white'
                    : 'rp-btn rounded-full bg-slate-100 px-4 py-1.5 text-xs font-medium text-slate-700'
                }
              >
                {t.tripCode}
              </button>
            ))}
          </div>
        )}

        {message && (
          <div
            className={
              message.kind === 'ok'
                ? 'rp-toast-enter rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900'
                : 'rp-toast-enter rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900'
            }
          >
            {message.text}
          </div>
        )}

        <div key={tab} className="rp-panel-enter flex flex-col gap-6">
          {(tab === 'dashboard' || tab === 'trip') && (
            <>
              {!currentTrip ? (
                <div className="border-t border-slate-200 py-10 text-center text-sm text-slate-500">
                  No active trip assigned right now.
                </div>
              ) : (
                <>
                  {/* Open Rapido Captain Trip Hero Strip */}
                  <section className="flex flex-col gap-4 border-y border-slate-200 py-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-secondary">
                          Trip #{currentTrip.tripCode}
                        </span>
                        <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                          {currentTrip.pickupSequence[0]?.hubName.split(' ')[0] ?? 'Hub'} →{' '}
                          {currentTrip.zoneName}
                        </h2>
                      </div>
                      <StatusBadge status={currentTrip.status} />
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-2xl bg-slate-50 py-3 text-center text-xs">
                      <div>
                        <p className="text-slate-500">Riders / 2-Wheelers</p>
                        <p className="mt-0.5 font-bold tabular-nums text-slate-900">
                          {currentTrip.totalPassengers} / {currentTrip.vehicleCapacity}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                          {currentTrip.totalTwoWheelers} / {currentTrip.twoWheelerCapacity} racks
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Distance</p>
                        <p className="mt-0.5 font-bold tabular-nums text-slate-900">
                          {currentTrip.plannedDistanceKm} km
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Stops</p>
                        <p className="mt-0.5 font-bold tabular-nums text-slate-900">
                          {currentTrip.pickupSequence.length} Hubs
                        </p>
                      </div>
                    </div>

                    {nextStep && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => driverAction(currentTrip.id, nextStep.action)}
                        className="rp-btn w-full rounded-full bg-primary py-4 text-sm font-semibold text-white shadow-sm hover:bg-primary-container disabled:opacity-60"
                      >
                        {nextStep.label}
                      </button>
                    )}

                    <div className="flex gap-2">
                      <input
                        placeholder="Delay / breakdown note..."
                        value={delayNote}
                        onChange={(e) => setDelayNote(e.target.value)}
                        className="rp-input flex-1 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          driverAction(currentTrip.id, 'REPORT_DELAY', {
                            note: delayNote || 'Traffic delay on ORR',
                          })
                        }
                        className="rp-btn inline-flex items-center gap-1 rounded-full bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-200"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Delay
                      </button>
                    </div>
                  </section>

                  {/* Vertical Connected Route Timeline */}
                  <section className="flex flex-col gap-3">
                    <CorridorMap
                      compact
                      zones={currentTripMapZones}
                      hubs={noMapHubs}
                      trips={currentTripMapTrips}
                    />
                    <h2 className="text-sm font-bold text-slate-900">Pickup &amp; Drop Manifest</h2>
                    <div className="relative flex flex-col gap-4 pl-6">
                      <span
                        aria-hidden="true"
                        className="absolute left-2 top-3 bottom-3 w-px border-l-2 border-dashed border-slate-200"
                      />
                      {currentTrip.pickupSequence.map((stop) => (
                        <div
                          key={stop.order}
                          className="relative flex items-center justify-between"
                        >
                          <span
                            aria-hidden="true"
                            className="absolute -left-[21px] h-3 w-3 rounded-full border-2 border-secondary bg-white"
                          />
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              {stop.order}. {stop.hubName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {stop.companyName} · {stop.passengers} riders
                            </p>
                          </div>
                          <span className="text-xs font-medium tabular-nums text-slate-500">
                            {formatIstTime(stop.scheduledTimeUtc)}
                          </span>
                        </div>
                      ))}
                      <div className="relative flex items-center justify-between">
                        <Flag
                          aria-hidden="true"
                          className="absolute -left-[23px] h-4 w-4 bg-white text-primary"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {currentTrip.zoneName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {currentTrip.totalPassengers} riders · Final Drop-off
                          </p>
                        </div>
                        <span className="text-xs font-medium tabular-nums text-slate-500">
                          {formatIstTime(currentTrip.outboundEndUtc)}
                        </span>
                      </div>
                    </div>
                  </section>

                  {/* Rider Boarding Check-in */}
                  {currentTrip.manifest.length > 0 && (
                    <section className="flex flex-col gap-2 border-t border-slate-200 pt-5">
                      <h2 className="text-sm font-bold text-slate-900">Rider Boarding Check-in</h2>
                      <div className="divide-y divide-slate-100">
                        {currentTrip.manifest.map((pax) => (
                          <div
                            key={pax.id}
                            className="flex items-center justify-between py-3 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">
                                {pax.firstName} · {pax.riderCode}
                              </p>
                              <p className="text-slate-500">
                                {pax.maskedPhone} · PIN{' '}
                                <span className="font-bold text-primary">{pax.boardingPin}</span>
                              </p>
                            </div>
                            {pax.boardedAt ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-secondary">
                                <CheckCircle2 className="h-4 w-4" /> Boarded
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  driverAction(currentTrip.id, 'BOARD_PASSENGER', {
                                    passengerId: pax.id,
                                  })
                                }
                                className="rp-btn rounded-full bg-secondary px-3.5 py-1 font-semibold text-white"
                              >
                                Board
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}

          {tab === 'history' && (
            <section className="flex flex-col gap-2.5">
              <h2 className="text-sm font-bold text-slate-900">
                Completed Trips ({completedTrips.length})
              </h2>
              {completedTrips.length === 0 ? (
                <p className="border-t border-slate-200 py-6 text-xs text-slate-500">
                  No completed trips recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {completedTrips.map((t) => (
                    <div key={t.id} className="flex items-center justify-between py-3.5 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">{t.tripCode}</p>
                        <p className="text-slate-500">
                          {t.shiftDate} · {t.zoneName} · {t.totalPassengers} riders
                        </p>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      <nav
        aria-label="Driver navigation"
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
          onClick={() => setTab('trip')}
          className={
            tab === 'trip'
              ? 'rp-btn flex flex-col items-center gap-0.5 text-xs font-semibold text-secondary'
              : 'rp-btn flex flex-col items-center gap-0.5 text-xs font-medium text-slate-500'
          }
        >
          <Route className="h-5 w-5" />
          <span>Assigned Trip</span>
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
          <span>Trip History</span>
        </button>
      </nav>
    </div>
  );
}
