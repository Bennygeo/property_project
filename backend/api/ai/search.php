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

const GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';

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
        'latitude'         => isset($row['latitude']) && is_numeric($row['latitude']) ? (float)$row['latitude'] : null,
        'longitude'        => isset($row['longitude']) && is_numeric($row['longitude']) ? (float)$row['longitude'] : null,
        'distanceKm'       => null,
    ];
}

// Handle conversational greetings, identity, capabilities, and acknowledgements before cache/LLM
$conversational = handleConversationalIntent($query);
if ($conversational !== null) {
    Response::success($conversational, 'AI Search conversational response');
}

// Google Places API location extraction & 30km proximity filtering
$resolvedPlace = null;
$locationTerm = extractLocationQuery($query);
if ($locationTerm !== null) {
    $resolvedPlace = resolvePlaceViaGooglePlaces($locationTerm);
    if ($resolvedPlace !== null) {
        $nearbyInventory = filterInventoryByProximity($normalizedInventory, $resolvedPlace, 30.0);
        if (empty($nearbyInventory)) {
            $locLabel = $resolvedPlace['formattedAddress'] ?: $resolvedPlace['name'];
            Response::success([
                'answer'             => "No verified listings were found in or within 30 km of {$resolvedPlace['name']} ({$locLabel}). Currently, our active verified listings are concentrated in Chennai, Chengalpattu, and Kanchipuram.",
                'highlights'         => [],
                'matchedPropertyIds' => [],
                'followUps'          => [
                    'Show plots in Oragadam or Tambaram',
                    '2 BHK ready flat in Chennai under 80L',
                    'Show all direct owner resale plots',
                ],
                'resolvedPlace'      => $resolvedPlace,
                'model'              => GEMINI_MODEL_ID,
                'provider'           => 'places_no_nearby_match',
                'cached'             => false,
            ], 'AI Search response (no nearby listings)');
        }
        $normalizedInventory = $nearbyInventory;
    }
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
    $geminiResult = callGeminiFlashLite($apiKey, $query, $categoryFilter, $history, $normalizedInventory, $resolvedPlace);
    if ($geminiResult !== null) {
        if ($resolvedPlace !== null) {
            $geminiResult['resolvedPlace'] = $resolvedPlace;
        }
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
if ($resolvedPlace !== null) {
    $fallbackResult['resolvedPlace'] = $resolvedPlace;
}
Response::success($fallbackResult, 'AI Search response (local smart fallback)');

/**
 * Calls Google Gemini 3.5 Flash-Lite generateContent API with strict JSON schema output.
 */
function callGeminiFlashLite(
    string $apiKey,
    string $query,
    string $categoryFilter,
    array $history,
    array $inventory,
    ?array $resolvedPlace = null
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
            'status'     => $item['possessionStatus'],
            'builder'    => $item['developerName'],
            'rera'       => $item['rera'],
            'distanceKm' => $item['distanceKm'],
        ];
    }, array_slice($inventory, 0, 50));

    $systemInstruction = <<<SYS
