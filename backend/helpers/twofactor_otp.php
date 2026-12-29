<?php

declare(strict_types=1);

namespace Mannidam\Helpers;

/**
 * 2Factor.in SMS OTP Helper with Rate Limiting
 *
 * Uses:
 * - Send:   GET https://2factor.in/API/V1/{API_KEY}/SMS/+91{LAST10}/AUTOGEN/{TEMPLATE}
 * - Verify: GET https://2factor.in/API/V1/{API_KEY}/SMS/VERIFY/{SESSION_ID}/{OTP}
 *           (fallback: VERIFY3/+91{LAST10}/{OTP})
 *
 * Rate Limits (per phone_last10):
 * - Max 5 wrong OTP attempts -> blocked for 60 seconds (1 minute)
 * - Max 15 OTP sends per calendar day (CURDATE())
 */
class TwoFactorOtp
{
    private const BASE_URL = 'https://2factor.in/API/V1';
    private const MAX_WRONG_ATTEMPTS = 5;
    private const BLOCK_DURATION_SECONDS = 60;
    private const MAX_DAILY_SENDS = 15;

    private static function getApiKey(): string
    {
        $envKey = getenv('TWOFACTOR_API_KEY');
        if (is_string($envKey) && trim($envKey) !== '') {
            return trim($envKey);
        }
        if (class_exists(Settings::class)) {
            return trim((string) Settings::get('twofactor_api_key', ''));
        }
        return '';
    }

    private static function getTemplate(): string
    {
        $envTpl = getenv('TWOFACTOR_OTP_TEMPLATE');
        if (is_string($envTpl) && trim($envTpl) !== '') {
            return trim($envTpl);
        }
        if (class_exists(Settings::class)) {
            $tpl = trim((string) Settings::get('twofactor_otp_template', 'OTP1'));
            return $tpl !== '' ? $tpl : 'OTP1';
        }
        return 'OTP1';
    }

    public static function isConfigured(): bool
    {
        return self::getApiKey() !== '';
    }

    public static function normalizeLast10(string $phone): string
    {
        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        if (strlen($digits) >= 10) {
            return substr($digits, -10);
        }
        return $digits;
    }

