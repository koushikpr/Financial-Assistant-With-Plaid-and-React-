# Database Blueprint

Use PostgreSQL.

## users
id, email, display_name, created_at, updated_at

## institutions
id, name, provider, external_institution_id, created_at

## accounts
id, user_id, institution_id, name, type, currency, current_balance, available_balance, external_account_id, connection_status, last_synced_at, created_at, updated_at

## categories
id, user_id nullable for system defaults, name, parent_id nullable, icon, is_archived, created_at

## merchant_rules
id, user_id, merchant_pattern, normalized_merchant, category_id, confidence, source, created_at, updated_at

## transactions
id, user_id, account_id, external_transaction_id nullable, merchant, description, amount, currency, transaction_date, transaction_type, category_id nullable, categorization_confidence, categorization_status, notes, source, created_at, updated_at

## budgets
id, user_id, category_id, month, limit_amount, alert_threshold, created_at, updated_at

## savings_goals
id, user_id, name, target_amount, current_amount, target_date nullable, priority, monthly_target nullable, status, created_at, updated_at

## allocations
id, user_id, amount, source_type, source_reference_id nullable, destination_type, destination_reference_id nullable, status, reason, created_at

## wishlist_items
id, user_id, name, price, currency, category, priority, desired_date nullable, notes, status, created_at, updated_at

## subscriptions
id, user_id, account_id, merchant, name, amount, currency, frequency, next_expected_date nullable, category_id, status, confidence, created_at, updated_at

## transfers
id, user_id, account_id, transfer_type, amount, currency, destination_currency nullable, exchange_rate nullable, destination_amount nullable, fee nullable, provider nullable, transfer_date, notes

## ai_conversations
id, user_id, title, created_at, updated_at

## ai_messages
id, conversation_id, role, content, model, metadata_json, created_at

## notifications
id, user_id, type, title, body, severity, read_at nullable, created_at

## audit_events
id, user_id, event_type, entity_type, entity_id, metadata_json, created_at

### Rules
- Use UUIDs.
- Store monetary values as fixed-precision numeric/decimal, never floating-point.
- Index user_id and date fields used in analytics.
- External IDs must be scoped to their provider/account.
- Never store bank credentials.