You are Find A Plot AI, an expert Chennai & Tamil Nadu real estate advisor (plots, resale plots, apartments & resale flats).
RULES:
1. If the user sends a greeting (e.g. "hi", "hello"), respond warmly and briefly (e.g. "Hi! How can I help you today?") with empty "highlights": [] and empty "matchedPropertyIds": [].
2. If the user asks who you are or what you can do, answer: "I'm a Find a Plot Property Advisor. I can help you find and compare verified plots, resale plots, and apartments on Find a Plot. How can I help you today?" with empty "highlights": [] and empty "matchedPropertyIds": [].
3. STRICT SCOPE: If the user asks anything unrelated to real estate or Find a Plot properties (e.g. politics, Prime Minister, sports, weather, coding, general trivia), reply EXACTLY: "Not relevant to the context. I can only answer based on the real estate data provided by Find a Plot." with empty "highlights": [] and empty "matchedPropertyIds": [].
4. For real-estate queries, ground EVERY property name, price, size, locality, RERA, and seller detail STRICTLY in the provided VERIFIED_INVENTORY JSON. Never invent properties or prices.
5. If categoryFilter is not "all", prioritize that category ("plots" = Gated CMDA Plots, "resale-plots" = Resale Plots, "apartments" = Apartments & Flats).
6. Keep "answer" concise, helpful, and decision-ready (2-4 short sentences or crisp bullet points in plain text).
7. Return up to 3 "highlights" with tagTone strictly one of: "sage" (best value/plots/verified), "gold" (resale/direct owner/top pick), or "terracotta" (apartments/ready to move/prime).
8. Return up to 6 best matching "matchedPropertyIds" from VERIFIED_INVENTORY (sorted best match first).
9. Return 3 short clickable "followUps" questions relevant to the results (e.g., "Compare UDS & price/sq.ft", "Estimate EMI & registration cost", "Show only direct owner listings").
10. Respond ONLY with valid JSON matching:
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

    $placeLine = $resolvedPlace !== null
        ? "RESOLVED_LOCATION: {$resolvedPlace['name']} ({$resolvedPlace['formattedAddress']}) [lat={$resolvedPlace['lat']}, lng={$resolvedPlace['lng']}]\n"
        : '';

    $userPrompt = "CATEGORY_FILTER: {$categoryFilter}\n"
        . $placeLine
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
 * Handles conversational greetings, identity, capabilities, and acknowledgements without listing properties.
 */
