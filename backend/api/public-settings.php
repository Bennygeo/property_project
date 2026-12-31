<?php
/**
 * /api/public-settings.php
 * Public read-only platform feature flags for the storefront.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/settings.php';

use Mannidam\Helpers\Response;
use Mannidam\Helpers\Settings;

Response::initCors();

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    Response::error('Method not allowed', 405);
}

$immediateOffers = Settings::get('immediate_offers_enabled', '0') === '1';

Response::success([
    'immediateOffersEnabled' => $immediateOffers,
], 'Public settings loaded');
