<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';

sendCorsAndHeaders();

$projectId = trim((string) ($_GET['projectId'] ?? 'survey-105-7c'));
$sessionId = trim((string) ($_GET['sessionId'] ?? ''));

$pdo = getPlotterPdo();
expireStaleHolds($pdo, $projectId);

$stmt = $pdo->prepare("
    SELECT plot_id, plot_no, advance_amount, status, hold_by_session,
           UNIX_TIMESTAMP(hold_expires_at) AS hold_expires_ts, booking_id
    FROM plot_inventory
    WHERE project_id = ?
    ORDER BY plot_no ASC
");
$stmt->execute([$projectId]);
$rows = $stmt->fetchAll();

$bookedByMap = [];
if ($sessionId !== '') {
    $bst = $pdo->prepare("SELECT booking_id FROM plot_bookings WHERE project_id = ? AND session_id = ? AND status = 'confirmed'");
    $bst->execute([$projectId, $sessionId]);
    foreach ($bst->fetchAll() as $br) {
        $bookedByMap[$br['booking_id']] = true;
    }
}

$plots = [];
foreach ($rows as $r) {
    $holdExpiresMs = $r['hold_expires_ts'] ? ((int) $r['hold_expires_ts']) * 1000 : null;
    $bookingId = $r['booking_id'] ?: null;
    $plots[$r['plot_id']] = [
        'plotNo'        => (int) $r['plot_no'],
        'advanceAmount' => (int) $r['advance_amount'],
        'status'        => $r['status'],
        'holdExpiresAt' => $holdExpiresMs,
        'holdBySelf'    => $r['status'] === 'hold' && $sessionId !== '' && $r['hold_by_session'] === $sessionId,
        'bookingId'     => $bookingId,
        'bookedBySelf'  => $bookingId !== null && isset($bookedByMap[$bookingId]),
    ];
}

jsonResponse([
    'success'   => true,
    'projectId' => $projectId,
    'serverNow' => time() * 1000,
    'plots'     => $plots,
]);
