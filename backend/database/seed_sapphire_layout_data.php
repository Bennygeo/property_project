<?php
/**
 * Canonical seed data for Sapphire Gardens — Phase 3 (UT-SAPPHIRE-GARDENS).
 */

$m2ToFt2 = 10.7639;
$origin = ['lat' => 12.786320, 'lng' => 80.193035];
$availablePlots = [6 => true, 10 => true, 29 => true, 34 => true];
$parkFacingPlots = [29 => true, 31 => true, 32 => true, 33 => true, 34 => true, 35 => true, 36 => true];
$zoneRates = ['A' => 3700, 'B' => 3600, 'C' => 3500, 'D' => 3500];

$northY = fn(float $x): float => round(45.5 - 0.075 * ($x + 61.5), 2);
$southY = fn(float $x): float => round(-36.5 - 0.055 * ($x + 57.5), 2);
$eastX  = fn(float $y): float => round(61.0 + 0.008 * $y, 2);

$makePolyPlot = function (int $no, array $poly, int $areaFt2, string $front, string $facing, bool $corner) use ($m2ToFt2, $availablePlots, $parkFacingPlots, $zoneRates): array {
    $edges = [];
    $xs = [];
    $ys = [];
    $n = count($poly);
    for ($i = 0; $i < $n; $i++) {
        $a = $poly[$i];
        $b = $poly[($i + 1) % $n];
        $xs[] = $a['x'];
        $ys[] = $a['y'];
        $edges[] = ['a' => $a, 'b' => $b, 'length' => round(hypot($b['x'] - $a['x'], $b['y'] - $a['y']), 4)];
    }
    $cx = round(array_sum($xs) / $n, 2);
    $cy = round(array_sum($ys) / $n, 2);
    $w = round(max($xs) - min($xs), 2);
    $d = round(max($ys) - min($ys), 2);
    $zone = $corner ? 'A' : ($areaFt2 >= 1250 ? 'B' : ($areaFt2 >= 1050 ? 'C' : 'D'));
    $rate = $zoneRates[$zone];
    $parkFacing = isset($parkFacingPlots[$no]);
    return [
        'id'            => 'P' . $no,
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
        'ratePerFt2'    => $rate,
        'price'         => (int)round($areaFt2 * $rate),
        'advanceAmount' => $corner ? 50000 : 25000,
        'edges'         => $edges,
        'note'          => 'Phase 3 · ' . ($corner ? "Corner plot with {$facing} road frontage" : ($parkFacing ? 'Adjacent to 40,000 sq.ft Sports Park & OSR' : 'Ready-to-build villa plot')),
    ];
};

$makeRectPlot = function (int $no, float $x0, float $y0, float $x1, float $y1, int $areaFt2, string $front, string $facing, bool $corner) use ($makePolyPlot): array {
    return $makePolyPlot($no, [
        ['x' => $x0, 'y' => $y0],
        ['x' => $x1, 'y' => $y0],
        ['x' => $x1, 'y' => $y1],
        ['x' => $x0, 'y' => $y1],
    ], $areaFt2, $front, $facing, $corner);
};

$plots = [
    $makePolyPlot(22, [
        ['x' => -57.5, 'y' => 36.3],
        ['x' => -46.0, 'y' => 36.3],
        ['x' => -46.0, 'y' => $northY(-46.0)],
        ['x' => -57.5, 'y' => $northY(-57.5)],
    ], 1239, 'e', 'East', false),
    $makeRectPlot(21, -57.5, 28.2, -46.0, 36.3, 1188, 'e', 'East', false),
    $makeRectPlot(20, -57.5, 20.0, -46.0, 28.2, 1188, 'e', 'East', false),
    $makeRectPlot(19, -57.5, 11.8, -46.0, 20.0, 1188, 'e', 'East', false),
    $makeRectPlot(18, -57.5, 3.7, -46.0, 11.8, 1188, 'e', 'East', false),
    $makeRectPlot(17, -57.5, -4.5, -46.0, 3.7, 1188, 'e', 'East', false),
    $makeRectPlot(15, -57.5, -16.0, -51.75, -4.5, 1047, 's', 'South', false),
    $makeRectPlot(16, -51.75, -16.0, -46.0, -4.5, 1112, 's', 'South-East', true),
    $makePolyPlot(14, [
        ['x' => -57.5, 'y' => $southY(-57.5)],
        ['x' => -46.0, 'y' => $southY(-46.0)],
        ['x' => -46.0, 'y' => -25.0],
        ['x' => -57.5, 'y' => -25.0],
    ], 1355, 'n', 'North-East', true),
    $makePolyPlot(23, [
        ['x' => -37.0, 'y' => 28.0],
        ['x' => -21.0, 'y' => 28.0],
        ['x' => -21.0, 'y' => $northY(-21.0)],
        ['x' => -37.0, 'y' => $northY(-37.0)],
    ], 1464, 'w', 'West', false),
    $makePolyPlot(28, [
        ['x' => -21.0, 'y' => 28.0],
        ['x' => -5.0, 'y' => 28.0],
        ['x' => -5.0, 'y' => $northY(-5.0)],
        ['x' => -21.0, 'y' => $northY(-21.0)],
    ], 1234, 'e', 'East', false),
    $makeRectPlot(24, -37.0, 15.0, -29.0, 28.0, 1021, 's', 'South-West', true),
    $makeRectPlot(25, -29.0, 15.0, -21.0, 28.0, 904, 's', 'South', false),
    $makeRectPlot(26, -21.0, 15.0, -13.0, 28.0, 904, 's', 'South', false),
    $makeRectPlot(27, -13.0, 15.0, -5.0, 28.0, 892, 's', 'South-East', true),
    $makePolyPlot(29, [
        ['x' => 2.2, 'y' => 24.0],
        ['x' => 13.4, 'y' => 24.0],
        ['x' => 13.4, 'y' => $northY(13.4)],
        ['x' => 2.2, 'y' => $northY(2.2)],
    ], 898, 'w', 'West', false),
    $makeRectPlot(30, 2.2, 15.0, 13.4, 24.0, 1163, 's', 'South-West', true),
];

