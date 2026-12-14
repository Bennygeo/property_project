<?php
/**
 * POST /api/ai/search.php
 * GET  /api/ai/search.php?action=status
 *
 * Conversational Property Search & Advisor powered by Google Gemini 2.5 Flash-Lite.
 * Falls back cleanly to deterministic local matching if GEMINI_API_KEY is not configured.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/settings.php';

use Mannidam\Helpers\Response;
use Mannidam\Helpers\Settings;

Response::initCors();

const GEMINI_MODEL_ID = 'gemini-2.5-flash-lite';

function getGeminiApiKey(): string {
    $envKey = trim((string)(getenv('GEMINI_API_KEY') ?: ''));
    if ($envKey !== '') {
        return $envKey;
    }
    $settingKey = trim((string)Settings::get('gemini_api_key', ''));
    return $settingKey;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $action = trim((string)($_GET['action'] ?? 'status'));
    if ($action === 'status') {
        $hasKey = getGeminiApiKey() !== '';
        Response::success([
            'model'            => GEMINI_MODEL_ID,
            'geminiConfigured' => $hasKey,
            'mode'             => $hasKey ? 'gemini_live' : 'local_smart_fallback',
        ], 'AI Search status');
    }
    Response::error('Unsupported action', 400);
}

if ($method !== 'POST') {
    Response::error('Method not allowed', 405);
}

$input = Response::getJsonInput();
$query = trim((string)($input['query'] ?? ''));
if ($query === '') {
    Response::error('Query is required', 400);
}

$categoryFilter = trim((string)($input['categoryFilter'] ?? 'all'));
$history = is_array($input['history'] ?? null) ? array_slice($input['history'], -6) : [];
$inventory = is_array($input['inventory'] ?? null) ? array_slice($input['inventory'], 0, 80) : [];

// Normalize inventory items for compact prompt & deterministic fallback
$normalizedInventory = [];
foreach ($inventory as $row) {
    if (!is_array($row)) continue;
    $id = trim((string)($row['id'] ?? ''));
    if ($id === '') continue;
    $normalizedInventory[] = [
        'id'               => $id,
        'title'            => (string)($row['title'] ?? ''),
        'propertyType'     => (string)($row['propertyType'] ?? ''),
        'listingOrigin'    => (string)($row['listingOrigin'] ?? ''),
        'locality'         => (string)($row['locality'] ?? ''),
        'city'             => (string)($row['city'] ?? ''),
        'district'         => (string)($row['district'] ?? ''),
        'price'            => (string)($row['price'] ?? ''),
        'priceNum'         => (float)($row['priceNum'] ?? 0),
        'pricePerSqFt'     => (string)($row['pricePerSqFt'] ?? ''),
        'sqft'             => (string)($row['sqft'] ?? ''),
        'bhkBadge'         => (string)($row['bhkBadge'] ?? ''),
        'facingOrView'     => (string)($row['facingOrView'] ?? ''),
        'sellerType'       => (string)($row['sellerType'] ?? ''),
        'possessionStatus' => (string)($row['possessionStatus'] ?? ''),
        'developerName'    => (string)($row['developerName'] ?? ''),
        'rera'             => (string)($row['rera'] ?? ''),
        'isNegotiable'     => (bool)($row['isNegotiable'] ?? false),
        'highlights'       => is_array($row['highlights'] ?? null) ? array_slice($row['highlights'], 0, 4) : [],
    ];
}

// 6-hour file cache for single-turn queries to minimize API cost
$cacheDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'fap_ai_search_cache';
$canUseCache = count($history) === 0;
$cacheKey = sha1(mb_strtolower($query) . '|' . $categoryFilter . '|' . count($normalizedInventory));
$cacheFile = $cacheDir . DIRECTORY_SEPARATOR . $cacheKey . '.json';

if ($canUseCache && is_file($cacheFile) && (time() - filemtime($cacheFile)) < 21600) {
    $cachedJson = @file_get_contents($cacheFile);
    if ($cachedJson !== false) {
        $cachedData = json_decode($cachedJson, true);
        if (is_array($cachedData) && isset($cachedData['answer'])) {
            $cachedData['cached'] = true;
            Response::success($cachedData, 'AI Search response (cached)');
        }
    }
}

$apiKey = getGeminiApiKey();
if ($apiKey !== '') {
    $geminiResult = callGeminiFlashLite($apiKey, $query, $categoryFilter, $history, $normalizedInventory);
    if ($geminiResult !== null) {
        if ($canUseCache) {
            if (!is_dir($cacheDir)) {
                @mkdir($cacheDir, 0775, true);
            }
            @file_put_contents($cacheFile, json_encode($geminiResult, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        }
        Response::success($geminiResult, 'AI Search response');
    }
}

// Deterministic fallback when GEMINI_API_KEY is missing or API is temporarily unavailable
$fallbackResult = runDeterministicFallback($query, $categoryFilter, $normalizedInventory);
Response::success($fallbackResult, 'AI Search response (local smart fallback)');

/**
 * Calls Google Gemini 2.5 Flash-Lite generateContent API with strict JSON schema output.
 */
