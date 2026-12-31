<?php
/**
 * CLI / Manual Seeder for `project_interactive_layouts` and `project_interactive_plots`.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/interactive_layout_helper.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\InteractiveLayoutHelper;

$pdo = (new Database())->getConnection();
InteractiveLayoutHelper::ensureTables($pdo);

$data = require __DIR__ . '/seed_sapphire_layout_data.php';
InteractiveLayoutHelper::upsertProjectLayout($pdo, $data);

echo "Seeded interactive layout '{$data['id']}' with " . count($data['plots']) . " plots.\n";
