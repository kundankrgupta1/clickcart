import { StockTransferStatus as S, TransferDocumentType, TransferTaxTreatment } from '../../database/entities';

/** Allowed status changes (BR-TRF-001). */
export const TRANSFER_TRANSITIONS: Record<S, S[]> = {
  [S.REQUESTED]: [S.APPROVED, S.REJECTED, S.CANCELLED],
  [S.APPROVED]: [S.IN_TRANSIT, S.CANCELLED],
  [S.IN_TRANSIT]: [S.PARTIALLY_RECEIVED, S.RECEIVED, S.CLOSED],
  [S.PARTIALLY_RECEIVED]: [S.PARTIALLY_RECEIVED, S.RECEIVED, S.CLOSED],
  [S.REJECTED]: [],
  [S.CANCELLED]: [],
  [S.RECEIVED]: [],
  [S.CLOSED]: [],
};

export function canMove(from: S, to: S): boolean {
  return TRANSFER_TRANSITIONS[from].includes(to);
}

/**
 * GST position of a transfer from the two warehouses' registrations (BR-TRF-003). The system only
 * classifies; the documents and any tax are the business's, checked by its tax professional.
 */
export function transferTaxTreatment(sourceRegistrationId: string | null, destinationRegistrationId: string | null): TransferTaxTreatment {
  if (!sourceRegistrationId || !destinationRegistrationId) return TransferTaxTreatment.NOT_DETERMINED;
  return sourceRegistrationId === destinationRegistrationId
    ? TransferTaxTreatment.SAME_REGISTRATION
    : TransferTaxTreatment.DISTINCT_REGISTRATIONS;
}

export interface DispatchDocuments {
  documentType?: TransferDocumentType | null;
  documentNumber?: string | null;
  acknowledgeTaxNotDetermined?: boolean;
}

/** What blocks dispatch for the given treatment and documents. Empty = may dispatch. */
export function dispatchProblems(treatment: TransferTaxTreatment, docs: DispatchDocuments): string[] {
  const out: string[] = [];
  if (!docs.documentType) out.push('Choose the document issued for this movement (delivery challan or tax invoice)');
  if (!docs.documentNumber?.trim()) out.push('Enter the number of the document issued');
  if (treatment === TransferTaxTreatment.DISTINCT_REGISTRATIONS && docs.documentType && docs.documentType !== TransferDocumentType.TAX_INVOICE) {
    out.push('The warehouses are under different GST registrations: a transfer between them may be a taxable supply, so record the tax invoice issued');
  }
  if (treatment === TransferTaxTreatment.NOT_DETERMINED && !docs.acknowledgeTaxNotDetermined) {
    out.push('A warehouse on this transfer has no GST registration linked, so its tax treatment is not determined. Confirm that you have checked the documents needed');
  }
  return out;
}

export interface ItemCounts {
  dispatchedQty: number;
  receivedQty: number;
  damagedQty: number;
  shortQty: number;
}

/** Units dispatched and not yet accounted for at the destination. */
export function outstanding(i: ItemCounts): number {
  return i.dispatchedQty - i.receivedQty - i.damagedQty - i.shortQty;
}

/** Status after a receipt: RECEIVED when nothing is outstanding. */
export function statusAfterReceipt(items: ItemCounts[]): S {
  return items.every((i) => outstanding(i) === 0) ? S.RECEIVED : S.PARTIALLY_RECEIVED;
}
