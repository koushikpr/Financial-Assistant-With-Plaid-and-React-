# Cursor Build Plan

## Phase 0 — Foundation
1. Read every file in docs/.
2. Confirm architecture against requirements.
3. Create repository structure.
4. Set up TypeScript, linting, formatting, testing.
5. Set up PostgreSQL and migrations.
6. Implement environment configuration.
7. Implement authentication.
8. Add seed data.

## Phase 1 — Personal MVP
### Milestone 1
- App shell
- Authentication
- Dashboard skeleton
- Database
- Categories

### Milestone 2
- Accounts
- Manual transactions
- CSV import
- Transaction list
- Transaction editing

### Milestone 3
- Categorization engine
- User confirmation flow
- Budgets
- Budget alerts

### Milestone 4
- Savings goals
- Smart allocation preview
- Wishlist
- Affordability calculations
- India transfer tracking
- Subscriptions

### Milestone 5
- AI assistant
- Monthly review
- Dashboard recommendations
- Error handling
- Tests

## Phase 1 acceptance criteria
A user can:
1. Sign in.
2. Add multiple accounts.
3. Import or enter transactions.
4. Categorize transactions.
5. Correct uncertain categories.
6. Set budgets.
7. See remaining budget.
8. Create savings goals.
9. Add wishlist items.
10. Ask whether a purchase is affordable.
11. Track money sent to India.
12. See recurring subscriptions.
13. Receive an end-of-month summary.
14. See actionable recommendations.

## Phase 2 — Private Beta
- Invite friends
- Improved onboarding
- Analytics
- Feedback mechanism
- Bank aggregation integration
- Improved categorization
- Security review
- QA regression suite

## Phase 3 — Production hardening
- Observability
- Performance testing
- Security testing
- Backup/recovery
- Privacy controls
- Data export/delete
- Provider failure handling

## Future
- Desktop Jarvis assistant
- Google Calendar integration
- Apple Watch companion
- Mobile push notifications
- Email receipt ingestion
- Advanced investment tracking
- More financial institutions
- Automated allocation with explicit authorization

## Cursor execution rules
- Do not skip tests for core financial calculations.
- Do not introduce unnecessary dependencies.
- Keep domain logic separate from UI.
- Do not hard-code the owner's personal data into application logic.
- Use environment variables for secrets.
- Build with future multi-user support even though Phase 1 has one primary user.
- After each milestone, run tests and fix failures before continuing.