function callGeminiFlashLite(
    string $apiKey,
    string $query,
    string $categoryFilter,
    array $history,
    array $inventory
): ?array {
    if (!function_exists('curl_init')) {
        return null;
    }

    $compactList = array_map(static function (array $item): array {
        return [
            'id'        => $item['id'],
            'title'     => $item['title'],
            'type'      => $item['propertyType'],
            'origin'    => $item['listingOrigin'] ?: 'new_project',
            'locality'  => $item['locality'],
            'city'      => $item['city'],
            'price'     => $item['price'],
            'priceNum'  => $item['priceNum'],
            'rate'      => $item['pricePerSqFt'],
            'size'      => $item['sqft'],
            'bhk'       => $item['bhkBadge'],
            'facing'    => $item['facingOrView'],
            'seller'    => $item['sellerType'] ?: 'developer',
            'status'    => $item['possessionStatus'],
            'builder'   => $item['developerName'],
            'rera'      => $item['rera'],
        ];
    }, array_slice($inventory, 0, 50));

    $systemInstruction = <<<SYS
You are Find A Plot AI, an expert Chennai & Tamil Nadu real estate advisor (plots, resale plots, apartments & resale flats).
RULES:
1. Ground EVERY property name, price, size, locality, RERA, and seller detail STRICTLY in the provided VERIFIED_INVENTORY JSON. Never invent properties or prices.
2. If categoryFilter is not "all", prioritize that category ("plots" = Gated CMDA Plots, "resale-plots" = Resale Plots, "apartments" = Apartments & Flats).
3. Keep "answer" concise, helpful, and decision-ready (2-4 short sentences or crisp bullet points in plain text).
4. Return up to 3 "highlights" with tagTone strictly one of: "sage" (best value/plots/verified), "gold" (resale/direct owner/top pick), or "terracotta" (apartments/ready to move/prime).
5. Return up to 6 best matching "matchedPropertyIds" from VERIFIED_INVENTORY (sorted best match first).
6. Return 3 short clickable "followUps" questions relevant to the results (e.g., "Compare UDS & price/sq.ft", "Estimate EMI & registration cost", "Show only direct owner listings").
7. Respond ONLY with valid JSON matching:
{
  "answer": "string",
  "highlights": [{ "propertyId": "string", "tag": "string", "tagTone": "sage|gold|terracotta", "reason": "string" }],
  "matchedPropertyIds": ["string"],
  "followUps": ["string"]
}
SYS;

    $contents = [];
    foreach ($history as $turn) {
        if (!is_array($turn)) continue;
        $role = ($turn['role'] ?? '') === 'assistant' ? 'model' : 'user';
        $text = trim((string)($turn['text'] ?? ''));
        if ($text !== '') {
            $contents[] = ['role' => $role, 'parts' => [['text' => $text]]];
        }
    }

    $userPrompt = "CATEGORY_FILTER: {$categoryFilter}\n"
        . "USER_QUERY: {$query}\n\n"
        . "VERIFIED_INVENTORY:\n" . json_encode($compactList, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

    $contents[] = ['role' => 'user', 'parts' => [['text' => $userPrompt]]];

    $payload = [
        'systemInstruction' => [
            'parts' => [['text' => $systemInstruction]],
        ],
        'contents' => $contents,
        'generationConfig' => [
            'temperature'      => 0.25,
            'maxOutputTokens'  => 650,
            'responseMimeType' => 'application/json',
            'thinkingConfig'   => ['thinkingBudget' => 0],
        ],
    ];

    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . GEMINI_MODEL_ID . ':generateContent?key=' . urlencode($apiKey);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST           => true,
        CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS     => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_TIMEOUT        => 18,
    ]);

    $rawResp = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if (!is_string($rawResp) || $httpCode < 200 || $httpCode >= 300) {
        return null;
    }

    $decoded = json_decode($rawResp, true);
    $textOut = $decoded['candidates'][0]['content']['parts'][0]['text'] ?? null;
    if (!is_string($textOut) || trim($textOut) === '') {
        return null;
    }

    $parsed = json_decode(trim($textOut), true);
    if (!is_array($parsed) || empty($parsed['answer'])) {
        return null;
    }

    $validIds = array_column($inventory, 'id');
    $matchedIds = array_values(array_filter(
        is_array($parsed['matchedPropertyIds'] ?? null) ? $parsed['matchedPropertyIds'] : [],
        static fn($id) => in_array((string)$id, $validIds, true)
    ));

    $highlights = [];
    foreach (($parsed['highlights'] ?? []) as $hl) {
        if (!is_array($hl)) continue;
        $pid = (string)($hl['propertyId'] ?? '');
        if ($pid === '' || !in_array($pid, $validIds, true)) continue;
        $tone = in_array($hl['tagTone'] ?? '', ['sage', 'gold', 'terracotta'], true) ? $hl['tagTone'] : 'gold';
        $highlights[] = [
            'propertyId' => $pid,
            'tag'        => trim((string)($hl['tag'] ?? 'AI Pick')),
            'tagTone'    => $tone,
            'reason'     => trim((string)($hl['reason'] ?? '')),
        ];
    }

    $followUps = array_values(array_filter(array_map(
        static fn($f) => trim((string)$f),
        is_array($parsed['followUps'] ?? null) ? array_slice($parsed['followUps'], 0, 3) : []
    )));

    return [
        'answer'             => trim((string)$parsed['answer']),
        'highlights'         => array_slice($highlights, 0, 3),
        'matchedPropertyIds' => array_slice($matchedIds, 0, 6),
        'followUps'          => $followUps,
        'model'              => GEMINI_MODEL_ID,
        'provider'           => 'gemini_live',
        'cached'             => false,
    ];
}

