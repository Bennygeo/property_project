import {
  Amenity,
  GalleryItem,
  OuterDimension,
  Plot,
  PlotEdge,
  PlotStatus,
  Poi,
  Rect,
  Road,
  Side,
  SiteProject,
  StatusDef,
  Vec2,
  ZoneDef,
  ZoneId
} from './site-explorer.models';

/**
 * Sapphire Gardens — Phase 3 (Urban Tree Group, Thaiyur, OMR)
 * 60 Ready-to-Build Villa Plots · TNRERA/35/LO/4520/2025
 * Centered at 12.786354, 80.193027 (5.5 acres).
 */

export const M2_TO_FT2 = 10.7639;
export const M2_TO_SQYD = 1.19599;
export const M2_TO_CENTS = 1 / 40.4686;

const ORIGIN = { lat: 12.786354, lng: 80.193027 };
const ROTATION_DEG = 0;

export const ZONES: ZoneDef[] = [
  { id: 'A', label: 'Corner / Dual-Road', color: '#c9a23f', ratePerFt2: 3700, description: 'Corner & dual-road facing villa plots' },
  { id: 'B', label: 'Large Villa Plot', color: '#f59e0b', ratePerFt2: 3600, description: 'Large villa plots (1,250+ sq.ft)' },
  { id: 'C', label: 'Standard Villa Plot', color: '#3b82f6', ratePerFt2: 3500, description: 'Standard villa plots (1,050–1,249 sq.ft)' },
  { id: 'D', label: 'Compact Villa Plot', color: '#10b981', ratePerFt2: 3500, description: 'Compact villa plots (< 1,050 sq.ft)' }
];

export const STATUSES: StatusDef[] = [
  { id: 'available', label: 'Available', color: '#0d9468' },
  { id: 'booked', label: 'Booked', color: '#a34949' },
  { id: 'hold', label: 'On Hold', color: '#f59e0b' },
  { id: 'reserved', label: 'Reserved', color: '#8b5cf6' },
  { id: 'sold', label: 'Sold', color: '#a34949' }
];

function centroid(pts: Vec2[]): Vec2 {
  const c = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: c.x / pts.length, y: c.y / pts.length };
}

function edgesOf(pts: Vec2[]): PlotEdge[] {
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
  });
}

function rectPts(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 }
  ];
}

const FRONT_VEC: Record<Side, Vec2> = { n: { x: 0, y: 1 }, s: { x: 0, y: -1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };
const COMPASS = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];

export function facingName(front: Side, rotationDeg = ROTATION_DEG): string {
  const r = (rotationDeg * Math.PI) / 180;
  const v = FRONT_VEC[front];
  const x = v.x * Math.cos(r) - v.y * Math.sin(r);
  const y = v.x * Math.sin(r) + v.y * Math.cos(r);
  const bearing = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(bearing / 45) % 8];
}

const AVAILABLE_PLOTS = new Set<number>([6, 10, 29, 34]);
const PARK_FACING_PLOTS = new Set<number>([29, 31, 32, 33, 34, 35, 36]);
const ZONE_RATE: Record<ZoneId, number> = { A: 3700, B: 3600, C: 3500, D: 3500 };

function makeRectPlot(
  no: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  areaFt2: number,
  front: Side,
  facing: string,
  corner: boolean
): Plot {
  const polygon = rectPts(x0, y0, x1, y1);
  const width = +(x1 - x0).toFixed(2);
  const depth = +(y1 - y0).toFixed(2);
  const areaM2 = +(areaFt2 / M2_TO_FT2).toFixed(2);
  const zone: ZoneId = corner ? 'A' : areaFt2 >= 1250 ? 'B' : areaFt2 >= 1050 ? 'C' : 'D';
  const ratePerFt2 = ZONE_RATE[zone];
  const status: PlotStatus = AVAILABLE_PLOTS.has(no) ? 'available' : 'sold';
  const parkFacing = PARK_FACING_PLOTS.has(no);
  return {
    id: `P${no}`,
    no,
    polygon,
    center: centroid(polygon),
    front,
    width,
    depth,
    areaM2,
    areaFt2,
    zone,
    status,
    facing,
    corner,
    parkFacing,
    ratePerFt2,
    price: Math.round(areaFt2 * ratePerFt2),
    advanceAmount: corner ? 50000 : 25000,
    edges: edgesOf(polygon),
    note: corner
      ? `Corner plot with ${facing} road frontage`
      : parkFacing
        ? 'Adjacent to 40,000 sq.ft Sports Park & OSR'
        : undefined
  };
}

