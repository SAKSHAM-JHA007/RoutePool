import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'primary';

const TONE_CLASSES: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/20',
  warning: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20',
  error: 'bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-600/20',
  neutral: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/15',
  primary: 'bg-primary text-on-primary',
};

function inferTone(status: string): Tone {
  const s = status.toUpperCase();
  if (
    [
      'APPROVED',
      'CONFIRMED',
      'COMPLETED',
      'PAID',
      'ACTUAL',
      'SENT',
      'ACTIVE',
      'AVAILABLE',
    ].includes(s)
  ) {
    return 'success';
  }
  if (
    [
      'PENDING',
      'UNDER_REVIEW',
      'PROPOSED',
      'AWAITING_COMPANY_CONFIRMATION',
      'ESTIMATED',
      'MATCHED',
      'CHANGE_REQUESTED',
      'ISSUED',
      'IN_PROGRESS',
      'RETURN_JOURNEY',
      'DRIVER_ASSIGNED',
      'VEHICLE_ASSIGNED',
    ].includes(s)
  ) {
    return 'warning';
  }
  if (
    ['REJECTED', 'SUSPENDED', 'CANCELLED', 'DEAD_LETTER', 'OVERDUE', 'VOID', 'EXPIRED'].includes(s)
  ) {
    return 'error';
  }
  return 'neutral';
}

const FRIENDLY_LABELS: Record<string, string> = {
  AWAITING_COMPANY_CONFIRMATION: 'Awaiting Confirmation',
  NOT_AVAILABLE: 'Not Available',
  DRIVER_ASSIGNED: 'Driver Assigned',
  VEHICLE_ASSIGNED: 'Vehicle Assigned',
  IN_PROGRESS: 'In Progress',
  RETURN_JOURNEY: 'Return Leg',
  UNDER_REVIEW: 'Under Review',
  CHANGE_REQUESTED: 'Change Requested',
  DEAD_LETTER: 'Failed Delivery',
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const tone = inferTone(status);
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? Clock
        : tone === 'error'
          ? XCircle
          : AlertTriangle;

  const label =
    FRIENDLY_LABELS[status.toUpperCase()] ??
    status
      .toLowerCase()
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
