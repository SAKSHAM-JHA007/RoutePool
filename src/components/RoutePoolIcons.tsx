import type { ReactNode } from 'react';

function IconTile({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#11161F] shadow-sm">
      {children}
    </div>
  );
}

export function HubShiftIcon() {
  return (
    <IconTile>
      <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8" aria-hidden="true">
        <path
          d="M5 13.5 16 6l11 7.5"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M7 12.5V25h11"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M25 12.5V16" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
        <path d="M13.5 11.5h5" stroke="#10E0B0" strokeWidth="1.75" strokeLinecap="round" />
        <path d="M10.5 25v-8h7.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="12" y="20.5" width="3" height="3" stroke="#FFFFFF" strokeWidth="1.4" rx="0.4" />
        <rect x="15" y="20.5" width="3" height="3" stroke="#FFFFFF" strokeWidth="1.4" rx="0.4" />
        <path
          d="M23.5 17.5a3.5 3.5 0 0 0-3.5 3.5c0 2.6 3.5 5.8 3.5 5.8S27 23.6 27 21a3.5 3.5 0 0 0-3.5-3.5Z"
          stroke="#10E0B0"
          strokeWidth="1.75"
          fill="#11161F"
        />
        <circle cx="23.5" cy="21" r="1.1" fill="#10E0B0" />
      </svg>
    </IconTile>
  );
}

export function CorridorPoolIcon() {
  return (
    <IconTile>
      <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8" aria-hidden="true">
        <circle cx="8" cy="8.5" r="2" stroke="#FFFFFF" strokeWidth="1.7" />
        <circle cx="8" cy="16" r="2" stroke="#FFFFFF" strokeWidth="1.7" />
        <circle cx="8" cy="23.5" r="2" stroke="#FFFFFF" strokeWidth="1.7" />
        <path
          d="M10 8.5c4 0 5.5 4 8 6.5"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeDasharray="2.2 2"
          strokeLinecap="round"
        />
        <path d="M10 16h7" stroke="#FFFFFF" strokeWidth="1.6" strokeDasharray="2 2" />
        <path
          d="M10 23.5c4 0 5.5-4 8-6.5"
          stroke="#FFFFFF"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <circle cx="19" cy="16" r="2.6" fill="#10E0B0" />
        <path d="M21.5 16H24" stroke="#10E0B0" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="25.8" cy="16" r="2" stroke="#10E0B0" strokeWidth="1.7" />
      </svg>
    </IconTile>
  );
}

export function ShuttleDispatchIcon() {
  return (
    <IconTile>
      <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8" aria-hidden="true">
        <rect x="8" y="7" width="16" height="15.5" rx="3" stroke="#FFFFFF" strokeWidth="1.75" />
        <path d="M8 10.5h16" stroke="#FFFFFF" strokeWidth="1.5" />
        <path d="M8 16.5h16" stroke="#FFFFFF" strokeWidth="1.5" />
        <path d="M6.2 12v3M25.8 12v3" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M13 19.5h6" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="10.2" y="18.3" width="2.2" height="1.6" rx="0.5" fill="#10E0B0" />
        <rect x="19.6" y="18.3" width="2.2" height="1.6" rx="0.5" fill="#10E0B0" />
        <path
          d="M10.5 22.5v2.2h2v-2.2M19.5 22.5v2.2h2v-2.2"
          stroke="#FFFFFF"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </IconTile>
  );
}

export function BillingLedgerIcon() {
  return (
    <IconTile>
      <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8" aria-hidden="true">
        <rect x="6.5" y="7.5" width="18" height="15" rx="2" stroke="#FFFFFF" strokeWidth="1.7" />
        <path d="M6.5 12h18" stroke="#FFFFFF" strokeWidth="1.5" />
        <path
          d="M12 12v10.5M17.5 12v4M6.5 16.5h8.5"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <rect x="15.5" y="16" width="10.5" height="9" rx="1.5" fill="#11161F" />
        <path d="M16 24h9.5" stroke="#10E0B0" strokeWidth="1.7" strokeLinecap="round" />
        <path
          d="M17.5 22v-2.5M20.5 22v-4.2M23.5 22v-6.2"
          stroke="#10E0B0"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </IconTile>
  );
}