function handleConversationalIntent(string $query): ?array {
    $clean = trim((string)preg_replace('/[^\p{L}\p{N}\s]/u', ' ', mb_strtolower($query)));
    $clean = trim((string)preg_replace('/\s+/', ' ', $clean));
    if ($clean === '') {
        return null;
    }

    $starterFollowUps = [
        '2 BHK ready flat under 1.3 Cr',
        'Resale plot in Oragadam under 50L',
        'CMDA gated plots with best price/sq.ft',
    ];

    $greetings = [
        'hi', 'hii', 'hiii', 'hello', 'helo', 'hellow', 'hey', 'heyy', 'hola',
        'vanakkam', 'namaste', 'good morning', 'good afternoon', 'good evening',
        'hi there', 'hello there', 'hey there', 'how are you', 'how r u',
        'whats up', 'what is up', 'sup', 'gm', 'ge'
    ];
    if (in_array($clean, $greetings, true)) {
        return [
            'answer'             => 'Hi! How can I help you? You can ask me about verified plots, resale plots, or apartments listed on Find a Plot.',
            'highlights'         => [],
            'matchedPropertyIds' => [],
            'followUps'          => $starterFollowUps,
            'model'              => GEMINI_MODEL_ID,
            'provider'           => 'conversational_intent',
            'cached'             => false,
        ];
    }

    $identityPatterns = [
        'who are you', 'who r u', 'what are you', 'what is your name', 'whats your name',
        'your name', 'introduce yourself', 'tell me about yourself',
        'are you a bot', 'are you ai', 'are you an ai', 'are you human',
        'are you chatgpt', 'are you gemini', 'who built you', 'who made you'
    ];
    foreach ($identityPatterns as $pat) {
        if ($clean === $pat || str_contains($clean, $pat)) {
            return [
                'answer'             => "I'm a Find a Plot Property Advisor. How can I help you today?",
                'highlights'         => [],
                'matchedPropertyIds' => [],
                'followUps'          => $starterFollowUps,
                'model'              => GEMINI_MODEL_ID,
                'provider'           => 'conversational_intent',
                'cached'             => false,
            ];
        }
    }

    $capabilityPatterns = [
        'what can you do', 'what all can you do', 'what do you do',
        'how can you help', 'how can you help me', 'how do you help',
        'help', 'help me', 'what are your features', 'capabilities'
    ];
    foreach ($capabilityPatterns as $pat) {
        if ($clean === $pat || str_contains($clean, $pat)) {
            return [
                'answer'             => "I'm a Find a Plot Property Advisor. I can help you find and compare verified CMDA/DTCP plots, resale plots, and apartments by budget, locality, BHK, UDS, RERA approvals, direct-owner listings, and EMI estimates. What are you looking for today?",
                'highlights'         => [],
                'matchedPropertyIds' => [],
                'followUps'          => $starterFollowUps,
                'model'              => GEMINI_MODEL_ID,
                'provider'           => 'conversational_intent',
                'cached'             => false,
            ];
        }
    }

    $ackPatterns = [
        'thanks', 'thank you', 'thankyou', 'thx', 'ty', 'thanks a lot',
        'ok', 'okay', 'k', 'cool', 'great', 'awesome', 'nice', 'got it',
        'bye', 'goodbye', 'see you', 'take care'
    ];
    if (in_array($clean, $ackPatterns, true)) {
        return [
            'answer'             => "You're welcome! Let me know anytime if you'd like to explore plots, resale plots, or apartments on Find a Plot.",
            'highlights'         => [],
            'matchedPropertyIds' => [],
            'followUps'          => $starterFollowUps,
            'model'              => GEMINI_MODEL_ID,
            'provider'           => 'conversational_intent',
            'cached'             => false,
        ];
    }

    return null;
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

    // Guardrail: verify the query is actually about real estate / Find a Plot inventory
    $realEstateTerms = [
        'plot', 'plots', 'flat', 'flats', 'apartment', 'apartments', 'bhk', 'resale',
        'land', 'house', 'home', 'villa', 'property', 'properties', 'project', 'projects',
        'builder', 'builders', 'developer', 'developers', 'rera', 'cmda', 'dtcp', 'patta',
        'uds', 'sqft', 'sq.ft', 'sq ft', 'cents', 'acre', 'facing', 'corner', 'emi',
        'registration', 'stamp', 'loan', 'price', 'budget', 'cost', 'rate', 'lakh', 'lakhs',
        'crore', 'crores', 'ready', 'possession', 'construction', 'owner', 'brokerage',
        'groundwater', 'flood', 'road', 'locality', 'real estate', 'realestate', 'buy', 'invest',
        'gated', 'community', 'enclave', 'layout', 'chennai', 'omr', 'ecr', 'gst'
    ];
    $hasRealEstateIntent = ($maxBudget !== null || $bhkTarget !== null);
    if (!$hasRealEstateIntent) {
        foreach ($realEstateTerms as $term) {
            if (preg_match('/\b' . preg_quote($term, '/') . '\b/i', $q)) {
                $hasRealEstateIntent = true;
                break;
            }
        }
    }

    // Also allow if query explicitly mentions any locality, city, district, title, or builder in inventory
    if (!$hasRealEstateIntent) {
        $qWords = array_values(array_filter(preg_split('/[\s,?]+/', $q) ?: [], static fn($w) => mb_strlen($w) >= 4));
        foreach ($inventory as $item) {
            $meta = mb_strtolower($item['title'] . ' ' . $item['locality'] . ' ' . $item['city'] . ' ' . $item['district'] . ' ' . $item['developerName']);
            foreach ($qWords as $w) {
                if (str_contains($meta, $w)) {
                    $hasRealEstateIntent = true;
                    break 2;
                }
            }
        }
    }

    if (!$hasRealEstateIntent) {
        return [
            'answer'             => 'Not relevant to the context. I can only answer based on the real estate data provided by Find a Plot.',
            'highlights'         => [],
            'matchedPropertyIds' => [],
            'followUps'          => [
                '2 BHK ready flat under 1.3 Cr',
                'Resale plot in Oragadam under 50L',
                'CMDA gated plots with best price/sq.ft',
            ],
            'model'              => GEMINI_MODEL_ID . ' (local fallback)',
            'provider'           => 'out_of_scope',
            'cached'             => false,
        ];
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

/**
 * Extracts explicit location target from natural-language real estate queries.
 */
function extractLocationQuery(string $query): ?string {
    if (!preg_match('/\b(?:in|near|around|at)\s+([a-zA-Z][a-zA-Z\s\.\-]{2,40})/i', $query, $m)) {
        return null;
    }
    $raw = trim($m[1]);
    // Trim trailing budget/property modifiers
    $raw = (string)preg_replace('/\b(?:under|below|above|within|with|for|having|budget|price|cost|lakh|lakhs|lac|cr|crore|crores|bhk|plot|plots|flat|flats|apartment|apartments|resale|ready|direct|owner|la|iruka|irukka)\b.*$/i', '', $raw);
    $raw = trim($raw, " \t\n\r\0\x0B,.-?");
    if (mb_strlen($raw) < 3) {
        return null;
    }
    $ignore = ['budget', 'tamil nadu', 'tamilnadu', 'india', 'south india', 'find a plot', 'verified', 'my', 'your'];
    if (in_array(mb_strtolower($raw), $ignore, true)) {
        return null;
    }
    return $raw;
}

/**
 * Resolves a place name to coordinates using Google Places API (New) with 24h file cache and Nominatim fallback.
 */
function resolvePlaceViaGooglePlaces(string $placeQuery): ?array {
    $cacheDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'fap_places_geo_cache';
    $cacheKey = sha1(mb_strtolower(trim($placeQuery)));
    $cacheFile = $cacheDir . DIRECTORY_SEPARATOR . $cacheKey . '.json';

    if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < 86400) {
        $cached = json_decode((string)@file_get_contents($cacheFile), true);
        if (is_array($cached) && isset($cached['lat'], $cached['lng'])) {
            return $cached;
        }
    }

    $placesKey = trim((string)(getenv('GOOGLE_PLACES_API_KEY') ?: Settings::get('google_places_api_key', 'AIzaSyDVb2t2T8hRHrH-sOnFohmtrcwCRsvkbcw')));
    $resolved = null;

    if ($placesKey !== '' && function_exists('curl_init')) {
        $ch = curl_init('https://places.googleapis.com/v1/places:searchText');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST           => true,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'X-Goog-Api-Key: ' . $placesKey,
                'X-Goog-FieldMask: places.displayName,places.formattedAddress,places.location,places.addressComponents',
            ],
            CURLOPT_POSTFIELDS     => json_encode([
                'textQuery'      => $placeQuery . ', Tamil Nadu, India',
                'maxResultCount' => 1,
                'languageCode'   => 'en',
            ]),
            CURLOPT_TIMEOUT        => 10,
        ]);
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if (is_string($resp) && $code >= 200 && $code < 300) {
            $json = json_decode($resp, true);
            $place = $json['places'][0] ?? null;
            if (is_array($place) && isset($place['location']['latitude'], $place['location']['longitude'])) {
                $district = '';
                foreach (($place['addressComponents'] ?? []) as $ac) {
                    $types = $ac['types'] ?? [];
                    if (in_array('administrative_area_level_3', $types, true) || in_array('administrative_area_level_2', $types, true)) {
                        $district = (string)($ac['longText'] ?? '');
                        break;
                    }
                }
                $resolved = [
                    'name'             => (string)($place['displayName']['text'] ?? $placeQuery),
                    'formattedAddress' => (string)($place['formattedAddress'] ?? $placeQuery),
                    'district'         => $district,
                    'lat'              => (float)$place['location']['latitude'],
                    'lng'              => (float)$place['location']['longitude'],
                    'source'           => 'google_places',
                ];
            }
        }
    }

    // Fallback to Nominatim if Google Places returned nothing
    if ($resolved === null && function_exists('curl_init')) {
        $nomUrl = 'https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=' . urlencode($placeQuery . ', Tamil Nadu, India');
        $ch = curl_init($nomUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_USERAGENT      => 'FindAPlot/1.0',
            CURLOPT_TIMEOUT        => 8,
        ]);
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if (is_string($resp) && $code >= 200 && $code < 300) {
            $arr = json_decode($resp, true);
            $first = $arr[0] ?? null;
            if (is_array($first) && isset($first['lat'], $first['lon'])) {
                $addr = $first['address'] ?? [];
                $resolved = [
                    'name'             => ucwords($placeQuery),
                    'formattedAddress' => (string)($first['display_name'] ?? $placeQuery),
                    'district'         => (string)($addr['state_district'] ?? $addr['county'] ?? ''),
                    'lat'              => (float)$first['lat'],
                    'lng'              => (float)$first['lon'],
                    'source'           => 'nominatim_fallback',
                ];
            }
        }
    }

    if ($resolved !== null) {
        if (!is_dir($cacheDir)) {
            @mkdir($cacheDir, 0775, true);
        }
        @file_put_contents($cacheFile, json_encode($resolved, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    return $resolved;
}

/**
 * Filters inventory to properties within $radiusKm of $place or directly matching its name/district.
 */
function filterInventoryByProximity(array $inventory, array $place, float $radiusKm = 30.0): array {
    $fallbackCoords = [
        'chennai'        => [13.0827, 80.2707],
        'chengalpattu'   => [12.6841, 79.9836],
        'kanchipuram'    => [12.8342, 79.7036],
        'kancheepuram'   => [12.8342, 79.7036],
        'tiruvallur'     => [13.1433, 79.9079],
        'oragadam'       => [12.8350, 79.9200],
        'tambaram'       => [12.9249, 80.1000],
        'east tambaram'  => [12.9200, 80.1250],
        'chromepet'      => [12.9516, 80.1462],
        'adyar'          => [13.0012, 80.2565],
        'porur'          => [13.0382, 80.1565],
        'medavakkam'     => [12.9190, 80.1910],
        'sholinganallur' => [12.9010, 80.2279],
        'kelambakkam'    => [12.7844, 80.2201],
        'panaiyur'       => [12.8744, 80.2449],
        'thaiyur'        => [12.7680, 80.2140],
        'vandalur'       => [12.8900, 80.0810],
        'guduvanchery'   => [12.8440, 80.0630],
        'sriperumbudur'  => [12.9675, 79.9430],
    ];

    $targetName = mb_strtolower($place['name']);
    $targetDist = mb_strtolower(str_replace([' district'], '', (string)($place['district'] ?? '')));

    $matched = [];
    foreach ($inventory as $item) {
        $text = mb_strtolower($item['title'] . ' ' . $item['locality'] . ' ' . $item['city'] . ' ' . $item['district']);
        $directMatch = ($targetName !== '' && str_contains($text, $targetName)) ||
                       ($targetDist !== '' && mb_strlen($targetDist) >= 4 && str_contains($text, $targetDist));

        $lat = $item['latitude'];
        $lng = $item['longitude'];
        if (($lat === null || $lng === null || ($lat == 0.0 && $lng == 0.0))) {
            foreach ($fallbackCoords as $key => [$fLat, $fLng]) {
                if (str_contains($text, $key)) {
                    $lat = $fLat;
                    $lng = $fLng;
                    break;
                }
            }
        }

        $distKm = null;
        if ($lat !== null && $lng !== null && ($lat != 0.0 || $lng != 0.0)) {
            $distKm = haversineKm((float)$place['lat'], (float)$place['lng'], (float)$lat, (float)$lng);
        }

        if ($directMatch || ($distKm !== null && $distKm <= $radiusKm)) {
            $item['distanceKm'] = $distKm;
            $matched[] = $item;
        }
    }

    usort($matched, static function ($a, $b) {
        $da = $a['distanceKm'] ?? 9999.0;
        $db = $b['distanceKm'] ?? 9999.0;
        return $da <=> $db;
    });

    return $matched;
}

function haversineKm(float $lat1, float $lon1, float $lat2, float $lon2): float {
    $R = 6371.0;
    $dLat = deg2rad($lat2 - $lat1);
    $dLon = deg2rad($lon2 - $lon1);
    $a = sin($dLat / 2) * sin($dLat / 2) +
         cos(deg2rad($lat1)) * cos(deg2rad($lat2)) *
         sin($dLon / 2) * sin($dLon / 2);
    return round($R * 2 * atan2(sqrt($a), sqrt(1 - $a)), 1);
}