foreach ([[31, 1458], [32, 1388], [33, 1257], [34, 1193], [35, 1130], [36, 1116]] as $idx => [$no, $area]) {
    $x0 = 13.4 + $idx * 7.9;
    $x1 = $no === 36 ? $eastX(15.0) : ($x0 + 7.9);
    $x1Top = $no === 36 ? $eastX($northY($x1)) : $x1;
    $plots[] = $makePolyPlot($no, [
        ['x' => $x0, 'y' => 15.0],
        ['x' => $x1, 'y' => 15.0],
        ['x' => $x1Top, 'y' => $northY($x1Top)],
        ['x' => $x0, 'y' => $northY($x0)],
    ], $area, 's', 'South', false);
}

$centerCols = [-37.0, -27.5, -19.5, -11.5, -3.5, 4.5, 12.5, 20.5, 28.5, 36.5, 44.5, 52.5, 61.0];
$centerTop = [
    [48, 1408, 'North-West', true], [47, 1189, 'North', false], [46, 1189, 'North', false],
    [45, 1189, 'North', false], [44, 1189, 'North', false], [43, 1189, 'North', false],
    [42, 1189, 'North', false], [41, 1189, 'North', false], [40, 1189, 'North', false],
    [39, 1189, 'North', false], [38, 1189, 'North', false], [37, 1197, 'North-East', true],
];
foreach ($centerTop as $idx => [$no, $area, $facing, $corner]) {
    if ($no === 37) {
        $plots[] = $makePolyPlot($no, [
            ['x' => $centerCols[$idx], 'y' => -4.1],
            ['x' => $eastX(-4.1), 'y' => -4.1],
            ['x' => $eastX(7.8), 'y' => 7.8],
            ['x' => $centerCols[$idx], 'y' => 7.8],
        ], $area, 'n', $facing, $corner);
    } else {
        $plots[] = $makeRectPlot($no, $centerCols[$idx], -4.1, $centerCols[$idx + 1], 7.8, $area, 'n', $facing, $corner);
    }
}

$centerBottom = [
    [49, 1408, 'South-West', true], [50, 1189, 'South', false], [51, 1189, 'South', false],
    [52, 1189, 'South', false], [53, 1189, 'South', false], [54, 1189, 'South', false],
    [55, 1189, 'South', false], [56, 1189, 'South', false], [57, 1189, 'South', false],
    [58, 1189, 'South', false], [59, 1189, 'South', false], [60, 1193, 'South-East', true],
];
foreach ($centerBottom as $idx => [$no, $area, $facing, $corner]) {
    if ($no === 60) {
        $plots[] = $makePolyPlot($no, [
            ['x' => $centerCols[$idx], 'y' => -16.0],
            ['x' => $eastX(-16.0), 'y' => -16.0],
            ['x' => $eastX(-4.1), 'y' => -4.1],
            ['x' => $centerCols[$idx], 'y' => -4.1],
        ], $area, 's', $facing, $corner);
    } else {
        $plots[] = $makeRectPlot($no, $centerCols[$idx], -16.0, $centerCols[$idx + 1], -4.1, $area, 's', $facing, $corner);
    }
}

$bottomWest = [
    [13, 1291, 'North-West', true], [12, 1128, 'North', false], [11, 1177, 'North', false],
    [10, 1308, 'North', false], [9, 1363, 'North', false], [8, 1473, 'North', false],
];
foreach ($bottomWest as $idx => [$no, $area, $facing, $corner]) {
    $x0 = -37.0 + $idx * 7.9;
    $x1 = $x0 + 7.9;
    $plots[] = $makePolyPlot($no, [
        ['x' => $x0, 'y' => $southY($x0)],
        ['x' => $x1, 'y' => $southY($x1)],
        ['x' => $x1, 'y' => -25.0],
        ['x' => $x0, 'y' => -25.0],
    ], $area, 'n', $facing, $corner);
}

$plots[] = $makeRectPlot(7, 10.4, -34.0, 22.0, -25.0, 1241, 'n', 'North-East', true);
$plots[] = $makePolyPlot(6, [
    ['x' => 10.4, 'y' => $southY(10.4)],
    ['x' => 22.0, 'y' => $southY(22.0)],
    ['x' => 22.0, 'y' => -34.0],
    ['x' => 10.4, 'y' => -34.0],
], 1019, 'e', 'East', false);

