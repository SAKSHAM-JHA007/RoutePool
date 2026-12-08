'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { DEMO_ACCOUNTS, type DemoAccount, type DemoRole } from '@/lib/demo-accounts';

export function PortalAccessGate({
  requiredRole,
  title,
  currentActor,
}: {
  requiredRole: DemoRole;
  title: string;
  currentActor: DemoAccount | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const matchingAccounts = DEMO_ACCOUNTS.filter((a) => a.role === requiredRole);

  async function selectDemo(username: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/demo/actor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="rp-panel-enter mx-auto max-w-md px-6 py-20 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#11161F] text-[#10E0B0] shadow-sm">
        <ShieldCheck className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-semibold tracking-[-0.02em] text-primary">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">
        {currentActor
          ? `Currently signed in as ${currentActor.fullName}. Select an authorized account to continue:`
          : 'Choose an account below to open this workspace:'}
      </p>
      <div className="mt-6 flex flex-col divide-y divide-slate-200 border-y border-slate-200">
        {matchingAccounts.map((acc) => (
          <button
            key={acc.username}
            type="button"
            disabled={busy}
            onClick={() => selectDemo(acc.username)}
            className="rp-btn flex items-center justify-between px-3 py-3.5 text-left text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60"
          >
            <span>{acc.fullName}</span>
            <span className="text-xs font-semibold text-secondary">
              {acc.companyName ?? acc.username} →
            </span>
          </button>
        ))}
      </div>
    </main>
  );
}
