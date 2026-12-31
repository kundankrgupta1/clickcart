import { StockTransferStatus as S, TransferDocumentType as D, TransferTaxTreatment as T } from '../../database/entities';
import { stableJson } from './stock-operations.service';
import { canMove, dispatchProblems, outstanding, statusAfterReceipt, transferTaxTreatment } from './transfer-rules';

describe('stock transfer rules', () => {
  it('allows only the documented workflow', () => {
    expect(canMove(S.REQUESTED, S.APPROVED)).toBe(true);
    expect(canMove(S.REQUESTED, S.IN_TRANSIT)).toBe(false); // must be approved (stock reserved) first
    expect(canMove(S.APPROVED, S.IN_TRANSIT)).toBe(true);
    expect(canMove(S.IN_TRANSIT, S.CANCELLED)).toBe(false); // goods are on the road
    expect(canMove(S.PARTIALLY_RECEIVED, S.PARTIALLY_RECEIVED)).toBe(true);
    for (const end of [S.RECEIVED, S.CLOSED, S.CANCELLED, S.REJECTED]) {
      expect(Object.values(S).some((to) => canMove(end, to))).toBe(false);
    }
  });

  it('classifies GST treatment from the registrations', () => {
    expect(transferTaxTreatment('a', 'a')).toBe(T.SAME_REGISTRATION);
    expect(transferTaxTreatment('a', 'b')).toBe(T.DISTINCT_REGISTRATIONS);
    expect(transferTaxTreatment(null, 'b')).toBe(T.NOT_DETERMINED);
    expect(transferTaxTreatment(null, null)).toBe(T.NOT_DETERMINED);
  });

  it('never treats a transfer between distinct registrations as a plain challan', () => {
    expect(dispatchProblems(T.DISTINCT_REGISTRATIONS, { documentType: D.DELIVERY_CHALLAN, documentNumber: 'DC-1' })).toHaveLength(1);
    expect(dispatchProblems(T.DISTINCT_REGISTRATIONS, { documentType: D.TAX_INVOICE, documentNumber: 'INV-1' })).toEqual([]);
    expect(dispatchProblems(T.SAME_REGISTRATION, { documentType: D.DELIVERY_CHALLAN, documentNumber: 'DC-1' })).toEqual([]);
  });

  it('needs a document number, and an acknowledgement when treatment is not determined', () => {
    expect(dispatchProblems(T.SAME_REGISTRATION, { documentType: D.DELIVERY_CHALLAN, documentNumber: ' ' })).toHaveLength(1);
    expect(dispatchProblems(T.NOT_DETERMINED, { documentType: D.DELIVERY_CHALLAN, documentNumber: 'DC-1' })).toHaveLength(1);
    expect(
      dispatchProblems(T.NOT_DETERMINED, { documentType: D.DELIVERY_CHALLAN, documentNumber: 'DC-1', acknowledgeTaxNotDetermined: true }),
    ).toEqual([]);
  });

  it('tracks what is still outstanding', () => {
    const a = { dispatchedQty: 10, receivedQty: 6, damagedQty: 1, shortQty: 0 };
    expect(outstanding(a)).toBe(3);
    expect(statusAfterReceipt([a])).toBe(S.PARTIALLY_RECEIVED);
    expect(statusAfterReceipt([{ ...a, receivedQty: 9 }, { dispatchedQty: 0, receivedQty: 0, damagedQty: 0, shortQty: 0 }])).toBe(S.RECEIVED);
  });

  it('hashes requests independent of key order', () => {
    expect(stableJson({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(stableJson({ a: [{ x: 1, y: 2 }], b: 1 }));
    expect(stableJson({ a: 1, b: undefined })).toBe(stableJson({ a: 1 }));
    expect(stableJson({ a: 1 })).not.toBe(stableJson({ a: 2 }));
  });
});