foreach ([[3, 1138, 'North-West', true], [2, 989, 'North', false], [1, 1149, 'North-East', true]] as $idx => [$no, $area, $facing, $corner]) {
    $x0 = 29.2 + $idx * 10.67;
    $x1Top = $no === 1 ? $eastX(-25.0) : ($x0 + 10.67);
    $x1Bot = $no === 1 ? $eastX(-35.5) : ($x0 + 10.67);
    $plots[] = $makePolyPlot($no, [
        ['x' => $x0, 'y' => -35.5],
        ['x' => $x1Bot, 'y' => -35.5],
        ['x' => $x1Top, 'y' => -25.0],
        ['x' => $x0, 'y' => -25.0],
    ], $area, 'n', $facing, $corner);
}
$plots[] = $makePolyPlot(4, [
    ['x' => 29.2, 'y' => $southY(29.2)],
    ['x' => 45.2, 'y' => $southY(45.2)],
    ['x' => 45.2, 'y' => -35.5],
    ['x' => 29.2, 'y' => -35.5],
], 884, 'w', 'West', false);
$plots[] = $makePolyPlot(5, [
    ['x' => 45.2, 'y' => $southY(45.2)],
    ['x' => $eastX($southY(61.5)), 'y' => $southY(61.5)],
    ['x' => $eastX(-35.5), 'y' => -35.5],
    ['x' => 45.2, 'y' => -35.5],
], 1160, 'e', 'East', false);

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 4 (81 PLOTS: P4-1 .. P4-81) — TNRERA/35/LO/0101/2026
// ═══════════════════════════════════════════════════════════════════════════
$p4NorthY = fn(float $x): float => round(96.5 + 0.131 * ($x + 122.5), 2);
$p4AvailablePlots = [22 => true, 23 => true, 24 => true, 39 => true, 40 => true, 41 => true, 42 => true, 45 => true, 46 => true, 48 => true, 51 => true, 52 => true];
$p4ParkFacingPlots = [7 => true, 8 => true, 9 => true, 10 => true, 11 => true, 12 => true, 13 => true];

$makeP4PolyPlot = function (int $no, array $poly, int $areaFt2, string $front, string $facing, bool $corner) use ($m2ToFt2, $p4AvailablePlots, $p4ParkFacingPlots, $zoneRates): array {
    $edges = [];
    $xs = [];
    $ys = [];
    $n = count($poly);
    for ($i = 0; $i < $n; $i++) {
        $a = $poly[$i];
        $b = $poly[($i + 1) % $n];
        $xs[] = $a['x'];
        $ys[] = $a['y'];
        $edges[] = ['a' => $a, 'b' => $b, 'length' => round(hypot($b['x'] - $a['x'], $b['y'] - $a['y']), 4)];
    }
    $cx = round(array_sum($xs) / $n, 2);
    $cy = round(array_sum($ys) / $n, 2);
    $w = round(max($xs) - min($xs), 2);
    $d = round(max($ys) - min($ys), 2);
    $zone = $corner ? 'A' : ($areaFt2 >= 1250 ? 'B' : ($areaFt2 >= 1050 ? 'C' : 'D'));
    $rate = $zoneRates[$zone];
    $parkFacing = isset($p4ParkFacingPlots[$no]);
    return [
        'id'            => 'P4-' . $no,
        'no'            => $no,
        'polygon'       => $poly,
        'center'        => ['x' => $cx, 'y' => $cy],
        'front'         => $front,
        'width'         => $w,
        'depth'         => $d,
        'areaM2'        => round($areaFt2 / $m2ToFt2, 2),
        'areaFt2'       => $areaFt2,
        'zone'          => $zone,
        'status'        => isset($p4AvailablePlots[$no]) ? 'available' : 'sold',
        'facing'        => $facing,
        'corner'        => $corner,
        'parkFacing'    => $parkFacing,
        'ratePerFt2'    => $rate,
        'price'         => (int)round($areaFt2 * $rate),
        'advanceAmount' => $corner ? 50000 : 25000,
        'edges'         => $edges,
        'note'          => 'Phase 4 · ' . ($corner ? "Corner plot with {$facing} road frontage" : ($parkFacing ? 'Park-facing Phase 4 villa plot' : 'Ready-to-build Phase 4 villa plot')),
    ];
};

$makeP4RectPlot = function (int $no, float $x0, float $y0, float $x1, float $y1, int $areaFt2, string $front, string $facing, bool $corner) use ($makeP4PolyPlot): array {
    return $makeP4PolyPlot($no, [
        ['x' => $x0, 'y' => $y0],
        ['x' => $x1, 'y' => $y0],
        ['x' => $x1, 'y' => $y1],
        ['x' => $x0, 'y' => $y1],
    ], $areaFt2, $front, $facing, $corner);
};

$p4Plots = [];

