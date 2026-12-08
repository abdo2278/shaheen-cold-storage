-- 001_enums.sql
-- Types first: every later migration refers to them.
-- This is plan section 5.4, listing 4, unchanged. The four types that only the
-- ledger needs (movement_*, submission_status, approval_decision, count_status)
-- are created now because they belong to this one "types" migration and cost
-- nothing while unused; Phase 2 starts using them.

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()

CREATE TYPE user_role AS ENUM ('admin', 'storekeeper', 'viewer');

CREATE TYPE movement_type AS ENUM ('inflow', 'outflow', 'return', 'adjustment');

CREATE TYPE movement_source AS ENUM ('app', 'excel_import', 'opening_count');

CREATE TYPE submission_status AS ENUM ('pending', 'approved', 'rejected', 'conflict', 'held');

CREATE TYPE approval_decision AS ENUM ('approved', 'rejected');

CREATE TYPE count_status AS ENUM ('open', 'posted', 'cancelled');
