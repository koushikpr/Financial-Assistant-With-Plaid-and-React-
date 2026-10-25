import { Prisma } from '@prisma/client';

export function serialize<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, current) => {
      if (current instanceof Prisma.Decimal) return current.toFixed(2);
      if (current instanceof Date) return current.toISOString();
      return current;
    }),
  ) as T;
}

export function asMoney(value: { toFixed?: (digits: number) => string } | string | number | null | undefined): string {
  if (value === null || value === undefined) return '0.00';
  if (typeof value === 'string') return Number(value).toFixed(2);
  if (typeof value === 'number') return value.toFixed(2);
  return value.toFixed?.(2) ?? '0.00';
}

export function parseDate(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00.000Z`);
  }
  return new Date(value);
}
