<?php
/**
 * Helper for DB-backed Interactive Plot Layouts (`project_interactive_layouts` & `project_interactive_plots`).
 * Enforces `ON DELETE CASCADE ON UPDATE CASCADE` against `projects(project_id)`.
 */

declare(strict_types=1);

namespace Mannidam\Helpers;

use PDO;

class InteractiveLayoutHelper {
    public static function ensureTables(PDO $pdo): void {
        // Detect exact collation of `projects.project_id` so the Foreign Key always matches.
        $collation = 'utf8mb4_unicode_ci';
        try {
            $colStmt = $pdo->query("
                SELECT COLLATION_NAME
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE()
                  AND TABLE_NAME = 'projects'
                  AND COLUMN_NAME = 'project_id'
                LIMIT 1
            ");
            $found = $colStmt ? $colStmt->fetchColumn() : false;
            if (is_string($found) && $found !== '') {
                $collation = $found;
            }
        } catch (\Throwable $e) {}

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS project_interactive_layouts (
                project_id VARCHAR(50) NOT NULL,
                name VARCHAR(255) NOT NULL,
                tagline VARCHAR(500) DEFAULT '',
                developer VARCHAR(255) DEFAULT '',
                logo VARCHAR(500) DEFAULT NULL,
                rera VARCHAR(150) DEFAULT '',
                location VARCHAR(255) DEFAULT '',
                origin_lat DECIMAL(11,7) NOT NULL,
                origin_lng DECIMAL(11,7) NOT NULL,
                rotation_deg DECIMAL(6,2) NOT NULL DEFAULT 0.00,
                total_area_acres DECIMAL(8,2) NOT NULL DEFAULT 0.00,
                bounds_json LONGTEXT NOT NULL,
                boundary_json LONGTEXT DEFAULT NULL,
                outer_dimensions_json LONGTEXT DEFAULT NULL,
                entrance_json TEXT NOT NULL,
                roads_json LONGTEXT NOT NULL,
                amenities_json LONGTEXT NOT NULL,
                pois_json LONGTEXT NOT NULL,
                gallery_json LONGTEXT NOT NULL,
                zones_json LONGTEXT NOT NULL,
                statuses_json LONGTEXT NOT NULL,
                contact_json TEXT NOT NULL,
                highlights_json LONGTEXT NOT NULL,
                specifications_json LONGTEXT NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (project_id),
                CONSTRAINT fk_interactive_layout_project
                    FOREIGN KEY (project_id) REFERENCES projects (project_id)
                    ON DELETE CASCADE ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE={$collation}
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS project_interactive_plots (
                id INT(11) NOT NULL AUTO_INCREMENT,
                project_id VARCHAR(50) NOT NULL,
                plot_id VARCHAR(32) NOT NULL,
                plot_no INT(11) NOT NULL,
                polygon_json TEXT NOT NULL,
                center_json TEXT NOT NULL,
                edges_json TEXT NOT NULL,
                front_side ENUM('n','s','e','w') NOT NULL DEFAULT 'n',
                width_m DECIMAL(8,2) NOT NULL DEFAULT 0.00,
                depth_m DECIMAL(8,2) NOT NULL DEFAULT 0.00,
                area_m2 DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                area_ft2 DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                zone_id ENUM('A','B','C','D') NOT NULL DEFAULT 'C',
                status ENUM('available','booked','hold','reserved','sold') NOT NULL DEFAULT 'available',
                facing VARCHAR(40) NOT NULL DEFAULT 'North',
                is_corner TINYINT(1) NOT NULL DEFAULT 0,
                park_facing TINYINT(1) NOT NULL DEFAULT 0,
                rate_per_ft2 DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                price DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                advance_amount DECIMAL(12,2) NOT NULL DEFAULT 25000.00,
                note VARCHAR(255) DEFAULT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_proj_plot (project_id, plot_id),
                KEY idx_proj_plot_no (project_id, plot_no),
                KEY idx_proj_plot_status (project_id, status),
                CONSTRAINT fk_interactive_plot_layout
                    FOREIGN KEY (project_id) REFERENCES project_interactive_layouts (project_id)
                    ON DELETE CASCADE ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE={$collation}
        ");
    }

    public static function fetchProjects(PDO $pdo, ?string $projectId = null): array {
        self::ensureTables($pdo);

        if ($projectId !== null && $projectId !== '') {
            $stmt = $pdo->prepare("SELECT * FROM project_interactive_layouts WHERE project_id = ?");
            $stmt->execute([$projectId]);
        } else {
            $stmt = $pdo->query("SELECT * FROM project_interactive_layouts ORDER BY created_at ASC");
        }
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        if (!$rows) {
            return [];
        }

        $plotStmt = $pdo->prepare("SELECT * FROM project_interactive_plots WHERE project_id = ? ORDER BY plot_no ASC");
        $invStmt = null;
        try {
            $hasInv = (bool)$pdo->query("SHOW TABLES LIKE 'plot_inventory'")->fetch();
            if ($hasInv) {
                $invStmt = $pdo->prepare("SELECT plot_id, status FROM plot_inventory WHERE project_id = ?");
            }
        } catch (\Throwable $e) {}

        $projects = [];
        foreach ($rows as $row) {
            $pid = $row['project_id'];
            $plotStmt->execute([$pid]);
            $plotRows = $plotStmt->fetchAll(PDO::FETCH_ASSOC);

            $invMap = [];
            if ($invStmt) {
                $invStmt->execute([$pid]);
                foreach ($invStmt->fetchAll(PDO::FETCH_ASSOC) as $ir) {
                    $invMap[$ir['plot_id']] = $ir['status'];
                }
            }

            $plots = [];
            foreach ($plotRows as $pr) {
                $plots[] = [
                    'id'            => $pr['plot_id'],
                    'no'            => (int)$pr['plot_no'],
                    'polygon'       => json_decode($pr['polygon_json'], true) ?: [],
                    'center'        => json_decode($pr['center_json'], true) ?: ['x' => 0, 'y' => 0],
                    'front'         => $pr['front_side'],
                    'width'         => (float)$pr['width_m'],
                    'depth'         => (float)$pr['depth_m'],
                    'areaM2'        => (float)$pr['area_m2'],
                    'areaFt2'       => (float)$pr['area_ft2'],
                    'zone'          => $pr['zone_id'],
                    'status'        => $invMap[$pr['plot_id']] ?? $pr['status'],
                    'facing'        => $pr['facing'],
                    'corner'        => (bool)$pr['is_corner'],
                    'parkFacing'    => (bool)$pr['park_facing'],
                    'ratePerFt2'    => (float)$pr['rate_per_ft2'],
                    'price'         => (float)$pr['price'],
                    'advanceAmount' => (float)$pr['advance_amount'],
                    'edges'         => json_decode($pr['edges_json'], true) ?: [],
                    'note'          => $pr['note'] ?: null,
                ];
            }

            $projects[] = [
                'id'              => $pid,
                'name'            => $row['name'],
                'tagline'         => $row['tagline'],
                'developer'       => $row['developer'],
                'logo'            => $row['logo'] ?: null,
                'rera'            => $row['rera'],
                'location'        => $row['location'],
                'origin'          => ['lat' => (float)$row['origin_lat'], 'lng' => (float)$row['origin_lng']],
                'rotationDeg'     => (float)$row['rotation_deg'],
                'bounds'          => json_decode($row['bounds_json'], true),
                'boundary'        => $row['boundary_json'] ? json_decode($row['boundary_json'], true) : null,
                'outerDimensions' => $row['outer_dimensions_json'] ? json_decode($row['outer_dimensions_json'], true) : null,
                'entrance'        => json_decode($row['entrance_json'], true),
                'totalAreaAcres'  => (float)$row['total_area_acres'],
                'plots'           => $plots,
                'roads'           => json_decode($row['roads_json'], true) ?: [],
                'amenities'       => json_decode($row['amenities_json'], true) ?: [],
                'pois'            => json_decode($row['pois_json'], true) ?: [],
                'gallery'         => json_decode($row['gallery_json'], true) ?: [],
                'zones'           => json_decode($row['zones_json'], true) ?: [],
                'statuses'        => json_decode($row['statuses_json'], true) ?: [],
                'contact'         => json_decode($row['contact_json'], true) ?: [],
                'highlights'      => json_decode($row['highlights_json'], true) ?: [],
                'specifications'  => json_decode($row['specifications_json'], true) ?: [],
            ];
        }

        return $projects;
    }

    public static function seedSapphireGardensIfEmpty(PDO $pdo): bool {
        self::ensureTables($pdo);
        $cnt = (int)$pdo->query("SELECT COUNT(*) FROM project_interactive_layouts")->fetchColumn();
        $needsSync = ($cnt === 0);
        if (!$needsSync) {
            // One-time geometry sync if UT-SAPPHIRE-GARDENS still has older P22/P4-56 vertices or lacks Phase 4 plots
            $p22Stmt = $pdo->prepare("SELECT polygon_json FROM project_interactive_plots WHERE project_id = 'UT-SAPPHIRE-GARDENS' AND plot_id = 'P22' LIMIT 1");
            $p22Stmt->execute();
            $p22Poly = (string)$p22Stmt->fetchColumn();
            $p456Stmt = $pdo->prepare("SELECT polygon_json FROM project_interactive_plots WHERE project_id = 'UT-SAPPHIRE-GARDENS' AND plot_id = 'P4-56' LIMIT 1");
            $p456Stmt->execute();
            $p456Poly = (string)$p456Stmt->fetchColumn();
            $plotCntStmt = $pdo->prepare("SELECT COUNT(*) FROM project_interactive_plots WHERE project_id = 'UT-SAPPHIRE-GARDENS'");
            $plotCntStmt->execute();
            $plotCnt = (int)$plotCntStmt->fetchColumn();
            $lngStmt = $pdo->prepare("SELECT origin_lng, roads_json, boundary_json FROM project_interactive_layouts WHERE project_id = 'UT-SAPPHIRE-GARDENS' LIMIT 1");
            $lngStmt->execute();
            $layoutRow = $lngStmt->fetch(PDO::FETCH_ASSOC);
            $originLng = $layoutRow ? $layoutRow['origin_lng'] : false;
            $roadsJson = $layoutRow ? (string)($layoutRow['roads_json'] ?? '') : '';
            $boundaryJson = $layoutRow ? (string)($layoutRow['boundary_json'] ?? '') : '';
            if (
                ($p22Poly !== '' && (strpos($p22Poly, '44.5') !== false || strpos($p22Poly, '46.5') !== false))
                || ($p456Poly !== '' && strpos($p456Poly, ':93') !== false)
                || $plotCnt < 100
                || ($originLng !== false && abs((float)$originLng - 80.193035) > 0.00001)
                || ($roadsJson !== '' && strpos($roadsJson, 'rd-east-branch-1') === false)
                || ($boundaryJson !== '' && strpos($boundaryJson, '-57.5') === false)
            ) {
                $needsSync = true;
            }
        }
        if (!$needsSync) {
            return false;
        }
        $chk = $pdo->prepare("SELECT COUNT(*) FROM projects WHERE project_id = 'UT-SAPPHIRE-GARDENS'");
        $chk->execute();
        if ((int)$chk->fetchColumn() === 0) {
            return false;
        }
        $seedFile = __DIR__ . '/../database/seed_sapphire_layout_data.php';
        if (is_file($seedFile)) {
            $data = require $seedFile;
            if (is_array($data)) {
                self::upsertProjectLayout($pdo, $data);
                return true;
            }
        }
        return false;
    }

    public static function upsertProjectLayout(PDO $pdo, array $proj): void {
        self::ensureTables($pdo);
        $stmt = $pdo->prepare("
            INSERT INTO project_interactive_layouts (
                project_id, name, tagline, developer, logo, rera, location,
                origin_lat, origin_lng, rotation_deg, total_area_acres,
                bounds_json, boundary_json, outer_dimensions_json, entrance_json,
                roads_json, amenities_json, pois_json, gallery_json,
                zones_json, statuses_json, contact_json, highlights_json, specifications_json
            ) VALUES (
                :pid, :name, :tagline, :dev, :logo, :rera, :loc,
                :lat, :lng, :rot, :acres,
                :bounds, :boundary, :outer_dims, :entrance,
                :roads, :amenities, :pois, :gallery,
                :zones, :statuses, :contact, :highlights, :specs
            ) ON DUPLICATE KEY UPDATE
                name = VALUES(name), tagline = VALUES(tagline), developer = VALUES(developer),
                logo = VALUES(logo), rera = VALUES(rera), location = VALUES(location),
                origin_lat = VALUES(origin_lat), origin_lng = VALUES(origin_lng),
                rotation_deg = VALUES(rotation_deg), total_area_acres = VALUES(total_area_acres),
                bounds_json = VALUES(bounds_json), boundary_json = VALUES(boundary_json),
                outer_dimensions_json = VALUES(outer_dimensions_json), entrance_json = VALUES(entrance_json),
                roads_json = VALUES(roads_json), amenities_json = VALUES(amenities_json),
                pois_json = VALUES(pois_json), gallery_json = VALUES(gallery_json),
                zones_json = VALUES(zones_json), statuses_json = VALUES(statuses_json),
                contact_json = VALUES(contact_json), highlights_json = VALUES(highlights_json),
                specifications_json = VALUES(specifications_json)
        ");
        $stmt->execute([
            ':pid'        => $proj['id'],
            ':name'       => $proj['name'],
            ':tagline'    => $proj['tagline'] ?? '',
            ':dev'        => $proj['developer'] ?? '',
            ':logo'       => $proj['logo'] ?? null,
            ':rera'       => $proj['rera'] ?? '',
            ':loc'        => $proj['location'] ?? '',
            ':lat'        => $proj['origin']['lat'],
            ':lng'        => $proj['origin']['lng'],
            ':rot'        => $proj['rotationDeg'] ?? 0,
            ':acres'      => $proj['totalAreaAcres'] ?? 0,
            ':bounds'     => json_encode($proj['bounds']),
            ':boundary'   => !empty($proj['boundary']) ? json_encode($proj['boundary']) : null,
            ':outer_dims' => !empty($proj['outerDimensions']) ? json_encode($proj['outerDimensions']) : null,
            ':entrance'   => json_encode($proj['entrance']),
            ':roads'      => json_encode($proj['roads'] ?? []),
            ':amenities'  => json_encode($proj['amenities'] ?? []),
            ':pois'       => json_encode($proj['pois'] ?? []),
            ':gallery'    => json_encode($proj['gallery'] ?? []),
            ':zones'      => json_encode($proj['zones'] ?? []),
            ':statuses'   => json_encode($proj['statuses'] ?? []),
            ':contact'    => json_encode($proj['contact'] ?? []),
            ':highlights' => json_encode($proj['highlights'] ?? []),
            ':specs'      => json_encode($proj['specifications'] ?? []),
        ]);

        $plotStmt = $pdo->prepare("
            INSERT INTO project_interactive_plots (
                project_id, plot_id, plot_no, polygon_json, center_json, edges_json,
                front_side, width_m, depth_m, area_m2, area_ft2,
                zone_id, status, facing, is_corner, park_facing,
                rate_per_ft2, price, advance_amount, note
            ) VALUES (
                :pid, :plot_id, :plot_no, :poly, :center, :edges,
                :front, :w, :d, :m2, :ft2,
                :zone, :status, :facing, :corner, :park,
                :rate, :price, :adv, :note
            ) ON DUPLICATE KEY UPDATE
                plot_no = VALUES(plot_no), polygon_json = VALUES(polygon_json),
                center_json = VALUES(center_json), edges_json = VALUES(edges_json),
                front_side = VALUES(front_side), width_m = VALUES(width_m), depth_m = VALUES(depth_m),
                area_m2 = VALUES(area_m2), area_ft2 = VALUES(area_ft2),
                zone_id = VALUES(zone_id), facing = VALUES(facing),
                is_corner = VALUES(is_corner), park_facing = VALUES(park_facing),
                rate_per_ft2 = VALUES(rate_per_ft2), price = VALUES(price),
                advance_amount = VALUES(advance_amount), note = VALUES(note)
        ");

        foreach ($proj['plots'] as $pl) {
            $plotStmt->execute([
                ':pid'     => $proj['id'],
                ':plot_id' => $pl['id'],
                ':plot_no' => (int)$pl['no'],
                ':poly'    => json_encode($pl['polygon']),
                ':center'  => json_encode($pl['center']),
                ':edges'   => json_encode($pl['edges']),
                ':front'   => $pl['front'],
                ':w'       => $pl['width'],
                ':d'       => $pl['depth'],
                ':m2'      => $pl['areaM2'],
                ':ft2'     => $pl['areaFt2'],
                ':zone'    => $pl['zone'],
                ':status'  => $pl['status'],
                ':facing'  => $pl['facing'],
                ':corner'  => !empty($pl['corner']) ? 1 : 0,
                ':park'    => !empty($pl['parkFacing']) ? 1 : 0,
                ':rate'    => $pl['ratePerFt2'],
                ':price'   => $pl['price'],
                ':adv'     => $pl['advanceAmount'] ?? 25000,
                ':note'    => $pl['note'] ?? null,
            ]);
        }
    }
}