function buildSapphirePhase3Plots(): Plot[] {
  const plots: Plot[] = [
    // Block 1: Far-West Strip (West of Sapphire Garden 4th Main Road 9.0m)
    makeRectPlot(22, -61.5, 36.3, -46.0, 44.5, 1239, 'e', 'East', false),
    makeRectPlot(21, -61.5, 28.2, -46.0, 36.3, 1188, 'e', 'East', false),
    makeRectPlot(20, -61.5, 20.0, -46.0, 28.2, 1188, 'e', 'East', false),
    makeRectPlot(19, -61.5, 11.8, -46.0, 20.0, 1188, 'e', 'East', false),
    makeRectPlot(18, -61.5, 3.7, -46.0, 11.8, 1188, 'e', 'East', false),
    makeRectPlot(17, -61.5, -4.5, -46.0, 3.7, 1188, 'e', 'East', false),
    makeRectPlot(15, -61.5, -16.0, -53.8, -4.5, 1047, 's', 'South', false),
    makeRectPlot(16, -53.8, -16.0, -46.0, -4.5, 1112, 's', 'South-East', true),
    makeRectPlot(14, -54.5, -39.0, -46.0, -25.0, 1355, 'n', 'North-East', true),

    // Block 2: Upper-Middle Block (East of 4th Main Rd, West of Moses Paul Ave)
    makeRectPlot(23, -37.0, 28.0, -21.0, 44.5, 1464, 'w', 'West', false),
    makeRectPlot(28, -21.0, 28.0, -5.0, 44.5, 1234, 'e', 'East', false),
    makeRectPlot(24, -37.0, 15.0, -29.0, 28.0, 1021, 's', 'South-West', true),
    makeRectPlot(25, -29.0, 15.0, -21.0, 28.0, 904, 's', 'South', false),
    makeRectPlot(26, -21.0, 15.0, -13.0, 28.0, 904, 's', 'South', false),
    makeRectPlot(27, -13.0, 15.0, -5.0, 28.0, 892, 's', 'South-East', true),

    // Block 3: Upper-Right Block (East of Moses Paul Ave, South of Park)
    makeRectPlot(29, 2.2, 24.0, 13.4, 32.5, 898, 'w', 'West', false),
    makeRectPlot(30, 2.2, 15.0, 13.4, 24.0, 1163, 's', 'South-West', true)
  ];

  // Upper-Right row: Plots 31–36
  const upperRightRow: [number, number][] = [
    [31, 1458], [32, 1388], [33, 1257], [34, 1193], [35, 1130], [36, 1116]
  ];
  upperRightRow.forEach(([no, areaFt2], idx) => {
    const x0 = 13.4 + idx * 7.9;
    plots.push(makeRectPlot(no, x0, 15.0, x0 + 7.9, 31.5, areaFt2, 's', 'South', false));
  });

  // Block 4: Main Center Double-Row Block (between 9th Cross St & 3rd Main Rd)
  const centerCols = [-37.0, -27.5, -19.5, -11.5, -3.5, 4.5, 12.5, 20.5, 28.5, 36.5, 44.5, 52.5, 61.0];
  const centerTop: [number, number, string, boolean][] = [
    [48, 1408, 'North-West', true],
    [47, 1189, 'North', false],
    [46, 1189, 'North', false],
    [45, 1189, 'North', false],
    [44, 1189, 'North', false],
    [43, 1189, 'North', false],
    [42, 1189, 'North', false],
    [41, 1189, 'North', false],
    [40, 1189, 'North', false],
    [39, 1189, 'North', false],
    [38, 1189, 'North', false],
    [37, 1197, 'North-East', true]
  ];
  centerTop.forEach(([no, areaFt2, facing, corner], idx) => {
    plots.push(makeRectPlot(no, centerCols[idx], -4.1, centerCols[idx + 1], 7.8, areaFt2, 'n', facing, corner));
  });

  const centerBottom: [number, number, string, boolean][] = [
    [49, 1408, 'South-West', true],
    [50, 1189, 'South', false],
    [51, 1189, 'South', false],
    [52, 1189, 'South', false],
    [53, 1189, 'South', false],
    [54, 1189, 'South', false],
    [55, 1189, 'South', false],
    [56, 1189, 'South', false],
    [57, 1189, 'South', false],
    [58, 1189, 'South', false],
    [59, 1189, 'South', false],
    [60, 1193, 'South-East', true]
  ];
  centerBottom.forEach(([no, areaFt2, facing, corner], idx) => {
    plots.push(makeRectPlot(no, centerCols[idx], -16.0, centerCols[idx + 1], -4.1, areaFt2, 's', facing, corner));
  });

  // Block 5: Bottom Row Block (South of Sapphire Garden 3rd Main Road 9.0m)
  const bottomWest: [number, number, string, boolean][] = [
    [13, 1291, 'North-West', true],
    [12, 1128, 'North', false],
    [11, 1177, 'North', false],
    [10, 1308, 'North', false],
    [9, 1363, 'North', false],
    [8, 1473, 'North', false]
  ];
  bottomWest.forEach(([no, areaFt2, facing, corner], idx) => {
    const x0 = -37.0 + idx * 7.9;
    plots.push(makeRectPlot(no, x0, -41.0, x0 + 7.9, -25.0, areaFt2, 'n', facing, corner));
  });

  // Stacked pair West of 2nd Avenue
  plots.push(makeRectPlot(7, 10.4, -34.0, 22.0, -25.0, 1241, 'n', 'North-East', true));
  plots.push(makeRectPlot(6, 10.4, -42.5, 22.0, -34.0, 1019, 'e', 'East', false));

  // East of 2nd Avenue: Top row (3, 2, 1) & Bottom pair (4, 5)
  const bottomEastTop: [number, number, string, boolean][] = [
    [3, 1138, 'North-West', true],
    [2, 989, 'North', false],
    [1, 1149, 'North-East', true]
  ];
  bottomEastTop.forEach(([no, areaFt2, facing, corner], idx) => {
    const x0 = 29.2 + idx * 10.67;
    plots.push(makeRectPlot(no, x0, -35.5, x0 + 10.67, -25.0, areaFt2, 'n', facing, corner));
  });
  plots.push(makeRectPlot(4, 29.2, -44.5, 45.2, -35.5, 884, 'w', 'West', false));
  plots.push(makeRectPlot(5, 45.2, -44.5, 61.2, -35.5, 1160, 'e', 'East', false));

  return plots.sort((a, b) => a.no - b.no);
}