// Far West column (Plots 61..57 bottom to top)
foreach ([61, 60, 59, 58, 57] as $idx => $no) {
    $y0 = 46.0 + $idx * 6.1;
    $p4Plots[] = $makeP4RectPlot($no, -122.5, $y0, -110.5, $y0 + 6.1, 960, 'e', 'East', $no === 61 || $no === 57);
}

// North of 5th Main Road (Plots 56..50, plus 49 & 48)
$north5th = [[56, -117.0, -109.0], [55, -109.0, -101.0], [54, -101.0, -93.0], [53, -93.0, -85.0], [52, -85.0, -77.0], [51, -77.0, -69.0], [50, -69.0, -61.0]];
foreach ($north5th as [$no, $x0, $x1]) {
    $p4Plots[] = $makeP4PolyPlot($no, [
        ['x' => $x0, 'y' => 85.5],
        ['x' => $x1, 'y' => 85.5],
        ['x' => $x1, 'y' => $p4NorthY($x1)],
        ['x' => $x0, 'y' => $p4NorthY($x0)],
    ], 1120, 's', 'South', $no === 56);
}
$p4Plots[] = $makeP4RectPlot(49, -61.0, 85.5, -46.0, 94.5, 1080, 's', 'South-East', true);
$p4Plots[] = $makeP4PolyPlot(48, [
    ['x' => -61.0, 'y' => 94.5],
    ['x' => -46.0, 'y' => 94.5],
    ['x' => -46.0, 'y' => $p4NorthY(-46.0)],
    ['x' => -61.0, 'y' => $p4NorthY(-61.0)],
], 1210, 'e', 'East', false);

// West Wing Block 1 (62..66 West col, 71..67 East col, bottom to top)
foreach ([62, 63, 64, 65, 66] as $idx => $no) {
    $y0 = 46.0 + $idx * 6.1;
    $p4Plots[] = $makeP4RectPlot($no, -103.3, $y0, -91.3, $y0 + 6.1, 980, 'w', 'West', $no === 62 || $no === 66);
}
foreach ([71, 70, 69, 68, 67] as $idx => $no) {
    $y0 = 46.0 + $idx * 6.1;
    $p4Plots[] = $makeP4RectPlot($no, -91.3, $y0, -79.3, $y0 + 6.1, 980, 'e', 'East', $no === 71 || $no === 67);
}

// West Wing Block 2 (72..76 West col, 81..77 East col, bottom to top)
foreach ([72, 73, 74, 75, 76] as $idx => $no) {
    $y0 = 46.0 + $idx * 6.1;
    $p4Plots[] = $makeP4RectPlot($no, -72.1, $y0, -59.05, $y0 + 6.1, 1050, 'w', 'West', $no === 72 || $no === 76);
}
foreach ([81, 80, 79, 78, 77] as $idx => $no) {
    $y0 = 46.0 + $idx * 6.1;
    $p4Plots[] = $makeP4RectPlot($no, -59.05, $y0, -46.0, $y0 + 6.1, 1050, 'e', 'East', $no === 81 || $no === 77);
}

// Central Block North of 8th Cross (44..41, 45/40, 46/39, 47/38)
foreach ([44, 43, 42, 41] as $idx => $no) {
    $x0 = -37.0 + $idx * 8.0;
    $p4Plots[] = $makeP4RectPlot($no, $x0, 76.2, $x0 + 8.0, 88.2, 1030, 's', 'South', $no === 44 || $no === 41);
}
$p4Plots[] = $makeP4RectPlot(45, -37.0, 88.2, -21.0, 95.2, 1205, 'w', 'West', false);
$p4Plots[] = $makeP4RectPlot(40, -21.0, 88.2, -5.0, 95.2, 1205, 'e', 'East', false);
$p4Plots[] = $makeP4RectPlot(46, -37.0, 95.2, -21.0, 101.8, 1140, 'w', 'West', false);
$p4Plots[] = $makeP4RectPlot(39, -21.0, 95.2, -5.0, 101.8, 1140, 'e', 'East', false);
$p4Plots[] = $makeP4PolyPlot(47, [
    ['x' => -37.0, 'y' => 101.8],
    ['x' => -21.0, 'y' => 101.8],
    ['x' => -21.0, 'y' => $p4NorthY(-21.0)],
    ['x' => -37.0, 'y' => $p4NorthY(-37.0)],
], 1260, 'w', 'West', false);
$p4Plots[] = $makeP4PolyPlot(38, [
    ['x' => -21.0, 'y' => 101.8],
    ['x' => -5.0, 'y' => 101.8],
    ['x' => -5.0, 'y' => $p4NorthY(-5.0)],
    ['x' => -21.0, 'y' => $p4NorthY(-21.0)],
], 1260, 'e', 'East', false);

// Central Block South of 8th Cross (2..5 top row, 1 & 6 bottom row)
foreach ([2, 3, 4, 5] as $idx => $no) {
    $x0 = -37.0 + $idx * 8.0;
    $p4Plots[] = $makeP4RectPlot($no, $x0, 55.5, $x0 + 8.0, 69.0, 1160, 'n', 'North', $no === 2 || $no === 5);
}
$p4Plots[] = $makeP4PolyPlot(1, [
    ['x' => -37.0, 'y' => $northY(-37.0)],
    ['x' => -21.0, 'y' => $northY(-21.0)],
    ['x' => -21.0, 'y' => 55.5],
    ['x' => -37.0, 'y' => 55.5],
], 1340, 'w', 'West', false);
$p4Plots[] = $makeP4PolyPlot(6, [
    ['x' => -21.0, 'y' => $northY(-21.0)],
    ['x' => -5.0, 'y' => $northY(-5.0)],
    ['x' => -5.0, 'y' => 55.5],
    ['x' => -21.0, 'y' => 55.5],
], 1340, 'e', 'East', false);

