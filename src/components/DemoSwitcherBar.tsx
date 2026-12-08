'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, ChevronDown, MapPin, RotateCcw } from 'lucide-react';
import { DEMO_ACCOUNTS, type DemoAccount } from '@/lib/demo-accounts';
import { RoutePoolLogo } from './RoutePoolLogo';

type NavKey = 'home' | 'companies' | 'how' | 'about' | 'contact';

export function DemoSwitcherBar({
  currentActor,
  active,
}: {
  currentActor: DemoAccount | null;
  active?: NavKey;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);

  const resolvedActive: NavKey | undefined =
    active ??
    (pathname === '/'
      ? 'home'
      : pathname.startsWith('/company')
        ? 'companies'
        : pathname.startsWith('/how-it-works')
          ? 'how'
          : pathname.startsWith('/about')
            ? 'about'
            : pathname.startsWith('/contact')
              ? 'contact'
              : undefined);

  async function handleSwitch(username: string) {
    if (!username) return;
    setBusy(true);
    try {
      const res = await fetch('/api/demo/actor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      if (res.ok) {
        const data = (await res.json()) as { actor: DemoAccount };
        router.push(data.actor.defaultRoute);
        router.refresh();
      }
    } catch {
      // Ignore transient navigation abort
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    try {
      const res = await fetch('/api/demo/actor', { method: 'DELETE' });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const navLinkClass = (key: NavKey) =>
    resolvedActive === key
      ? 'text-[14px] font-medium text-white transition-colors'
      : 'text-[14px] font-normal text-neutral-300 hover:text-white transition-colors';

  const dashboardHref = currentActor ? currentActor.defaultRoute : '/company';

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050507]/95 text-white backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
        <div className="flex min-w-0 items-center gap-8">
          <Link href="/" className="shrink-0 focus:outline-none">
            <RoutePoolLogo wordmarkStyle="spaced" />
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-6 lg:flex">
            <Link href="/" className={navLinkClass('home')}>
              Find routes
            </Link>
            <Link href="/company" className={navLinkClass('companies')}>
              For companies
            </Link>
            <Link href="/how-it-works" className={navLinkClass('how')}>
              How it works
            </Link>
            <Link href="/about" className={navLinkClass('about')}>
              About
            </Link>
            <Link href="/contact" className={navLinkClass('contact')}>
              Contact
            </Link>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-3.5">
          <label className="relative inline-flex items-center gap-1.5 text-sm text-neutral-200">
            <MapPin className="h-4 w-4 shrink-0 text-[#10E0B0]" aria-hidden="true" />
            <span className="sr-only">Switch demo account</span>
            <select
              aria-label="Switch demo account"
              disabled={busy}
              value={currentActor?.username ?? ''}
              onChange={(e) => handleSwitch(e.target.value)}
              className="cursor-pointer appearance-none bg-transparent pr-5 text-[13px] font-medium text-white focus:outline-none disabled:opacity-60"
            >
              <option value="" disabled className="bg-neutral-900 text-neutral-300">
                Select Workspace
              </option>
              {DEMO_ACCOUNTS.map((acc) => (
                <option
                  key={acc.username}
                  value={acc.username}
                  className="bg-neutral-900 text-white"
                >
                  {acc.fullName}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-neutral-400"
              aria-hidden="true"
            />
          </label>

          {currentActor?.role === 'SUPER_ADMIN' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleReset}
              title="Sign out demo session"
              className="rp-btn hidden items-center gap-1 text-xs font-medium text-neutral-400 hover:text-white sm:inline-flex"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}

          <span className="hidden h-5 w-px bg-white/15 sm:block" aria-hidden="true" />

          <Link
            href={dashboardHref}
            className="rp-btn inline-flex items-center gap-1.5 rounded-full bg-[#00C896] px-5 py-2 text-[13px] font-semibold text-[#050507] shadow-sm hover:bg-[#10E0B0]"
          >
            <span>Dashboard</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex items-center gap-5 overflow-x-auto border-t border-white/10 px-6 py-2 text-xs lg:hidden"
      >
        <Link href="/" className={navLinkClass('home')}>
          Find routes
        </Link>
        <Link href="/company" className={navLinkClass('companies')}>
          For companies
        </Link>
        <Link href="/how-it-works" className={navLinkClass('how')}>
          How it works
        </Link>
        <Link href="/about" className={navLinkClass('about')}>
          About
        </Link>
        <Link href="/contact" className={navLinkClass('contact')}>
          Contact
        </Link>
      </nav>
    </header>
  );
}
