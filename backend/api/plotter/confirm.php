<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';

use Mannidam\Config\RazorpayConfig;

sendCorsAndHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    jsonResponse(['success' => false, 'error' => 'Method not allowed'], 405);
}

$body = readJsonBody();
$projectId         = trim((string) ($body['projectId'] ?? 'survey-105-7c'));
$plotId            = trim((string) ($body['plotId'] ?? ''));
$holdToken         = trim((string) ($body['holdToken'] ?? ''));
$sessionId         = trim((string) ($body['sessionId'] ?? ''));
$buyerName         = trim((string) ($body['buyerName'] ?? ''));
$buyerPhone        = trim((string) ($body['buyerPhone'] ?? ''));
$buyerEmail        = trim((string) ($body['buyerEmail'] ?? ''));
$paymentMethod     = trim((string) ($body['paymentMethod'] ?? 'credit_card'));
$razorpayOrderId   = trim((string) ($body['razorpayOrderId'] ?? ''));
$razorpayPaymentId = trim((string) ($body['razorpayPaymentId'] ?? ''));
$razorpaySignature = trim((string) ($body['razorpaySignature'] ?? ''));

if ($plotId === '' || $holdToken === '' || $buyerName === '' || $buyerPhone === '') {
    jsonResponse(['success' => false, 'error' => 'Missing required booking fields'], 400);
}

if (!RazorpayConfig::verifySignature($razorpayOrderId, $razorpayPaymentId, $razorpaySignature)) {
    jsonResponse(['success' => false, 'error' => 'Invalid Razorpay payment signature'], 400);
}

$pdo = getPlotterPdo();
$pdo->beginTransaction();

try {
    expireStaleHolds($pdo, $projectId);

    $stmt = $pdo->prepare("
        SELECT plot_id, plot_no, advance_amount, status, hold_token, hold_by_session,
               UNIX_TIMESTAMP(hold_expires_at) AS hold_expires_ts
        FROM plot_inventory
        WHERE project_id = ? AND plot_id = ?
        FOR UPDATE
    ");
    $stmt->execute([$projectId, $plotId]);
    $plot = $stmt->fetch();

    if (!$plot || $plot['status'] !== 'hold' || $plot['hold_token'] !== $holdToken) {
        $pdo->rollBack();
        jsonResponse(['success' => false, 'error' => 'Your 15-minute hold expired or was released. Please try booking again.'], 409);
    }

    if (((int) $plot['hold_expires_ts']) < time()) {
        $pdo->rollBack();
        jsonResponse(['success' => false, 'error' => 'Hold window expired before payment confirmation.'], 409);
    }

    $bookingId = 'BK-' . strtoupper(bin2hex(random_bytes(4)));
    $advanceAmount = (int) $plot['advance_amount'];

    $ins = $pdo->prepare("
        INSERT INTO plot_bookings (
            booking_id, project_id, plot_id, plot_no, session_id,
            buyer_name, buyer_phone, buyer_email, advance_amount, payment_method,
            razorpay_order_id, razorpay_payment_id, razorpay_signature, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')
    ");
    $ins->execute([
        $bookingId, $projectId, $plotId, (int) $plot['plot_no'], $sessionId ?: (string) $plot['hold_by_session'],
        $buyerName, $buyerPhone, $buyerEmail, $advanceAmount, $paymentMethod,
        $razorpayOrderId, $razorpayPaymentId, $razorpaySignature,
    ]);

    $upd = $pdo->prepare("
        UPDATE plot_inventory
        SET status = 'booked',
            hold_token = NULL,
            hold_by_session = NULL,
            hold_expires_at = NULL,
            booking_id = ?,
            version = version + 1
        WHERE project_id = ? AND plot_id = ?
    ");
    $upd->execute([$bookingId, $projectId, $plotId]);

    $pdo->commit();

    jsonResponse([
        'success' => true,
        'booking' => [
            'bookingId'         => $bookingId,
            'projectId'         => $projectId,
            'plotId'            => $plotId,
            'plotNo'            => (int) $plot['plot_no'],
            'buyerName'         => $buyerName,
            'buyerPhone'        => $buyerPhone,
            'buyerEmail'        => $buyerEmail,
            'advanceAmount'     => $advanceAmount,
            'paymentMethod'     => $paymentMethod,
            'razorpayOrderId'   => $razorpayOrderId,
            'razorpayPaymentId' => $razorpayPaymentId,
            'status'            => 'confirmed',
            'createdAt'         => time() * 1000,
        ],
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    jsonResponse(['success' => false, 'error' => 'Booking confirmation failed: ' . $e->getMessage()], 500);
}
