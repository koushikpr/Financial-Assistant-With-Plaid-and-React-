/** Category for money moved to pay off a credit card. Not spending, not income. */
export const CREDIT_CARD_PAYMENT_CATEGORY = 'Credit Card Payment';

const CARD_ISSUERS =
  '(discover|amex|american express|citi ?card|citibank card|capital one|cap one|barclaycard|barclays|synchrony|apple ?card|applecard|gsbank|wf credit card|chase card|bank of america card|bofa card)';

const PATTERNS: RegExp[] = [
  // Bank-side ACH descriptors: "CAP ONE CRCARDPMT", "CR CARD PMT".
  /\bcr\s?card\s?pmt\b|\bcrcardpmt\b/,
  // "CHASE CREDIT CRD AUTOPAY", "CREDIT CARD PAYMENT".
  /\bcredit\s+(crd|card)\b.*\b(autopay|auto pay|payment|pymt|pmt|epay)\b/,
  // "DISCOVER E-PAYMENT", "AMEX EPAYMENT", "CAPITAL ONE MOBILE PMT", "APPLECARD GSBANK PAYMENT".
  new RegExp(`\\b${CARD_ISSUERS}\\b.*\\b(e-?payment|epay|autopay|auto pay|payment|pymt|pmt)\\b`),
  // Card-side credits: "Payment Thank You-Mobile", "AUTOMATIC PAYMENT - THANK YOU".
  /^(automatic\s+|mobile\s+|online\s+)?payment\s*-?\s*(received\s*-?\s*)?thank\s*you/,
];

/**
 * True when a transaction is a credit card payment: paying the card from a bank account, or the
 * matching "Payment Thank You" credit on the card. These are transfers between your own accounts.
 *
 * @param merchant - Transaction merchant
 * @param description - Raw bank description, when different
 */
export function isCreditCardPayment(merchant: string, description?: string | null): boolean {
  const texts = [merchant, description ?? ''].map((text) => text.toLowerCase().replace(/\s+/g, ' ').trim());
  return texts.some((text) => text.length > 0 && PATTERNS.some((pattern) => pattern.test(text)));
}
