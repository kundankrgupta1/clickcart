/**
 * Warehouse working calendar (FR-WHS-001). Pure functions; all times are Indian Standard Time
 * (UTC+05:30, no daylight saving), which is how warehouse hours and cut-offs are entered.
 */
export interface WarehouseCalendar {
  /** ISO weekdays: 1 = Monday … 7 = Sunday. */
  workingDays: number[];
  /** HH:MM or HH:MM:SS. */
  orderCutoff: string;
  opensAt?: string;
  closesAt?: string;
  /** Working days from the start of processing to hand-over. */
  prepDays: number;
  /** YYYY-MM-DD dates the warehouse is closed. */
  holidays: Iterable<string>;
}

const IST_OFFSET_MINUTES = 330;
/** Stop searching for a working day after this many calendar days (a warehouse closed for longer has no date). */
export const CALENDAR_SEARCH_DAYS = 60;

export function minutesOf(time: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!m) throw new Error(`Invalid time ${time}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Invalid time ${time}`);
  return h * 60 + min;
}

/** The Indian calendar date, ISO weekday and minute of the day for an instant. */
export function indiaClock(at: Date): { date: string; weekday: number; minutes: number } {
  const ist = new Date(at.getTime() + IST_OFFSET_MINUTES * 60_000);
  const day = ist.getUTCDay();
  return {
    date: ist.toISOString().slice(0, 10),
    weekday: day === 0 ? 7 : day,
    minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function isWorkingDay(cal: WarehouseCalendar, date: string, holidays = new Set(cal.holidays)): boolean {
  return cal.workingDays.includes(weekdayOf(date)) && !holidays.has(date);
}

function nextWorkingDay(cal: WarehouseCalendar, from: string, holidays: Set<string>, includeFrom: boolean): string | null {
  for (let i = includeFrom ? 0 : 1; i <= CALENDAR_SEARCH_DAYS; i++) {
    const d = addDays(from, i);
    if (isWorkingDay(cal, d, holidays)) return d;
  }
  return null;
}

/**
 * When an order placed at `at` starts processing: today if today is a working day and the
 * cut-off has not passed, otherwise the next working day. Null if the warehouse has no working
 * day in the next CALENDAR_SEARCH_DAYS days.
 */
export function processingStartDate(cal: WarehouseCalendar, at: Date): string | null {
  const holidays = new Set(cal.holidays);
  const now = indiaClock(at);
  const beforeCutoff = now.minutes < minutesOf(cal.orderCutoff);
  if (beforeCutoff && isWorkingDay(cal, now.date, holidays)) return now.date;
  return nextWorkingDay(cal, now.date, holidays, false);
}

/** The working day the parcel is ready for the courier: processing start + prepDays working days. */
export function dispatchReadyDate(cal: WarehouseCalendar, at: Date): string | null {
  const holidays = new Set(cal.holidays);
  let d = processingStartDate(cal, at);
  for (let i = 0; d && i < Math.max(0, Math.trunc(cal.prepDays)); i++) d = nextWorkingDay(cal, d, holidays, false);
  return d;
}

/** Validation for admin input: returns problems, empty when the calendar is usable. */
export function calendarProblems(cal: Partial<WarehouseCalendar>): string[] {
  const out: string[] = [];
  const days = cal.workingDays ?? [];
  if (cal.workingDays !== undefined) {
    if (!days.length) out.push('Choose at least one working day');
    if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) out.push('Working days are 1 (Monday) to 7 (Sunday)');
    if (new Set(days).size !== days.length) out.push('A working day is listed twice');
  }
  const times: Array<[string, string | undefined]> = [
    ['Opening time', cal.opensAt],
    ['Closing time', cal.closesAt],
    ['Order cut-off', cal.orderCutoff],
  ];
  for (const [label, t] of times) {
    if (t === undefined) continue;
    try {
      minutesOf(t);
    } catch {
      out.push(`${label} must be a time such as 14:00`);
    }
  }
  if (cal.opensAt && cal.closesAt && !out.length && minutesOf(cal.opensAt) >= minutesOf(cal.closesAt)) {
    out.push('Closing time must be after opening time');
  }
  if (cal.prepDays !== undefined && (!Number.isInteger(cal.prepDays) || cal.prepDays < 0 || cal.prepDays > 30)) {
    out.push('Preparation time is 0 to 30 working days');
  }
  return out;
}