const ROADS: Road[] = [
  {
    id: 'rd-4th-main',
    name: 'Sapphire Garden 4th Main Road (9.0m)',
    rect: { x0: -46.0, y0: -40.0, x1: -37.0, y1: 45.0 },
    width: 9.0,
    axis: 'y',
    color: '#475569'
  },
  {
    id: 'rd-9th-cross',
    name: 'Sapphire Garden 9th Cross Street (7.2m)',
    rect: { x0: -37.0, y0: 7.8, x1: 61.2, y1: 15.0 },
    width: 7.2,
    axis: 'x',
    color: '#475569'
  },
  {
    id: 'rd-moses-paul',
    name: 'Moses Paul Avenue (7.2m)',
    rect: { x0: -5.0, y0: 15.0, x1: 2.2, y1: 45.0 },
    width: 7.2,
    axis: 'y',
    color: '#475569'
  },
  {
    id: 'rd-3rd-main',
    name: 'Sapphire Garden 3rd Main Road (9.0m)',
    rect: { x0: -60.5, y0: -25.0, x1: 61.5, y1: -16.0 },
    width: 9.0,
    axis: 'x',
    color: '#475569'
  },
  {
    id: 'rd-2nd-ave',
    name: 'Sapphire Garden 2nd Avenue (7.2m)',
    rect: { x0: 22.0, y0: -44.0, x1: 29.2, y1: -25.0 },
    width: 7.2,
    axis: 'y',
    color: '#475569'
  },
  {
    id: 'rd-existing',
    name: 'Existing Approach Road (9.0m)',
    rect: { x0: 61.2, y0: -46.0, x1: 70.2, y1: 42.0 },
    width: 9.0,
    axis: 'y',
    color: '#475569'
  }
];

