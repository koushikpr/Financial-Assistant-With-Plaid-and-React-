# API Blueprint

Use REST initially for simplicity. Keep domain services independent so GraphQL or other transports can be added later.

## Auth
POST /auth/register
POST /auth/login
POST /auth/logout
GET /auth/me

## Accounts
GET /accounts
GET /accounts/:id
POST /accounts
PATCH /accounts/:id
DELETE /accounts/:id

## Transactions
GET /transactions
GET /transactions/:id
POST /transactions
PATCH /transactions/:id
DELETE /transactions/:id
POST /transactions/import
POST /transactions/:id/confirm-category

## Categories
GET /categories
POST /categories
PATCH /categories/:id
DELETE /categories/:id

## Budgets
GET /budgets
POST /budgets
PATCH /budgets/:id
DELETE /budgets/:id

## Savings
GET /savings/goals
POST /savings/goals
PATCH /savings/goals/:id
POST /savings/allocations/preview
POST /savings/allocations

## Wishlist
GET /wishlist
POST /wishlist
PATCH /wishlist/:id
DELETE /wishlist/:id
GET /wishlist/:id/affordability

## Subscriptions
GET /subscriptions
POST /subscriptions/:id/confirm
PATCH /subscriptions/:id

## Transfers
GET /transfers
POST /transfers

## AI
POST /ai/chat
POST /ai/categorize
GET /ai/monthly-review

## Analytics
GET /analytics/dashboard
GET /analytics/spending
GET /analytics/budgets
GET /analytics/savings

## Integrations
GET /integrations
POST /integrations/:provider/connect
POST /integrations/:provider/sync
DELETE /integrations/:provider/:connectionId

All sensitive endpoints require authentication and authorization.
