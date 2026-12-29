<?php
/**
 * Server-Signed HS256 JWT & Bearer Session Verification Helper
 * Issues and verifies session tokens containing { userId, role, developerId, tokenVersion }.
 */

declare(strict_types=1);

namespace Mannidam\Helpers;

use PDO;

class AuthToken {
    private static function getSecret(): string {
        $envSecret = getenv('FAP_JWT_SECRET') ?: getenv('JWT_SECRET') ?: ($_ENV['JWT_SECRET'] ?? '');
        if (is_string($envSecret) && strlen($envSecret) >= 16) {
            return $envSecret;
        }
        // Deterministic server-side secret derived from environment/app salt (never sent to clients)
        $dbPass = (string)($_ENV['DB_PASS'] ?? 'property@77');
        return hash('sha256', 'FindAPlot_Developer_JWT_2026_' . $dbPass . '_' . __DIR__);
    }

    private static function base64UrlEncode(string $data): string {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function base64UrlDecode(string $data): string {
        $remainder = strlen($data) % 4;
        if ($remainder > 0) {
            $data .= str_repeat('=', 4 - $remainder);
        }
        $decoded = base64_decode(strtr($data, '-_', '+/'), true);
        return $decoded === false ? '' : $decoded;
    }

    public static function issue(array $claims, int $ttlSeconds = 604800): string {
        $now = time();
        $header = ['alg' => 'HS256', 'typ' => 'JWT'];
        $payload = array_merge($claims, [
            'iat' => $now,
            'exp' => $now + $ttlSeconds,
        ]);

        $h = self::base64UrlEncode((string)json_encode($header));
        $p = self::base64UrlEncode((string)json_encode($payload));
        $sig = hash_hmac('sha256', $h . '.' . $p, self::getSecret(), true);
        return $h . '.' . $p . '.' . self::base64UrlEncode($sig);
    }

    public static function verify(string $token): ?array {
        $parts = explode('.', trim($token));
        if (count($parts) !== 3) {
            return null;
        }
        [$h, $p, $s] = $parts;
        $expectedSig = self::base64UrlEncode(
            hash_hmac('sha256', $h . '.' . $p, self::getSecret(), true)
        );
        if (!hash_equals($expectedSig, $s)) {
            return null;
        }

        $payloadJson = self::base64UrlDecode($p);
        if ($payloadJson === '') {
            return null;
        }
        $claims = json_decode($payloadJson, true);
        if (!is_array($claims)) {
            return null;
        }
        if (isset($claims['exp']) && (int)$claims['exp'] < time()) {
            return null;
        }
        return $claims;
    }

    public static function getBearerToken(): ?string {
        $headers = [];
        if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
            $headers[] = $_SERVER['HTTP_AUTHORIZATION'];
        }
        if (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            $headers[] = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        }
        if (function_exists('apache_request_headers')) {
            $apacheHeaders = apache_request_headers();
            if (is_array($apacheHeaders)) {
                foreach ($apacheHeaders as $k => $v) {
                    if (strtolower((string)$k) === 'authorization') {
                        $headers[] = (string)$v;
                    }
                }
            }
        }

        foreach ($headers as $h) {
            if (preg_match('/Bearer\s+(.+)$/i', trim((string)$h), $m)) {
                return trim($m[1]);
            }
        }
        return null;
    }

    public static function ensureUsersAuthColumns(PDO $db): void {
        try {
            $cols = $db->query("SHOW COLUMNS FROM users")->fetchAll(PDO::FETCH_COLUMN);
            if (!in_array('token_version', $cols, true)) {
                $db->exec("ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 1");
            }
            if (!in_array('developer_id', $cols, true)) {
                $db->exec("ALTER TABLE users ADD COLUMN developer_id INT NULL");
            }
        } catch (\Throwable $ignore) {
        }
    }

