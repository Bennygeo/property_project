<?php

declare(strict_types=1);

namespace Mannidam\Helpers;

/**
 * 2Factor.in SMS OTP Helper
 *
 * Uses:
 * - Send:   GET https://2factor.in/API/V1/{API_KEY}/SMS/+91{LAST10}/AUTOGEN/{TEMPLATE}
 * - Verify: GET https://2factor.in/API/V1/{API_KEY}/SMS/VERIFY/{SESSION_ID}/{OTP}
 *           (fallback: VERIFY3/+91{LAST10}/{OTP})
 *
 * API key and template are read from TWOFACTOR_API_KEY / TWOFACTOR_OTP_TEMPLATE
 * environment variables or MySQL platform_settings (twofactor_api_key, twofactor_otp_template).
 * Falls back to dev dummy OTP '1111' only when no API key is configured.
 */
class TwoFactorOtp
{
    private const BASE_URL = 'https://2factor.in/API/V1';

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
                'error' => 'Please enter a valid 10-digit Indian mobile number.',
            ];
        }

        if (!self::isConfigured()) {
            return [
                'success' => true,
                'provider' => 'dev-fallback',
                'otpLength' => 4,
                'dummyOtp' => '1111',
                'sessionId' => 'dev-fallback',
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

            return [
                'success' => true,
                'provider' => '2factor',
                'otpLength' => 6,
                'sessionId' => $sessionId,
            ];
        }

        $errMsg = is_array($json) && !empty($json['Details'])
            ? (string) $json['Details']
            : ($res['error'] ?? 'Failed to send SMS OTP via 2Factor.');

        return [
            'success' => false,
            'error' => $errMsg,
        ];
    }

    public static function verify(\PDO $db, string $phone, string $otp): array
    {
        $last10 = self::normalizeLast10($phone);
        $cleanOtp = preg_replace('/\D+/', '', trim($otp)) ?? '';

        if (!self::isConfigured()) {
            $ok = ($cleanOtp === '1111');
            return [
                'valid' => $ok,
                'error' => $ok ? '' : 'Invalid OTP. Please enter 1111 in dev mode.',
            ];
        }

        if (strlen($last10) !== 10) {
            return [
                'valid' => false,
                'error' => 'Invalid mobile number.',
            ];
        }

        if ($cleanOtp === '') {
            return [
                'valid' => false,
                'error' => 'Please enter the OTP sent to your mobile.',
            ];
        }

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
                $del = $db->prepare('DELETE FROM otp_sessions WHERE phone_last10 = ?');
                $del->execute([$last10]);
                return [
                    'valid' => true,
                    'error' => '',
                ];
            }
        }

        $errMsg = is_array($json) && !empty($json['Details'])
            ? (string) $json['Details']
            : ($res['error'] ?? 'Invalid or expired OTP. Please try again.');

        return [
            'valid' => false,
            'error' => $errMsg,
        ];
    }
}
