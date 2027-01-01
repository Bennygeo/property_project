<?php
/**
 * Canonical seed data for Wonder Grand — Thiruporur (SKH-WONDER-GRAND).
 * Aligned directly to the exact KML GPS boundary in Illalur, Thiruporur
 * (origin: 12.746062, 80.169343) with 252 plots (TNRERA/35/LO/3257/2026).
 */

$m2ToFt2 = 10.7639;
$origin = ['lat' => 12.746062, 'lng' => 80.169343];
$zoneRates = ['A' => 3850, 'B' => 3750, 'C' => 3700, 'D' => 3700];

$availablePlots = array_flip([
    1, 3, 7, 12, 14, 18, 22, 26, 30, 35, 39, 44, 49, 53, 58, 63,
    66, 71, 75, 79, 84, 89, 94, 99, 105, 107, 112, 118, 123, 129, 134, 139,
    145, 151, 155, 160, 161, 166, 171, 177, 183, 189, 195, 204, 210, 221, 232, 248, 250, 252
]);

// KML boundary helpers (exact fit to Untitled_map_project_(2).kml)
$westX  = fn(float $y): float => round(-103.5 - 0.025 * ($y + 47.0), 2);
$eastX  = fn(float $y): float => round(108.28 - 0.0825 * ($y + 87.68), 2);
$northY = fn(float $x): float => round(80.28 + 0.0534 * ($x + 108.01), 2);
$southY = fn(float $x): float => round(-88.0 - 0.008 * $x, 2);

$plots = [];
$addPlot = function (
    int $no,
    array $poly,
    string $front,
    string $facing,
    bool $corner = false,
    bool $parkFacing = false
) use (&$plots, $m2ToFt2, $availablePlots, $zoneRates): void {
    $edges = [];
    $xs = [];
    $ys = [];
    $n = count($poly);
    $area2 = 0.0;
    for ($i = 0; $i < $n; $i++) {
        $a = $poly[$i];
        $b = $poly[($i + 1) % $n];
        $xs[] = $a['x'];
        $ys[] = $a['y'];
        $area2 += ($a['x'] * $b['y']) - ($b['x'] * $a['y']);
        $edges[] = ['a' => $a, 'b' => $b, 'length' => round(hypot($b['x'] - $a['x'], $b['y'] - $a['y']), 4)];
    }
    $areaM2 = max(55.74, round(abs($area2) * 0.5, 2));
    $areaFt2 = (int)max(600, min(2400, round($areaM2 * $m2ToFt2)));
    $cx = round(array_sum($xs) / $n, 2);
    $cy = round(array_sum($ys) / $n, 2);
    $w = round(max($xs) - min($xs), 2);
    $d = round(max($ys) - min($ys), 2);
    $zone = $corner ? 'A' : ($areaFt2 >= 1500 ? 'B' : ($areaFt2 >= 1000 ? 'C' : 'D'));
    $r = $zoneRates[$zone];
    $plots[] = [
        'id'            => 'WG-' . $no,
        'no'            => $no,
        'polygon'       => $poly,
        'center'        => ['x' => $cx, 'y' => $cy],
        'front'         => $front,
        'width'         => $w,
        'depth'         => $d,
        'areaM2'        => round($areaFt2 / $m2ToFt2, 2),
        'areaFt2'       => $areaFt2,
        'zone'          => $zone,
        'status'        => isset($availablePlots[$no]) ? 'available' : 'sold',
        'facing'        => $facing,
        'corner'        => $corner,
        'parkFacing'    => $parkFacing,
        'ratePerFt2'    => $r,
        'price'         => (int)round($areaFt2 * $r),
        'advanceAmount' => $corner ? 50000 : 25000,
        'edges'         => $edges,
        'note'          => $corner
            ? "Corner plot with {$facing} road frontage"
            : ($parkFacing ? 'Facing 40,000 sq.ft Park & Play Area' : 'Ready-to-build DTCP & TNRERA approved villa plot'),
    ];
};

