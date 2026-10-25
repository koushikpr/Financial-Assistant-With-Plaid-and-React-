import { parse } from 'csv-parse/sync';

export interface CsvRowError {
  row: number;
  message: string;
}

export interface ParsedCsvRow {
  row: number;
  date: string;
  amount: string;
  merchant: string;
  description?: string;
  accountName?: string;
  type?: string;
}

const REQUIRED = ['date', 'amount', 'merchant'];

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

export function parseTransactionCsv(content: string): { rows: ParsedCsvRow[]; errors: CsvRowError[] } {
  if (content.includes('\0')) {
    throw Object.assign(new Error('Invalid CSV: binary content is not allowed'), { statusCode: 400 });
  }
  let records: Record<string, string>[];
  try {
    records = parse(content, {
      columns: (headers: string[]) => headers.map(normalizeHeader),
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });
  } catch (error) {
    throw Object.assign(new Error(`Invalid CSV: ${(error as Error).message}`), { statusCode: 400 });
  }

  const headerKeys = records[0] ? Object.keys(records[0]) : [];
  const missing = REQUIRED.filter((key) => !headerKeys.includes(key));
  if (missing.length) {
    throw Object.assign(new Error(`CSV is missing required columns: ${missing.join(', ')}`), {
      statusCode: 400,
    });
  }

  const rows: ParsedCsvRow[] = [];
  const errors: CsvRowError[] = [];
  records.forEach((record, index) => {
    const row = index + 2;
    const date = record.date ?? '';
    const amount = record.amount ?? '';
    const merchant = record.merchant ?? '';
    if (!date || Number.isNaN(Date.parse(date))) {
      errors.push({ row, message: 'Invalid date' });
      return;
    }
    if (!/^-?\d+(\.\d{1,4})?$/.test(amount)) {
      errors.push({ row, message: 'Invalid amount' });
      return;
    }
    if (!merchant) {
      errors.push({ row, message: 'Merchant is required' });
      return;
    }
    rows.push({
      row,
      date,
      amount,
      merchant,
      description: record.description,
      accountName: record.account ?? record.account_name,
      type: record.type ?? record.transaction_type,
    });
  });
  return { rows, errors };
}
