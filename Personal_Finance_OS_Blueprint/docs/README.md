# Personal Finance OS — Build Blueprint

## Purpose
A private-first personal finance application that combines expense tracking, budgeting, savings goals, wishlist planning, subscription awareness, and AI-powered financial guidance.

## Phase 1
Personal MVP for the owner, with architecture ready for a small private beta.

### Core
- Dashboard with income, spending, available money, savings progress, and alerts
- Multiple financial accounts
- Transaction ingestion via manual entry and CSV
- Automatic transaction categorization
- Editable categories and rules
- Category budgets
- Savings goals with Low / Medium / High priority
- Smart surplus/savings allocation
- Wishlist with affordability analysis
- India transfer tracking
- Subscription tracking
- AI financial assistant
- Transaction clarification prompts
- Monthly financial review

## Product principles
1. Privacy first.
2. Never store bank credentials.
3. Never move money without explicit authorization.
4. AI recommends; the user approves.
5. Explain every important financial recommendation.
6. Keep the UI simple enough to understand in seconds.
7. Build modularly so bank integrations, desktop, web, and Apple Watch can be added later.

## Important implementation note
Do not bake persistent data into Docker images. Use a proper database with persistent storage. The architecture should allow local development and a hosted PostgreSQL deployment later.

## Suggested initial stack
- Web: React + TypeScript
- Mobile: React Native + Expo
- Desktop future: Electron/Tauri-compatible architecture
- Backend: TypeScript API
- Database: PostgreSQL
- ORM: Prisma or equivalent
- Auth: secure email/OAuth authentication
- AI: provider abstraction so the model can be changed
- Bank connectivity: provider abstraction, e.g. Plaid, added after the local MVP
- Deployment: Docker-compatible

## Build rule
Read all files in `docs/` before implementing. Treat the documents as the source of truth.
