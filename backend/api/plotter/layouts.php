<?php
/**
 * GET /api/plotter/layouts.php
 * Returns DB-backed interactive plot layouts (`project_interactive_layouts` + `project_interactive_plots`).
 */

declare(strict_types=1);

require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/../../helpers/interactive_layout_helper.php';

use Mannidam\Helpers\InteractiveLayoutHelper;

sendCorsAndHeaders();
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    jsonResponse(['success' => false, 'message' => 'Method not allowed'], 405);
}

$pdo = getPlotterPdo();
InteractiveLayoutHelper::seedSapphireGardensIfEmpty($pdo);

$projectId = isset($_GET['projectId']) ? trim((string)$_GET['projectId']) : null;
$projects = InteractiveLayoutHelper::fetchProjects($pdo, $projectId);

jsonResponse([
    'success'  => true,
    'projects' => $projects,
]);