/**
 * Deterministic intent parser + scorer when GEMINI_API_KEY is not configured.
 */
function runDeterministicFallback(string $query, string $categoryFilter, array $inventory): array {
    $q = mb_strtolower($query);

    // Extract budget ceiling in INR
    $maxBudget = null;
    if (preg_match('/(?:under|below|max|upto|up to|within|<)\s*₹?\s*(\d+(?:\.\d+)?)\s*(cr|crore|crores|l|lac|lakh|lakhs)\b/i', $q, $m)) {
        $val = (float)$m[1];
        $unit = mb_strtolower($m[2]);
        $maxBudget = str_starts_with($unit, 'c') ? $val * 10000000 : $val * 100000;
    } elseif (preg_match('/₹?\s*(\d+(?:\.\d+)?)\s*(cr|crore|crores|l|lac|lakh|lakhs)\b/i', $q, $m)) {
        $val = (float)$m[1];
        $unit = mb_strtolower($m[2]);
        $maxBudget = str_starts_with($unit, 'c') ? $val * 10000000 : $val * 100000;
    }

    // Extract BHK preference
    $bhkTarget = null;
    if (preg_match('/\b([1-5])\s*bhk\b/i', $q, $m)) {
        $bhkTarget = $m[1];
    }

    $wantsPlot = str_contains($q, 'plot') || str_contains($q, 'land') || $categoryFilter === 'plots' || $categoryFilter === 'resale-plots';
    $wantsResale = str_contains($q, 'resale') || str_contains($q, 'direct owner') || str_contains($q, 'owner') || $categoryFilter === 'resale-plots';
    $wantsApt = str_contains($q, 'flat') || str_contains($q, 'apartment') || str_contains($q, 'bhk') || $categoryFilter === 'apartments';
    $wantsReady = str_contains($q, 'ready');
    $wantsDirectOwner = str_contains($q, 'direct owner') || str_contains($q, 'owner');
    $wantsEmi = str_contains($q, 'emi') || str_contains($q, 'registration') || str_contains($q, 'stamp');

    $stopWords = ['in', 'at', 'on', 'for', 'the', 'a', 'an', 'with', 'and', 'or', 'under', 'below', 'above', 'near', 'show', 'me', 'find', 'best', 'good', 'plot', 'plots', 'flat', 'flats', 'apartment', 'apartments', 'resale', 'ready', 'move', 'to', 'direct', 'owner', 'bhk', 'cr', 'crore', 'l', 'lakh', 'lakhs', 'compare', 'emi', 'check'];
    $tokens = array_values(array_filter(preg_split('/[\s,]+/', $q) ?: [], static function ($t) use ($stopWords) {
        return mb_strlen($t) >= 3 && !in_array($t, $stopWords, true) && !is_numeric($t);
    }));

    $scored = [];
    foreach ($inventory as $item) {
        $score = 10;
        $type = mb_strtolower($item['propertyType']);
        $origin = mb_strtolower($item['listingOrigin']);
        $haystack = mb_strtolower(
            $item['title'] . ' ' . $item['locality'] . ' ' . $item['city'] . ' ' . $item['district'] . ' ' .
            $item['bhkBadge'] . ' ' . $item['facingOrView'] . ' ' . $item['developerName'] . ' ' . $item['possessionStatus']
        );

        // Category scope filtering
        if ($categoryFilter === 'plots' && (str_contains($type, 'apartment') || $origin === 'resale' || str_contains($type, 'resale'))) {
            continue;
        }
        if ($categoryFilter === 'resale-plots' && ($origin !== 'resale' || str_contains($type, 'apartment'))) {
            continue;
        }
        if ($categoryFilter === 'apartments' && !str_contains($type, 'apartment')) {
            continue;
        }

        if ($wantsApt && !$wantsPlot) {
            $score += str_contains($type, 'apartment') ? 25 : -15;
        } elseif ($wantsPlot && !$wantsApt) {
            $score += !str_contains($type, 'apartment') ? 25 : -15;
        }

        if ($wantsResale) {
            $score += ($origin === 'resale' || str_contains($type, 'resale')) ? 20 : -5;
        }

        if ($wantsDirectOwner) {
            $score += mb_strtolower($item['sellerType']) === 'owner' ? 22 : -10;
        }

        if ($wantsReady) {
            $score += str_contains(mb_strtolower($item['possessionStatus']), 'ready') ? 15 : 0;
        }

        if ($bhkTarget !== null) {
            $score += str_contains($item['bhkBadge'], $bhkTarget) ? 25 : -12;
        }

        if ($maxBudget !== null && $item['priceNum'] > 0) {
            if ($item['priceNum'] <= $maxBudget) {
                $score += 20;
            } else {
                $score -= 25;
            }
        }

        foreach ($tokens as $tok) {
            if (str_contains($haystack, $tok)) {
                $score += 18;
            }
        }

        $item['_score'] = $score;
        $scored[] = $item;
    }

    usort($scored, static fn($a, $b) => $b['_score'] <=> $a['_score']);
    $top = array_slice($scored, 0, 6);

    if (empty($top)) {
        return [
            'answer'             => "I couldn't find exact verified matches for \"{$query}\" under the current category filter. Try switching to All categories or broadening your locality/budget.",
            'highlights'         => [],
            'matchedPropertyIds' => [],
            'followUps'          => ['Show all verified properties', 'Resale plots under 50L', '2 BHK ready-to-move flats'],
            'model'              => GEMINI_MODEL_ID . ' (local fallback)',
            'provider'           => 'local_smart_fallback',
            'cached'             => false,
        ];
    }

    $topThree = array_slice($top, 0, 3);
    $highlights = [];
    $lines = [];
    foreach ($topThree as $idx => $p) {
        $isApt = str_contains(mb_strtolower($p['propertyType']), 'apartment');
        $isResale = $p['listingOrigin'] === 'resale' || str_contains(mb_strtolower($p['propertyType']), 'resale');
        $tone = $isApt ? 'terracotta' : ($isResale ? 'gold' : 'sage');
        $tag = $idx === 0 ? 'Top Match' : ($p['sellerType'] === 'owner' ? 'Direct Owner' : ($isApt ? ($p['bhkBadge'] ?: 'Apartment') : 'Verified Plot'));

        $detailParts = array_filter([$p['price'], $p['sqft'], $p['pricePerSqFt'], $p['possessionStatus']]);
        $reason = implode(' · ', $detailParts);

        $highlights[] = [
            'propertyId' => $p['id'],
            'tag'        => $tag,
            'tagTone'    => $tone,
            'reason'     => $reason,
        ];

        $emiNote = '';
        if ($wantsEmi && $p['priceNum'] > 0) {
            $loan = $p['priceNum'] * 0.80;
            $r = 0.085 / 12;
            $n = 240;
            $emi = round($loan * $r * pow(1 + $r, $n) / (pow(1 + $r, $n) - 1));
            $emiL = number_format($emi / 1000, 1);
            $emiNote = " (~₹{$emiL}k/mo EMI @ 8.5% for 20 yrs)";
        }

        $lines[] = "• {$p['title']} ({$p['locality']}, {$p['city']}) — {$p['price']} · {$p['sqft']}{$emiNote}";
    }

    $count = count($top);
    $answer = "Found {$count} verified match" . ($count > 1 ? 'es' : '') . " for your criteria:\n" . implode("\n", $lines);

    return [
        'answer'             => $answer,
        'highlights'         => $highlights,
        'matchedPropertyIds' => array_column($top, 'id'),
        'followUps'          => [
            'Estimate EMI & registration cost',
            'Show only direct owner listings',
            'Compare price per sq.ft of top picks',
        ],
        'model'              => GEMINI_MODEL_ID . ' (local fallback)',
        'provider'           => 'local_smart_fallback',
        'cached'             => false,
    ];
}
