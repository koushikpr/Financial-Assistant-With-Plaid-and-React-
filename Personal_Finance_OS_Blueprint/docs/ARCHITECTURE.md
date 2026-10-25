# Architecture

## Goal
One product experience with modular backend services, allowing web, mobile, and future desktop clients to share the same financial logic.

## Logical layers
### Clients
- Web app
- React Native/Expo mobile app
- Future desktop assistant
- Future Apple Watch companion

### Backend
- Auth service
- Financial data service
- Transaction categorization service
- Budget/savings engine
- Wishlist engine
- Subscription detector
- AI orchestration layer
- Integration adapters
- Notification service

### Storage
PostgreSQL as the system of record.

Optional local/offline storage can be added to clients, but PostgreSQL remains authoritative after synchronization.

## Integration abstraction
Create interfaces/adapters rather than coupling the application directly to one bank provider.

Example:
BankProvider
- connectAccount()
- refreshAccounts()
- fetchTransactions()
- fetchBalances()
- disconnect()

This allows Plaid or another provider to be introduced later without rewriting the financial domain.

## AI abstraction
Create an AI provider interface so the application is not tied to one model vendor.

AI capabilities:
- transaction categorization
- explanation
- anomaly detection
- budget recommendations
- affordability analysis
- monthly review generation
- conversational Q&A

## Deployment
Everything should be Docker-compatible.

Development:
- frontend
- backend
- PostgreSQL
- optional local AI mock/provider

Do not store database state inside container images.
