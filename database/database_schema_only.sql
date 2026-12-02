-- =====================================================================
-- Meal Management System (MMS) - database.sql
-- MySQL 8+ schema + sample development data
--
-- Usage (any one):
--   mysql -u root -p < database/database.sql
--   npm run db:init   (from /backend, uses the DB_* values in .env)
--
-- Safe to re-run: tables use IF NOT EXISTS and sample rows use INSERT IGNORE.
-- Sample members (all role MEMBER): rahim/karim/sakib/jahid@example.com, password  password123
-- There is NO default admin. Create the first one with:  cd backend && npm run admin:create
-- Existing databases: run  npm run db:migrate  (see database/migrations/).
-- Money columns are DECIMAL(10,2) (meal rate DECIMAL(10,4)); never FLOAT.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS meal_management
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE meal_management;

-- ---------- users ----------
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('ADMIN','MEMBER') NOT NULL DEFAULT 'MEMBER',
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  password_changed_at TIMESTAMP NULL DEFAULT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_active (role, is_active)
) ENGINE=InnoDB;

-- ---------- meals (one row per user per day) ----------
CREATE TABLE IF NOT EXISTS meals (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id   INT UNSIGNED NOT NULL,
  meal_date DATE         NOT NULL,
  lunch     TINYINT(1)   NOT NULL DEFAULT 0,
  dinner    TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_meals_user_date (user_id, meal_date),
  KEY idx_meals_date (meal_date),
  CONSTRAINT fk_meals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_meals_flags CHECK (lunch IN (0,1) AND dinner IN (0,1))
) ENGINE=InnoDB;

-- ---------- expenses (shared, recorded by a user) ----------
CREATE TABLE IF NOT EXISTS expenses (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED  NOT NULL,
  amount       DECIMAL(10,2) NOT NULL,
  description  VARCHAR(255)  NOT NULL,
  expense_date DATE          NOT NULL,
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_expenses_date (expense_date),
  KEY idx_expenses_user_date (user_id, expense_date),
  CONSTRAINT fk_expenses_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_expenses_amount CHECK (amount > 0)
) ENGINE=InnoDB;

-- ---------- payments (personal deposits) ----------
CREATE TABLE IF NOT EXISTS payments (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED  NOT NULL,
  amount       DECIMAL(10,2) NOT NULL,
  payment_date DATE          NOT NULL,
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_payments_date (payment_date),
  KEY idx_payments_user_date (user_id, payment_date),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_payments_amount CHECK (amount > 0)
) ENGINE=InnoDB;

-- ---------- immutable monthly snapshots (history) ----------
-- Written once, when a finished month is first archived by the API. The API never
-- updates these rows, so historical rates and closing balances can't drift.
CREATE TABLE IF NOT EXISTS monthly_snapshots (
  month_key        CHAR(7)       NOT NULL,            -- 'YYYY-MM'
  total_users      INT UNSIGNED  NOT NULL,
  total_lunch      INT UNSIGNED  NOT NULL,
  total_dinner     INT UNSIGNED  NOT NULL,
  total_meals      INT UNSIGNED  NOT NULL,
  total_expenses   DECIMAL(10,2) NOT NULL,
  total_payments   DECIMAL(10,2) NOT NULL,
  meal_rate        DECIMAL(10,4) NOT NULL,
  total_payable    DECIMAL(10,2) NOT NULL,
  total_receivable DECIMAL(10,2) NOT NULL,
  archived_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (month_key)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS snapshot_balances (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  month_key      CHAR(7)       NOT NULL,
  user_id        INT UNSIGNED  NOT NULL,
  user_name      VARCHAR(100)  NOT NULL,
  total_lunch    INT UNSIGNED  NOT NULL,
  total_dinner   INT UNSIGNED  NOT NULL,
  total_meals    INT UNSIGNED  NOT NULL,
  total_expenses DECIMAL(10,2) NOT NULL,
  total_paid     DECIMAL(10,2) NOT NULL,
  meal_cost      DECIMAL(10,2) NOT NULL,
  balance        DECIMAL(10,2) NOT NULL,
  status         ENUM('PAYABLE','RECEIVABLE','SETTLED') NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_snapshot_user_month (month_key, user_id),
  CONSTRAINT fk_snapshot_month FOREIGN KEY (month_key) REFERENCES monthly_snapshots (month_key) ON DELETE CASCADE,
  CONSTRAINT fk_snapshot_user  FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- =====================================================================
-- SAMPLE DEVELOPMENT DATA (4 users, Oct + Nov 2026 history, 1 Dec 2026)
-- =====================================================================





















