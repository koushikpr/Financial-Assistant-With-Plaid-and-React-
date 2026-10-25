/** Payload the iOS WidgetKit extension reads from the App Group. */
export function toIosWidgetPayload(widgets: {
  netWorth?: { netWorth: string };
  emergencyFund?: { name: string; allocated: string; target: string } | null;
  budgetHealth?: Array<{ categoryName: string; spent: string; limitAmount: string }>;
  recommendations?: Array<{ title: string }>;
  accounts?: Array<{ labeledItem?: { itemName: string; label: string } | null }>;
}) {
  const budget = widgets.budgetHealth?.[0];
  const labeled = widgets.accounts?.find((account) => account.labeledItem)?.labeledItem;
  return {
    netWorth: widgets.netWorth?.netWorth ?? '0.00',
    emergency: widgets.emergencyFund
      ? `${widgets.emergencyFund.name} ${widgets.emergencyFund.allocated}/${widgets.emergencyFund.target}`
      : 'No emergency fund',
    budget: budget ? `${budget.categoryName} ${budget.spent}/${budget.limitAmount}` : 'No budgets',
    wishlist: labeled ? `${labeled.itemName} ${labeled.label}` : 'Wishlist empty',
    recommendation: widgets.recommendations?.[0]?.title ?? 'On track',
  };
}
