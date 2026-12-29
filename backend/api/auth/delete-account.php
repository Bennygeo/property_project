<?php
/**
 * POST /api/auth/delete-account.php
 * Permanently removes user account and cascades data deletion across shortlists, visits, and wallet.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/auth_token.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;
use Mannidam\Helpers\AuthToken;

Response::initCors();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    Response::error('Method not allowed', 405);
}

$input = Response::getJsonInput();
$confirmation = strtoupper(trim((string)($input['confirmation'] ?? $_POST['confirmation'] ?? $_GET['confirmation'] ?? '')));

if ($confirmation !== 'DELETE') {
    Response::error('Please type "DELETE" to confirm account termination', 400);
}

$db = (new Database())->getConnection();
$auth = AuthToken::requireUser($db);
$userId = (int)$auth['userId'];

if (in_array($auth['role'], ['admin', 'super_admin'], true)) {
    Response::error('Protected administrative accounts cannot be deleted via self-service.', 403);
}

// Verify user exists
$checkStmt = $db->prepare("SELECT id, name, phone FROM users WHERE id = ?");
$checkStmt->execute([$userId]);
$user = $checkStmt->fetch();

if (!$user) {
    Response::error('User account does not exist or has already been deleted', 404);
}

// Cascade delete user
$deleteStmt = $db->prepare("DELETE FROM users WHERE id = ?");
$deleteStmt->execute([$userId]);

Response::success([
    'deletedUserId' => $userId,
    'userName'      => $user['name'],
], 'Account and all associated registry records have been permanently deleted.');
