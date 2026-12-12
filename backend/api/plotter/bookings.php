<?php
declare(strict_types=1);

require_once __DIR__ . '/_common.php';

sendCorsAndHeaders();

$projectId = trim((string) ($_GET['projectId'] ?? 'survey-105-7c'));
$sessionId = trim((string) ($_GET['sessionId'] ?? ''));

if ($sessionId === '') {
    jsonResponse(['success' => true, 'bookings' => []]);
}

$pdo = getPlotterPdo();
$stmt = $pdo->prepare("
    SELECT *, UNIX_TIMESTAMP(created_at) AS created_ts, UNIX_TIMESTAMP(cancelled_at) AS cancelled_ts
    FROM plot_bookings
    WHERE project_id = ? AND session_id = ?
    ORDER BY created_at DESC
");
$stmt->execute([$projectId, $sessionId]);

$out = [];
foreach ($stmt->fetchAll() as $r) {
    $item = [
        'bookingId'         => $r['booking_id'],
        'projectId'         => $r['project_id'],
        'plotId'            => $r['plot_id'],
        'plotNo'            => (int) $r['plot_no'],
        'buyerName'         => $r['buyer_name'],
        'buyerPhone'        => $r['buyer_phone'],
        'buyerEmail'        => $r['buyer_email'],
        'advanceAmount'     => (int) $r['advance_amount'],
        'paymentMethod'     => $r['payment_method'],
        'razorpayOrderId'   => $r['razorpay_order_id'],
        'razorpayPaymentId' => $r['razorpay_payment_id'],
        'status'            => $r['status'],
        'createdAt'         => ((int) $r['created_ts']) * 1000,
    ];
    if ($r['status'] === 'cancelled') {
        $item['cancelledAt'] = $r['cancelled_ts'] ? ((int) $r['cancelled_ts']) * 1000 : null;
        $item['refundId'] = $r['refund_id'];
        $item['cancellation'] = calculateCancellationBreakdown((int) $r['advance_amount'], (string) $r['payment_method']);
    }
    $out[] = $item;
}

jsonResponse(['success' => true, 'bookings' => $out]);
