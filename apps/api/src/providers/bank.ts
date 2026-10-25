export interface BankAccountSnapshot {
  externalAccountId: string;
  name: string;
  officialName?: string | null;
  type: string;
  subtype?: string | null;
  currency: string;
  currentBalance: string;
  availableBalance: string | null;
}

export interface BankTransactionSnapshot {
  externalTransactionId: string;
  externalAccountId: string;
  merchant: string;
  description?: string | null;
  amount: string;
  date: string;
  transactionType: 'expense' | 'income' | 'transfer' | 'refund';
  currency?: string;
}

export interface BankProvider {
  connectAccount(userId: string): Promise<{ connectionId: string }>;
  refreshAccounts(connectionId: string): Promise<BankAccountSnapshot[]>;
  fetchTransactions(connectionId: string): Promise<BankTransactionSnapshot[]>;
  fetchBalances(connectionId: string): Promise<BankAccountSnapshot[]>;
  disconnect(connectionId: string): Promise<void>;
}

export class StubBankProvider implements BankProvider {
  async connectAccount(_userId: string): Promise<{ connectionId: string }> {
    throw Object.assign(new Error('Bank aggregation is not enabled in Phase 1'), { statusCode: 501 });
  }
  async refreshAccounts(_connectionId: string): Promise<BankAccountSnapshot[]> {
    throw Object.assign(new Error('Bank aggregation is not enabled in Phase 1'), { statusCode: 501 });
  }
  async fetchTransactions(_connectionId: string): Promise<BankTransactionSnapshot[]> {
    throw Object.assign(new Error('Bank aggregation is not enabled in Phase 1'), { statusCode: 501 });
  }
  async fetchBalances(_connectionId: string): Promise<BankAccountSnapshot[]> {
    throw Object.assign(new Error('Bank aggregation is not enabled in Phase 1'), { statusCode: 501 });
  }
  async disconnect(_connectionId: string): Promise<void> {
    throw Object.assign(new Error('Bank aggregation is not enabled in Phase 1'), { statusCode: 501 });
  }
}

export const bankProvider: BankProvider = new StubBankProvider();
