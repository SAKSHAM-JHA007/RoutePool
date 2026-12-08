import { PublicHeader } from '@/components/PublicHeader';

export const dynamic = 'force-dynamic';

export default async function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <PublicHeader active="about" />
      <main className="rp-panel-enter mx-auto flex max-w-4xl flex-1 flex-col gap-10 px-6 py-14">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.025em] text-primary">
            About RoutePool
          </h1>
          <span className="mt-2 block h-1 w-14 rounded-full bg-[#00C896]" />
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            RoutePool is a B2B shared transportation infrastructure layer for last-mile delivery
            partners in Bengaluru. Multiple logistics companies share vehicles moving riders from
            pickup hubs to common delivery zones and back — cutting empty commute costs without ever
            combining parcels, orders, or rider identities.
          </p>
        </div>

        <div className="grid gap-8 border-t border-slate-200 pt-8 md:grid-cols-2">
          <div>
            <h2 className="text-lg font-bold text-primary">Strict Tenant Isolation</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Competing companies never see each other&apos;s hub capacities, demand volumes, unit
              billing rates, or rider lists. Shared trip views show only anonymized seat counts.
            </p>
          </div>
          <div>
            <h2 className="text-lg font-bold text-primary">Audited Cost Savings</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Every savings figure compares actual RoutePool billed passenger-km costs against a
              documented baseline, clearly distinguishing Estimated vs Actual verified savings.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