const AMENITIES: Amenity[] = [
  {
    id: 'am-park',
    name: '40,000 sq.ft Sports Park & OSR',
    kind: 'park',
    rect: { x0: 2.2, y0: 32.5, x1: 60.8, y1: 42.0 },
    color: '#1b5e3a',
    label: 'Sports Park & OSR',
    description: 'Landscaped sports park & OSR reserve with pedestrian walkway and avenue plantation.'
  },
  {
    id: 'am-gate',
    name: 'Main Entrance Arch',
    kind: 'gate',
    rect: { x0: 59.5, y0: 9.0, x1: 62.5, y1: 13.8 },
    description: 'Gated entrance off Existing Approach Road with 24x7 security.'
  }
];

const BOUNDARY: Vec2[] = [
  { x: -62.0, y: 45.0 },
  { x: -4.5, y: 45.0 },
  { x: 2.2, y: 42.5 },
  { x: 61.4, y: 42.5 },
  { x: 61.4, y: 15.2 },
  { x: 61.4, y: 7.6 },
  { x: 61.4, y: -45.0 },
  { x: 29.0, y: -45.0 },
  { x: 29.0, y: -44.5 },
  { x: 22.2, y: -44.5 },
  { x: 22.2, y: -43.0 },
  { x: 10.2, y: -43.0 },
  { x: 10.2, y: -41.5 },
  { x: -37.2, y: -41.5 },
  { x: -37.2, y: -40.5 },
  { x: -45.8, y: -40.5 },
  { x: -45.8, y: -39.5 },
  { x: -55.0, y: -39.5 },
  { x: -55.0, y: -25.2 },
  { x: -62.0, y: -25.2 }
];

const OUTER_DIMENSIONS: OuterDimension[] = [
  { pos: { x: -1, y: 47.5 }, text: '123.3 m (E–W)', angleDeg: 0 },
  { pos: { x: -63.8, y: 2.0 }, text: '91.1 m (N–S)', angleDeg: -90 }
];

function poiOffset(lat: number, lng: number): Vec2 {
  return {
    x: Math.round((lng - ORIGIN.lng) * 108550),
    y: Math.round((lat - ORIGIN.lat) * 110630)
  };
}

const POIS: Poi[] = [
  { id: 'poi-iitm', name: 'IIT Madras Discovery Campus, Thaiyur', category: 'college', icon: 'school', offset: poiOffset(12.7885, 80.1848), driveMins: 3 },
  { id: 'poi-velammal', name: 'Velammal Vidhyashram, Thaiyur', category: 'school', icon: 'menu_book', offset: poiOffset(12.7908, 80.2145), driveMins: 5 },
  { id: 'poi-supermarket', name: 'D-Mart Supermarket, Kelambakkam', category: 'shopping', icon: 'local_grocery_store', offset: poiOffset(12.793288, 80.211402), driveMins: 5 },
  { id: 'poi-chettinad', name: 'Chettinad Hospital & Research Institute', category: 'hospital', icon: 'local_hospital', offset: poiOffset(12.796084, 80.215523), driveMins: 6 },
  { id: 'poi-petrol', name: 'Shell Petrol Bunk, Kelambakkam', category: 'highway', icon: 'local_gas_station', offset: poiOffset(12.791624, 80.217981), driveMins: 6 },
  { id: 'poi-bus-stop', name: 'Vandalur Road Junction Bus Stop', category: 'transit', icon: 'directions_bus', offset: poiOffset(12.788758, 80.221253), driveMins: 6 },
  { id: 'poi-kelambakkam', name: 'Kelambakkam Bus Stand', category: 'transit', icon: 'directions_bus', offset: poiOffset(12.786246, 80.222007), driveMins: 7 },
  { id: 'poi-siruseri', name: 'Siruseri SIPCOT IT Park', category: 'work', icon: 'apartment', offset: poiOffset(12.8265, 80.2225), driveMins: 10 },
  { id: 'poi-hindustan', name: 'Hindustan Institute of Technology', category: 'college', icon: 'account_balance', offset: poiOffset(12.8005, 80.2242), driveMins: 8 },
  { id: 'poi-vandalur', name: 'Vandalur Railway Station', category: 'transit', icon: 'train', offset: poiOffset(12.8926, 80.0846), driveMins: 24 },
  { id: 'poi-airport', name: 'Chennai International Airport', category: 'transit', icon: 'flight', offset: poiOffset(12.9941, 80.1709), driveMins: 42 }
];

