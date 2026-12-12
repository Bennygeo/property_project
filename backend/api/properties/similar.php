<?php
/**
 * GET /api/properties/similar.php?id={projectId}&limit=8
 * Returns similar projects ranked by locality and price proximity.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/media.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;
use Mannidam\Helpers\Media;

Response::initCors();

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    Response::error('Method not allowed', 405);
}

$id = trim((string)($_GET['id'] ?? ''));
if (empty($id)) {
    Response::error('Property / Project ID is required', 400);
}

$limit = max(1, min(4, (int)($_GET['limit'] ?? 4)));
$db = (new Database())->getConnection();

function formatSingleAmount(float $num): string {
    if ($num <= 0) return '';
    if ($num >= 10000000) {
        $cr = $num / 10000000;
        return '₹ ' . (round($cr, 2) == round($cr, 0) ? number_format($cr, 0) : number_format($cr, 2)) . ' Cr';
    }
    if ($num >= 100000) {
        $lakhs = $num / 100000;
        $val = round($lakhs, 2);
        return '₹ ' . ($val == round($lakhs, 0) ? number_format($val, 0) : number_format($val, 2)) . ' L';
    }
    return '₹ ' . number_format($num);
}

function formatStartingPrice(?float $from, ?float $to = null, ?float $sqftRate = null, ?int $minPlotSize = null): string {
    $f = (float)($from ?? 0);
    $t = (float)($to ?? 0);
    if ($f < 100000 && $sqftRate !== null && $sqftRate > 0) {
        $f = $sqftRate * ($minPlotSize ?: 800);
    }
    if ($f > 0 && $t > $f) {
        return formatSingleAmount($f) . ' - ' . formatSingleAmount($t);
    }
    if ($f > 0) {
        return 'Starting ' . formatSingleAmount($f);
    }
    return 'Price on Request';
}

// 1. Fetch target project attributes
$targetStmt = $db->prepare("
    SELECT project_id, category, locality, city, district, price_from, price_to, sqft_rate, min_plot_size
    FROM projects
    WHERE project_id = ?
    LIMIT 1
");
$targetStmt->execute([$id]);
$target = $targetStmt->fetch(PDO::FETCH_ASSOC);

if (!$target) {
    Response::error('Target project not found', 404);
}

$targetPriceFrom = (float)($target['price_from'] ?? 0);
$targetSqftRate  = (float)($target['sqft_rate'] ?? 0);
$targetMinSize   = (int)($target['min_plot_size'] ?? 0);
$targetPrice = 0.0;
if ($targetPriceFrom >= 100000) {
    $targetPrice = $targetPriceFrom;
} elseif ($targetSqftRate > 0) {
    $targetPrice = $targetSqftRate * ($targetMinSize ?: 800);
}

$priceMin = $targetPrice > 0 ? $targetPrice * 0.65 : 0.0;
$priceMax = $targetPrice > 0 ? $targetPrice * 1.35 : 0.0;

$locality = trim((string)($target['locality'] ?? ''));
$district = trim((string)($target['district'] ?? ''));
$city     = trim((string)($target['city'] ?? ''));
$category = trim((string)($target['category'] ?? ''));

$locLower = strtolower($locality);
$locLike  = $locality !== '' ? '%' . $locality . '%' : '';
$distLower = strtolower($district);
$cityLower = strtolower($city);

$effPriceExpr = "COALESCE(NULLIF(p.price_from, 0), p.sqft_rate * COALESCE(NULLIF(p.min_plot_size, 0), 800), 0)";

$sql = "
    SELECT
        p.project_id,
        p.project_name,
        p.category,
        p.type,
        p.locality,
        p.city,
        p.district,
        p.price_from,
        p.price_to,
        p.sqft_rate,
        p.min_plot_size,
        p.cover_image,
        p.possession_date,
        p.project_stage,
        p.rera_no,
        pd.rera_details,
        pd.gallery,
        CASE
            WHEN :loc1 <> '' AND LOWER(TRIM(COALESCE(p.locality, ''))) = :loc2 THEN 0
            WHEN (:locLike1 <> '' AND COALESCE(p.locality, '') LIKE :locLike2) THEN 1
            WHEN (:dist1 <> '' AND (LOWER(TRIM(COALESCE(p.district, ''))) = :dist2 OR LOWER(TRIM(COALESCE(p.city, ''))) = :dist3))
              OR (:city1 <> '' AND (LOWER(TRIM(COALESCE(p.city, ''))) = :city2 OR LOWER(TRIM(COALESCE(p.district, ''))) = :city3)) THEN 2
            ELSE 3
        END AS locality_tier,
        CASE
            WHEN :tp1 > 0 AND {$effPriceExpr} BETWEEN :pmin AND :pmax THEN 0
            ELSE 1
        END AS price_band_tier,
        CASE
            WHEN :tp2 > 0 AND {$effPriceExpr} > 0 THEN ABS({$effPriceExpr} - :tp3)
            ELSE 999999999999
        END AS price_diff
    FROM projects p
    LEFT JOIN project_details pd ON p.project_id = pd.project_id
    WHERE p.project_id <> :exclude_id
      AND (:target_cat = '' OR p.category = :target_cat2)
    ORDER BY locality_tier ASC, price_band_tier ASC, price_diff ASC, p.featured DESC
    LIMIT :lim
";

$stmt = $db->prepare($sql);
$stmt->bindValue(':loc1', $locLower, PDO::PARAM_STR);
$stmt->bindValue(':loc2', $locLower, PDO::PARAM_STR);
$stmt->bindValue(':locLike1', $locLike, PDO::PARAM_STR);
$stmt->bindValue(':locLike2', $locLike, PDO::PARAM_STR);
$stmt->bindValue(':dist1', $distLower, PDO::PARAM_STR);
$stmt->bindValue(':dist2', $distLower, PDO::PARAM_STR);
$stmt->bindValue(':dist3', $distLower, PDO::PARAM_STR);
$stmt->bindValue(':city1', $cityLower, PDO::PARAM_STR);
$stmt->bindValue(':city2', $cityLower, PDO::PARAM_STR);
$stmt->bindValue(':city3', $cityLower, PDO::PARAM_STR);
$stmt->bindValue(':tp1', $targetPrice);
$stmt->bindValue(':pmin', $priceMin);
$stmt->bindValue(':pmax', $priceMax);
$stmt->bindValue(':tp2', $targetPrice);
$stmt->bindValue(':tp3', $targetPrice);
$stmt->bindValue(':exclude_id', $id, PDO::PARAM_STR);
$stmt->bindValue(':target_cat', $category, PDO::PARAM_STR);
$stmt->bindValue(':target_cat2', $category, PDO::PARAM_STR);
$stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
$stmt->execute();

$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
$items = [];

foreach ($rows as $r) {
    $pFrom = $r['price_from'] !== null ? (float)$r['price_from'] : null;
    $pTo   = $r['price_to'] !== null ? (float)$r['price_to'] : null;
    $rate  = $r['sqft_rate'] !== null ? (float)$r['sqft_rate'] : null;
    $minSz = (int)($r['min_plot_size'] ?? 0);

    $mainImg = (!empty($r['cover_image']) && Media::isValidUrl($r['cover_image']))
        ? $r['cover_image']
        : 'assets/property-images/ggcdcef_1732708499_533882369_optOrig.jpg';
    $gallery = Media::resolveGallery($r['gallery'] ?? '', $mainImg, 1);
    $imageUrl = $gallery[0] ?? $mainImg;

    $rawPossession = trim((string)($r['possession_date'] ?? ''));
    $rawStage      = trim((string)($r['project_stage'] ?? ''));
    if ($rawPossession !== '' && strtoupper($rawPossession) !== 'NULL' && strtoupper($rawPossession) !== 'N/A') {
        $possessionLabel = stripos($rawPossession, 'possession') !== false
            ? $rawPossession
            : 'Possession from ' . $rawPossession;
    } elseif ($rawStage !== '' && strtoupper($rawStage) !== 'NULL') {
        $possessionLabel = $rawStage;
    } else {
        $possessionLabel = 'Ready to Construct';
    }

    $reraNo  = trim((string)($r['rera_no'] ?? ''));
    $reraDet = trim((string)($r['rera_details'] ?? ''));
    $isRera  = ($reraNo !== '' && strtoupper($reraNo) !== 'NULL' && strtoupper($reraNo) !== 'NO')
            || ($reraDet !== '' && strtoupper($reraDet) !== 'NULL' && strtoupper($reraDet) !== 'NO');

    $propType = trim((string)($r['category'] ?? ''));
    if ($propType === '' || strtoupper($propType) === 'NULL') {
        $propType = 'Residential Plot';
    }

    $items[] = [
        'id'              => $r['project_id'],
        'projectName'     => $r['project_name'] ?: 'Residential Plot Layout',
        'propertyType'    => $propType,
        'locality'        => $r['locality'] ?: '',
        'city'            => $r['city'] ?: '',
        'district'        => $r['district'] ?: '',
        'price'           => formatStartingPrice($pFrom, $pTo, $rate, $minSz),
        'pricePerSqFt'    => ($rate && $rate > 0) ? ('₹ ' . number_format($rate, 0) . ' / sq.ft') : '',
        'imageUrl'        => $imageUrl,
        'isRera'          => $isRera,
        'possessionLabel' => $possessionLabel,
    ];
}

Response::success($items, 'Similar projects retrieved successfully');
