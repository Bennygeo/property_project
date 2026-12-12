<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';

use Mannidam\Config\RazorpayConfig;

sendCorsAndHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    jsonResponse(['success' => false, 'error' => 'Method not allowed'], 405);
}

$body = readJsonBody();
$projectId = trim((string) ($body['projectId'] ?? 'survey-105-7c'));
$plotId    = trim((string) ($body['plotId'] ?? ''));
$sessionId = trim((string) ($body['sessionId'] ?? ''));

if ($plotId === '' || $sessionId === '') {
    jsonResponse(['success' => false, 'error' => 'plotId and sessionId are required'], 400);
}

$pdo = getPlotterPdo();
$pdo->beginTransaction();

try {
    expireStaleHolds($pdo, $projectId);

    // Prevent one session/endpoint from holding multiple plots simultaneously
    $ownStmt = $pdo->prepare("
        SELECT plot_id, plot_no
        FROM plot_inventory
        WHERE project_id = ? AND status = 'hold' AND hold_by_session = ? AND plot_id <> ?
        FOR UPDATE
    ");
    $ownStmt->execute([$projectId, $sessionId, $plotId]);
    if ($existingHold = $ownStmt->fetch()) {
        $pdo->rollBack();
        jsonResponse([
            'success' => false,
            'error'   => "You already have Plot {$existingHold['plot_no']} locked for payment. Complete or release it first.",
        ], 409);
    }

    $stmt = $pdo->prepare("
        SELECT plot_id, plot_no, advance_amount, status, hold_token, hold_by_session,
               UNIX_TIMESTAMP(hold_expires_at) AS hold_expires_ts
        FROM plot_inventory
        WHERE project_id = ? AND plot_id = ?
        FOR UPDATE
    ");
    $stmt->execute([$projectId, $plotId]);
    $plot = $stmt->fetch();

    if (!$plot) {
        $pdo->rollBack();
        jsonResponse(['success' => false, 'error' => 'Plot not found'], 404);
    }

    if ($plot['status'] === 'sold' || $plot['status'] === 'booked' || $plot['status'] === 'reserved') {
        $pdo->rollBack();
        jsonResponse(['success' => false, 'error' => "Plot {$plot['plot_no']} is already {$plot['status']}."], 409);
    }

    if ($plot['status'] === 'hold' && $plot['hold_by_session'] !== $sessionId) {
        $remSec = max(1, ((int) $plot['hold_expires_ts']) - time());
        $pdo->rollBack();
        jsonResponse([
            'success'       => false,
            'error'         => "Plot {$plot['plot_no']} is currently locked by another buyer.",
            'holdExpiresAt' => ((int) $plot['hold_expires_ts']) * 1000,
            'remainingSec'  => $remSec,
        ], 409);
    }

    $holdToken = $plot['status'] === 'hold' && $plot['hold_token']
        ? $plot['hold_token']
        : ('hold_' . bin2hex(random_bytes(12)));
    $expiresTs = time() + (15 * 60);

    $upd = $pdo->prepare("
        UPDATE plot_inventory
        SET status = 'hold',
            hold_token = ?,
            hold_by_session = ?,
            hold_expires_at = FROM_UNIXTIME(?),
            version = version + 1
        WHERE project_id = ? AND plot_id = ?
    ");
    $upd->execute([$holdToken, $sessionId, $expiresTs, $projectId, $plotId]);
    $pdo->commit();

    jsonResponse([
        'success'         => true,
        'plotId'          => $plotId,
        'plotNo'          => (int) $plot['plot_no'],
        'holdToken'       => $holdToken,
        'holdExpiresAt'   => $expiresTs * 1000,
        'advanceAmount'   => (int) $plot['advance_amount'],
        'razorpayOrderId' => 'order_demo_' . bin2hex(random_bytes(6)),
        'razorpayKeyId'   => RazorpayConfig::getKeyId(),
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    jsonResponse(['success' => false, 'error' => 'Failed to lock plot: ' . $e->getMessage()], 500);
}