$addRow = function (
    array $nos,
    float $x0,
    float $x1,
    float $y0,
    float $y1,
    string $front,
    string $facing,
    bool $westEndCorner = false,
    bool $eastEndCorner = false,
    bool $parkFacing = false
) use ($addPlot): void {
    $count = count($nos);
    $step = ($x1 - $x0) / $count;
    foreach ($nos as $idx => $no) {
        $px0 = round($x0 + $idx * $step, 2);
        $px1 = round($x0 + ($idx + 1) * $step, 2);
        $isCorner = ($idx === 0 && $westEndCorner) || ($idx === $count - 1 && $eastEndCorner);
        $pFacing = $facing;
        if ($isCorner) {
            $side = ($idx === 0 && $westEndCorner) ? 'West' : 'East';
            if (!str_contains($pFacing, $side)) {
                $pFacing = "{$facing}-{$side}";
            }
        }
        $addPlot($no, [
            ['x' => $px0, 'y' => $y0],
            ['x' => $px1, 'y' => $y0],
            ['x' => $px1, 'y' => $y1],
            ['x' => $px0, 'y' => $y1],
        ], $front, $pFacing, $isCorner, $parkFacing);
    }
};

// Central 10m spine at x = -20 .. -10; West wing x = westX(y) .. -20; East wing x = -10 .. eastX(y)
// North-East top strip: 160..155 (left of PP & EB)
$neNos = [160, 159, 158, 157, 156, 155];
$neStep = (42.0 - (-10.0)) / count($neNos);
foreach ($neNos as $idx => $no) {
    $px0 = round(-10.0 + $idx * $neStep, 2);
    $px1 = round(-10.0 + ($idx + 1) * $neStep, 2);
    $addPlot($no, [
        ['x' => $px0, 'y' => 76.2],
        ['x' => $px1, 'y' => 76.2],
        ['x' => $px1, 'y' => $northY($px1)],
        ['x' => $px0, 'y' => $northY($px0)],
    ], 's', $idx === 0 ? 'South-West' : 'South', $idx === 0, false);
}

// East Wing Block E1: 154..139 (north), 123..138 (south)
$addRow(range(154, 139), -10.0, $eastX(69.0), 59.0, 69.0, 'n', 'North', true, true);
$addRow(range(123, 138), -10.0, $eastX(59.0), 49.0, 59.0, 's', 'South', true, true);

// East Wing Block E2: 122..107 (north), 94..106 (south)
$addRow(range(122, 107), -10.0, $eastX(41.8), 30.9, 41.8, 'n', 'North', true, true);
$addRow(range(94, 106), -10.0, $eastX(30.9), 20.0, 30.9, 's', 'South', true, true);

// East Wing Block E3: 93..80 (north), 66..79 (south)
$addRow(range(93, 80), -10.0, $eastX(12.8), 1.9, 12.8, 'n', 'North', true, true);
$addRow(range(66, 79), -10.0, $eastX(1.9), -9.0, 1.9, 's', 'South', true, true);

// East Wing Block E4 (south of 10m Cross Road): 65..53 (north), 40..52 (south)
$addRow(range(65, 53), -10.0, $eastX(-19.0), -29.9, -19.0, 'n', 'North', true, true);
$addRow(range(40, 52), -10.0, $eastX(-29.9), -40.8, -29.9, 's', 'South', true, true);

// East Wing Block E5: 39..27 (north), 14..26 (south)
$addRow(range(39, 27), -10.0, $eastX(-48.0), -58.9, -48.0, 'n', 'North', true, true);
$addRow(range(14, 26), -10.0, $eastX(-58.9), -69.8, -58.9, 's', 'South', true, true);

// East Wing Block E6 (sloped southern boundary): 13..1
$e6Nos = range(13, 1);
$e6End = $eastX(-87.7);
$e6Step = ($e6End - (-10.0)) / count($e6Nos);
foreach ($e6Nos as $idx => $no) {
    $px0 = round(-10.0 + $idx * $e6Step, 2);
    $px1 = round(-10.0 + ($idx + 1) * $e6Step, 2);
    $isCorner = ($idx === 0 || $idx === count($e6Nos) - 1);
    $addPlot($no, [
        ['x' => $px0, 'y' => $southY($px0)],
        ['x' => $px1, 'y' => $southY($px1)],
        ['x' => $px1, 'y' => -77.0],
        ['x' => $px0, 'y' => -77.0],
    ], 'n', $isCorner ? ($idx === 0 ? 'North-West' : 'North-East') : 'North', $isCorner, false);
}

// West Wing Block W2 (south of Park road): 171..161 (north), 172..182 (south)
$addRow(range(171, 161), $westX(41.8), -20.0, 30.9, 41.8, 'n', 'North', false, true, true);
$addRow(range(172, 182), $westX(30.9), -20.0, 20.0, 30.9, 's', 'South', false, true);