    private static function ensureTable(\PDO $db): void
    {
        $db->exec("
            CREATE TABLE IF NOT EXISTS otp_sessions (
                id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                phone_last10 VARCHAR(15) NOT NULL,
                session_id VARCHAR(128) NOT NULL,
                expires_at DATETIME NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_phone_expires (phone_last10, expires_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
    }

    private static function ensureRateLimitTable(\PDO $db): void
    {
        $db->exec("
            CREATE TABLE IF NOT EXISTS otp_rate_limits (
                phone_last10 VARCHAR(15) PRIMARY KEY,
                failed_attempts INT UNSIGNED NOT NULL DEFAULT 0,
                blocked_until DATETIME NULL,
                daily_send_count INT UNSIGNED NOT NULL DEFAULT 0,
                daily_send_date DATE NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
    }

    private static function getRateLimitRow(\PDO $db, string $last10): array
    {
        $stmt = $db->prepare("
            SELECT
                failed_attempts,
                blocked_until,
                COALESCE(TIMESTAMPDIFF(SECOND, NOW(), blocked_until), 0) AS block_remaining_sec,
                daily_send_count,
                daily_send_date,
                CURDATE() AS today
            FROM otp_rate_limits
            WHERE phone_last10 = ?
            LIMIT 1
        ");
        $stmt->execute([$last10]);
        $row = $stmt->fetch(\PDO::FETCH_ASSOC);

        if (!$row) {
            $today = (string) $db->query('SELECT CURDATE()')->fetchColumn();
            return [
                'failed_attempts' => 0,
                'blocked_until' => null,
                'block_remaining_sec' => 0,
                'daily_send_count' => 0,
                'daily_send_date' => null,
                'today' => $today,
            ];
        }

        return [
            'failed_attempts' => (int) ($row['failed_attempts'] ?? 0),
            'blocked_until' => $row['blocked_until'],
            'block_remaining_sec' => max(0, (int) ($row['block_remaining_sec'] ?? 0)),
            'daily_send_count' => (int) ($row['daily_send_count'] ?? 0),
            'daily_send_date' => $row['daily_send_date'],
            'today' => (string) ($row['today'] ?? ''),
        ];
    }

    private static function httpGetJson(string $url): array
    {
        if (!function_exists('curl_init')) {
            return ['httpCode' => 0, 'body' => null, 'error' => 'cURL extension is not enabled on the server.'];
        }

        $execCurl = static function (bool $verifyPeer) use ($url): array {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 15,
                CURLOPT_CONNECTTIMEOUT => 8,
                CURLOPT_SSL_VERIFYPEER => $verifyPeer,
                CURLOPT_SSL_VERIFYHOST => $verifyPeer ? 2 : 0,
                CURLOPT_HTTPHEADER => ['Accept: application/json'],
            ]);
            $raw = curl_exec($ch);
            $errno = curl_errno($ch);
            $err = curl_error($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            return ['raw' => $raw, 'errno' => $errno, 'err' => $err, 'code' => $code];
        };

        $res = $execCurl(true);

        // Local XAMPP / CLI fallback when CA bundle is missing (errno 60)
        $isLocal = PHP_SAPI === 'cli'
            || in_array($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1', ['127.0.0.1', '::1'], true);
        if ($res['errno'] === 60 && $isLocal) {
            $res = $execCurl(false);
        }

        if ($res['errno'] !== 0 || $res['raw'] === false) {
            return [
                'httpCode' => $res['code'],
                'body' => null,
                'error' => $res['err'] !== '' ? $res['err'] : 'Network error contacting 2Factor.in.',
            ];
        }

        $decoded = json_decode((string) $res['raw'], true);
        if (!is_array($decoded)) {
            return [
                'httpCode' => $res['code'],
                'body' => null,
                'error' => 'Unexpected non-JSON response from 2Factor.in.',
            ];
        }

        return [
            'httpCode' => $res['code'],
            'body' => $decoded,
            'error' => null,
        ];
    }

    public static function send(\PDO $db, string $phone): array
    {
        $last10 = self::normalizeLast10($phone);
        if (strlen($last10) !== 10) {
            return [
                'success' => false,
                'httpStatus' => 422,
                'error' => 'Please enter a valid 10-digit Indian mobile number.',
            ];
        }

        self::ensureRateLimitTable($db);
        $rl = self::getRateLimitRow($db, $last10);

        if ($rl['block_remaining_sec'] > 0) {
            $sec = (int) $rl['block_remaining_sec'];
            return [
                'success' => false,
                'httpStatus' => 429,
                'blocked' => true,
                'retryAfter' => $sec,
                'error' => "Too many wrong OTP attempts. Please try again in {$sec} seconds.",
            ];
        }

        $todayCount = ($rl['daily_send_date'] === $rl['today']) ? (int) $rl['daily_send_count'] : 0;
        if ($todayCount >= self::MAX_DAILY_SENDS) {
            return [
                'success' => false,
                'httpStatus' => 429,
                'dailyLimitReached' => true,
                'dailySendsRemaining' => 0,
                'error' => 'Daily OTP limit reached (' . self::MAX_DAILY_SENDS . ' of ' . self::MAX_DAILY_SENDS . ' used today). Please try again tomorrow.',
            ];
        }

        $recordSend = static function () use ($db, $last10, $todayCount): int {
            $newCount = $todayCount + 1;
            $up = $db->prepare('
                INSERT INTO otp_rate_limits (phone_last10, failed_attempts, blocked_until, daily_send_count, daily_send_date)
                VALUES (?, 0, NULL, ?, CURDATE())
                ON DUPLICATE KEY UPDATE
                    failed_attempts = 0,
                    blocked_until = NULL,
                    daily_send_count = VALUES(daily_send_count),
                    daily_send_date = VALUES(daily_send_date)
            ');
            $up->execute([$last10, $newCount]);
            return max(0, self::MAX_DAILY_SENDS - $newCount);
        };

        if (!self::isConfigured()) {
            $remaining = $recordSend();
            return [
                'success' => true,
                'provider' => 'dev-fallback',
                'otpLength' => 4,
                'dummyOtp' => '1111',
                'sessionId' => 'dev-fallback',
                'dailySendsRemaining' => $remaining,
            ];
        }

        $apiKey = self::getApiKey();
        $template = self::getTemplate();
        $url = self::BASE_URL
            . '/' . rawurlencode($apiKey)
            . '/SMS/' . rawurlencode('+91' . $last10)
            . '/AUTOGEN/' . rawurlencode($template);

        $res = self::httpGetJson($url);
        $json = $res['body'];

        if (
            is_array($json)
            && strcasecmp((string) ($json['Status'] ?? ''), 'Success') === 0
            && !empty($json['Details'])
        ) {
            $sessionId = trim((string) $json['Details']);
            self::ensureTable($db);

            $del = $db->prepare('DELETE FROM otp_sessions WHERE phone_last10 = ?');
            $del->execute([$last10]);

            $ins = $db->prepare('
                INSERT INTO otp_sessions (phone_last10, session_id, expires_at)
                VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))
            ');
            $ins->execute([$last10, $sessionId]);

            $remaining = $recordSend();

            return [
                'success' => true,
                'provider' => '2factor',
                'otpLength' => 6,
                'sessionId' => $sessionId,
                'dailySendsRemaining' => $remaining,
            ];
        }

        $errMsg = is_array($json) && !empty($json['Details'])
            ? (string) $json['Details']
            : ($res['error'] ?? 'Failed to send SMS OTP via 2Factor.');

        return [
            'success' => false,
            'httpStatus' => 502,
            'error' => $errMsg,
        ];
    }

    public static function verify(\PDO $db, string $phone, string $otp): array
    {
        $last10 = self::normalizeLast10($phone);
        $cleanOtp = preg_replace('/\D+/', '', trim($otp)) ?? '';

        if (strlen($last10) !== 10) {
            return [
                'valid' => false,
                'httpStatus' => 422,
                'error' => 'Invalid mobile number.',
            ];
        }

        if ($cleanOtp === '') {
            return [
                'valid' => false,
                'httpStatus' => 422,
                'error' => 'Please enter the OTP sent to your mobile.',
            ];
        }

        self::ensureRateLimitTable($db);
        $rl = self::getRateLimitRow($db, $last10);

        if ($rl['block_remaining_sec'] > 0) {
            $sec = (int) $rl['block_remaining_sec'];
            return [
                'valid' => false,
                'httpStatus' => 429,
                'blocked' => true,
                'retryAfter' => $sec,
                'remainingAttempts' => 0,
                'error' => "Too many wrong OTP attempts. Blocked for {$sec} seconds.",
            ];
        }

        if ($rl['blocked_until'] !== null && $rl['block_remaining_sec'] <= 0) {
            $db->prepare('UPDATE otp_rate_limits SET failed_attempts = 0, blocked_until = NULL WHERE phone_last10 = ?')
                ->execute([$last10]);
            $currentFails = 0;
        } else {
            $currentFails = (int) $rl['failed_attempts'];
        }

        $isMatch = false;
        $errMsg = 'Invalid or expired OTP.';

        if (!self::isConfigured()) {
            $isMatch = ($cleanOtp === '1111');
            $errMsg = 'Invalid OTP. Please enter 1111 in dev mode';
        } else {
            self::ensureTable($db);

            $stmt = $db->prepare('
                SELECT session_id
                FROM otp_sessions
                WHERE phone_last10 = ? AND expires_at >= NOW()
                ORDER BY id DESC
                LIMIT 1
            ');
            $stmt->execute([$last10]);
            $row = $stmt->fetch(\PDO::FETCH_ASSOC);

            $apiKey = self::getApiKey();
            if ($row && !empty($row['session_id'])) {
                $url = self::BASE_URL
                    . '/' . rawurlencode($apiKey)
                    . '/SMS/VERIFY/' . rawurlencode((string) $row['session_id'])
                    . '/' . rawurlencode($cleanOtp);
            } else {
                $url = self::BASE_URL
                    . '/' . rawurlencode($apiKey)
                    . '/SMS/VERIFY3/' . rawurlencode('+91' . $last10)
                    . '/' . rawurlencode($cleanOtp);
            }

            $res = self::httpGetJson($url);
            $json = $res['body'];

            if (is_array($json) && strcasecmp((string) ($json['Status'] ?? ''), 'Success') === 0) {
                $details = (string) ($json['Details'] ?? '');
                if ($details === '' || stripos($details, 'Matched') !== false || stripos($details, 'Verified') !== false) {
                    $isMatch = true;
                }
            }

            if (!$isMatch) {
                $errMsg = is_array($json) && !empty($json['Details'])
                    ? (string) $json['Details']
                    : ($res['error'] ?? 'Invalid or expired OTP');
            }
        }

        if ($isMatch) {
            $db->prepare('DELETE FROM otp_sessions WHERE phone_last10 = ?')->execute([$last10]);
            $db->prepare('UPDATE otp_rate_limits SET failed_attempts = 0, blocked_until = NULL WHERE phone_last10 = ?')
                ->execute([$last10]);

            return [
                'valid' => true,
                'error' => '',
            ];
        }

        $newFails = $currentFails + 1;
        if ($newFails >= self::MAX_WRONG_ATTEMPTS) {
            $up = $db->prepare('
                INSERT INTO otp_rate_limits (phone_last10, failed_attempts, blocked_until, daily_send_count, daily_send_date)
                VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 60 SECOND), 0, NULL)
                ON DUPLICATE KEY UPDATE
                    failed_attempts = VALUES(failed_attempts),
                    blocked_until = DATE_ADD(NOW(), INTERVAL 60 SECOND)
            ');
            $up->execute([$last10, $newFails]);

            return [
                'valid' => false,
                'httpStatus' => 429,
                'blocked' => true,
                'retryAfter' => self::BLOCK_DURATION_SECONDS,
                'remainingAttempts' => 0,
                'error' => 'Too many wrong OTP attempts (5/5). Blocked for 1 minute.',
            ];
        }

        $up = $db->prepare('
            INSERT INTO otp_rate_limits (phone_last10, failed_attempts, blocked_until, daily_send_count, daily_send_date)
            VALUES (?, ?, NULL, 0, NULL)
            ON DUPLICATE KEY UPDATE
                failed_attempts = VALUES(failed_attempts),
                blocked_until = NULL
        ');
        $up->execute([$last10, $newFails]);

        $remaining = self::MAX_WRONG_ATTEMPTS - $newFails;
        $attemptWord = $remaining === 1 ? 'attempt' : 'attempts';

        return [
            'valid' => false,
            'httpStatus' => 400,
            'blocked' => false,
            'retryAfter' => 0,
            'remainingAttempts' => $remaining,
            'error' => "{$errMsg}. {$remaining} {$attemptWord} remaining.",
        ];
    }
}
