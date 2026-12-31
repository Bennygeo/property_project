-- Interactive Plot Layout tables linked 1-to-1 / 1-to-many with `projects`
-- Deleting or updating `projects.project_id` cascades automatically to remove/update layout & plot rows.

CREATE TABLE IF NOT EXISTS `project_interactive_layouts` (
  `project_id` VARCHAR(50) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `tagline` VARCHAR(500) DEFAULT '',
  `developer` VARCHAR(255) DEFAULT '',
  `logo` VARCHAR(500) DEFAULT NULL,
  `rera` VARCHAR(150) DEFAULT '',
  `location` VARCHAR(255) DEFAULT '',
  `origin_lat` DECIMAL(11,7) NOT NULL,
  `origin_lng` DECIMAL(11,7) NOT NULL,
  `rotation_deg` DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  `total_area_acres` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `bounds_json` LONGTEXT NOT NULL,
  `boundary_json` LONGTEXT DEFAULT NULL,
  `outer_dimensions_json` LONGTEXT DEFAULT NULL,
  `entrance_json` TEXT NOT NULL,
  `roads_json` LONGTEXT NOT NULL,
  `amenities_json` LONGTEXT NOT NULL,
  `pois_json` LONGTEXT NOT NULL,
  `gallery_json` LONGTEXT NOT NULL,
  `zones_json` LONGTEXT NOT NULL,
  `statuses_json` LONGTEXT NOT NULL,
  `contact_json` TEXT NOT NULL,
  `highlights_json` LONGTEXT NOT NULL,
  `specifications_json` LONGTEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`project_id`),
  CONSTRAINT `fk_interactive_layout_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_interactive_plots` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `project_id` VARCHAR(50) NOT NULL,
  `plot_id` VARCHAR(32) NOT NULL,
  `plot_no` INT(11) NOT NULL,
  `polygon_json` TEXT NOT NULL,
  `center_json` TEXT NOT NULL,
  `edges_json` TEXT NOT NULL,
  `front_side` ENUM('n','s','e','w') NOT NULL DEFAULT 'n',
  `width_m` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `depth_m` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `area_m2` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `area_ft2` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `zone_id` ENUM('A','B','C','D') NOT NULL DEFAULT 'C',
  `status` ENUM('available','booked','hold','reserved','sold') NOT NULL DEFAULT 'available',
  `facing` VARCHAR(40) NOT NULL DEFAULT 'North',
  `is_corner` TINYINT(1) NOT NULL DEFAULT 0,
  `park_facing` TINYINT(1) NOT NULL DEFAULT 0,
  `rate_per_ft2` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `price` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `advance_amount` DECIMAL(12,2) NOT NULL DEFAULT 25000.00,
  `note` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_proj_plot` (`project_id`, `plot_id`),
  KEY `idx_proj_plot_no` (`project_id`, `plot_no`),
  KEY `idx_proj_plot_status` (`project_id`, `status`),
  CONSTRAINT `fk_interactive_plot_layout`
    FOREIGN KEY (`project_id`) REFERENCES `project_interactive_layouts` (`project_id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
