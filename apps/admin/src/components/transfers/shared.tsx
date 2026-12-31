import { Badge } from '@/components/ui/primitives';
import type { StockTransferStatus, TransferTaxTreatment } from '@/lib/api-client';

export const STATUS_LABEL: Record<StockTransferStatus, string> = {
    REQUESTED: 'Requested',
    APPROVED: 'Approved (stock held)',
    REJECTED: 'Rejected',
    CANCELLED: 'Cancelled',
    IN_TRANSIT: 'In transit',
    PARTIALLY_RECEIVED: 'Partly received',
    RECEIVED: 'Received',
    CLOSED: 'Closed',
};

const STATUS_VARIANT: Record<StockTransferStatus, 'neutral' | 'trust' | 'warning' | 'danger' | 'accent'> = {
    REQUESTED: 'warning',
    APPROVED: 'accent',
    REJECTED: 'neutral',
    CANCELLED: 'neutral',
    IN_TRANSIT: 'accent',
    PARTIALLY_RECEIVED: 'warning',
    RECEIVED: 'trust',
    CLOSED: 'neutral',
};

export function TransferStatusBadge({ status }: { status: StockTransferStatus }) {
    return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

export const TAX_LABEL: Record<TransferTaxTreatment, string> = {
    SAME_REGISTRATION: 'Same GST registration',
    DISTINCT_REGISTRATIONS: 'Different GST registrations (may be a taxable supply)',
    NOT_DETERMINED: 'Not determined: a warehouse has no GST registration linked',
};

export const fmtDateTime = (s: string | null) =>
    s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';

export function Notice({ notice }: { notice: { type: 'ok' | 'err'; msg: string } | null }) {
    if (!notice) return null;
    return (
        <div
            role={notice.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}
        >
            {notice.msg}
        </div>
    );
}
