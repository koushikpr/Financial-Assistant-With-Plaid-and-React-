import { describe, expect, it } from 'vitest';
import { isCreditCardPayment } from './card-payments.js';

describe('isCreditCardPayment', () => {
  it.each([
    'DISCOVER CAP ONE CRCARDPMT CA09DB318F59863 WEB ID: 9541719375',
    'DISCOVER E-PAYMENT 4924 WEB ID: 2510020270',
    'CHASE CREDIT CRD AUTOPAY PPD ID: 4760039224',
    'Payment Thank You-Mobile',
    'Payment Thank You - Web',
    'AUTOMATIC PAYMENT - THANK YOU',
    'AMEX EPAYMENT ACH PMT',
    'CAPITAL ONE MOBILE PMT',
    'APPLECARD GSBANK PAYMENT',
  ])('recognizes %s', (merchant) => {
    expect(isCreditCardPayment(merchant)).toBe(true);
  });

  it.each([
    'GEICO AUTOPAY',
    'COMCAST E-PAYMENT',
    'CHASE QUICKPAY ZELLE PAYMENT',
    'Amazon',
    'Discover Cafe',
    'Payroll Payment',
  ])('leaves %s alone', (merchant) => {
    expect(isCreditCardPayment(merchant)).toBe(false);
  });

  it('checks the raw description too', () => {
    expect(isCreditCardPayment('Discover', 'DISCOVER E-PAYMENT 4924')).toBe(true);
  });
});