    private static function deny(string $message, int $statusCode = 401): never {
        http_response_code($statusCode);
        echo json_encode([
            'success' => false,
            'message' => $message,
            'error'   => $message,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    /**
     * Strictly verifies Bearer JWT, checks active DB user & token_version,
     * and enforces role + developer_id from the verified session.
     */
    public static function requireDeveloperContext(PDO $db, bool $allowAdmin = true): array {
        self::ensureUsersAuthColumns($db);

        $token = self::getBearerToken();
        if (!$token) {
            self::deny('Authentication required. Please sign in at /developer/login.', 401);
        }

        $claims = self::verify($token);
        if (!$claims) {
            self::deny('Session expired or invalid token. Please sign in again.', 401);
        }

        $userId = (int)($claims['userId'] ?? 0);
        if ($userId <= 0) {
            self::deny('Invalid session claims.', 401);
        }

        $stmt = $db->prepare("
            SELECT id, name, email, phone, role, developer_id, status, permissions,
                   COALESCE(token_version, 1) AS token_version
            FROM users
            WHERE id = ?
            LIMIT 1
        ");
        $stmt->execute([$userId]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$user) {
            self::deny('Account not found. Please sign in again.', 401);
        }

        $status = strtolower(trim((string)($user['status'] ?? 'active')));
        if ($status !== 'active') {
            self::deny('Your developer access has been suspended or revoked. Contact Super Admin.', 403);
        }

        $dbTokenVer = (int)($user['token_version'] ?? 1);
        $claimTokenVer = (int)($claims['tokenVersion'] ?? 1);
        if ($dbTokenVer !== $claimTokenVer) {
            self::deny('Your session has been invalidated. Please sign in again.', 401);
        }

        $role = strtolower(trim((string)($user['role'] ?? 'buyer')));
        $isAdmin = in_array($role, ['admin', 'super_admin'], true);
        if ($role !== 'developer' && !($allowAdmin && $isAdmin)) {
            self::deny('Access denied: Developer authorization required.', 403);
        }

        $developerId = (int)($user['developer_id'] ?? 0);
        if ($role === 'developer' && $developerId <= 0) {
            self::deny('No builder company is linked to this developer account. Contact Super Admin.', 403);
        }

        $perms = [];
        if (!empty($user['permissions'])) {
            $decoded = json_decode((string)$user['permissions'], true);
            if (is_array($decoded)) {
                $perms = $decoded;
            }
        }

        return [
            'user'        => $user,
            'userId'      => (int)$user['id'],
            'role'        => $role,
            'isAdmin'     => $isAdmin,
            'developerId' => $developerId,
            'permissions' => $perms,
            'claims'      => $claims,
        ];
    }

    /**
     * Strictly verifies Bearer JWT for any active authenticated user (buyer, developer, or staff/admin).
     */
    public static function requireUser(PDO $db): array {
        self::ensureUsersAuthColumns($db);

        $token = self::getBearerToken();
        if (!$token) {
            self::deny('Authentication required. Please sign in.', 401);
        }

        $claims = self::verify($token);
        if (!$claims) {
            self::deny('Session expired or invalid token. Please sign in again.', 401);
        }

        $userId = (int)($claims['userId'] ?? 0);
        if ($userId <= 0) {
            self::deny('Invalid session claims.', 401);
        }

        $stmt = $db->prepare("
            SELECT id, name, email, phone, role, developer_id, status, permissions,
                   COALESCE(token_version, 1) AS token_version
            FROM users
            WHERE id = ?
            LIMIT 1
        ");
        $stmt->execute([$userId]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$user) {
            self::deny('Account not found. Please sign in again.', 401);
        }

        $status = strtolower(trim((string)($user['status'] ?? 'active')));
        if ($status !== 'active') {
            self::deny('Account has been suspended or revoked.', 403);
        }

        $dbTokenVer = (int)($user['token_version'] ?? 1);
        $claimTokenVer = (int)($claims['tokenVersion'] ?? 1);
        if ($dbTokenVer !== $claimTokenVer) {
            self::deny('Your session has been invalidated. Please sign in again.', 401);
        }

        $role = strtolower(trim((string)($user['role'] ?? 'buyer')));
        $perms = [];
        if (!empty($user['permissions'])) {
            $decoded = json_decode((string)$user['permissions'], true);
            if (is_array($decoded)) {
                $perms = $decoded;
            }
        }

        return [
            'user'        => $user,
            'userId'      => (int)$user['id'],
            'role'        => $role,
            'developerId' => (int)($user['developer_id'] ?? 0),
            'permissions' => $perms,
            'claims'      => $claims,
        ];
    }

    /**
     * Strictly verifies Bearer JWT and enforces an authorized admin/staff role.
     */
    public static function requireAdmin(PDO $db, ?array $allowedRoles = null): array {
        $ctx = self::requireUser($db);
        $roles = $allowedRoles ?? [
            'super_admin',
            'admin',
            'co_admin',
            'sales_executive',
            'property_advisor',
            'operations_executive',
            'finance_admin',
            'content_gis_admin',
        ];
        if (!in_array($ctx['role'], $roles, true)) {
            self::deny('Access denied: Administrative authorization required.', 403);
        }
        return $ctx;
    }
}
