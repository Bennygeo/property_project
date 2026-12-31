<?php
/**
 * /api/admin/interactive-layouts.php
 * Admin endpoint to list projects that have interactive plot layouts and modify plot statuses.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/auth_token.php';
require_once __DIR__ . '/../../helpers/interactive_layout_helper.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;
use Mannidam\Helpers\AuthToken;
use Mannidam\Helpers\InteractiveLayoutHelper;

Response::initCors();

$db = (new Database())->getConnection();
AuthToken::requireAdmin($db);

InteractiveLayoutHelper::seedSapphireGardensIfEmpty($db);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $projectId = trim((string)($_GET['projectId'] ?? ''));

    if ($projectId !== '') {
        $lStmt = $db->prepare("
            SELECT l.project_id, l.name, l.location, l.rera, l.total_area_acres, p.city, p.locality
            FROM project_interactive_layouts l
            INNER JOIN projects p ON p.project_id = l.project_id
            WHERE l.project_id = ?
        ");
        $lStmt->execute([$projectId]);
        $layout = $lStmt->fetch(PDO::FETCH_ASSOC);
        if (!$layout) {
            Response::error('Interactive layout not found for project', 404);
        }

        $pStmt = $db->prepare("
            SELECT plot_id AS id, plot_no AS no, area_ft2 AS areaFt2, facing, zone_id AS zone,
                   status, is_corner AS corner, park_facing AS parkFacing, rate_per_ft2 AS ratePerFt2, price
            FROM project_interactive_plots
            WHERE project_id = ?
            ORDER BY plot_no ASC
        ");
        $pStmt->execute([$projectId]);
        $plots = $pStmt->fetchAll(PDO::FETCH_ASSOC);

        foreach ($plots as &$pl) {
            $pl['no'] = (int)$pl['no'];
            $pl['areaFt2'] = (float)$pl['areaFt2'];
            $pl['corner'] = (bool)$pl['corner'];
            $pl['parkFacing'] = (bool)$pl['parkFacing'];
            $pl['ratePerFt2'] = (float)$pl['ratePerFt2'];
            $pl['price'] = (float)$pl['price'];
        }

        Response::success([
            'project' => $layout,
            'plots'   => $plots,
        ], 'Project interactive plots loaded');
    }

    $rows = $db->query("
        SELECT l.project_id AS projectId,
               l.name,
               l.location,
               l.rera,
               l.total_area_acres AS totalAreaAcres,
               p.city,
               p.locality,
               p.status AS projectStatus,
               COUNT(pl.id) AS totalPlots,
               SUM(CASE WHEN pl.status = 'available' THEN 1 ELSE 0 END) AS availableCount,
               SUM(CASE WHEN pl.status = 'booked' THEN 1 ELSE 0 END) AS bookedCount,
               SUM(CASE WHEN pl.status = 'hold' THEN 1 ELSE 0 END) AS holdCount,
               SUM(CASE WHEN pl.status = 'reserved' THEN 1 ELSE 0 END) AS reservedCount,
               SUM(CASE WHEN pl.status = 'sold' THEN 1 ELSE 0 END) AS soldCount
        FROM project_interactive_layouts l
        INNER JOIN projects p ON p.project_id = l.project_id
        LEFT JOIN project_interactive_plots pl ON pl.project_id = l.project_id
        GROUP BY l.project_id, l.name, l.location, l.rera, l.total_area_acres, p.city, p.locality, p.status
        ORDER BY l.created_at DESC
    ")->fetchAll(PDO::FETCH_ASSOC);

    foreach ($rows as &$r) {
        $r['totalAreaAcres'] = (float)$r['totalAreaAcres'];
        $r['totalPlots'] = (int)$r['totalPlots'];
        $r['availableCount'] = (int)$r['availableCount'];
        $r['bookedCount'] = (int)$r['bookedCount'];
        $r['holdCount'] = (int)$r['holdCount'];
        $r['reservedCount'] = (int)$r['reservedCount'];
        $r['soldCount'] = (int)$r['soldCount'];
    }

    Response::success(['projects' => $rows], 'Interactive layout projects loaded');
}

if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    $input = !empty($raw) ? json_decode($raw, true) : [];
    $action = $input['action'] ?? 'update_plot_status';
    $allowed = ['available', 'booked', 'hold', 'reserved', 'sold'];

    if ($action === 'update_plot_status') {
        $projectId = trim((string)($input['projectId'] ?? ''));
        $plotId = trim((string)($input['plotId'] ?? ''));
        $status = trim((string)($input['status'] ?? ''));

        if ($projectId === '' || $plotId === '' || !in_array($status, $allowed, true)) {
            Response::error('Valid projectId, plotId, and status are required', 400);
        }

        $stmt = $db->prepare("UPDATE project_interactive_plots SET status = ? WHERE project_id = ? AND plot_id = ?");
        $stmt->execute([$status, $projectId, $plotId]);

        // Keep plot_inventory in sync if table exists
        try {
            $hasInv = (bool)$db->query("SHOW TABLES LIKE 'plot_inventory'")->fetch();
            if ($hasInv) {
                $invStmt = $db->prepare("UPDATE plot_inventory SET status = ?, hold_token = NULL, hold_expires_at = NULL WHERE project_id = ? AND plot_id = ?");
                $invStmt->execute([$status, $projectId, $plotId]);
            }
        } catch (\Throwable $e) {}

        Response::success([
            'projectId' => $projectId,
            'plotId'    => $plotId,
            'status'    => $status,
        ], "Plot {$plotId} status updated to {$status}");
    }

    if ($action === 'bulk_update_status') {
        $projectId = trim((string)($input['projectId'] ?? ''));
        $plotIds = $input['plotIds'] ?? [];
        $status = trim((string)($input['status'] ?? ''));

        if ($projectId === '' || !is_array($plotIds) || empty($plotIds) || !in_array($status, $allowed, true)) {
            Response::error('Valid projectId, plotIds[], and status are required', 400);
        }

        $cleanIds = array_values(array_filter(array_map(fn($x) => trim((string)$x), $plotIds)));
        $placeholders = implode(',', array_fill(0, count($cleanIds), '?'));
        $params = array_merge([$status, $projectId], $cleanIds);
        $stmt = $db->prepare("UPDATE project_interactive_plots SET status = ? WHERE project_id = ? AND plot_id IN ({$placeholders})");
        $stmt->execute($params);

        try {
            $hasInv = (bool)$db->query("SHOW TABLES LIKE 'plot_inventory'")->fetch();
            if ($hasInv) {
                $invStmt = $db->prepare("UPDATE plot_inventory SET status = ?, hold_token = NULL, hold_expires_at = NULL WHERE project_id = ? AND plot_id IN ({$placeholders})");
                $invStmt->execute($params);
            }
        } catch (\Throwable $e) {}

        Response::success([
            'projectId' => $projectId,
            'updated'   => count($cleanIds),
            'status'    => $status,
        ], count($cleanIds) . " plots updated to {$status}");
    }

    Response::error('Unknown action', 400);
}

Response::error('Method not allowed', 405);
