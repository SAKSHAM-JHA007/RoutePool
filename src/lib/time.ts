const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30

export function isValidYmdDate(dateYmd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) return false;
  const [y, m, d] = dateYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidHhmmTime(timeHhmm: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(timeHhmm)) return false;
  const [hh, mm] = timeHhmm.split(':').map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function formatIstTime(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return utcIso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatIstDateTime(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return utcIso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function todayIstDateString(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

export function istDateAndTimeToUtcIso(dateYmd: string, timeHhmm: string): string {
  if (!isValidYmdDate(dateYmd) || !isValidHhmmTime(timeHhmm)) {
    throw new Error(`Invalid IST date/time: ${dateYmd} ${timeHhmm}`);
  }
  const parsed = new Date(`${dateYmd}T${timeHhmm}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid IST date/time: ${dateYmd} ${timeHhmm}`);
  }
  return parsed.toISOString();
}

export function isPastDateIst(dateYmd: string, now: Date = new Date()): boolean {
  if (!isValidYmdDate(dateYmd)) return true;
  return dateYmd < todayIstDateString(now);
}

/**
 * Checks whether a submission at `submittedAt` is past the day-before cutoff
 * (default 18:00 IST on the day prior to `shiftDate`).
 */
export function isDemandAfterCutoff(
  shiftDateYmd: string,
  cutoffIstHhmm: string,
  submittedAt: Date = new Date(),
): boolean {
  if (!isValidYmdDate(shiftDateYmd) || !isValidHhmmTime(cutoffIstHhmm)) return true;
  const [y, m, d] = shiftDateYmd.split('-').map(Number);
  const shiftDayUtc = new Date(Date.UTC(y, m - 1, d));
  shiftDayUtc.setUTCDate(shiftDayUtc.getUTCDate() - 1);
  const prevDayYmd = shiftDayUtc.toISOString().slice(0, 10);
  const cutoffUtc = new Date(`${prevDayYmd}T${cutoffIstHhmm}:00+05:30`);
  return submittedAt.getTime() > cutoffUtc.getTime();
}

export function formatInrFromPaise(paise: number): string {
  const inr = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(inr);
}