// East Block North of 7th Cross (37..30)
$eastTopCols = [37, 36, 35, 34, 33, 32, 31, 30];
$eastW7 = ($eastX(107.7) - 2.2) / 8.0;
foreach ($eastTopCols as $idx => $no) {
    $x0 = 2.2 + $idx * $eastW7;
    $x1Bot = $idx === 7 ? $eastX(107.7) : ($x0 + $eastW7);
    $x1Top = $idx === 7 ? $eastX($p4NorthY($x1Bot)) : $x1Bot;
    $p4Plots[] = $makeP4PolyPlot($no, [
        ['x' => $x0, 'y' => 107.7],
        ['x' => $x1Bot, 'y' => 107.7],
        ['x' => $x1Top, 'y' => $p4NorthY($x1Top)],
        ['x' => $x0, 'y' => $p4NorthY($x0)],
    ], 1180, 's', 'South', $no === 37 || $no === 30);
}

// East Block between 7th Cross & 8th Cross
foreach ([20, 21, 22] as $idx => $no) {
    $y0 = 76.2 + $idx * 8.1;
    $p4Plots[] = $makeP4RectPlot($no, 2.2, $y0, 13.2, $y0 + 8.1, 960, 'w', 'West', $no === 20 || $no === 22);
}
$eastRightWTop = ($eastX(100.5) - 13.2) / 7.0;
foreach ([23, 24, 25, 26, 27, 28, 29] as $idx => $no) {
    $x0 = 13.2 + $idx * $eastRightWTop;
    $x1 = $idx === 6 ? $eastX(100.5) : ($x0 + $eastRightWTop);
    $p4Plots[] = $makeP4RectPlot($no, $x0, 88.35, $x1, 100.5, 920, 'n', 'North', $no === 29);
}
$eastRightWBot = ($eastX(76.2) - 13.2) / 6.0;
foreach ([19, 18, 17, 16, 15, 14] as $idx => $no) {
    $x0 = 13.2 + $idx * $eastRightWBot;
    $x1 = $idx === 5 ? $eastX(76.2) : ($x0 + $eastRightWBot);
    $p4Plots[] = $makeP4RectPlot($no, $x0, 76.2, $x1, 88.35, 1040, 's', 'South', $no === 14);
}

// East Block between 8th Cross & Park (7..13)
$eastParkW = ($eastX(53.0) - 2.2) / 7.0;
foreach ([7, 8, 9, 10, 11, 12, 13] as $idx => $no) {
    $x0 = 2.2 + $idx * $eastParkW;
    $x1 = $idx === 6 ? $eastX(53.0) : ($x0 + $eastParkW);
    $p4Plots[] = $makeP4RectPlot($no, $x0, 53.0, $x1, 69.0, 1460, 'n', 'North', $no === 7 || $no === 13);
}

usort($plots, fn($a, $b) => $a['no'] <=> $b['no']);
usort($p4Plots, fn($a, $b) => $a['no'] <=> $b['no']);
$plots = array_merge($plots, $p4Plots);

$poiOffset = fn(float $lat, float $lng): array => [
    'x' => (int)round(($lng - $origin['lng']) * 108550),
    'y' => (int)round(($lat - $origin['lat']) * 110630),
];

