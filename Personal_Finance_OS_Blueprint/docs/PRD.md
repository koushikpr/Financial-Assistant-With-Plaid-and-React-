# Product Requirements Document

## 1. Vision
Build a personal financial operating system that does more than report spending. It should help the user understand where money went, decide what to do with remaining money, reach savings goals, and determine whether discretionary purchases are affordable.

## 2. Users
### Phase 1
One primary user.

### Phase 1.5 / Private Beta
A small group of friends invited to test the application.

### Later
A broader consumer product may be considered only after privacy, security, accuracy, UX, and reliability are proven.

## 3. Core entities
- User
- Financial institution
- Account
- Transaction
- Category
- Budget
- Savings goal
- Allocation
- Wishlist item
- Subscription
- Transfer
- Monthly review
- AI conversation/message
- Notification
- Audit event

## 4. Categories
Provide sensible defaults, but never hard-code the category system.

Initial examples:
- Groceries
- Bills & Utilities
- Subscriptions
- Rent
- Amazon / Shopping
- Money sent to India
- Dining
- Transportation
- Entertainment
- Healthcare
- Other

Users can create, rename, merge, archive, and reassign categories.

## 5. Accounts
Support multiple accounts/cards from the beginning.

Examples:
- Checking
- Savings
- Credit card
- Other

An account must have:
- Name
- Institution
- Type
- Currency
- Current balance
- Available balance when provided
- Connection status
- Last synchronized timestamp

## 6. Transactions
Each transaction should support:
- Amount
- Currency
- Date/time
- Merchant/payee
- Account
- Transaction type
- Category
- Confidence score
- Notes
- User confirmation status
- Source
- External transaction ID when applicable

### Categorization
Use a layered approach:
1. Existing user-confirmed merchant/category mapping
2. Deterministic normalization/rules for high-confidence cases
3. ML/AI classification for ambiguous cases
4. Ask the user when confidence is below the configured threshold

Do not make regex the primary intelligence layer.

### Clarification flow
If a transaction is uncertain:
> “I found a $47.82 transaction at XYZ on September 6. What was this for?”

User can select a category or create one. The system learns the merchant/category preference.

## 7. Budgets
Support monthly category budgets.

Display:
- Budget
- Spent
- Remaining
- Percentage used
- Projected month-end spending
- Status

Suggested statuses:
- Healthy
- Watch
- Near limit
- Over budget

Default alerts can occur around 80%, 100%, and projected-over-budget thresholds, all configurable.

## 8. Rent / fixed expenses
Fixed expenses are editable.

Phase 1 may have rent set to $0, but the UI must not assume rent is always zero.

## 9. Savings goals
Goals have:
- Name
- Target amount
- Current amount
- Target date
- Priority: Low / Medium / High
- Funding status
- Optional monthly contribution target

Examples:
- Emergency fund
- Travel
- House
- Wedding
- Personal purchase

## 10. Smart Allocation Engine
This is a core differentiator.

After calculating income minus required spending and planned savings, the system can identify surplus money.

Example:
> “You are $100 under your grocery budget this month. Based on your current plan, you can move $100 toward savings without affecting your other goals.”

Possible actions:
- Move to savings goal
- Move to a selected account
- Allocate to wishlist item
- Keep unallocated
- Create a custom allocation

The system must show the financial impact before action.

### Money movement
The application must never autonomously transfer money in Phase 1.
Future bank-transfer functionality requires explicit user authorization and appropriate provider capabilities.

## 11. Wishlist
Users can add:
- Item
- Estimated/current price
- Category
- Priority
- Desired purchase date
- Notes

Example categories:
- House
- Personal
- Hobby
- Travel
- Electronics

The app calculates whether a purchase is affordable without breaking planned goals.

Example:
> “You can afford this $180 purchase and still remain on track for your September savings target.”

If not:
> “Buying this now would put your savings goal approximately 9 days behind schedule.”

## 12. Money sent to India
Treat this as a first-class transfer type/category.

Track:
- Amount sent
- Date
- Destination
- Exchange rate when available
- USD amount
- INR amount
- Service/provider
- Fees
- Monthly/yearly totals

Do not mix transfers with ordinary spending in analytical totals unless explicitly requested.

## 13. Subscriptions
Detect recurring transactions and allow users to confirm:
- Subscription name
- Merchant
- Amount
- Frequency
- Next expected charge
- Category
- Status

Future enhancement: cancellation links/instructions where reliably available.

## 14. Amazon / shopping
Phase 1 supports categorizing Amazon transactions.

Future integrations may import order data, but only with explicit authorization and an available supported API/integration. Do not scrape credentials or private pages.

## 15. Dashboard
Primary dashboard should answer:
1. How much money do I have?
2. How much have I spent?
3. What is left?
4. Am I on track?
5. What needs attention?
6. How much am I saving?
7. What can I safely spend?

Suggested components:
- Available money
- Monthly income
- Monthly spending
- Savings progress
- Budget status
- Upcoming bills/subscriptions
- Recent transactions
- Smart recommendations
- Wishlist affordability
- Quick add transaction

## 16. AI Financial Assistant
Natural-language questions such as:
- “Why did I spend more this month?”
- “How much did I spend on groceries?”
- “Can I buy this?”
- “What can I cut?”
- “How much can I safely save this month?”
- “What changed compared with last month?”

AI must use actual application data and clearly distinguish facts from estimates.

Never invent transactions, balances, or financial facts.

## 17. Monthly review
At month-end:
- Income summary
- Spending summary
- Category changes
- Budget wins
- Budget overruns
- Savings achieved
- Subscription changes
- Money sent to India
- Wishlist purchases
- Suggested next-month adjustments

## 18. Privacy and security
- Never collect bank passwords directly.
- Bank credentials must remain with the financial institution/provider.
- Encrypt sensitive data in transit and at rest where applicable.
- Use least-privilege access.
- Keep audit logs for sensitive actions.
- Require confirmation for financial actions.
- Separate AI access from unnecessary sensitive fields.
- Provide account/data deletion capability.
