/**
 * Opens Razorpay Checkout for a server-created Razorpay order and resolves with the three
 * values the API verifies (order id, payment id, signature). Rejects with
 * PaymentDismissedError when the customer closes the window without paying.
 */
const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

export interface RazorpaySuccess {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export class PaymentDismissedError extends Error {
  constructor() {
    super('Payment was not completed.');
  }
}

type RazorpayCtor = new (options: Record<string, unknown>) => {
  open(): void;
  on(event: string, cb: (resp: { error?: { description?: string } }) => void): void;
};

let loading: Promise<RazorpayCtor> | null = null;

function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = SCRIPT_URL;
      el.async = true;
      el.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('Payment window failed to load')));
      el.onerror = () => {
        loading = null;
        reject(new Error('Could not reach the payment service. Check your connection and try again.'));
      };
      document.body.appendChild(el);
    });
  }
  return loading;
}

export async function openRazorpayCheckout(opts: {
  keyId: string;
  razorpayOrderId: string;
  amount: number;
  currency: string;
  orderNumber: string;
  customer: { name: string; email: string; phone?: string };
}): Promise<RazorpaySuccess> {
  const Razorpay = await loadRazorpay();
  return new Promise<RazorpaySuccess>((resolve, reject) => {
    const rzp = new Razorpay({
      key: opts.keyId,
      order_id: opts.razorpayOrderId,
      amount: opts.amount,
      currency: opts.currency,
      name: 'Clickcart',
      description: `Order ${opts.orderNumber}`,
      prefill: { name: opts.customer.name, email: opts.customer.email, contact: opts.customer.phone },
      handler: (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
        resolve({
          razorpayOrderId: resp.razorpay_order_id,
          razorpayPaymentId: resp.razorpay_payment_id,
          razorpaySignature: resp.razorpay_signature,
        }),
      modal: { ondismiss: () => reject(new PaymentDismissedError()) },
    });
    rzp.on('payment.failed', () => {
      // Razorpay keeps the window open so the customer can retry; nothing to do here.
    });
    rzp.open();
  });
}
