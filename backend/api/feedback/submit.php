<?php
/**
 * POST /api/feedback/submit.php
 * Saves user feedback to the MySQL user_feedback table and returns a reference code.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;

Response::initCors();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    Response::error('Method not allowed', 405);
}

$input = Response::getJsonInput();

$userRole    = trim((string)($input['userRole'] ?? 'General Visitor'));
$category    = trim((string)($input['category'] ?? ''));
$rating      = (int)($input['rating'] ?? 0);
$name        = trim((string)($input['name'] ?? ''));
$email       = trim((string)($input['email'] ?? ''));
$phone       = trim((string)($input['phone'] ?? ''));
$propertyRef = trim((string)($input['propertyRef'] ?? ''));
$message     = trim((string)($input['message'] ?? ''));

if ($category === '') {
    Response::error('Please select a feedback category.', 422);
}
if ($rating < 1 || $rating > 5) {
    Response::error('Please select a rating between 1 and 5.', 422);
}
if ($name === '' || mb_strlen($name) < 2) {
    Response::error('Please enter your name.', 422);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    Response::error('Please enter a valid email address.', 422);
}
if (mb_strlen($message) < 10) {
    Response::error('Please provide at least 10 characters in your feedback.', 422);
}

$db = (new Database())->getConnection();

$db->exec("
    CREATE TABLE IF NOT EXISTS user_feedback (
        id INT AUTO_INCREMENT PRIMARY KEY,
        reference_code VARCHAR(32) NOT NULL,
        user_role VARCHAR(60) NOT NULL,
        category VARCHAR(80) NOT NULL,
        rating TINYINT NOT NULL,
        name VARCHAR(120) NOT NULL,
        email VARCHAR(160) NOT NULL,
        phone VARCHAR(32) NULL,
        property_ref VARCHAR(160) NULL,
        message TEXT NOT NULL,
        ip_address VARCHAR(64) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
");

$refCode = 'FAP-FB-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));
$ipAddress = $_SERVER['REMOTE_ADDR'] ?? null;

$stmt = $db->prepare("
    INSERT INTO user_feedback (
        reference_code, user_role, category, rating, name, email, phone, property_ref, message, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
");

$stmt->execute([
    mb_substr($refCode, 0, 32),
    mb_substr($userRole ?: 'General Visitor', 0, 60),
    mb_substr($category, 0, 80),
    $rating,
    mb_substr($name, 0, 120),
    mb_substr($email, 0, 160),
    $phone !== '' ? mb_substr($phone, 0, 32) : null,
    $propertyRef !== '' ? mb_substr($propertyRef, 0, 160) : null,
    $message,
    $ipAddress !== null ? mb_substr((string)$ipAddress, 0, 64) : null
]);

Response::success([
    'id'            => (int)$db->lastInsertId(),
    'referenceCode' => $refCode
], 'Thank you for your feedback!');