const GALLERY: GalleryItem[] = [
  {
    src: 'assets/property-images/sapphire-gardens/01.jpg',
    title: 'Sapphire Gardens Clubhouse & Sports Zone',
    caption: '8,000 sq.ft clubhouse (14,000 sq.ft built-up) with 50+ sports & lifestyle amenities'
  },
  {
    src: 'assets/property-images/sapphire-gardens/02.jpg',
    title: 'Blacktop Internal Roads & Avenue Plantation',
    caption: '9.0m & 7.2m blacktop roads with pedestrian walkways and solar street lights'
  },
  {
    src: 'assets/property-images/sapphire-gardens/03.jpg',
    title: '40,000 sq.ft Landscaped Sports Park',
    caption: 'Up to 1 acre dedicated park and active outdoor recreation zone'
  },
  {
    src: 'assets/property-images/sapphire-gardens/04.jpg',
    title: 'Ready-to-Build Villa Plots',
    caption: '60 residential villa plots ranging from 884 to 1,473 sq.ft in Phase 3'
  },
  {
    src: 'assets/property-images/sapphire-gardens/05.jpg',
    title: 'Peripheral Compound & Gated Security',
    caption: 'Complete peripheral compound wall with clear street signage and gated entry'
  },
  {
    src: 'assets/property-images/sapphire-gardens/06.jpg',
    title: 'Prime Thaiyur, OMR Connectivity',
    caption: '2 mins from IIT Madras Thaiyur Campus and minutes from Siruseri SIPCOT'
  }
];

const SAPPHIRE_GARDENS_PHASE_3: SiteProject = {
  id: 'UT-SAPPHIRE-GARDENS',
  name: 'Sapphire Gardens — Phase 3',
  tagline: "OMR's First Sports-Themed Plotted Development · 60 Ready-to-Build Villa Plots",
  developer: 'Urban Tree Group',
  logo: 'assets/property-images/sapphire-gardens/logo.png',
  rera: 'TNRERA/35/LO/4520/2025',
  location: 'Thaiyur, Kelambakkam, OMR, Chennai',
  origin: ORIGIN,
  rotationDeg: ROTATION_DEG,
  bounds: { x0: -64, y0: -48, x1: 72, y1: 48 },
  boundary: BOUNDARY,
  outerDimensions: OUTER_DIMENSIONS,
  entrance: { x: 61.2, y: 11.4 },
  totalAreaAcres: 5.5,
  plots: buildSapphirePhase3Plots(),
  roads: ROADS,
  amenities: AMENITIES,
  pois: POIS,
  gallery: GALLERY,
  zones: ZONES,
  statuses: STATUSES,
  contact: {
    phone: '+91 98400 00000',
    whatsapp: '919840000000',
    email: 'concierge@findaplot.in',
    website: 'https://findaplot.in'
  },
  highlights: [
    "OMR's first sports-themed plotted development across 5.5 acres (60 Villa Plots in Phase 3)",
    '8,000 sq.ft clubhouse (14,000 sq.ft built-up) with swimming pool, gym, mini theater & futsal court',
    '40,000 sq.ft landscaped park & avenue plantation with pedestrian walkways',
    '2 mins from IIT Madras Discovery Campus, Thaiyur & quick access to Siruseri SIPCOT',
    'Blacktop 9.0m & 7.2m roads, solar street lights & portable ground water source',
    'Peripheral compound wall, street signage & hassle-free bank loan approval'
  ],
  specifications: [
    { title: 'Project & RERA', detail: 'TNRERA/35/LO/4520/2025 · Ready-to-build Phase 3 Villa Plots (884 – 1,473 sq.ft)' },
    { title: 'Internal Roads', detail: '9.0m (4th & 3rd Main Roads) and 7.2m (9th Cross, Moses Paul & 2nd Ave) blacktop roads' },
    { title: 'Clubhouse & Park', detail: '14,000 sq.ft built-up sports clubhouse (50+ amenities) + 40,000 sq.ft OSR Park' },
    { title: 'Utilities & Security', detail: 'Solar street lights, potable ground water, peripheral compound wall & clear title' }
  ]
};

export function distanceKmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * sinLng * sinLng;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export const MOCK_PROJECT: SiteProject = SAPPHIRE_GARDENS_PHASE_3;
export const MOCK_PROJECTS: SiteProject[] = [SAPPHIRE_GARDENS_PHASE_3];

export function formatINR(value: number): string {
  if (value >= 1e7) return `₹${(value / 1e7).toFixed(2)} Cr`;
  if (value >= 1e5) return `₹${(value / 1e5).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}
