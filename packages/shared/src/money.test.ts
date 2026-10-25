import { describe, expect, it } from 'vitest';
import { add, divide, money, moneyString, subtract } from './money.js';

describe('money', () => {
  it('never uses binary float rounding for common cents', () => {
    expect(moneyString(add('0.10', '0.20'))).toBe('0.30');
    expect(moneyString(subtract('10.00', '3.33'))).toBe('6.67');
  });

  it('rejects division by zero', () => {
    expect(() => divide('10', '0')).toThrow('Division by zero');
  });

  it('parses decimal strings exactly', () => {
    expect(money('19.99').toFixed(2)).toBe('19.99');
  });
});
