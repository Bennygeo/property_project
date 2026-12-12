<?php
/**
 * Shared helpers for Plotter atomic booking, 15-minute hold locking,
 * Razorpay demo integration, and fee-deducted cancellation.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../config/razorpay.php';

use Mannidam\Config\Database;

function sendCorsAndHeaders(): void {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Content-Type: application/json; charset=UTF-8');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function jsonResponse(array $data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getPlotterPdo(): PDO {
    $pdo = (new Database())->getConnection();
    ensurePlotterTables($pdo);
    return $pdo;
}

function ensurePlotterTables(PDO $pdo): void {
    static $ready = false;
    if ($ready) return;

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS plot_inventory (
          project_id      VARCHAR(64)  NOT NULL,
          plot_id         VARCHAR(32)  NOT NULL,
          plot_no         INT          NOT NULL,
          advance_amount  INT          NOT NULL DEFAULT 25000,
          status          ENUM('available','hold','booked','reserved','sold') NOT NULL DEFAULT 'available',
          hold_token      VARCHAR(96)  NULL,
          hold_by_session VARCHAR(96)  NULL,
          hold_expires_at DATETIME     NULL,
          booking_id      VARCHAR(64)  NULL,
          version         INT          NOT NULL DEFAULT 1,
          updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (project_id, plot_id),
          KEY idx_hold_expiry (project_id, status, hold_expires_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS plot_bookings (
          booking_id            VARCHAR(64)  NOT NULL PRIMARY KEY,
          project_id            VARCHAR(64)  NOT NULL,
          plot_id               VARCHAR(32)  NOT NULL,
          plot_no               INT          NOT NULL,
          session_id            VARCHAR(96)  NOT NULL,
          buyer_name            VARCHAR(160) NOT NULL,
          buyer_phone           VARCHAR(32)  NOT NULL,
          buyer_email           VARCHAR(160) NOT NULL,
          advance_amount        INT          NOT NULL,
          payment_method        VARCHAR(32)  NOT NULL,
          razorpay_order_id     VARCHAR(96)  NOT NULL,
          razorpay_payment_id   VARCHAR(96)  NOT NULL,
          razorpay_signature    VARCHAR(160) NOT NULL,
          gateway_fee_pct       DECIMAL(5,2) NOT NULL DEFAULT 0.00,
          gateway_fee_amount    INT          NOT NULL DEFAULT 0,
          gst_amount            INT          NOT NULL DEFAULT 0,
          service_charge_amount INT          NOT NULL DEFAULT 0,
          refund_amount         INT          NOT NULL DEFAULT 0,
          refund_id             VARCHAR(96)  NULL,
          status                ENUM('confirmed','cancelled') NOT NULL DEFAULT 'confirmed',
          created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
          cancelled_at          DATETIME     NULL,
          KEY idx_project_session (project_id, session_id),
          KEY idx_project_plot (project_id, plot_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    ");

    $count = (int) $pdo->query("SELECT COUNT(*) FROM plot_inventory WHERE project_id = 'survey-105-7c'")->fetchColumn();
    if ($count === 0) {
        $sold = [1, 2, 7, 15, 20, 21];
        $booked = [4, 9, 11, 18, 24];
        $corners = [1, 8, 9, 10, 11, 13, 15, 16, 24];
        $stmt = $pdo->prepare("INSERT IGNORE INTO plot_inventory (project_id, plot_id, plot_no, advance_amount, status) VALUES ('survey-105-7c', ?, ?, ?, ?)");
        for ($i = 1; $i <= 24; $i++) {
            $st = in_array($i, $sold, true) ? 'sold' : (in_array($i, $booked, true) ? 'booked' : 'available');
            $adv = in_array($i, $corners, true) ? 50000 : 25000;
            $stmt->execute(['P' . $i, $i, $adv, $st]);
        }
    }

    $ready = true;
}

function expireStaleHolds(PDO $pdo, string $projectId): void {
    $stmt = $pdo->prepare("
        UPDATE plot_inventory
        SET status = 'available',
            hold_token = NULL,
            hold_by_session = NULL,
            hold_expires_at = NULL,
            version = version + 1
        WHERE project_id = ?
          AND status = 'hold'
          AND hold_expires_at IS NOT NULL
          AND hold_expires_at <= NOW()
    ");
    $stmt->execute([$projectId]);
}

function getPaymentMethodMeta(string $method): array {
    $map = [
        'upi'              => ['label' => 'UPI / QR', 'feePct' => 0.50],
        'debit_card'       => ['label' => 'Debit Card', 'feePct' => 1.00],
        'netbanking'       => ['label' => 'Net Banking', 'feePct' => 1.75],
        'credit_card'      => ['label' => 'Credit Card (Visa/MC/RuPay)', 'feePct' => 2.00],
        'wallet'           => ['label' => 'Wallets', 'feePct' => 2.00],
        'corp_credit_card' => ['label' => 'Corporate / Amex Credit Card', 'feePct' => 3.00],
    ];
    return $map[$method] ?? $map['credit_card'];
}

function calculateCancellationBreakdown(int $advanceAmount, string $method): array {
    $meta = getPaymentMethodMeta($method);
    $feePct = (float) $meta['feePct'];
    $gatewayFee = (int) round($advanceAmount * ($feePct / 100));
    $gst = (int) round($gatewayFee * 0.18);
    $serviceCharge = 500 + (int) round($advanceAmount * 0.015);
    $totalDeduction = $gatewayFee + $gst + $serviceCharge;
    $refund = max(0, $advanceAmount - $totalDeduction);

    return [
        'advanceAmount'       => $advanceAmount,
        'paymentMethod'       => $method,
        'paymentMethodLabel'  => $meta['label'],
        'gatewayFeePct'       => $feePct,
        'gatewayFeeAmount'    => $gatewayFee,
        'gstAmount'           => $gst,
        'serviceChargeAmount' => $serviceCharge,
        'totalDeduction'      => $totalDeduction,
        'refundAmount'        => $refund,
    ];
}
