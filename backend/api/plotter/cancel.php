<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';

sendCorsAndHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    jsonResponse(['success' => false, 'error' => 'Method not allowed'], 405);
}

$body = readJsonBody();
$projectId = trim((string) ($body['projectId'] ?? 'survey-105-7c'));
$bookingId = trim((string) ($body['bookingId'] ?? ''));

if ($bookingId === '') {
    jsonResponse(['success' => false, 'error' => 'bookingId is required'], 400);
}

$pdo = getPlotterPdo();
$pdo->beginTransaction();

try {
    $stmt = $pdo->prepare("
        SELECT * FROM plot_bookings
        WHERE project_id = ? AND booking_id = ?
        FOR UPDATE
    ");
    $stmt->execute([$projectId, $bookingId]);
    $bk = $stmt->fetch();

    if (!$bk) {
        $pdo->rollBack();
        jsonResponse(['success' => false, 'error' => 'Booking not found'], 404);
    }

    if ($bk['status'] === 'cancelled') {
        $pdo->rollBack();
        jsonResponse(['success' => false, 'error' => 'Booking is already cancelled'], 409);
    }

    $breakdown = calculateCancellationBreakdown((int) $bk['advance_amount'], (string) $bk['payment_method']);
    $refundId = 'rfnd_demo_' . bin2hex(random_bytes(5));

    $updBk = $pdo->prepare("
        UPDATE plot_bookings
        SET status = 'cancelled',
            gateway_fee_pct = ?,
            gateway_fee_amount = ?,
            gst_amount = ?,
            service_charge_amount = ?,
            refund_amount = ?,
            refund_id = ?,
            cancelled_at = NOW()
        WHERE booking_id = ?
    ");
    $updBk->execute([
        $breakdown['gatewayFeePct'],
        $breakdown['gatewayFeeAmount'],
        $breakdown['gstAmount'],
        $breakdown['serviceChargeAmount'],
        $breakdown['refundAmount'],
        $refundId,
        $bookingId,
    ]);

    $updPlot = $pdo->prepare("
        UPDATE plot_inventory
        SET status = 'available',
            booking_id = NULL,
            hold_token = NULL,
            hold_by_session = NULL,
            hold_expires_at = NULL,
            version = version + 1
        WHERE project_id = ? AND plot_id = ? AND booking_id = ?
    ");
    $updPlot->execute([$projectId, $bk['plot_id'], $bookingId]);

    $pdo->commit();

    jsonResponse([
        'success'      => true,
        'bookingId'    => $bookingId,
        'plotId'       => $bk['plot_id'],
        'refundId'     => $refundId,
        'cancellation' => $breakdown,
        'cancelledAt'  => time() * 1000,
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    jsonResponse(['success' => false, 'error' => 'Cancellation failed: ' . $e->getMessage()], 500);
}
