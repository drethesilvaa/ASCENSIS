-- Professionals subscribe monthly to Coach and to Organisations. Challenges now come with the paid download;
-- the "challenges" value stays (Postgres cannot drop an enum value) but is no longer granted or checked.
ALTER TYPE "PaidFeature" ADD VALUE IF NOT EXISTS 'organisations';
