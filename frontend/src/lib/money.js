const format = (digits) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: digits, maximumFractionDigits: digits });
const whole = format(0);
const withPaise = format(2);
export const formatRupees = (paise) => (paise % 100 ? withPaise : whole).format(paise / 100);

// "19.99" -> 1999. Uses text, because 19.99 * 100 is 1998.9999999999998 in JavaScript.
export function parseRupees(text) {
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(String(text ?? '').trim().replace(/,/g, ''));
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}
export const toRupeeText = (paise) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));
