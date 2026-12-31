export type SupportedCurrency = 'INR';

export function formatMoney(paiseInr: number): string {
  const rupees = paiseInr / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}
