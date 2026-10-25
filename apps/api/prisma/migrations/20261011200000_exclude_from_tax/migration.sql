ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "exclude_from_tax" BOOLEAN NOT NULL DEFAULT false;
