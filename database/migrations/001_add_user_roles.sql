-- =====================================================================
-- Migration 001 - role-based access (ADMIN / MEMBER) + account status
-- Works on MySQL 8+ (and MariaDB). IDEMPOTENT: safe to run any number of times.
-- NON-DESTRUCTIVE: only adds columns/indexes; existing users, meals, expenses,
-- payments and snapshots are untouched. Existing users become active MEMBERs.
--
-- Apply with ONE of:
--   cd backend && npm run db:migrate
--   mysql -u root -p meal_management < database/migrations/001_add_user_roles.sql
--
-- Back up first if this is production data:
--   mysqldump -u root -p meal_management > backup_before_001.sql
-- =====================================================================

-- users.role  (public registration can never set this; default MEMBER)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role') = 0,
  "ALTER TABLE users ADD COLUMN role ENUM('ADMIN','MEMBER') NOT NULL DEFAULT 'MEMBER' AFTER password_hash",
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- users.is_active  (deactivated accounts cannot log in or use the API)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_active') = 0,
  "ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER role",
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- users.password_changed_at  (tokens issued before an admin password reset stop working)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'password_changed_at') = 0,
  "ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMP NULL DEFAULT NULL AFTER is_active",
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- index for admin member listing / "last active admin" checks
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_role_active') = 0,
  "ALTER TABLE users ADD KEY idx_users_role_active (role, is_active)",
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