// West Wing Block W3: 193..183 (north), 194..204 (south)
$addRow(range(193, 183), $westX(12.8), -20.0, 1.9, 12.8, 'n', 'North', false, true);
$addRow(range(194, 204), $westX(1.9), -20.0, -9.0, 1.9, 's', 'South', false, true);

// West Wing Block W4 (south of 10m Cross Road): 215..205 (north), 216..226 (south)
$addRow(range(215, 205), $westX(-19.0), -20.0, -29.9, -19.0, 'n', 'North', false, true);
$addRow(range(216, 226), $westX(-29.9), -20.0, -40.8, -29.9, 's', 'South', false, true);

// West Wing Block W5: 237..227 (north), 238..248 (south)
$addRow(range(237, 227), $westX(-48.0), -20.0, -58.9, -48.0, 'n', 'North', false, true);
$addRow(range(238, 248), $westX(-58.9), -20.0, -69.8, -58.9, 's', 'South', false, true);

// West Wing Block W6 (east of Own Use): 252..249
$w6Nos = [252, 251, 250, 249];
$w6Step = (-20.0 - (-56.0)) / count($w6Nos);
foreach ($w6Nos as $idx => $no) {
    $px0 = round(-56.0 + $idx * $w6Step, 2);
    $px1 = round(-56.0 + ($idx + 1) * $w6Step, 2);
    $isCorner = ($idx === count($w6Nos) - 1);
    $addPlot($no, [
        ['x' => $px0, 'y' => $southY($px0)],
        ['x' => $px1, 'y' => $southY($px1)],
        ['x' => $px1, 'y' => -77.0],
        ['x' => $px0, 'y' => -77.0],
    ], 'n', $isCorner ? 'North-East' : 'North', $isCorner, false);
}

$poiOffset = fn(float $lat, float $lng): array => [
    'x' => (int)round(($lng - $origin['lng']) * 108560),
    'y' => (int)round(($lat - $origin['lat']) * 110630),
];