return [
    'id'             => 'UT-SAPPHIRE-GARDENS',
    'name'           => 'Sapphire Gardens — Phase 3 & 4',
    'tagline'        => "OMR's First Sports-Themed Plotted Development · 141 Villa Plots (Phase 3 & 4)",
    'developer'      => 'Urban Tree Group',
    'logo'           => 'assets/property-images/sapphire-gardens/logo.png',
    'rera'           => 'Ph 3: TNRERA/35/LO/4520/2025 · Ph 4: TNRERA/35/LO/0101/2026',
    'location'       => 'Thaiyur, Kelambakkam, OMR, Chennai',
    'origin'         => $origin,
    'rotationDeg'    => 0,
    'bounds'         => ['x0' => -126, 'y0' => -48, 'x1' => 74, 'y1' => 124],
    'boundary'       => [
        ['x' => -122.5, 'y' => 46.0],
        ['x' => -122.5, 'y' => $p4NorthY(-122.5)],
        ['x' => $eastX($p4NorthY(62.0)), 'y' => $p4NorthY(62.0)],
        ['x' => $eastX($southY(61.0)), 'y' => $southY(61.0)],
        ['x' => -57.5, 'y' => $southY(-57.5)],
        ['x' => -57.5, 'y' => 46.0],
    ],
    'outerDimensions' => [
        ['pos' => ['x' => -12, 'y' => -46.8], 'text' => 'PHASE 3 · 60 PLOTS', 'angleDeg' => 0],
        ['pos' => ['x' => -32, 'y' => 113.5], 'text' => 'PHASE 4 · 81 PLOTS', 'angleDeg' => 0],
    ],
    'entrance'       => ['x' => 61.1, 'y' => 11.4],
    'totalAreaAcres' => 11.5,
    'plots'          => $plots,
    'roads'          => [
        [
            'id' => 'rd-4th-main', 'name' => '4th Main Road (9.0m)',
            'rect' => ['x0' => -46.0, 'y0' => -39.5, 'x1' => -37.0, 'y1' => 106.4],
            'polygon' => [
                ['x' => -46.0, 'y' => $southY(-46.0)],
                ['x' => -37.0, 'y' => $southY(-37.0)],
                ['x' => -37.0, 'y' => $p4NorthY(-37.0)],
                ['x' => -46.0, 'y' => $p4NorthY(-46.0)],
            ],
            'width' => 9.0, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'rd-9th-cross', 'name' => '9th Cross Street (7.2m)',
            'rect' => ['x0' => -37.0, 'y0' => 7.8, 'x1' => 61.1, 'y1' => 15.0],
            'polygon' => [
                ['x' => -37.0, 'y' => 7.8],
                ['x' => $eastX(7.8), 'y' => 7.8],
                ['x' => $eastX(15.0), 'y' => 15.0],
                ['x' => -37.0, 'y' => 15.0],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-moses-paul', 'name' => 'Moses Paul Avenue (7.2m)',
            'rect' => ['x0' => -5.0, 'y0' => 15.0, 'x1' => 2.2, 'y1' => 112.0],
            'polygon' => [
                ['x' => -5.0, 'y' => 15.0],
                ['x' => 2.2, 'y' => 15.0],
                ['x' => 2.2, 'y' => $p4NorthY(2.2)],
                ['x' => -5.0, 'y' => $p4NorthY(-5.0)],
            ],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'rd-3rd-main', 'name' => '3rd Main Road (9.0m)',
            'rect' => ['x0' => -57.5, 'y0' => -25.0, 'x1' => 60.9, 'y1' => -16.0],
            'polygon' => [
                ['x' => -57.5, 'y' => -25.0],
                ['x' => $eastX(-25.0), 'y' => -25.0],
                ['x' => $eastX(-16.0), 'y' => -16.0],
                ['x' => -57.5, 'y' => -16.0],
            ],
            'width' => 9.0, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-2nd-ave', 'name' => '2nd Avenue (7.2m)',
            'rect' => ['x0' => 22.0, 'y0' => -43.1, 'x1' => 29.2, 'y1' => -25.0],
            'polygon' => [
                ['x' => 22.0, 'y' => $southY(22.0)],
                ['x' => 29.2, 'y' => $southY(29.2)],
                ['x' => 29.2, 'y' => -25.0],
                ['x' => 22.0, 'y' => -25.0],
            ],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'rd-5th-main', 'name' => '5th Main Road (9.0m)',
            'rect' => ['x0' => -122.5, 'y0' => 76.5, 'x1' => -46.0, 'y1' => 85.5],
            'width' => 9.0, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-4th-ave', 'name' => '4th Avenue (7.2m)',
            'rect' => ['x0' => -110.5, 'y0' => 46.0, 'x1' => -103.3, 'y1' => 76.5],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'rd-3rd-ave', 'name' => '3rd Avenue (7.2m)',
            'rect' => ['x0' => -79.3, 'y0' => 46.0, 'x1' => -72.1, 'y1' => 76.5],
            'width' => 7.2, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'rd-8th-cross', 'name' => '8th Cross Street (7.2m)',
            'rect' => ['x0' => -37.0, 'y0' => 69.0, 'x1' => 61.6, 'y1' => 76.2],
            'polygon' => [
                ['x' => -37.0, 'y' => 69.0],
                ['x' => $eastX(69.0), 'y' => 69.0],
                ['x' => $eastX(76.2), 'y' => 76.2],
                ['x' => -37.0, 'y' => 76.2],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-7th-cross', 'name' => '7th Cross Street (7.2m)',
            'rect' => ['x0' => 2.2, 'y0' => 100.5, 'x1' => 61.9, 'y1' => 107.7],
            'polygon' => [
                ['x' => 2.2, 'y' => 100.5],
                ['x' => $eastX(100.5), 'y' => 100.5],
                ['x' => $eastX(107.7), 'y' => 107.7],
                ['x' => 2.2, 'y' => 107.7],
            ],
            'width' => 7.2, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-existing', 'name' => 'Existing Road (9.0m)',
            'rect' => ['x0' => 61.2, 'y0' => -45.0, 'x1' => 80.5, 'y1' => 122.0],
            'labelPos' => ['x' => 65.2, 'y' => 12.0],
            'labelAngleDeg' => 90,
            'polygon' => [
                ['x' => 63.6, 'y' => -45.0],
                ['x' => 61.8, 'y' => -15.0],
                ['x' => 61.2, 'y' => 15.0],
                ['x' => 61.8, 'y' => 45.0],
                ['x' => 65.2, 'y' => 80.0],
                ['x' => 72.0, 'y' => 122.0],
                ['x' => 79.5, 'y' => 122.0],
                ['x' => 72.7, 'y' => 80.0],
                ['x' => 69.3, 'y' => 45.0],
                ['x' => 68.7, 'y' => 15.0],
                ['x' => 69.3, 'y' => -15.0],
                ['x' => 71.1, 'y' => -45.0],
            ],
            'width' => 7.5, 'axis' => 'y', 'color' => '#475569',
        ],
        [
            'id' => 'rd-east-branch-1', 'name' => '',
            'rect' => ['x0' => 73.5, 'y0' => 91.0, 'x1' => 104.0, 'y1' => 101.8],
            'polygon' => [
                ['x' => 73.5, 'y' => 95.3],
                ['x' => 104.0, 'y' => 91.0],
                ['x' => 104.0, 'y' => 97.5],
                ['x' => 74.1, 'y' => 101.8],
            ],
            'width' => 6.5, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-east-branch-2', 'name' => '',
            'rect' => ['x0' => 70.6, 'y0' => 54.8, 'x1' => 101.0, 'y1' => 65.8],
            'polygon' => [
                ['x' => 70.6, 'y' => 59.3],
                ['x' => 101.0, 'y' => 54.8],
                ['x' => 101.0, 'y' => 61.3],
                ['x' => 71.2, 'y' => 65.8],
            ],
            'width' => 6.5, 'axis' => 'x', 'color' => '#475569',
        ],
        [
            'id' => 'rd-east-branch-3', 'name' => '',
            'rect' => ['x0' => 68.7, 'y0' => 17.5, 'x1' => 99.0, 'y1' => 28.5],
            'polygon' => [
                ['x' => 68.7, 'y' => 22.0],
                ['x' => 99.0, 'y' => 17.5],
                ['x' => 99.0, 'y' => 24.0],
                ['x' => 69.0, 'y' => 28.5],
            ],
            'width' => 6.5, 'axis' => 'x', 'color' => '#475569',
        ],
    ],
    'amenities'      => [
        [
            'id' => 'am-park', 'name' => '40,000 sq.ft Sports Park & OSR', 'kind' => 'park',
            'rect' => ['x0' => 2.2, 'y0' => 36.3, 'x1' => 61.4, 'y1' => 53.0],
            'polygon' => [
                ['x' => 2.2, 'y' => $northY(2.2)],
                ['x' => $eastX($northY(61.3)), 'y' => $northY(61.3)],
                ['x' => $eastX(53.0), 'y' => 53.0],
                ['x' => 2.2, 'y' => 53.0],
            ],
            'color' => '#1b5e3a', 'label' => 'Sports Park & OSR',
            'description' => 'Landscaped sports park & OSR reserve separating Phase 3 and Phase 4 with pedestrian walkway.',
        ],
        ['id' => 'am-gate', 'name' => 'Main Entrance Arch', 'kind' => 'gate', 'rect' => ['x0' => 59.5, 'y0' => 9.0, 'x1' => 62.5, 'y1' => 13.8], 'description' => 'Gated entrance off Existing Approach Road with 24x7 security.'],
    ],
    'pois'           => [
        ['id' => 'poi-iitm', 'name' => 'IIT Madras Discovery Campus, Thaiyur', 'category' => 'college', 'icon' => 'school', 'offset' => $poiOffset(12.7885, 80.1848), 'driveMins' => 3],
        ['id' => 'poi-velammal', 'name' => 'Velammal Vidhyashram, Thaiyur', 'category' => 'school', 'icon' => 'menu_book', 'offset' => $poiOffset(12.7908, 80.2145), 'driveMins' => 5],
        ['id' => 'poi-supermarket', 'name' => 'D-Mart Supermarket, Kelambakkam', 'category' => 'shopping', 'icon' => 'local_grocery_store', 'offset' => $poiOffset(12.793288, 80.211402), 'driveMins' => 5],
        ['id' => 'poi-chettinad', 'name' => 'Chettinad Hospital & Research Institute', 'category' => 'hospital', 'icon' => 'local_hospital', 'offset' => $poiOffset(12.796084, 80.215523), 'driveMins' => 6],
        ['id' => 'poi-petrol', 'name' => 'Shell Petrol Bunk, Kelambakkam', 'category' => 'highway', 'icon' => 'local_gas_station', 'offset' => $poiOffset(12.791624, 80.217981), 'driveMins' => 6],
        ['id' => 'poi-bus-stop', 'name' => 'Vandalur Road Junction Bus Stop', 'category' => 'transit', 'icon' => 'directions_bus', 'offset' => $poiOffset(12.788758, 80.221253), 'driveMins' => 6],
        ['id' => 'poi-kelambakkam', 'name' => 'Kelambakkam Bus Stand', 'category' => 'transit', 'icon' => 'directions_bus', 'offset' => $poiOffset(12.786246, 80.222007), 'driveMins' => 7],
        ['id' => 'poi-siruseri', 'name' => 'Siruseri SIPCOT IT Park', 'category' => 'work', 'icon' => 'apartment', 'offset' => $poiOffset(12.8265, 80.2225), 'driveMins' => 10],
        ['id' => 'poi-hindustan', 'name' => 'Hindustan Institute of Technology', 'category' => 'college', 'icon' => 'account_balance', 'offset' => $poiOffset(12.8005, 80.2242), 'driveMins' => 8],
        ['id' => 'poi-vandalur', 'name' => 'Vandalur Railway Station', 'category' => 'transit', 'icon' => 'train', 'offset' => $poiOffset(12.8926, 80.0846), 'driveMins' => 24],
        ['id' => 'poi-airport', 'name' => 'Chennai International Airport', 'category' => 'transit', 'icon' => 'flight', 'offset' => $poiOffset(12.9941, 80.1709), 'driveMins' => 42],
    ],
    'gallery'        => [
        ['src' => 'assets/property-images/sapphire-gardens/01.jpg', 'title' => 'Sapphire Gardens Clubhouse & Sports Zone', 'caption' => '8,000 sq.ft clubhouse (14,000 sq.ft built-up) with 50+ sports & lifestyle amenities'],
        ['src' => 'assets/property-images/sapphire-gardens/02.jpg', 'title' => 'Blacktop Internal Roads & Avenue Plantation', 'caption' => '9.0m & 7.2m blacktop roads with pedestrian walkways and solar street lights'],
        ['src' => 'assets/property-images/sapphire-gardens/03.jpg', 'title' => '40,000 sq.ft Landscaped Sports Park', 'caption' => 'Up to 1 acre dedicated park and active outdoor recreation zone'],
        ['src' => 'assets/property-images/sapphire-gardens/04.jpg', 'title' => 'Ready-to-Build Villa Plots', 'caption' => '60 residential villa plots ranging from 884 to 1,473 sq.ft in Phase 3'],
        ['src' => 'assets/property-images/sapphire-gardens/05.jpg', 'title' => 'Peripheral Compound & Gated Security', 'caption' => 'Complete peripheral compound wall with clear street signage and gated entry'],
        ['src' => 'assets/property-images/sapphire-gardens/06.jpg', 'title' => 'Prime Thaiyur, OMR Connectivity', 'caption' => '2 mins from IIT Madras Thaiyur Campus and minutes from Siruseri SIPCOT'],
    ],
    'zones'          => [
        ['id' => 'A', 'label' => 'Corner / Dual-Road', 'color' => '#c9a23f', 'ratePerFt2' => 3700, 'description' => 'Corner & dual-road facing villa plots'],
        ['id' => 'B', 'label' => 'Large Villa Plot', 'color' => '#f59e0b', 'ratePerFt2' => 3600, 'description' => 'Large villa plots (1,250+ sq.ft)'],
        ['id' => 'C', 'label' => 'Standard Villa Plot', 'color' => '#3b82f6', 'ratePerFt2' => 3500, 'description' => 'Standard villa plots (1,050–1,249 sq.ft)'],
        ['id' => 'D', 'label' => 'Compact Villa Plot', 'color' => '#10b981', 'ratePerFt2' => 3500, 'description' => 'Compact villa plots (< 1,050 sq.ft)'],
    ],
    'statuses'       => [
        ['id' => 'available', 'label' => 'Available', 'color' => '#0d9468'],
        ['id' => 'booked', 'label' => 'Booked', 'color' => '#a34949'],
        ['id' => 'hold', 'label' => 'On Hold', 'color' => '#f59e0b'],
        ['id' => 'reserved', 'label' => 'Reserved', 'color' => '#8b5cf6'],
        ['id' => 'sold', 'label' => 'Sold', 'color' => '#a34949'],
    ],
    'contact'        => ['phone' => '+91 98400 00000', 'whatsapp' => '919840000000', 'email' => 'concierge@findaplot.in', 'website' => 'https://findaplot.in'],
    'highlights'     => [
        "OMR's first sports-themed plotted development across 5.5 acres (60 Villa Plots in Phase 3)",
        '8,000 sq.ft clubhouse (14,000 sq.ft built-up) with swimming pool, gym, mini theater & futsal court',
        '40,000 sq.ft landscaped park & avenue plantation with pedestrian walkways',
        '2 mins from IIT Madras Discovery Campus, Thaiyur & quick access to Siruseri SIPCOT',
        'Blacktop 9.0m & 7.2m roads, solar street lights & portable ground water source',
        'Peripheral compound wall, street signage & hassle-free bank loan approval',
    ],
    'specifications' => [
        ['title' => 'Project & RERA', 'detail' => 'TNRERA/35/LO/4520/2025 · Ready-to-build Phase 3 Villa Plots (884 – 1,473 sq.ft)'],
        ['title' => 'Internal Roads', 'detail' => '9.0m (4th & 3rd Main Roads) and 7.2m (9th Cross, Moses Paul & 2nd Ave) blacktop roads'],
        ['title' => 'Clubhouse & Park', 'detail' => '14,000 sq.ft built-up sports clubhouse (50+ amenities) + 40,000 sq.ft OSR Park'],
        ['title' => 'Utilities & Security', 'detail' => 'Solar street lights, potable ground water, peripheral compound wall & clear title'],
    ],
];
