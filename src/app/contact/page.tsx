import Link from 'next/link';
import { PublicHeader } from '@/components/PublicHeader';

export const dynamic = 'force-dynamic';

export default async function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <PublicHeader active="contact" />
      <main className="rp-panel-enter mx-auto flex max-w-3xl flex-1 flex-col gap-8 px-6 py-14">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.025em] text-primary">
            Contact RoutePool Operations
          </h1>
          <span className="mt-2 block h-1 w-14 rounded-full bg-[#00C896]" />
        </div>
        <div className="border-t border-slate-200 pt-6">
          <p className="text-sm text-slate-600">
            Pilot Operations Desk — Bengaluru, Karnataka (Whitefield · ORR · Koramangala · HSR
            Layout)
          </p>
          <dl className="mt-6 grid gap-4 border-b border-slate-200 pb-6 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-primary">Operations Email</dt>
              <dd className="mt-1 text-slate-600">ops@routepool.in</dd>
            </div>
            <div>
              <dt className="font-semibold text-primary">Control Tower Support</dt>
              <dd className="mt-1 text-slate-600 tabular-nums">
                +91 80 4000 8841 (05:30 – 22:30 IST)
              </dd>
            </div>
          </dl>
          <div className="mt-6">
            <Link
              href="/#register"
              className="rp-btn inline-flex rounded-full bg-primary px-6 py-3 text-sm font-bold text-white hover:bg-primary-container"
            >
              Register a Company for the Pilot
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
