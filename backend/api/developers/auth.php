<?php
/**
 * Developer Portal Authentication API (/api/developers/auth.php)
 * - POST action=send_otp: Sends OTP to an authorized developer's registered mobile number.
 * - POST action=verify_otp: Verifies Mobile OTP and issues a server-signed JWT { userId, role, developerId }.
 * - POST action=password_login_step1: Corporate Email + Password check -> triggers 2FA OTP.
 * - POST action=verify_2fa_otp: Verifies 2FA OTP after password login -> issues JWT.
 * - GET  action=me: Verifies active Bearer token and returns current developer user + company.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/auth_token.php';
require_once __DIR__ . '/../../helpers/settings.php';
require_once __DIR__ . '/../../helpers/twofactor_otp.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;
use Mannidam\Helpers\AuthToken;
use Mannidam\Helpers\TwoFactorOtp;

Response::initCors();

$db = (new Database())->getConnection();
AuthToken::ensureUsersAuthColumns($db);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function normalizeLast10(string $phone): string {
    $digits = preg_replace('/[^\d]/', '', $phone);
    return strlen($digits) > 10 ? substr($digits, -10) : $digits;
}

function maskPhone(string $phone): string {
    $digits = preg_replace('/[^\d]/', '', $phone);
    if (strlen($digits) < 4) return '******';
    return '******' . substr($digits, -4);
}

function fetchAuthorizedUserByPhone(PDO $db, string $phone): ?array {
    $last10 = normalizeLast10($phone);
    if (strlen($last10) < 10) return null;

    $stmt = $db->prepare("
        SELECT u.*, COALESCE(u.token_version, 1) AS token_version,
               d.name AS company_name, d.slug AS company_slug, d.rera_number AS company_rera, d.logo_url AS company_logo
        FROM users u
        LEFT JOIN developers d ON d.id = u.developer_id
        WHERE REPLACE(REPLACE(REPLACE(COALESCE(u.phone, ''), ' ', ''), '-', ''), '+', '') LIKE ?
          AND u.role IN ('developer', 'admin', 'super_admin')
        ORDER BY CASE WHEN u.role = 'developer' THEN 0 ELSE 1 END, u.id DESC
        LIMIT 1
    ");
    $stmt->execute(["%{$last10}"]);
    return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
}

function buildAuthSuccessPayload(PDO $db, array $user): array {
    $role = strtolower(trim((string)($user['role'] ?? 'developer')));
    $devId = (int)($user['developer_id'] ?? 0);
    $tokenVersion = (int)($user['token_version'] ?? 1);

    // Fetch developer company
    $developer = null;
    if ($devId > 0) {
        $dStmt = $db->prepare("SELECT id, name, slug, rera_number, logo_url, corporate_office, website_url FROM developers WHERE id = ? LIMIT 1");
        $dStmt->execute([$devId]);
        $developer = $dStmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    if ($role === 'developer' && !$developer) {
        Response::error('No authorized builder company is assigned to this developer account.', 403);
    }

    $db->prepare("UPDATE users SET last_login_at = NOW() WHERE id = ?")->execute([(int)$user['id']]);

    $perms = [];
    if (!empty($user['permissions'])) {
        $decoded = json_decode((string)$user['permissions'], true);
        if (is_array($decoded)) $perms = $decoded;
    }
    if (empty($perms) && $role === 'developer') {
        $perms = ['developer_access', 'company_projects', 'developer_inventory'];
    }

    $token = AuthToken::issue([
        'userId'       => (int)$user['id'],
        'role'         => $role,
        'developerId'  => $devId,
        'tokenVersion' => $tokenVersion,
    ]);

    return [
        'token' => $token,
        'user'  => [
            'id'          => (int)$user['id'],
            'name'        => $user['name'],
            'email'       => $user['email'] ?? '',
            'phone'       => $user['phone'] ?? '',
            'role'        => $role,
            'developerId' => $devId,
            'companyName' => $developer['name'] ?? ($user['company_name'] ?? ''),
            'designation' => $user['designation'] ?? 'Authorized Developer',
            'permissions' => $perms,
            'pointsBalance' => (int)($user['points_balance'] ?? 0),
        ],
        'developer' => $developer ? [
            'id'              => (int)$developer['id'],
            'name'            => $developer['name'],
            'slug'            => $developer['slug'] ?? '',
            'reraNumber'      => $developer['rera_number'] ?? '',
            'logoUrl'         => $developer['logo_url'] ?? '',
            'corporateOffice' => $developer['corporate_office'] ?? '',
            'websiteUrl'      => $developer['website_url'] ?? '',
        ] : null,
    ];
}

// GET /api/developers/auth.php?action=me
if ($method === 'GET') {
    $ctx = AuthToken::requireDeveloperContext($db, true);
    $payload = buildAuthSuccessPayload($db, $ctx['user']);
    Response::success($payload, 'Developer session active.');
}

if ($method !== 'POST') {
    Response::error('Method not allowed', 405);
}

$input = Response::getJsonInput();
$action = trim((string)($input['action'] ?? ''));

if ($action === 'send_otp') {
    $phone = trim((string)($input['phone'] ?? ''));
    $last10 = normalizeLast10($phone);
    if (strlen($last10) < 10) {
        Response::error('Please enter a valid 10-digit registered mobile number.', 422);
    }

    $user = fetchAuthorizedUserByPhone($db, $phone);
    if (!$user) {
        Response::error('No authorized developer account is registered with this mobile number. Contact Super Admin.', 404);
    }

    $status = strtolower(trim((string)($user['status'] ?? 'active')));
    if ($status !== 'active') {
        Response::error('This developer account is suspended or revoked. Contact Super Admin.', 403);
    }

    if (strtolower((string)$user['role']) === 'developer' && (int)($user['developer_id'] ?? 0) <= 0) {
        Response::error('Developer account has no assigned builder company yet. Contact Super Admin.', 403);
    }

    $otpRes = TwoFactorOtp::send($db, (string)$user['phone']);
    if (empty($otpRes['success'])) {
        $status = (int)($otpRes['httpStatus'] ?? 502);
        $details = [
            'blocked'             => !empty($otpRes['blocked']),
            'retryAfter'          => (int)($otpRes['retryAfter'] ?? 0),
            'dailyLimitReached'   => !empty($otpRes['dailyLimitReached']),
            'dailySendsRemaining' => $otpRes['dailySendsRemaining'] ?? null,
        ];
        Response::error((string)($otpRes['error'] ?? 'Failed to send OTP via SMS.'), $status, $details);
    }

    $sendPayload = [
        'phone'               => $user['phone'],
        'maskedPhone'         => maskPhone((string)$user['phone']),
        'otpLength'           => (int)($otpRes['otpLength'] ?? 6),
        'provider'            => (string)($otpRes['provider'] ?? '2factor'),
        'expiresIn'           => 600,
        'dailySendsRemaining' => (int)($otpRes['dailySendsRemaining'] ?? 0),
        'companyName'         => $user['company_name'] ?? 'Authorized Partner',
        'name'                => $user['name'],
    ];
    if (isset($otpRes['dummyOtp'])) {
        $sendPayload['dummyOtp'] = $otpRes['dummyOtp'];
    }

    Response::success($sendPayload, 'Developer OTP sent to registered mobile.');
}

if ($action === 'verify_otp') {
    $phone = trim((string)($input['phone'] ?? ''));
    $otp   = trim((string)($input['otp'] ?? ''));

    if (empty($phone) || empty($otp)) {
        Response::error('Mobile number and OTP are required.', 422);
    }

    $v = TwoFactorOtp::verify($db, $phone, $otp);
    if (empty($v['valid'])) {
        $status = (int)($v['httpStatus'] ?? 400);
        $details = [
            'blocked'           => !empty($v['blocked']),
            'retryAfter'        => (int)($v['retryAfter'] ?? 0),
            'remainingAttempts' => $v['remainingAttempts'] ?? null,
        ];
        Response::error((string)($v['error'] ?: 'Invalid OTP verification code.'), $status, $details);
    }

    $user = fetchAuthorizedUserByPhone($db, $phone);
    if (!$user) {
        Response::error('No authorized developer account found for this mobile number.', 404);
    }

    if (strtolower(trim((string)($user['status'] ?? 'active'))) !== 'active') {
        Response::error('This developer account is suspended or revoked.', 403);
    }

    $payload = buildAuthSuccessPayload($db, $user);
    Response::success($payload, 'Developer authenticated successfully.');
}

if ($action === 'password_login_step1') {
    $email    = strtolower(trim((string)($input['email'] ?? '')));
    $password = trim((string)($input['password'] ?? ''));

    if (empty($email) || empty($password)) {
        Response::error('Official email and password are required.', 422);
    }

    $stmt = $db->prepare("
        SELECT u.*, COALESCE(u.token_version, 1) AS token_version,
               d.name AS company_name
        FROM users u
        LEFT JOIN developers d ON d.id = u.developer_id
        WHERE LOWER(u.email) = ?
          AND u.role IN ('developer', 'admin', 'super_admin')
        ORDER BY CASE WHEN u.role = 'developer' THEN 0 ELSE 1 END, u.id DESC
        LIMIT 1
    ");
    $stmt->execute([$email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        Response::error('No authorized developer account found with this email.', 401);
    }
    if (strtolower(trim((string)($user['status'] ?? 'active'))) !== 'active') {
        Response::error('This developer account is suspended or revoked.', 403);
    }

    $hash = (string)($user['password_hash'] ?? '');
    $validPass = !empty($hash) && password_verify($password, $hash);
    if (!$validPass) {
        Response::error('Invalid official email or password.', 401);
    }

    $regPhone = (string)($user['phone'] ?? '');
    if (empty($regPhone)) {
        Response::error('No registered mobile number is linked to this developer account for 2FA OTP.', 422);
    }

    $otpRes = TwoFactorOtp::send($db, $regPhone);
    if (empty($otpRes['success'])) {
        $status = (int)($otpRes['httpStatus'] ?? 502);
        $details = [
            'blocked'             => !empty($otpRes['blocked']),
            'retryAfter'          => (int)($otpRes['retryAfter'] ?? 0),
            'dailyLimitReached'   => !empty($otpRes['dailyLimitReached']),
            'dailySendsRemaining' => $otpRes['dailySendsRemaining'] ?? null,
        ];
        Response::error((string)($otpRes['error'] ?? 'Failed to send 2FA OTP via SMS.'), $status, $details);
    }

    $step1Payload = [
        'requiresOtp'         => true,
        'userId'              => (int)$user['id'],
        'maskedPhone'         => maskPhone($regPhone),
        'otpLength'           => (int)($otpRes['otpLength'] ?? 6),
        'provider'            => (string)($otpRes['provider'] ?? '2factor'),
        'dailySendsRemaining' => (int)($otpRes['dailySendsRemaining'] ?? 0),
        'companyName'         => $user['company_name'] ?? 'Authorized Partner',
    ];
    if (isset($otpRes['dummyOtp'])) {
        $step1Payload['dummyOtp'] = $otpRes['dummyOtp'];
    }

    Response::success($step1Payload, 'Credentials verified. Enter the 2FA OTP sent to your registered mobile.');
}

if ($action === 'verify_2fa_otp') {
    $userId = (int)($input['userId'] ?? 0);
    $otp    = trim((string)($input['otp'] ?? ''));

    if ($userId <= 0 || empty($otp)) {
        Response::error('User ID and 2FA OTP are required.', 422);
    }

    $stmt = $db->prepare("
        SELECT u.*, COALESCE(u.token_version, 1) AS token_version,
               d.name AS company_name
        FROM users u
        LEFT JOIN developers d ON d.id = u.developer_id
        WHERE u.id = ?
          AND u.role IN ('developer', 'admin', 'super_admin')
        LIMIT 1
    ");
    $stmt->execute([$userId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || strtolower(trim((string)($user['status'] ?? 'active'))) !== 'active') {
        Response::error('Account not found or suspended.', 403);
    }

    $v = TwoFactorOtp::verify($db, (string)($user['phone'] ?? ''), $otp);
    if (empty($v['valid'])) {
        $status = (int)($v['httpStatus'] ?? 400);
        $details = [
            'blocked'           => !empty($v['blocked']),
            'retryAfter'        => (int)($v['retryAfter'] ?? 0),
            'remainingAttempts' => $v['remainingAttempts'] ?? null,
        ];
        Response::error((string)($v['error'] ?: 'Invalid 2FA OTP code.'), $status, $details);
    }

    $payload = buildAuthSuccessPayload($db, $user);
    Response::success($payload, 'Corporate 2FA verification succeeded.');
}

Response::error('Unsupported developer auth action.', 400);
