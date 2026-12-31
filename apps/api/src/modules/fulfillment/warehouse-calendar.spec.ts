import {
  addDays,
  calendarProblems,
  dispatchReadyDate,
  indiaClock,
  isWorkingDay,
  processingStartDate,
  WarehouseCalendar,
} from './warehouse-calendar';

/** Mon–Sat, cut-off 14:00 IST, 1 day preparation. 2027-01-01 is a Friday. */
const cal = (over: Partial<WarehouseCalendar> = {}): WarehouseCalendar => ({
  workingDays: [1, 2, 3, 4, 5, 6],
  orderCutoff: '14:00',
  prepDays: 1,
  holidays: [],
  ...over,
});
/** An instant given as Indian time. */
const ist = (s: string) => new Date(`${s}+05:30`);

describe('warehouse calendar', () => {
  it('reads Indian date and weekday across the UTC midnight', () => {
    expect(indiaClock(ist('2027-01-01T00:30:00'))).toEqual({ date: '2027-01-01', weekday: 5, minutes: 30 });
    expect(indiaClock(new Date('2026-12-31T20:00:00Z')).date).toBe('2027-01-01');
  });

  it('starts today before the cut-off and tomorrow after it', () => {
    expect(processingStartDate(cal(), ist('2027-01-01T13:59:00'))).toBe('2027-01-01');
    expect(processingStartDate(cal(), ist('2027-01-01T14:00:00'))).toBe('2027-01-02');
  });

  it('skips non-working days and holidays', () => {
    // Saturday after cut-off → Sunday off → Monday
    expect(processingStartDate(cal(), ist('2027-01-02T15:00:00'))).toBe('2027-01-04');
    expect(processingStartDate(cal({ holidays: ['2027-01-04'] }), ist('2027-01-02T15:00:00'))).toBe('2027-01-05');
    // Sunday morning, before the cut-off, still waits for Monday
    expect(processingStartDate(cal(), ist('2027-01-03T09:00:00'))).toBe('2027-01-04');
  });

  it('adds preparation in working days', () => {
    expect(dispatchReadyDate(cal(), ist('2027-01-01T10:00:00'))).toBe('2027-01-02');
    expect(dispatchReadyDate(cal({ prepDays: 2 }), ist('2027-01-01T10:00:00'))).toBe('2027-01-04');
    expect(dispatchReadyDate(cal({ prepDays: 0 }), ist('2027-01-01T10:00:00'))).toBe('2027-01-01');
  });

  it('gives no date when the warehouse never works', () => {
    const closed = cal({ holidays: Array.from({ length: 70 }, (_, i) => addDays('2027-01-01', i)) });
    expect(processingStartDate(closed, ist('2027-01-01T10:00:00'))).toBeNull();
    expect(isWorkingDay(cal(), '2027-01-03')).toBe(false);
  });

  it('validates admin input', () => {
    expect(calendarProblems({ workingDays: [], orderCutoff: '25:00', prepDays: -1 })).toHaveLength(3);
    expect(calendarProblems({ opensAt: '19:00', closesAt: '09:00' })).toEqual(['Closing time must be after opening time']);
    expect(calendarProblems({ workingDays: [1, 2, 3], orderCutoff: '14:00:00', prepDays: 1 })).toEqual([]);
  });
});
