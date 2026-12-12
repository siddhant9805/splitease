// Converts a rupee string like "450.50" into integer paise (45050).
// Returns null if the input is not a valid amount. No floating point math is used.
export function toPaise(input) {
  const s = String(input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [rupees, decimals = ''] = s.split('.');
  return Number(rupees) * 100 + Number(decimals.padEnd(2, '0'));
}

// Converts integer paise (45050) into a display string like "₹450.50".
export function formatMoney(paise) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100).toLocaleString('en-IN');
  const rest = String(abs % 100).padStart(2, '0');
  return `${sign}₹${rupees}.${rest}`;
}