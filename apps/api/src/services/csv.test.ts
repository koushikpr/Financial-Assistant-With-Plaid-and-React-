import { describe, expect, it } from 'vitest';
import { parseTransactionCsv } from './csv.js';

describe('parseTransactionCsv', () => {
  it('parses valid rows and reports per-row errors', () => {
    const csv = [
      'date,amount,merchant,description',
      '2026-09-01,12.50,Coffee Shop,latte',
      'not-a-date,5.00,Bad Date,x',
      '2026-09-02,abc,Bad Amount,x',
    ].join('\n');
    const result = parseTransactionCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.merchant).toBe('Coffee Shop');
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: 'Invalid date' }),
        expect.objectContaining({ message: 'Invalid amount' }),
      ]),
    );
  });

  it('rejects missing required columns', () => {
    expect(() => parseTransactionCsv('foo,bar\n1,2')).toThrow(/missing required columns/i);
  });

  it('rejects binary content', () => {
    expect(() => parseTransactionCsv('date,amount,merchant\n\0')).toThrow(/binary/i);
  });
});
