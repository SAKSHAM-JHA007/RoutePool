import type { DeliveryZone, Hub, Trip } from '@/lib/types';

function projectPoint(lat: number, lng: number) {
  const minLat = 12.89;
  const maxLat = 13.01;
  const minLng = 77.6;
  const maxLng = 77.77;
  const x = Math.max(48, Math.min(592, 48 + ((lng - minLng) / (maxLng - minLng)) * 544));
  const y = Math.max(36, Math.min(244, 244 - ((lat - minLat) / (maxLat - minLat)) * 208));
  return { x: Math.round(x), y: Math.round(y) };
}

export function CorridorMap({
  zones,
  hubs,
  trips,
}: {
  zones: DeliveryZone[];
  hubs: Hub[];
  trips: Trip[];
}) {
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  const visibleTrips = trips.filter((t) => t.status !== 'CANCELLED').slice(0, 6);

  return (
    <div className="relative min-h-[280px] overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
      <svg
        viewBox="0 0 640 280"
        className="h-full w-full"
        role="img"
        aria-label="Bengaluru Hub and Delivery Zone Corridor Map"
      >
        {[70, 140, 210].map((y) => (
          <line
            key={`h-${y}`}
            x1="0"
            y1={y}
            x2="640"
            y2={y}
            stroke="#CBD5E1"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
        ))}
        {[160, 320, 480].map((x) => (
          <line
            key={`v-${x}`}
            x1={x}
            y1="0"
            x2={x}
            y2="280"
            stroke="#CBD5E1"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
        ))}

        {visibleTrips.map((trip) => {
          const z = zoneMap.get(trip.zoneId);
          if (!z || trip.pickupSequence.length === 0) return null;
          const pts = [
            ...trip.pickupSequence.map((s) => projectPoint(s.lat, s.lng)),
            projectPoint(z.centroidLat, z.centroidLng),
          ];
          const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
          const stroke =
            trip.status === 'PROPOSED'
              ? '#2563EB'
              : trip.status === 'COMPLETED'
                ? '#0D1117'
                : '#00B386';
          return (
            <path
              key={trip.id}
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={trip.status === 'PROPOSED' ? 3 : 3.5}
              strokeDasharray={trip.status === 'PROPOSED' ? '6 4' : undefined}
              strokeLinecap="round"
            />
          );
        })}

        {zones.map((zone) => {
          const p = projectPoint(zone.centroidLat, zone.centroidLng);
          return (
            <g key={zone.id}>
              <circle cx={p.x} cy={p.y} r="9" fill="#00C896" stroke="#FFFFFF" strokeWidth="2.5" />
              <text
                x={p.x}
                y={p.y + 22}
                textAnchor="middle"
                fill="#0F172A"
                fontSize="11"
                fontWeight="600"
              >
                {zone.name.split(' ')[0]}
              </text>
            </g>
          );
        })}

        {hubs.map((hub) => {
          const p = projectPoint(hub.lat, hub.lng);
          return (
            <g key={hub.id}>
              <circle cx={p.x} cy={p.y} r="7" fill="#0D1117" stroke="#FFFFFF" strokeWidth="2" />
              <text
                x={p.x}
                y={p.y - 12}
                textAnchor="middle"
                fill="#475569"
                fontSize="10"
                fontWeight="600"
              >
                {hub.name.split(' ')[0]}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-3 inline-flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Pickup Hub
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-secondary" /> Zone / Active Route
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Proposed Match
        </span>
      </div>
    </div>
  );
}
