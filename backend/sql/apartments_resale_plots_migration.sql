-- =====================================================================
-- FIND A PLOT - APARTMENTS & RESALE PLOTS SCHEMA MIGRATION + SEED
-- Idempotent migration for `projects` and `project_details`
-- =====================================================================

-- 1. Extend `projects` table
ALTER TABLE `projects`
  ADD COLUMN IF NOT EXISTS `listing_origin` VARCHAR(30) DEFAULT 'new_project',
  ADD COLUMN IF NOT EXISTS `seller_type` VARCHAR(30) DEFAULT 'developer',
  ADD COLUMN IF NOT EXISTS `bhk_config` VARCHAR(60) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `carpet_area_sqft` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `super_builtup_sqft` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `uds_sqft` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `furnishing_status` VARCHAR(40) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `possession_status` VARCHAR(40) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `is_negotiable` TINYINT(1) DEFAULT 0;

-- 2. Extend `project_details` table
ALTER TABLE `project_details`
  ADD COLUMN IF NOT EXISTS `tower_count` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `total_floors` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `floor_number` VARCHAR(30) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `bathroom_count` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `balcony_count` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `car_parking` VARCHAR(60) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `maintenance_monthly` INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `lift_available` TINYINT(1) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `power_backup` VARCHAR(60) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `floor_plans_json` LONGTEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `original_layout_name` VARCHAR(160) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `property_age_years` VARCHAR(40) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `ownership_type` VARCHAR(50) DEFAULT 'Freehold',
  ADD COLUMN IF NOT EXISTS `patta_available` TINYINT(1) DEFAULT 1,
  ADD COLUMN IF NOT EXISTS `ec_clear` TINYINT(1) DEFAULT 1,
  ADD COLUMN IF NOT EXISTS `resale_reason` VARCHAR(200) DEFAULT NULL;
