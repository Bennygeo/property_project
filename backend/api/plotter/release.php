<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';

sendCorsAndHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    jsonResponse(['success' => false, 'error' => 'Method not allowed'], 405);
}

$body = readJsonBody();
$projectId = trim((string) ($body['projectId'] ?? 'survey-105-7c'));
$plotId    = trim((string) ($body['plotId'] ?? ''));
$holdToken = trim((string) ($body['holdToken'] ?? ''));

if ($plotId === '' || $holdToken === '') {
    jsonResponse(['success' => false, 'error' => 'plotId and holdToken are required'], 400);
}

$pdo = getPlotterPdo();
$stmt = $pdo->prepare("
    UPDATE plot_inventory
    SET status = 'available',
        hold_token = NULL,
        hold_by_session = NULL,
        hold_expires_at = NULL,
        version = version + 1
    WHERE project_id = ? AND plot_id = ? AND status = 'hold' AND hold_token = ?
");
$stmt->execute([$projectId, $plotId, $holdToken]);

jsonResponse(['success' => true, 'released' => $stmt->rowCount() > 0]);
