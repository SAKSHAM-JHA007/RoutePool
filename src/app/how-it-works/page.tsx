import { PublicHeader } from '@/components/PublicHeader';

export const dynamic = 'force-dynamic';

const STEPS = [
  {
    step: '01',
    title: 'Register Hubs & Submit Shift Demands',
    detail:
      'Approved companies pin Bengaluru mother hubs and submit shift rider counts, time windows (IST), and return schedules before the 18:00 day-before cutoff.',
  },
  {
    step: '02',
    title: 'Rule-Based Corridor Matching',
    detail:
      'RoutePool groups compatible demands sharing the same or adjacent delivery zone, overlapping >= 15 minutes, within 4 km hub proximity or 20% detour cap.',
  },
  {
    step: '03',
    title: 'Admin Review & Company Confirmation',
    detail:
      'Ops reviews every matching check and approves the proposal. Participating companies confirm their seat allocation within the confirmation window.',
  },
  {
    step: '04',
    title: 'Driver Dispatch, Boarding PINs & GST Billing',
    detail:
      'Assigned drivers execute pickup and return milestones on mobile while riders present 4-digit boarding passes. Completed trips generate proportional GST invoices.',
  },
];

export default async function HowItWorksPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <PublicHeader active="how" />
      <main className="rp-panel-enter mx-auto flex max-w-4xl flex-1 flex-col gap-8 px-6 py-14">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.025em] text-primary">
            How RoutePool Works
          </h1>
          <span className="mt-2 block h-1 w-14 rounded-full bg-[#00C896]" />
        </div>
        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {STEPS.map((item) => (
            <article key={item.step} className="flex gap-5 py-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-[#11161F] text-sm font-semibold text-[#10E0B0] shadow-sm">
                {item.step}
              </span>
              <div>
                <h2 className="text-base font-bold text-primary">{item.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.detail}</p>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
