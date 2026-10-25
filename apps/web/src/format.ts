export function usd(value: string | number) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `$${value}`;
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function compactUsd(value: string | number) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `$${value}`;
  const abs = Math.abs(amount);
  if (abs >= 1000) {
    const thousands = amount / 1000;
    const digits = abs >= 10000 || Number.isInteger(thousands) ? 0 : 1;
    return `$${thousands.toFixed(digits)}k`;
  }
  return `$${Math.round(amount)}`;
}

export function shortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