return [
    'id'             => 'SKH-WONDER-GRAND',
    'name'           => 'Wonder Grand — Thiruporur',
    'tagline'        => 'Premium Plots at Illalur – Thiruporur · Opp. to Wonderla Amusement Park · 252 Villa Plots',
    'developer'      => 'Shri Krish Housing and Properties Pvt. Ltd.',
    'logo'           => null,
    'rera'           => 'TNRERA/35/LO/3257/2026',
    'location'       => 'Illalur, Thiruporur, OMR, Chennai',
    'origin'         => $origin,
    'rotationDeg'    => 0,
    'bounds'         => ['x0' => -112, 'y0' => -100, 'x1' => 128, 'y1' => 98],
    'boundary'       => [
        ['x' => 81.58, 'y' => 90.59],
        ['x' => 67.19, 'y' => 89.91],
        ['x' => 26.69, 'y' => 89.77],
        ['x' => 18.37, 'y' => 89.21],
        ['x' => 8.75, 'y' => 88.49],
        ['x' => -27.98, 'y' => 86.65],
        ['x' => -108.01, 'y' => 80.28],
        ['x' => -106.39, 'y' => 31.32],
        ['x' => -105.67, 'y' => 19.18],
        ['x' => -105.47, 'y' => 12.37],
        ['x' => -104.41, 'y' => -12.66],
        ['x' => -104.43, 'y' => -22.23],
        ['x' => -103.27, 'y' => -46.95],
        ['x' => -102.01, 'y' => -54.34],
        ['x' => -94.95, 'y' => -54.34],
        ['x' => -93.69, 'y' => -78.33],
        ['x' => -97.77, 'y' => -79.06],
        ['x' => -97.93, 'y' => -86.42],
        ['x' => -61.17, 'y' => -89.34],
        ['x' => -29.84, 'y' => -88.96],
        ['x' => -6.46, 'y' => -88.52],
        ['x' => 21.70, 'y' => -86.75],
        ['x' => 46.67, 'y' => -89.14],
        ['x' => 46.67, 'y' => -95.58],
        ['x' => 108.28, 'y' => -87.68],
        ['x' => 93.54, 'y' => 91.04],
    ],
    'outerDimensions' => [
        ['pos' => ['x' => -64, 'y' => 89.0], 'text' => '40,000 SQ.FT PARK', 'angleDeg' => 0],
        ['pos' => ['x' => 20, 'y' => -95.5], 'text' => '252 PLOTS · 600–2400 SQ.FT', 'angleDeg' => 0],
    ],
    'entrance'       => ['x' => 114.5, 'y' => 19.1],
    'totalAreaAcres' => 9.06,
    'plots'          => $plots,
    'roads'          => [
        [
            'id' => 'wg-rd-existing-18m', 'name' => 'Existing 18.2m Wide Road',
            'rect' => ['x0' => 93.5, 'y0' => -92.0, 'x1' => 126.5, 'y1' => 93.0],
            'polygon' => [
                ['x' => $eastX(-92.0), 'y' => -92.0],
                ['x' => $eastX(92.0), 'y' => 92.0],
                ['x' => round($eastX(92.0) + 18.2, 2), 'y' => 92.0],
                ['x' => round($eastX(-92.0) + 18.2, 2), 'y' => -92.0],
            ],
            'labelPos' => ['x' => 111.0, 'y' => 10.0], 'labelAngleDeg' => 90,
            'width' => 18.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-10m-ns', 'name' => '10m Wide Main Road',
            'rect' => ['x0' => -20.0, 'y0' => -88.2, 'x1' => -10.0, 'y1' => 86.2],
            'width' => 10.0, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-10m-ew', 'name' => '10m Wide Cross Road',
            'rect' => ['x0' => -104.5, 'y0' => -19.0, 'x1' => $eastX(-14.0), 'y1' => -9.0],
            'polygon' => [
                ['x' => $westX(-19.0), 'y' => -19.0],
                ['x' => $eastX(-19.0), 'y' => -19.0],
                ['x' => $eastX(-9.0), 'y' => -9.0],
                ['x' => $westX(-9.0), 'y' => -9.0],
            ],
            'width' => 10.0, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-72m-top', 'name' => '7.2m Wide Road',
            'rect' => ['x0' => -10.0, 'y0' => 69.0, 'x1' => $eastX(72.0), 'y1' => 76.2],
            'polygon' => [
                ['x' => -10.0, 'y' => 69.0],
                ['x' => $eastX(69.0), 'y' => 69.0],
                ['x' => $eastX(76.2), 'y' => 76.2],
                ['x' => -10.0, 'y' => 76.2],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-72m-1', 'name' => '7.2m Wide Road',
            'rect' => ['x0' => -106.8, 'y0' => 41.8, 'x1' => $eastX(45.0), 'y1' => 49.0],
            'polygon' => [
                ['x' => $westX(41.8), 'y' => 41.8],
                ['x' => $eastX(41.8), 'y' => 41.8],
                ['x' => $eastX(49.0), 'y' => 49.0],
                ['x' => $westX(49.0), 'y' => 49.0],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-72m-2', 'name' => '7.2m Wide Road',
            'rect' => ['x0' => -105.6, 'y0' => 12.8, 'x1' => $eastX(16.0), 'y1' => 20.0],
            'polygon' => [
                ['x' => $westX(12.8), 'y' => 12.8],
                ['x' => $eastX(12.8), 'y' => 12.8],
                ['x' => $eastX(20.0), 'y' => 20.0],
                ['x' => $westX(20.0), 'y' => 20.0],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-72m-3', 'name' => '7.2m Wide Road',
            'rect' => ['x0' => -103.5, 'y0' => -48.0, 'x1' => $eastX(-44.0), 'y1' => -40.8],
            'polygon' => [
                ['x' => $westX(-48.0), 'y' => -48.0],
                ['x' => $eastX(-48.0), 'y' => -48.0],
                ['x' => $eastX(-40.8), 'y' => -40.8],
                ['x' => $westX(-40.8), 'y' => -40.8],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'wg-rd-72m-4', 'name' => '7.2m Wide Road',
            'rect' => ['x0' => -96.0, 'y0' => -77.0, 'x1' => $eastX(-73.0), 'y1' => -69.8],
            'polygon' => [
                ['x' => -95.0, 'y' => -77.0],
                ['x' => $eastX(-77.0), 'y' => -77.0],
                ['x' => $eastX(-69.8), 'y' => -69.8],
                ['x' => -95.0, 'y' => -69.8],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
    ],
    'amenities'      => [
        [
            'id' => 'wg-park', 'name' => "40,000 Sq.Ft Park & Children's Play Area", 'kind' => 'park',
            'rect' => ['x0' => -106.5, 'y0' => 49.0, 'x1' => -20.0, 'y1' => 86.2],
            'polygon' => [
                ['x' => $westX(49.0), 'y' => 49.0],
                ['x' => -20.0, 'y' => 49.0],
                ['x' => -20.0, 'y' => $northY(-20.0)],
                ['x' => -107.8, 'y' => $northY(-107.8)],
            ],
            'color' => '#1b5e3a', 'label' => 'PARK (S.NO.399/2B1)',
            'description' => "40,000 sq.ft landscaped park, children's play area, walking & jogging track, and turf.",
        ],
        [
            'id' => 'wg-pp', 'name' => 'Public Purpose (PP) & Gym / Multipurpose Hall', 'kind' => 'club',
            'rect' => ['x0' => 42.0, 'y0' => 76.2, 'x1' => 68.0, 'y1' => 89.8],
            'color' => '#2b5876', 'label' => 'PP / CLUB',
            'description' => 'Gym, indoor games, and multipurpose hall reserve.',
        ],
        [
            'id' => 'wg-eb', 'name' => 'EB Transformer Reserve', 'kind' => 'utility',
            'rect' => ['x0' => 68.0, 'y0' => 76.2, 'x1' => 93.5, 'y1' => 90.8],
            'color' => '#64748b', 'label' => 'EB',
            'description' => 'Dedicated EB utility reserve.',
        ],
        [
            'id' => 'wg-gate', 'name' => 'Gated Entry Arch & CCTV Security', 'kind' => 'gate',
            'rect' => ['x0' => 98.5, 'y0' => 14.5, 'x1' => 101.5, 'y1' => 23.5],
            'description' => '24x7 gated security off Existing 18.2m Wide Road (12.746234, 80.170398).',
        ],
    ],
    'pois'           => [
        ['id' => 'wg-poi-wonderla', 'name' => 'Wonderla Amusement Park (Opp.)', 'category' => 'landmark', 'icon' => 'attractions', 'offset' => $poiOffset(12.7422, 80.1680), 'driveMins' => 2],
        ['id' => 'wg-poi-thiruporur', 'name' => 'Thiruporur Bus Stand & OMR Junction', 'category' => 'transit', 'icon' => 'directions_bus', 'offset' => $poiOffset(12.7285, 80.1872), 'driveMins' => 6],
        ['id' => 'wg-poi-ssn', 'name' => 'SSN College of Engineering, Kalavakkam', 'category' => 'college', 'icon' => 'school', 'offset' => $poiOffset(12.7510, 80.1972), 'driveMins' => 7],
        ['id' => 'wg-poi-chettinad', 'name' => 'Chettinad Hospital & Research Institute', 'category' => 'hospital', 'icon' => 'local_hospital', 'offset' => $poiOffset(12.796084, 80.215523), 'driveMins' => 11],
        ['id' => 'wg-poi-siruseri', 'name' => 'Siruseri SIPCOT IT Park', 'category' => 'work', 'icon' => 'apartment', 'offset' => $poiOffset(12.8265, 80.2225), 'driveMins' => 14],
    ],
    'gallery'        => [
        ['src' => 'assets/property-images/wonder-grand/01.jpeg', 'title' => 'Wonder Grand — Site Overview', 'caption' => 'Premium villa plots at Illalur – Thiruporur, Opp. Wonderla Amusement Park'],
        ['src' => 'assets/property-images/wonder-grand/02.jpeg', 'title' => 'Wide Bitumen Roads', 'caption' => '30–60 ft wide blacktop roads with solar street lights & avenue plantation'],
        ['src' => 'assets/property-images/wonder-grand/03.jpeg', 'title' => "40,000 Sq.Ft Park & Play Area", 'caption' => "Dedicated landscaped park, children's play area, walking & jogging track"],
        ['src' => 'assets/property-images/wonder-grand/04.jpeg', 'title' => 'Gated Community & Security', 'caption' => 'Compound wall with 24x7 gated entry and CCTV surveillance'],
        ['src' => 'assets/property-images/wonder-grand/05.jpeg', 'title' => 'Ready-to-Build Villa Plots', 'caption' => '252 DTCP & TNRERA approved residential plots from 600 to 2,400 sq.ft'],
        ['src' => 'assets/property-images/wonder-grand/06.jpeg', 'title' => 'Turf & Recreation Zone', 'caption' => 'Walking & jogging track with landscaped turf and open spaces'],
        ['src' => 'assets/property-images/wonder-grand/07.jpeg', 'title' => 'Club & Multipurpose Amenities', 'caption' => 'Gym, indoor games & multipurpose hall for residents'],
        ['src' => 'assets/property-images/wonder-grand/08.jpeg', 'title' => 'Avenue Plantation & Lighting', 'caption' => 'Solar street lighting and lush green avenue plantation across all streets'],
        ['src' => 'assets/property-images/wonder-grand/09.jpeg', 'title' => 'Layout Infrastructure View', 'caption' => 'Clear demarcated plot boundaries with blacktop road connectivity'],
        ['src' => 'assets/property-images/wonder-grand/10.jpeg', 'title' => 'Illalur – OMR Connectivity', 'caption' => 'Quick connectivity to Thiruporur, Kelambakkam & Siruseri SIPCOT'],
        ['src' => 'assets/property-images/wonder-grand/11.jpeg', 'title' => 'Site Progress & Development', 'caption' => 'Fully developed layout infrastructure ready for immediate registration'],
        ['src' => 'assets/property-images/wonder-grand/12.jpeg', 'title' => 'Entrance & Approach Road', 'caption' => 'Existing 18.2m wide approach road access'],
        ['src' => 'assets/property-images/wonder-grand/13.jpeg', 'title' => 'Park & Open Spaces', 'caption' => 'Spacious green park and family recreation area'],
        ['src' => 'assets/property-images/wonder-grand/14.jpeg', 'title' => 'Streetscape & Plot Frontage', 'caption' => 'Well-laid 7.2m and 10m internal roads'],
        ['src' => 'assets/property-images/wonder-grand/15.jpeg', 'title' => 'Wonder Grand — Thiruporur', 'caption' => 'TNRERA/35/LO/3257/2026 · Shri Krish Housing and Properties Pvt. Ltd.'],
    ],
    'zones'          => [
        ['id' => 'A', 'label' => 'Corner / Dual-Road', 'color' => '#c9a23f', 'ratePerFt2' => 3850, 'description' => 'Corner & dual-road facing villa plots'],
        ['id' => 'B', 'label' => 'Large Villa Plot', 'color' => '#f59e0b', 'ratePerFt2' => 3750, 'description' => 'Large villa plots (1,500–2,400 sq.ft)'],
        ['id' => 'C', 'label' => 'Standard Villa Plot', 'color' => '#3b82f6', 'ratePerFt2' => 3700, 'description' => 'Standard villa plots (1,000–1,499 sq.ft)'],
        ['id' => 'D', 'label' => 'Compact Villa Plot', 'color' => '#10b981', 'ratePerFt2' => 3700, 'description' => 'Compact villa plots (600–999 sq.ft)'],
    ],
    'statuses'       => [
        ['id' => 'available', 'label' => 'Available', 'color' => '#0d9468'],
        ['id' => 'booked', 'label' => 'Booked', 'color' => '#a34949'],
        ['id' => 'hold', 'label' => 'On Hold', 'color' => '#f59e0b'],
        ['id' => 'reserved', 'label' => 'Reserved', 'color' => '#8b5cf6'],
        ['id' => 'sold', 'label' => 'Sold', 'color' => '#a34949'],
    ],
    'contact'        => ['phone' => '+91 98417 44956', 'whatsapp' => '919841744956', 'email' => 'concierge@findaplot.in', 'website' => 'https://findaplot.in'],
    'highlights'     => [
        'Opp. to Wonderla Amusement Park · Illalur, Thiruporur (OMR Corridor)',
        'Pricing ₹3,700 / sq.ft · Minimum budget starts at ₹22 Lakhs (600 – 2,400 sq.ft)',
        '30–60 Ft Wide Bitumen Roads (7.2m, 10m & Existing 18.2m Wide Road)',
        "40,000 Sq.Ft Park & Children's Play Area + Walking & Jogging Track and Turf",
        'Gym + Indoor Games + Multipurpose Hall · Gated Community + CCTV + Compound Wall',
        'Solar Street Lights · Landscaped Open Spaces & Avenue Plantation',
    ],
    'specifications' => [
        ['title' => 'Project & RERA', 'detail' => 'TNRERA/35/LO/3257/2026 (Dated 09.09.2026) · 252 Residential Plots (600 – 2,400 sq.ft)'],
        ['title' => 'Roads & Access', 'detail' => '30–60 Ft Wide Bitumen Roads (7.2m, 10m internal + Existing 18.2m Wide Road)'],
        ['title' => 'Club & Recreation', 'detail' => "40,000 sq.ft Park, Children's Play Area, Jogging Track, Turf, Gym & Multipurpose Hall"],
        ['title' => 'Security & Utilities', 'detail' => 'Gated Community, CCTV, Compound Wall, Solar Street Lights & Avenue Plantation'],
    ],
];
