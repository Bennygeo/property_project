<?php
/**
 * Canonical seed data for Krish Housing - Ever Green City (SKH-EVER-GREEN-CITY).
 * Paruthipattu, Avadi (13.0973007, 80.1010514) — 4.5 Acres, 110 Plots (531–3,059 sq.ft).
 * Includes diagonal HT Tower Line corridor + parallel 7.2m roads, CS1, CS2, PP2,
 * SW Park (T.S.NO.17), 9.0m Existing & Main roads, and 7.2m internal streets.
 */

$m2ToFt2 = 10.7639;
$origin = ['lat' => 13.097923, 'lng' => 80.100540];
$zoneRates = ['A' => 5200, 'B' => 4950, 'C' => 4800, 'D' => 4800];

$availablePlots = array_flip([
    1, 3, 5, 8, 11, 14, 17, 20, 24, 27, 31, 35, 39, 43, 47, 51,
    55, 59, 63, 67, 71, 75, 79, 83, 87, 91, 95, 99, 103, 107, 110
]);

$plots = [];
$addPlot = function (
    int $no,
    array $poly,
    string $front,
    string $facing,
    bool $corner = false,
    bool $parkFacing = false,
    ?int $overrideAreaFt2 = null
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
    $areaM2 = max(49.33, round(abs($area2) * 0.5, 2));
    $areaFt2 = $overrideAreaFt2 ?? (int)max(531, min(3059, round($areaM2 * $m2ToFt2)));
    $cx = round(array_sum($xs) / $n, 2);
    $cy = round(array_sum($ys) / $n, 2);
    $w = round(max($xs) - min($xs), 2);
    $d = round(max($ys) - min($ys), 2);
    $zone = $corner ? 'A' : ($areaFt2 >= 1600 ? 'B' : ($areaFt2 >= 1000 ? 'C' : 'D'));
    $r = $zoneRates[$zone];
    $price = max(3700000, (int)round($areaFt2 * $r));
    $plots[] = [
        'id'            => 'EGC-' . $no,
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
        'price'         => $price,
        'advanceAmount' => $corner ? 50000 : 25000,
        'edges'         => $edges,
        'note'          => $corner
            ? "Corner plot with {$facing} road frontage"
            : ($parkFacing ? "Facing Park & Children's Play Area" : 'CMDA & RERA approved residential plot'),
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
    bool $westCorner = false,
    bool $eastCorner = false,
    bool $parkFacing = false
) use ($addPlot): void {
    $count = count($nos);
    $step = ($x1 - $x0) / $count;
    foreach ($nos as $idx => $no) {
        $px0 = round($x0 + $idx * $step, 2);
        $px1 = round($x0 + ($idx + 1) * $step, 2);
        $isCorner = ($idx === 0 && $westCorner) || ($idx === $count - 1 && $eastCorner);
        $pFacing = $facing;
        if ($isCorner) {
            $side = ($idx === 0 && $westCorner) ? 'West' : 'East';
            if (!str_contains($pFacing, $side)) $pFacing = "{$facing}-{$side}";
        }
        $addPlot($no, [
            ['x' => $px0, 'y' => $y0],
            ['x' => $px1, 'y' => $y0],
            ['x' => $px1, 'y' => $y1],
            ['x' => $px0, 'y' => $y1],
        ], $front, $pFacing, $isCorner, $parkFacing);
    }
};

// HT Tower Line diagonal line equation: y_ht(x) = 1.02 * x + 28.0
// NW edge of HT 7.2m road: y = 1.02*x + 41.0; SE edge of HT 7.2m road: y = 1.02*x + 15.0

// 1. North-West Stack (west of 7.2m N-S road at x=-22..-14.8): 20, 21, 22, 23, 24
$addPlot(20, [['x' => -33.0, 'y' => 78.0], ['x' => -22.0, 'y' => 78.0], ['x' => -22.0, 'y' => 91.0], ['x' => -29.0, 'y' => 93.0]], 'e', 'East', true, false, 531);
$addPlot(21, [['x' => -36.0, 'y' => 69.0], ['x' => -22.0, 'y' => 69.0], ['x' => -22.0, 'y' => 78.0], ['x' => -33.0, 'y' => 78.0]], 'e', 'East');
$addPlot(22, [['x' => -39.0, 'y' => 60.0], ['x' => -22.0, 'y' => 60.0], ['x' => -22.0, 'y' => 69.0], ['x' => -36.0, 'y' => 69.0]], 'e', 'East');
$addPlot(23, [['x' => -41.5, 'y' => 50.0], ['x' => -31.5, 'y' => 50.0], ['x' => -31.5, 'y' => 60.0], ['x' => -39.0, 'y' => 60.0]], 's', 'South');
$addPlot(24, [['x' => -31.5, 'y' => 50.0], ['x' => -22.0, 'y' => 50.0], ['x' => -22.0, 'y' => 60.0], ['x' => -31.5, 'y' => 60.0]], 's', 'South-East', true);

// 2. North-Central Strip (east of 7.2m road, above 7.2m E-W road): 19, 18, 17, 109 (clipped by HT road)
$addRow([19, 18, 17], -14.8, 10.0, 50.0, 62.0, 's', 'South', true, false);
$addPlot(109, [['x' => 10.0, 'y' => 50.0], ['x' => 13.0, 'y' => 50.0], ['x' => 23.0, 'y' => 62.0], ['x' => 10.0, 'y' => 62.0]], 's', 'South-East', true);

// 3. West-of-HT-Line upper block: 29..25 (y=32..42.8), 30..33 (y=21.2..32)
$addRow([29, 28, 27, 26, 25], -47.0, -9.0, 32.0, 42.8, 'n', 'North', false, true);
$addRow([30, 31, 32, 33], -51.0, -18.0, 21.2, 32.0, 's', 'South', false, true);

// 4. East-of-HT-Line North-East triangle: 16, 15, 14, 13, 108
$addPlot(16, [['x' => 36.0, 'y' => 51.2], ['x' => 48.0, 'y' => 51.2], ['x' => 48.0, 'y' => 63.2]], 's', 'South');
$addPlot(108, [['x' => 19.0, 'y' => 41.2], ['x' => 26.5, 'y' => 41.2], ['x' => 26.5, 'y' => 51.2], ['x' => 24.0, 'y' => 51.2]], 's', 'South-West', true);
$addRow([15, 14, 13], 26.5, 48.0, 41.2, 51.2, 's', 'South', false, false);

// 5. East-of-HT-Line Middle Double Row (south of 7.2m road y=34.0..41.2): 101..107 (north), 100..92 (south)
$addRow(range(101, 107), 9.0, 48.0, 24.2, 34.0, 'n', 'North', true, false);
$addRow(range(100, 92), -3.0, 48.0, 14.4, 24.2, 's', 'South', true, false);

// 6. Central-North Wedge (south of HT Line, north of 7.2m road y=-10..-2.8): 34..38 (north), 48..42 (south), + vertical stack 39, 40, 41 on east!
$addRow(range(34, 38), -32.0, 6.0, -2.8, 7.2, 'n', 'North', true, false);
$addRow(range(48, 42), -44.0, 6.0, -12.8, -2.8, 's', 'South', true, false);
$addPlot(39, [['x' => 6.0, 'y' => 0.6], ['x' => 18.0, 'y' => 0.6], ['x' => 18.0, 'y' => 7.2], ['x' => 6.0, 'y' => 7.2]], 'e', 'East', true);
$addPlot(40, [['x' => 6.0, 'y' => -6.1], ['x' => 18.0, 'y' => -6.1], ['x' => 18.0, 'y' => 0.6], ['x' => 6.0, 'y' => 0.6]], 'e', 'East');
$addPlot(41, [['x' => 6.0, 'y' => -12.8], ['x' => 18.0, 'y' => -12.8], ['x' => 18.0, 'y' => -6.1], ['x' => 6.0, 'y' => -6.1]], 's', 'South-East', true);

// 7. Central Main Strip (between 7.2m road y=-20..-12.8 and 9.0m road y=-49..-40): 49..58 (north), 70..59 (south)
$addRow(range(49, 58), -58.0, 12.0, -30.0, -20.0, 'n', 'North', true, true);
$addRow(range(70, 59), -72.0, 12.0, -40.0, -30.0, 's', 'South', true, true);

// 8. South-West & South-Central Blocks (south of 9.0m road y=-49..-40, east of PARK)
$addRow([71, 72, 73], -62.0, -42.0, -58.0, -49.0, 'n', 'North', true, true, true);
$addPlot(74, [['x' => -55.0, 'y' => -66.0], ['x' => -42.0, 'y' => -66.0], ['x' => -42.0, 'y' => -58.0], ['x' => -55.0, 'y' => -58.0]], 'e', 'East', false, true);
$addPlot(75, [['x' => -50.0, 'y' => -74.0], ['x' => -42.0, 'y' => -74.0], ['x' => -42.0, 'y' => -66.0], ['x' => -55.0, 'y' => -66.0]], 'e', 'East', true, true);

$addRow([79, 80, 81], -34.8, -12.0, -58.0, -49.0, 'n', 'North', true, true);
$addPlot(78, [['x' => -34.8, 'y' => -66.0], ['x' => -23.4, 'y' => -66.0], ['x' => -23.4, 'y' => -58.0], ['x' => -34.8, 'y' => -58.0]], 'w', 'West');
$addPlot(82, [['x' => -23.4, 'y' => -66.0], ['x' => -12.0, 'y' => -66.0], ['x' => -12.0, 'y' => -58.0], ['x' => -23.4, 'y' => -58.0]], 'e', 'East');
$addPlot(77, [['x' => -34.8, 'y' => -74.0], ['x' => -23.4, 'y' => -74.0], ['x' => -23.4, 'y' => -66.0], ['x' => -34.8, 'y' => -66.0]], 'w', 'West');
$addPlot(83, [['x' => -23.4, 'y' => -74.0], ['x' => -12.0, 'y' => -74.0], ['x' => -12.0, 'y' => -66.0], ['x' => -23.4, 'y' => -66.0]], 'e', 'East');
$addPlot(76, [['x' => -34.8, 'y' => -82.0], ['x' => -23.4, 'y' => -82.0], ['x' => -23.4, 'y' => -74.0], ['x' => -34.8, 'y' => -74.0]], 'w', 'West-South', true);
$addPlot(84, [['x' => -23.4, 'y' => -82.0], ['x' => -12.0, 'y' => -82.0], ['x' => -12.0, 'y' => -74.0], ['x' => -23.4, 'y' => -74.0]], 'e', 'East');
$addPlot(85, [['x' => -23.4, 'y' => -89.0], ['x' => -12.0, 'y' => -89.0], ['x' => -12.0, 'y' => -82.0], ['x' => -34.8, 'y' => -82.0]], 's', 'South-East', true);

// 9. South-Central-East Column (east of 7.2m T.S.NO.3/6): 90, 91, 89, 88, 87, 86, 110
$addPlot(90, [['x' => -5.0, 'y' => -58.0], ['x' => 3.5, 'y' => -58.0], ['x' => 3.5, 'y' => -49.0], ['x' => -5.0, 'y' => -49.0]], 'n', 'North-West', true);
$addPlot(91, [['x' => 3.5, 'y' => -58.0], ['x' => 12.0, 'y' => -58.0], ['x' => 12.0, 'y' => -49.0], ['x' => 3.5, 'y' => -49.0]], 'n', 'North-East', true);
$addPlot(89, [['x' => -5.0, 'y' => -66.0], ['x' => 12.0, 'y' => -66.0], ['x' => 12.0, 'y' => -58.0], ['x' => -5.0, 'y' => -58.0]], 'w', 'West');
$addPlot(88, [['x' => -5.0, 'y' => -74.0], ['x' => 12.0, 'y' => -74.0], ['x' => 12.0, 'y' => -66.0], ['x' => -5.0, 'y' => -66.0]], 'w', 'West');
$addPlot(87, [['x' => -5.0, 'y' => -82.0], ['x' => 12.0, 'y' => -82.0], ['x' => 12.0, 'y' => -74.0], ['x' => -5.0, 'y' => -74.0]], 'w', 'West');
$addPlot(86, [['x' => -5.0, 'y' => -90.0], ['x' => 12.0, 'y' => -90.0], ['x' => 12.0, 'y' => -82.0], ['x' => -5.0, 'y' => -82.0]], 's', 'South-West', true);
$addPlot(110, [['x' => -14.0, 'y' => -102.0], ['x' => -2.0, 'y' => -105.0], ['x' => -2.0, 'y' => -97.2], ['x' => -14.0, 'y' => -97.2]], 'n', 'North', true);

// 10. East Wing (east of 7.2m T.S.NO.4/1 road x=18..25.2): 10..12, 9..7, 4..6, 3..1
$addRow([10, 11, 12], 25.2, 48.0, -9.0, 0.0, 'n', 'North', true, false);
$addPlot(9, [['x' => 25.2, 'y' => -17.0], ['x' => 36.6, 'y' => -17.0], ['x' => 36.6, 'y' => -9.0], ['x' => 25.2, 'y' => -9.0]], 'w', 'West');
$addPlot(4, [['x' => 36.6, 'y' => -17.0], ['x' => 48.0, 'y' => -17.0], ['x' => 48.0, 'y' => -9.0], ['x' => 36.6, 'y' => -9.0]], 'e', 'East');
$addPlot(8, [['x' => 25.2, 'y' => -25.0], ['x' => 36.6, 'y' => -25.0], ['x' => 36.6, 'y' => -17.0], ['x' => 25.2, 'y' => -17.0]], 'w', 'West');
$addPlot(5, [['x' => 36.6, 'y' => -25.0], ['x' => 48.0, 'y' => -25.0], ['x' => 48.0, 'y' => -17.0], ['x' => 36.6, 'y' => -17.0]], 'e', 'East');
$addPlot(7, [['x' => 25.2, 'y' => -33.0], ['x' => 36.6, 'y' => -33.0], ['x' => 36.6, 'y' => -25.0], ['x' => 25.2, 'y' => -25.0]], 's', 'South-West', true);
$addPlot(6, [['x' => 36.6, 'y' => -33.0], ['x' => 48.0, 'y' => -33.0], ['x' => 48.0, 'y' => -25.0], ['x' => 36.6, 'y' => -25.0]], 's', 'South-East', true);

// Far East Column (east of 9.0m N-S road x=48..57): 3, 2, 1 (up to 3,059 sq.ft)
$addPlot(3, [['x' => 57.0, 'y' => -17.0], ['x' => 84.0, 'y' => -17.0], ['x' => 84.0, 'y' => -5.0], ['x' => 57.0, 'y' => -5.0]], 'w', 'West', true, false, 3059);
$addPlot(2, [['x' => 57.0, 'y' => -28.0], ['x' => 84.0, 'y' => -28.0], ['x' => 84.0, 'y' => -17.0], ['x' => 57.0, 'y' => -17.0]], 'w', 'West');
$addPlot(1, [['x' => 57.0, 'y' => -39.0], ['x' => 84.0, 'y' => -39.0], ['x' => 84.0, 'y' => -28.0], ['x' => 57.0, 'y' => -28.0]], 's', 'South-West', true);

$poiOffset = fn(float $lat, float $lng): array => [
    'x' => (int)round(($lng - $origin['lng']) * 108400),
    'y' => (int)round(($lat - $origin['lat']) * 110630),
];

$layout = [
    'id'             => 'SKH-EVER-GREEN-CITY',
    'name'           => 'Krish Housing — Ever Green City',
    'tagline'        => 'Luxury Plotted Development at Paruthipattu, Avadi · 4.5 Acres · 110 Premium Plots',
    'developer'      => 'Shri Krish Housing and Properties Pvt. Ltd.',
    'logo'           => null,
    'rera'           => 'CMDA & RERA Approved',
    'location'       => 'Paruthipattu, Avadi, Chennai',
    'origin'         => $origin,
    'rotationDeg'    => -9,
    'bounds'         => ['x0' => -92, 'y0' => -115, 'x1' => 112, 'y1' => 98],
    'boundary'       => [
        ['x' => -29.0, 'y' => 93.0],
        ['x' => -22.0, 'y' => 91.0],
        ['x' => -22.0, 'y' => 62.0],
        ['x' => 23.0, 'y' => 62.0],
        ['x' => 48.0, 'y' => 56.0],
        ['x' => 48.0, 'y' => -5.0],
        ['x' => 84.0, 'y' => -5.0],
        ['x' => 84.0, 'y' => -39.0],
        ['x' => 57.0, 'y' => -39.0],
        ['x' => 57.0, 'y' => -49.0],
        ['x' => 12.0, 'y' => -49.0],
        ['x' => 12.0, 'y' => -90.0],
        ['x' => -2.0, 'y' => -105.0],
        ['x' => -86.0, 'y' => -49.0],
        ['x' => -86.0, 'y' => -35.0],
        ['x' => -52.0, 'y' => 21.0],
        ['x' => -33.0, 'y' => 78.0],
    ],
    'outerDimensions' => [
        ['pos' => ['x' => -66, 'y' => -86.0], 'text' => 'PARK (T.S.NO.17)', 'angleDeg' => -38],
        ['pos' => ['x' => -14, 'y' => 20.0], 'text' => 'HT. TOWER LINE', 'angleDeg' => 45],
        ['pos' => ['x' => 30, 'y' => -68.0], 'text' => 'P.P.D/L.O NO.203/2025', 'angleDeg' => 0],
        ['pos' => ['x' => 94, 'y' => -56.0], 'text' => 'P.P.D/L.O NO.31/2025', 'angleDeg' => 0],
    ],
    'entrance'       => ['x' => 52.5, 'y' => -44.5],
    'totalAreaAcres' => 4.5,
    'plots'          => $plots,
    'roads'          => [
        [
            'id' => 'egc-rd-9m-ew', 'name' => '9.0m Existing Road (T.S.NO.3/5)',
            'rect' => ['x0' => -84.0, 'y0' => -49.0, 'x1' => 112.0, 'y1' => -40.0],
            'width' => 9.0, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-9m-ns', 'name' => '9.0m Main Road (30ft)',
            'rect' => ['x0' => 48.0, 'y0' => -112.0, 'x1' => 57.0, 'y1' => -5.0],
            'width' => 9.0, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-ht-nw', 'name' => '7.2m Road (NW of HT Line)',
            'rect' => ['x0' => -86.0, 'y0' => -40.0, 'x1' => 38.0, 'y1' => 76.0],
            'polygon' => [
                ['x' => -86.0, 'y' => -40.0],
                ['x' => 28.0, 'y' => 74.0],
                ['x' => 23.0, 'y' => 79.0],
                ['x' => -91.0, 'y' => -35.0],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-ht-se', 'name' => '7.2m Road (SE of HT Line)',
            'rect' => ['x0' => -74.0, 'y0' => -40.0, 'x1' => 46.0, 'y1' => 70.0],
            'polygon' => [
                ['x' => -74.0, 'y' => -40.0],
                ['x' => 40.0, 'y' => 74.0],
                ['x' => 35.0, 'y' => 79.0],
                ['x' => -79.0, 'y' => -35.0],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-nw', 'name' => '7.2m Road (24ft)',
            'rect' => ['x0' => -22.0, 'y0' => 42.8, 'x1' => -14.8, 'y1' => 91.0],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-n', 'name' => '7.2m Road (24ft)',
            'rect' => ['x0' => -47.0, 'y0' => 42.8, 'x1' => 14.0, 'y1' => 50.0],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-ne', 'name' => '7.2m Road (24ft)',
            'rect' => ['x0' => -2.0, 'y0' => 34.0, 'x1' => 48.0, 'y1' => 41.2],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-mid', 'name' => '7.2m Road (T.S.NO.6/5)',
            'rect' => ['x0' => -50.0, 'y0' => -20.0, 'x1' => 18.0, 'y1' => -12.8],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-mid2', 'name' => '7.2m Road (North of 34–39)',
            'rect' => ['x0' => -22.0, 'y0' => 7.2, 'x1' => 48.0, 'y1' => 14.4],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-ec', 'name' => '7.2m Road (T.S.NO.4/1)',
            'rect' => ['x0' => 18.0, 'y0' => -40.0, 'x1' => 25.2, 'y1' => 7.2],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-sw', 'name' => '7.2m Road (24ft)',
            'rect' => ['x0' => -42.0, 'y0' => -82.0, 'x1' => -34.8, 'y1' => -49.0],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-3-6', 'name' => '7.2m Road (T.S.NO.3/6)',
            'rect' => ['x0' => -12.0, 'y0' => -97.2, 'x1' => -5.0, 'y1' => -49.0],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'egc-rd-72m-s', 'name' => '7.2m Road (South)',
            'rect' => ['x0' => -12.0, 'y0' => -97.2, 'x1' => 84.0, 'y1' => -90.0],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
    ],
    'amenities'      => [
        [
            'id' => 'egc-ht-line', 'name' => 'HT. Tower Line Corridor', 'kind' => 'utility',
            'rect' => ['x0' => -92.0, 'y0' => -42.0, 'x1' => 42.0, 'y1' => 82.0],
            'polygon' => [
                ['x' => -90.0, 'y' => -36.0],
                ['x' => 27.0, 'y' => 81.0],
                ['x' => 35.0, 'y' => 73.0],
                ['x' => -82.0, 'y' => -44.0],
            ],
            'color' => '#0f172a', 'label' => 'HT. TOWER LINE',
            'description' => 'High-tension overhead tower line corridor flanked by 7.2m service roads.',
        ],
        [
            'id' => 'egc-park', 'name' => "Children's Play Area & Landscaped Park", 'kind' => 'park',
            'rect' => ['x0' => -85.0, 'y0' => -88.0, 'x1' => -44.0, 'y1' => -49.0],
            'polygon' => [
                ['x' => -85.0, 'y' => -49.0],
                ['x' => -62.0, 'y' => -49.0],
                ['x' => -44.0, 'y' => -82.0],
                ['x' => -54.0, 'y' => -88.0],
            ],
            'color' => '#1b5e3a', 'label' => 'PARK (T.S.NO.17)',
            'description' => "Landscaped community park & children's play area with avenue plantation.",
        ],
        [
            'id' => 'egc-pp2', 'name' => 'PP2 Utility Reserve', 'kind' => 'utility',
            'rect' => ['x0' => -56.0, 'y0' => 4.0, 'x1' => -44.0, 'y1' => 19.0],
            'color' => '#64748b', 'label' => 'PP2',
            'description' => 'Public purpose utility reserve (PP2).',
        ],
        [
            'id' => 'egc-cs2', 'name' => 'Community Space (CS2)', 'kind' => 'club',
            'rect' => ['x0' => -9.0, 'y0' => 32.0, 'x1' => -2.0, 'y1' => 42.8],
            'color' => '#2b5876', 'label' => 'CS2',
            'description' => 'Community space reserve next to Plot 25.',
        ],
        [
            'id' => 'egc-cs1', 'name' => 'Community Space (CS1)', 'kind' => 'club',
            'rect' => ['x0' => 12.0, 'y0' => -30.0, 'x1' => 18.0, 'y1' => -20.0],
            'color' => '#2b5876', 'label' => 'CS1',
            'description' => 'Community open space reserve next to Plot 58.',
        ],
    ],
    'pois'           => [
        ['id' => 'egc-poi-velammal', 'name' => 'Velammal Vidyalaya, Paruthipattu', 'category' => 'school', 'icon' => 'menu_book', 'offset' => ['x' => -450, 'y' => 620], 'driveMins' => 2],
        ['id' => 'egc-poi-highway', 'name' => 'Bangalore Highway (NH-48)', 'category' => 'highway', 'icon' => 'add_road', 'offset' => ['x' => 300, 'y' => -1850], 'driveMins' => 4],
        ['id' => 'egc-poi-thiruverkadu', 'name' => 'Thiruverkadu Bus Depot', 'category' => 'transit', 'icon' => 'directions_bus', 'offset' => ['x' => 1950, 'y' => -1400], 'driveMins' => 6],
        ['id' => 'egc-poi-avadi', 'name' => 'Avadi Railway Station & Bus Depot', 'category' => 'transit', 'icon' => 'train', 'offset' => ['x' => -1600, 'y' => 3400], 'driveMins' => 9],
        ['id' => 'egc-poi-poonamallee', 'name' => 'Poonamallee Bus Depot', 'category' => 'transit', 'icon' => 'directions_bus', 'offset' => ['x' => -1200, 'y' => -4600], 'driveMins' => 11],
        ['id' => 'egc-poi-orr', 'name' => 'Outer Ring Road (400 ft Bypass)', 'category' => 'highway', 'icon' => 'add_road', 'offset' => ['x' => -4200, 'y' => -2200], 'driveMins' => 10],
        ['id' => 'egc-poi-koyambedu', 'name' => 'Koyambedu Metro Station & CMBT', 'category' => 'transit', 'icon' => 'subway', 'offset' => ['x' => 9600, 'y' => -3100], 'driveMins' => 22],
    ],
    'gallery'        => [
        ['src' => 'assets/property-images/ever-green-city/01.jpeg', 'title' => 'Ever Green City — Site Overview', 'caption' => '4.5 acres luxury plotted development at Paruthipattu, Avadi'],
        ['src' => 'assets/property-images/ever-green-city/02.jpeg', 'title' => '30ft & 24ft Blacktop Roads', 'caption' => 'Wide 9.0m & 7.2m blacktop roads with avenue trees & artistic street lights'],
        ['src' => 'assets/property-images/ever-green-city/03.jpeg', 'title' => 'Fully Compounded Community', 'caption' => 'Gated layout with storm water drainage system & potable ground water'],
        ['src' => 'assets/property-images/ever-green-city/04.jpeg', 'title' => "Children's Play Area & Park", 'caption' => 'Dedicated landscaped park and family recreation space'],
        ['src' => 'assets/property-images/ever-green-city/05.jpeg', 'title' => 'Ready-to-Build Plots (531–3,059 sq.ft)', 'caption' => '110 CMDA & RERA approved plots with 100% clear title & 80% bank loan'],
        ['src' => 'assets/property-images/ever-green-city/06.jpeg', 'title' => 'Avenue Plantation & Streetscape', 'caption' => 'Green avenue plantation and artistic LED street lighting'],
        ['src' => 'assets/property-images/ever-green-city/07.jpeg', 'title' => 'Close to Velammal School', 'caption' => '91+ schools, 50+ colleges & 66+ hospitals within 10 km radius'],
        ['src' => 'assets/property-images/ever-green-city/08.jpeg', 'title' => 'Avadi & Bangalore Highway Access', 'caption' => '2 km to Bangalore Highway and 4 km to Avadi Railway Station'],
    ],
    'zones'          => [
        ['id' => 'A', 'label' => 'Corner / Dual-Road', 'color' => '#c9a23f', 'ratePerFt2' => 5200, 'description' => 'Corner & dual-road facing plots'],
        ['id' => 'B', 'label' => 'Large Villa Plot', 'color' => '#f59e0b', 'ratePerFt2' => 4950, 'description' => 'Large residential plots (1,600–3,059 sq.ft)'],
        ['id' => 'C', 'label' => 'Standard Villa Plot', 'color' => '#3b82f6', 'ratePerFt2' => 4800, 'description' => 'Standard residential plots (1,000–1,599 sq.ft)'],
        ['id' => 'D', 'label' => 'Compact Villa Plot', 'color' => '#10b981', 'ratePerFt2' => 4800, 'description' => 'Compact residential plots (531–999 sq.ft)'],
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
        'Paruthipattu, Avadi · Close to Velammal School · Launch price ₹37L onwards',
        '4.5 Acres | 110 Premium Plots (531 sq.ft – 3,059 sq.ft) · CMDA & RERA Approved',
        '30ft (9.0m) & 24ft (7.2m) wide blacktop roads with storm water drainage system',
        "Potable ground water, avenue trees, artistic street lights & children's play area",
        'Fully compounded community with 100% clear title & 80% bank loan available',
        '2 km Bangalore Highway · 2.5 km Thiruverkadu · 4 km Avadi Rly · 5 km ORR',
    ],
    'specifications' => [
        ['title' => 'Project & Approval', 'detail' => 'CMDA & RERA Approved · 4.5 Acres · 110 Plots (531 – 3,059 sq.ft)'],
        ['title' => 'Roads & Drainage', 'detail' => '30ft (9.0m) & 24ft (7.2m) blacktop roads with storm water drainage system'],
        ['title' => 'Community & Park', 'detail' => "Fully compounded community, children's play area, avenue trees & street lights"],
        ['title' => 'Connectivity', 'detail' => '2 km Bangalore Hwy · 4 km Avadi Station · 5 km ORR · 11 km Koyambedu Metro'],
    ],
];

// Scale layout coordinates by 1.12x to match real-world survey dimensions (e.g. 311'1" = 94.8m)
$scale = 1.12;
$scalePt = static fn(array $p): array => ['x' => round($p['x'] * $scale, 2), 'y' => round($p['y'] * $scale, 2)];
$scaleRect = static fn(array $r): array => [
    'x0' => round($r['x0'] * $scale, 2), 'y0' => round($r['y0'] * $scale, 2),
    'x1' => round($r['x1'] * $scale, 2), 'y1' => round($r['y1'] * $scale, 2),
];
$layout['bounds'] = $scaleRect($layout['bounds']);
$layout['entrance'] = $scalePt($layout['entrance']);
$layout['boundary'] = array_map($scalePt, $layout['boundary']);
foreach ($layout['outerDimensions'] as &$od) {
    $od['pos'] = $scalePt($od['pos']);
}
unset($od);
foreach ($layout['roads'] as &$rd) {
    $rd['rect'] = $scaleRect($rd['rect']);
    if (isset($rd['polygon'])) $rd['polygon'] = array_map($scalePt, $rd['polygon']);
}
unset($rd);
foreach ($layout['amenities'] as &$am) {
    $am['rect'] = $scaleRect($am['rect']);
    if (isset($am['polygon'])) $am['polygon'] = array_map($scalePt, $am['polygon']);
}
unset($am);
foreach ($layout['plots'] as &$pl) {
    $pl['polygon'] = array_map($scalePt, $pl['polygon']);
    $pl['center'] = $scalePt($pl['center']);
    $pl['width'] = round($pl['width'] * $scale, 2);
    $pl['depth'] = round($pl['depth'] * $scale, 2);
    foreach ($pl['edges'] as &$ed) {
        $ed['a'] = $scalePt($ed['a']);
        $ed['b'] = $scalePt($ed['b']);
        $ed['length'] = round($ed['length'] * $scale, 4);
    }
    unset($ed);
}
unset($pl);

return $layout;
