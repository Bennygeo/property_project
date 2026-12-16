<?php
/**
 * POST /api/auth/send-otp.php
 * Sends SMS OTP via 2Factor.in (or falls back to dev mode when unconfigured).
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/settings.php';
require_once __DIR__ . '/../../helpers/twofactor_otp.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;
use Mannidam\Helpers\TwoFactorOtp;

Response::initCors();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    Response::error('Method not allowed', 405);
}

$input = Response::getJsonInput();
$phone = trim((string)($input['phone'] ?? ''));

if (empty($phone)) {
    Response::error('Mobile number is required to receive OTP', 422);
}

// Normalize phone number: remove spaces and hyphens
$cleanPhone = preg_replace('/[^\d+]/', '', $phone);
if (strlen(preg_replace('/[^\d]/', '', $cleanPhone)) < 10) {
    Response::error('Please enter a valid 10-digit mobile number', 422);
}

$db = (new Database())->getConnection();
$result = TwoFactorOtp::send($db, $cleanPhone);

if (empty($result['success'])) {
    Response::error((string)($result['error'] ?? 'Failed to send SMS OTP.'), 502);
}

$payload = [
    'phone'     => $cleanPhone,
    'otpLength' => (int)($result['otpLength'] ?? 6),
    'provider'  => (string)($result['provider'] ?? '2factor'),
    'expiresIn' => 600, // seconds
    'isDemo'    => false,
];
if (isset($result['dummyOtp'])) {
    $payload['dummyOtp'] = $result['dummyOtp'];
}

Response::success($payload, "OTP sent successfully to {$cleanPhone}.");
