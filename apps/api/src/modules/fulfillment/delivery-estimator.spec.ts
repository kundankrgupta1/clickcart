import { addCourierDays, estimateDeliveryWindow, EstimateInput, windowLabel } from './delivery-estimator';

// 2026-12-31 is a Thursday. 04:30Z = 10:00 in India; 09:30Z = 15:00.
const morning = new Date('2026-12-31T04:30:00Z');
const afternoon = new Date('2026-12-31T09:30:00Z');
const MON_SAT = [1, 2, 3, 4, 5, 6];
const base = (over: Partial<EstimateInput> = {}): EstimateInput => ({
  at: morning,
  calendar: { workingDays: MON_SAT, orderCutoff: '14:00', prepDays: 1, holidays: [] },
  productPrepDays: 1,
  pickupDays: MON_SAT,
  courierDays: MON_SAT,
  transitDaysMin: 2,
  transitDaysMax: 3,
  bufferDays: 0,
  ...over,
});

describe('Delivery estimate from the business calendar', () => {
  it('before the cut-off: processing today, ready tomorrow, transit counted in courier days (Sunday skipped)', () => {
    expect(estimateDeliveryWindow(base())).toEqual({
      dispatchDate: '2027-01-01',
      pickupDate: '2027-01-01',
      deliveryStartDate: '2027-01-04', // Sat 2, (Sun 3 skipped), Mon 4
      deliveryEndDate: '2027-01-05',
      prepDays: 1,
      minDays: 4,
      maxDays: 5,
    });
  });

  it('after the cut-off processing starts the next working day', () => {
    expect(estimateDeliveryWindow(base({ at: afternoon }))).toMatchObject({ dispatchDate: '2027-01-02', deliveryStartDate: '2027-01-05', deliveryEndDate: '2027-01-06' });
  });

  it('skips warehouse holidays', () => {
    const w = estimateDeliveryWindow(base({ calendar: { workingDays: MON_SAT, orderCutoff: '14:00', prepDays: 1, holidays: ['2027-01-01'] } }));
    expect(w).toMatchObject({ dispatchDate: '2027-01-02', pickupDate: '2027-01-02' });
  });

  it('uses the longer preparation time, not warehouse plus product', () => {
    const w = estimateDeliveryWindow(base({ productPrepDays: 2 }));
    expect(w).toMatchObject({ prepDays: 2, dispatchDate: '2027-01-02' });
    expect(estimateDeliveryWindow(base({ productPrepDays: 0 }))!.prepDays).toBe(1);
  });

  it('waits for a courier pickup day the warehouse is open', () => {
    // Pickups on Mon, Wed, Fri only; ready Sat 2 → picked up Mon 4.
    expect(estimateDeliveryWindow(base({ at: afternoon, pickupDays: [1, 3, 5] }))).toMatchObject({ dispatchDate: '2027-01-02', pickupDate: '2027-01-04', deliveryStartDate: '2027-01-06' });
  });

  it('adds the buffer to the end of the window only', () => {
    expect(estimateDeliveryWindow(base({ bufferDays: 1 }))).toMatchObject({ deliveryStartDate: '2027-01-04', deliveryEndDate: '2027-01-06' });
  });

  it('can be ready the same day with no preparation time', () => {
    const w = estimateDeliveryWindow(base({ calendar: { workingDays: MON_SAT, orderCutoff: '14:00', prepDays: 0, holidays: [] }, productPrepDays: 0, transitDaysMin: 1, transitDaysMax: 1 }));
    expect(w).toMatchObject({ dispatchDate: '2026-12-31', pickupDate: '2026-12-31', deliveryStartDate: '2027-01-01', deliveryEndDate: '2027-01-01', minDays: 1, maxDays: 1 });
    expect(windowLabel(w!)).toBe('1 day');
  });

  it('gives no date when no pickup or delivery day exists', () => {
    expect(estimateDeliveryWindow(base({ pickupDays: [] }))).toBeNull();
    expect(estimateDeliveryWindow(base({ courierDays: [] }))).toBeNull();
    expect(estimateDeliveryWindow(base({ pickupDays: [7] }))).toBeNull(); // pickups only on Sunday, warehouse closed Sunday
  });

  it('counts courier days', () => {
    expect(addCourierDays('2027-01-02', 1, MON_SAT)).toBe('2027-01-04');
    expect(addCourierDays('2027-01-03', 0, MON_SAT)).toBe('2027-01-04');
    expect(windowLabel({ minDays: 3, maxDays: 5 })).toBe('3-5 days');
  });
});
