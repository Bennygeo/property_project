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
 * Live 24-plot survey layout (Survey No. 105/7C) built from the exact
 * survey dimensions and GPS coordinates at 12.848497, 80.131211.
 */

export const M2_TO_FT2 = 10.7639;
export const M2_TO_SQYD = 1.19599;
export const M2_TO_CENTS = 1 / 40.4686;

const BOUNDS: Rect = { x0: -32, y0: -42, x1: 30, y1: 38 };
const ROTATION_DEG = -15;
const SHIFT_X = 6;
const SHIFT_Y = 36;

const shift = (pts: Vec2[]): Vec2[] => pts.map(p => ({ x: p.x + SHIFT_X, y: p.y + SHIFT_Y }));
const shiftRect = (r: Rect): Rect => ({ x0: r.x0 + SHIFT_X, y0: r.y0 + SHIFT_Y, x1: r.x1 + SHIFT_X, y1: r.y1 + SHIFT_Y });

export const ZONES: ZoneDef[] = [
  { id: 'A', label: 'Commercial / Corner', color: '#14b8a6', ratePerFt2: 4500, description: 'Corner & main-road facing plots (120 m²+)' },
  { id: 'B', label: 'Standard Large', color: '#f59e0b', ratePerFt2: 4200, description: 'Standard plots (100–120 m²)' },
  { id: 'C', label: 'Standard Medium', color: '#3b82f6', ratePerFt2: 4000, description: 'Mid-size plots (85–100 m²)' },
  { id: 'D', label: 'Compact', color: '#10b981', ratePerFt2: 3850, description: 'Compact plots (< 85 m²)' }
];

export const STATUSES: StatusDef[] = [
  { id: 'available', label: 'Available', color: '#10b981' },
  { id: 'booked', label: 'Booked', color: '#3b82f6' },
  { id: 'hold', label: 'On Hold', color: '#f59e0b' },
  { id: 'reserved', label: 'Reserved', color: '#8b5cf6' },
  { id: 'sold', label: 'Sold', color: '#334155' }
];

function polygonArea(pts: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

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

interface RawSurveyPlot {
  no: number;
  polygon: Vec2[];
  front: Side;
  corner?: boolean;
}

function rectPts(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 }
  ];
}

function zoneFor(area: number): ZoneId {
  if (area >= 120) return 'A';
  if (area >= 100) return 'B';
  if (area >= 85) return 'C';
  return 'D';
}

function buildPlots(): Plot[] {
  const raw: RawSurveyPlot[] = [
    // ── East Column (Plots 1–7, east of 7.2 m Main Road) ──
    { no: 1, front: 'w', corner: true, polygon: [{ x: 7.2, y: -8.8 }, { x: 18.3, y: -8.8 }, { x: 17.2, y: 0 }, { x: 7.2, y: 0 }] },
    { no: 2, front: 'w', polygon: [{ x: 7.2, y: -17.0 }, { x: 18.68, y: -17.0 }, { x: 18.3, y: -8.8 }, { x: 7.2, y: -8.8 }] },
    { no: 3, front: 'w', polygon: [{ x: 7.2, y: -25.2 }, { x: 19.05, y: -25.2 }, { x: 18.68, y: -17.0 }, { x: 7.2, y: -17.0 }] },
    { no: 4, front: 'w', polygon: [{ x: 7.2, y: -33.4 }, { x: 19.28, y: -33.4 }, { x: 19.05, y: -25.2 }, { x: 7.2, y: -25.2 }] },
    { no: 5, front: 'w', polygon: [{ x: 7.2, y: -41.6 }, { x: 19.5, y: -41.6 }, { x: 19.28, y: -33.4 }, { x: 7.2, y: -33.4 }] },
    { no: 6, front: 'w', polygon: [{ x: 7.2, y: -49.8 }, { x: 19.7, y: -49.8 }, { x: 19.5, y: -41.6 }, { x: 7.2, y: -41.6 }] },
    { no: 7, front: 'w', polygon: [{ x: 7.2, y: -58.0 }, { x: 19.9, y: -58.0 }, { x: 19.7, y: -49.8 }, { x: 7.2, y: -49.8 }] },

    // ── SE Bottom Pair (Plots 8–9) ──
    { no: 8, front: 's', corner: true, polygon: rectPts(14.6, -72.55, 21.3, -58.0) },
    { no: 9, front: 'w', corner: true, polygon: rectPts(7.2, -72.55, 14.6, -58.0) },

    // ── Bottom-West Trio (Plots 10–12) ──
    { no: 10, front: 'e', corner: true, polygon: [{ x: -7.0, y: -69.5 }, { x: 0, y: -69.5 }, { x: 0, y: -60.2 }, { x: -14.2, y: -60.2 }] },
    { no: 11, front: 'n', corner: true, polygon: rectPts(-12.2, -60.2, 0, -51.05) },
    { no: 12, front: 'n', polygon: [{ x: -14.2, y: -60.2 }, { x: -12.2, y: -60.2 }, { x: -12.2, y: -51.05 }, { x: -18.6, y: -51.05 }] },

    // ── Mid-Lower Row (Plots 13–15, fronting South 7.2 m Road) ──
    { no: 13, front: 's', corner: true, polygon: rectPts(-18.6, -43.85, -12.4, -31.65) },
    { no: 14, front: 's', polygon: rectPts(-12.4, -43.85, -6.2, -31.65) },
    { no: 15, front: 's', corner: true, polygon: rectPts(-6.2, -43.85, 0, -31.65) },

    // ── Mid-Upper Row (Plots 16–20, fronting North 7.2 m Road) ──
    { no: 16, front: 'n', corner: true, polygon: rectPts(-5.93, -31.65, 0, -19.45) },
    { no: 17, front: 'n', polygon: rectPts(-11.85, -31.65, -5.93, -19.45) },
    { no: 18, front: 'n', polygon: rectPts(-18.6, -31.65, -11.85, -19.45) },
    { no: 19, front: 'n', polygon: rectPts(-26.2, -32.5, -18.6, -19.45) },
    { no: 20, front: 'n', polygon: rectPts(-35.2, -32.5, -26.2, -19.45) },

    // ── North Row (Plots 21–24, fronting North 7.2 m Road) ──
    { no: 21, front: 's', polygon: rectPts(-35.2, -12.25, -27.0, 0) },
    { no: 22, front: 's', polygon: rectPts(-27.0, -12.25, -18.0, 0) },
    { no: 23, front: 's', polygon: rectPts(-18.0, -12.25, -9.0, 0) },
    { no: 24, front: 's', corner: true, polygon: rectPts(-9.0, -12.25, 0, 0) }
  ];

  const zoneRate = Object.fromEntries(ZONES.map(z => [z.id, z.ratePerFt2])) as Record<ZoneId, number>;
  const soldNos = new Set([1, 2, 7, 15, 20, 21]);
  const bookedNos = new Set([4, 9, 11, 18, 24]);

  return raw
    .sort((a, b) => a.no - b.no)
    .map(r => {
      const poly = shift(r.polygon);
      const xs = poly.map(p => p.x);
      const ys = poly.map(p => p.y);
      const width = Math.max(...xs) - Math.min(...xs);
      const depth = Math.max(...ys) - Math.min(...ys);
      const areaM2 = polygonArea(poly);
      const areaFt2 = areaM2 * M2_TO_FT2;
      const zone = zoneFor(areaM2);
      const rate = Math.round((zoneRate[zone] * (r.corner ? 1.05 : 1)) / 10) * 10;
      const status = soldNos.has(r.no) ? 'sold' : bookedNos.has(r.no) ? 'booked' : 'available';

      return {
        id: `P${r.no}`,
        no: r.no,
        polygon: poly,
        center: centroid(poly),
        front: r.front,
        width,
        depth,
        areaM2,
        areaFt2,
        zone,
        status,
        facing: facingName(r.front),
        corner: !!r.corner,
        parkFacing: false,
        ratePerFt2: rate,
        price: Math.round((areaFt2 * rate) / 1000) * 1000,
        advanceAmount: r.corner ? 50000 : 25000,
        edges: edgesOf(poly)
      } satisfies Plot;
    });
}

const ROAD_WIDENING_POLY = shift([
  { x: -26.2, y: -50.2 },
  { x: -25.2, y: -51.25 },
  { x: -18.6, y: -51.05 },
  { x: -14.2, y: -60.2 },
  { x: -7.0, y: -69.5 },
  { x: 21.3, y: -72.55 },
  { x: 21.3, y: -75.55 },
  { x: -9.0, y: -72.0 },
  { x: -27.0, y: -53.8 }
]);

const EXISTING_ROAD_POLY = shift([
  { x: -66.0, y: -53.5 }, // NW tip of S.No. 104 arm
  { x: -27.0, y: -53.8 }, // meets SW widening corner
  { x: -9.0, y: -72.0 },  // bend at 7.0 m corner
  { x: 21.3, y: -75.55 }, // SE corner below 3.0 m widening
  { x: 26.5, y: -76.2 },  // slight east continuation
  { x: 25.2, y: -82.8 },  // south edge east end
  { x: 19.5, y: -82.0 },  // south edge below Plot 8
  { x: -12.8, y: -77.6 }, // outer bend of 22.8 m / 30.8 m road
  { x: -31.8, y: -59.0 }, // outer bend below 4.0 m corner
  { x: -57.0, y: -61.5 }, // south edge of S.No. 104 arm
  { x: -58.5, y: -67.5 }, // lower-left rectangular step-down
  { x: -67.5, y: -65.5 }, // SW tip of step-down
  { x: -62.5, y: -59.0 }, // inner vertex of left V-notch
  { x: -71.5, y: -56.5 }  // far-west pointed tip
]);

const ROADS: Road[] = [
  {
    id: 'r1',
    name: '7.2m Layout Road',
    rect: shiftRect({ x0: 0, x1: 7.2, y0: -72.55, y1: 0 }),
    labelPos: { x: 3.6 + SHIFT_X, y: -36.0 + SHIFT_Y },
    labelAngleDeg: 90,
    width: 7.2,
    axis: 'y'
  },
  {
    id: 'r2',
    name: '7.2m North Cross Road',
    rect: shiftRect({ x0: -35.2, x1: 0, y0: -19.45, y1: -12.25 }),
    labelPos: { x: -17.6 + SHIFT_X, y: -15.85 + SHIFT_Y },
    width: 7.2,
    axis: 'x'
  },
  {
    id: 'r3',
    name: '7.2m South Cross Road',
    rect: shiftRect({ x0: -18.6, x1: 0, y0: -51.05, y1: -43.85 }),
    labelPos: { x: -9.3 + SHIFT_X, y: -47.45 + SHIFT_Y },
    width: 7.2,
    axis: 'x'
  },
  {
    id: 'r4',
    name: 'Road Widening',
    rect: shiftRect({ x0: -27.0, x1: 21.3, y0: -75.55, y1: -50.2 }),
    polygon: ROAD_WIDENING_POLY,
    labelPos: { x: -15.5 + SHIFT_X, y: -62.5 + SHIFT_Y },
    labelAngleDeg: -50,
    width: 3.0,
    axis: 'x'
  },
  {
    id: 'r5',
    name: '7.0m Existing Road',
    rect: shiftRect({ x0: -71.5, x1: 26.5, y0: -82.8, y1: -45.5 }),
    polygon: EXISTING_ROAD_POLY,
    color: '#3b4654',
    labelPos: { x: -22.5 + SHIFT_X, y: -67.5 + SHIFT_Y },
    labelAngleDeg: -45,
    width: 7.0,
    axis: 'x'
  }
];

const UTIL_BLUE_POLY = shift([
  { x: -25.8, y: -47.05 },
  { x: -18.6, y: -47.65 },
  { x: -18.6, y: -43.85 },
  { x: -25.2, y: -43.85 }
]);

const OSR_PINK_POLY = shift([
  { x: -26.2, y: -50.2 },
  { x: -22.6, y: -50.2 },
  { x: -18.6, y: -51.25 },
  { x: -18.6, y: -47.65 },
  { x: -25.8, y: -47.05 }
]);

const AMENITIES: Amenity[] = [
  {
    id: 'util-blue',
    name: 'Public Utility (6.6 × 3.8)',
    kind: 'park',
    rect: shiftRect({ x0: -25.8, x1: -18.6, y0: -47.65, y1: -43.85 }),
    polygon: UTIL_BLUE_POLY,
    color: '#0ea5e9',
    label: '6.6 × 3.8',
    description: 'Reserved Public Utility block (6.6 m × 3.8 m).'
  },
  {
    id: 'osr-pink',
    name: 'OSR Reserve (S.No. 105/7C)',
    kind: 'park',
    rect: shiftRect({ x0: -26.2, x1: -18.6, y0: -51.25, y1: -47.05 }),
    polygon: OSR_PINK_POLY,
    color: '#059669',
    label: 'S.No. 105/7C',
    description: 'Reserved Open Space & OSR block in Survey No. 105/7C.'
  }
];

const OUTER_DIMENSIONS: OuterDimension[] = [
  { pos: { x: -17.6 + SHIFT_X, y: 2.5 + SHIFT_Y }, text: '42.4 m' },
  { pos: { x: 12.2 + SHIFT_X, y: 2.5 + SHIFT_Y }, text: '10.0 m' },
  { pos: { x: 21.8 + SHIFT_X, y: -12.6 + SHIFT_Y }, text: '25.20 m', angleDeg: 87 },
  { pos: { x: 22.8 + SHIFT_X, y: -41.5 + SHIFT_Y }, text: '32.8 m', angleDeg: 88 },
  { pos: { x: 22.4 + SHIFT_X, y: -57.2 + SHIFT_Y }, text: '1.4 m' },
  { pos: { x: 24.0 + SHIFT_X, y: -66.5 + SHIFT_Y }, text: '17.4 m', angleDeg: 88 },
  { pos: { x: 11.0 + SHIFT_X, y: -76.5 + SHIFT_Y }, text: '21.7 m', angleDeg: -6 },
  { pos: { x: -2.0 + SHIFT_X, y: -74.0 + SHIFT_Y }, text: '7.0 m', angleDeg: -8 },
  { pos: { x: -25.0 + SHIFT_X, y: -56.5 + SHIFT_Y }, text: '4.0 m', angleDeg: -14 },
  { pos: { x: -29.0 + SHIFT_X, y: -47.0 + SHIFT_Y }, text: '10.0 m', angleDeg: 80 },
  { pos: { x: -22.2 + SHIFT_X, y: -41.5 + SHIFT_Y }, text: '6.6 m' },
  { pos: { x: -21.2 + SHIFT_X, y: -37.5 + SHIFT_Y }, text: '11.0 m', angleDeg: 90 },
  { pos: { x: -27.2 + SHIFT_X, y: -34.8 + SHIFT_Y }, text: '16.6 m' },
  { pos: { x: -38.2 + SHIFT_X, y: -16.2 + SHIFT_Y }, text: '33.0 m', angleDeg: 84 },
  { pos: { x: -20.0 + SHIFT_X, y: -72.0 + SHIFT_Y }, text: '22.8 m', angleDeg: -45 },
  { pos: { x: 5.5 + SHIFT_X, y: -83.5 + SHIFT_Y }, text: '30.8 m', angleDeg: -6 }
];

const POIS: Poi[] = [
  { id: 'dav-school', name: 'DAV Public School', category: 'school', icon: 'school', offset: { x: -420, y: 520 }, driveMins: 4 },
  { id: 'psbb-school', name: 'PSBB Millennium School', category: 'school', icon: 'school', offset: { x: 640, y: 310 }, driveMins: 5 },
  { id: 'vit-college', name: 'VIT Chennai Campus', category: 'college', icon: 'account_balance', offset: { x: 1150, y: -480 }, driveMins: 7 },
  { id: 'tagore-college', name: 'Tagore Engineering College', category: 'college', icon: 'account_balance', offset: { x: -820, y: -540 }, driveMins: 6 },
  { id: 'chettinad-hosp', name: 'Chettinad Health City Hospital', category: 'hospital', icon: 'local_hospital', offset: { x: 920, y: 840 }, driveMins: 8 },
  { id: 'apollo-clinic', name: 'Apollo Diagnostics & Clinic', category: 'hospital', icon: 'local_hospital', offset: { x: -560, y: -260 }, driveMins: 4 },
  { id: 'kandigai-bus', name: 'Kandigai Bus Terminus', category: 'transit', icon: 'directions_bus', offset: { x: 380, y: -220 }, driveMins: 3 },
  { id: 'vandalur-rly', name: 'Vandalur Railway Station', category: 'transit', icon: 'train', offset: { x: -1350, y: 420 }, driveMins: 9 },
  { id: 'kelambakkam-junc', name: 'Vandalur–Kelambakkam Rd', category: 'highway', icon: 'signpost', offset: { x: 330, y: 20 }, driveMins: 2 },
  { id: 'marina-mall', name: 'The Marina Mall', category: 'shopping', icon: 'storefront', offset: { x: 1480, y: 610 }, driveMins: 10 }
];

const GALLERY: GalleryItem[] = [
  { src: 'site-explorer/gallery/01-aerial.jpg', title: 'Site Overview', caption: 'Aerial view of the layout' },
  { src: 'site-explorer/gallery/06-avenue.jpg', title: '7.2m Internal Road', caption: 'Proposed 7.2 m layout road' }
];

export const MOCK_PROJECT: SiteProject = {
  id: 'survey-105-7c',
  name: 'Survey No. 105/7C Layout',
  tagline: '24 Approved Residential Plots · 7.2 m Internal Roads',
  developer: 'Live Survey Layout',
  rera: 'S.No. 105/7C',
  location: '12.848497, 80.131211',
  origin: { lat: 12.84858, lng: 80.13116 },
  rotationDeg: ROTATION_DEG,
  bounds: BOUNDS,
  outerDimensions: OUTER_DIMENSIONS,
  entrance: { x: 3.6 + SHIFT_X, y: -72.55 + SHIFT_Y },
  totalAreaAcres: 0.78,
  plots: buildPlots(),
  roads: ROADS,
  amenities: AMENITIES,
  pois: POIS,
  gallery: GALLERY,
  zones: ZONES,
  statuses: STATUSES,
  contact: { phone: '+91 98765 43210', whatsapp: '919876543210', email: 'sales@example.com', website: 'https://example.com' },
  highlights: [
    '24 demarcated residential plots (Plots 1–24)',
    '7.2 m wide proposed internal layout roads',
    'Dedicated Road Widening along existing 7.0 m frontage road',
    'OSR / Public Utility reserve in S.No. 105/7C'
  ],
  specifications: [
    { title: 'Internal Roads', detail: '7.2 m wide proposed layout roads' },
    { title: 'Frontage Road', detail: '7.0 m existing road with 3.0–3.6 m road widening' },
    { title: 'OSR / Utility', detail: 'Reserved public utility & open space in S.No. 105/7C' }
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

interface NearbyProjectConfig {
  id: string;
  name: string;
  tagline: string;
  developer: string;
  rera: string;
  locality: string;
  origin: { lat: number; lng: number };
  rotationDeg: number;
  rows: number;
  cols: number;
  plotW: number;
  plotD: number;
  roadW: number;
  baseRate: number;
  bookedNos: number[];
  holdNos: number[];
  reservedNos: number[];
  soldNos: number[];
}

function createNearbyProject(cfg: NearbyProjectConfig): SiteProject {
  const { rows, cols, plotW, plotD, roadW } = cfg;
  const halfBlockW = cols * plotW;
  const xMin = -halfBlockW / 2 - roadW / 2;
  const xMax = halfBlockW / 2 + roadW / 2;
  const totalH = rows * plotD;
  const yMax = totalH / 2;
  const yMin = -totalH / 2 - roadW;

  const plots: Plot[] = [];
  let no = 1;
  const booked = new Set(cfg.bookedNos);
  const hold = new Set(cfg.holdNos);
  const reserved = new Set(cfg.reservedNos);
  const sold = new Set(cfg.soldNos);

  // Two symmetric plot columns flanking a central internal road, plus a south frontage row.
  const leftCols = Math.ceil(cols / 2);
  const rightCols = Math.floor(cols / 2);
  const leftX0 = -roadW / 2 - leftCols * plotW;
  const rightX0 = roadW / 2;

  for (let r = 0; r < rows; r++) {
    const y1 = yMax - r * plotD;
    const y0 = y1 - plotD;

    for (let c = 0; c < leftCols; c++) {
      const px0 = leftX0 + c * plotW;
      const px1 = px0 + plotW;
      const poly = rectPts(px0, y0, px1, y1);
      const areaM2 = plotW * plotD;
      const areaFt2 = areaM2 * M2_TO_FT2;
      const corner = r === 0 || r === rows - 1 || c === 0;
      const zone: ZoneId = corner ? 'A' : areaM2 >= 110 ? 'B' : areaM2 >= 90 ? 'C' : 'D';
      const rate = cfg.baseRate + (corner ? 300 : zone === 'B' ? 150 : 0);
      const status: PlotStatus = sold.has(no)
        ? 'sold'
        : booked.has(no)
          ? 'booked'
          : hold.has(no)
            ? 'hold'
            : reserved.has(no)
              ? 'reserved'
              : 'available';
      plots.push({
        id: `P${no}`,
        no,
        polygon: poly,
        center: centroid(poly),
        front: c === leftCols - 1 ? 'e' : 's',
        width: plotW,
        depth: plotD,
        areaM2,
        areaFt2,
        zone,
        status,
        facing: facingName(c === leftCols - 1 ? 'e' : 's', cfg.rotationDeg),
        corner,
        parkFacing: r === 0 && c === 0,
        ratePerFt2: rate,
        price: Math.round(areaFt2 * rate),
        edges: edgesOf(poly)
      });
      no++;
    }

    for (let c = 0; c < rightCols; c++) {
      const px0 = rightX0 + c * plotW;
      const px1 = px0 + plotW;
      const poly = rectPts(px0, y0, px1, y1);
      const areaM2 = plotW * plotD;
      const areaFt2 = areaM2 * M2_TO_FT2;
      const corner = r === 0 || r === rows - 1 || c === rightCols - 1;
      const zone: ZoneId = corner ? 'A' : areaM2 >= 110 ? 'B' : areaM2 >= 90 ? 'C' : 'D';
      const rate = cfg.baseRate + (corner ? 300 : zone === 'B' ? 150 : 0);
      const status: PlotStatus = sold.has(no)
        ? 'sold'
        : booked.has(no)
          ? 'booked'
          : hold.has(no)
            ? 'hold'
            : reserved.has(no)
              ? 'reserved'
              : 'available';
      plots.push({
        id: `P${no}`,
        no,
        polygon: poly,
        center: centroid(poly),
        front: c === 0 ? 'w' : 's',
        width: plotW,
        depth: plotD,
        areaM2,
        areaFt2,
        zone,
        status,
        facing: facingName(c === 0 ? 'w' : 's', cfg.rotationDeg),
        corner,
        parkFacing: r === 0 && c === rightCols - 1,
        ratePerFt2: rate,
        price: Math.round(areaFt2 * rate),
        edges: edgesOf(poly)
      });
      no++;
    }
  }

  const roads: Road[] = [
    {
      id: `${cfg.id}-main-rd`,
      name: `${roadW.toFixed(1)}m Internal Road`,
      rect: { x0: -roadW / 2, x1: roadW / 2, y0: yMin, y1: yMax },
      width: roadW,
      axis: 'y',
      color: '#475569'
    },
    {
      id: `${cfg.id}-front-rd`,
      name: 'Approach Road',
      rect: { x0: leftX0 - 4, x1: rightX0 + rightCols * plotW + 4, y0: yMin, y1: yMin + roadW },
      width: roadW,
      axis: 'x',
      color: '#334155'
    }
  ];

  const osrW = Math.min(18, Math.max(12, plotW * 1.4));
  const osrX0 = rightX0 + rightCols * plotW - osrW;
  const amenities: Amenity[] = [
    {
      id: `${cfg.id}-osr`,
      name: 'OSR Park Reserve',
      kind: 'park',
      rect: { x0: osrX0, x1: osrX0 + osrW, y0: yMax + 2, y1: yMax + 11 },
      color: '#5c6e49',
      label: 'OSR Park',
      description: 'Dedicated Open Space Reserve & landscaped pocket park.'
    }
  ];

  const outerBounds: Rect = {
    x0: Math.min(xMin, leftX0) - 6,
    x1: Math.max(xMax, rightX0 + rightCols * plotW) + 6,
    y0: yMin - 6,
    y1: yMax + 14
  };

  return {
    id: cfg.id,
    name: cfg.name,
    tagline: cfg.tagline,
    developer: cfg.developer,
    rera: cfg.rera,
    location: `${cfg.locality} (${cfg.origin.lat.toFixed(4)}, ${cfg.origin.lng.toFixed(4)})`,
    origin: cfg.origin,
    rotationDeg: cfg.rotationDeg,
    bounds: outerBounds,
    outerDimensions: [
      { pos: { x: 0, y: yMax + 13 }, text: `${(rightX0 + rightCols * plotW - leftX0).toFixed(1)} m` },
      { pos: { x: leftX0 - 4.5, y: 0 }, text: `${totalH.toFixed(1)} m`, angleDeg: 90 }
    ],
    entrance: { x: 0, y: yMin + roadW / 2 },
    totalAreaAcres: Number((((rightX0 + rightCols * plotW - leftX0) * totalH) / 4046.86).toFixed(2)),
    plots,
    roads,
    amenities,
    pois: [
      { id: `${cfg.id}-school`, name: `${cfg.locality} Public School`, category: 'school', icon: 'school', offset: { x: -340, y: 290 }, driveMins: 3 },
      { id: `${cfg.id}-college`, name: `${cfg.locality} Arts & Engg College`, category: 'college', icon: 'account_balance', offset: { x: 780, y: -420 }, driveMins: 6 },
      { id: `${cfg.id}-hospital`, name: `${cfg.locality} Multi-Speciality Hospital`, category: 'hospital', icon: 'local_hospital', offset: { x: 520, y: 460 }, driveMins: 5 },
      { id: `${cfg.id}-bus`, name: `${cfg.locality} Bus Stand`, category: 'transit', icon: 'directions_bus', offset: { x: -210, y: -190 }, driveMins: 2 },
      { id: `${cfg.id}-junc`, name: `${cfg.locality} Main Highway`, category: 'highway', icon: 'signpost', offset: { x: 240, y: 120 }, driveMins: 2 }
    ],
    gallery: GALLERY,
    zones: ZONES.map(z => ({ ...z, ratePerFt2: cfg.baseRate + (z.id === 'A' ? 300 : z.id === 'B' ? 150 : 0) })),
    statuses: STATUSES,
    contact: { phone: '+91 98765 43210', whatsapp: '919876543210', email: 'sales@example.com', website: 'https://example.com' },
    highlights: [
      `${plots.length} CMDA / DTCP-ready residential plots`,
      `${roadW.toFixed(1)} m blacktop internal avenue road`,
      `Clear patta & immediate registration at ${cfg.locality}`,
      'Dedicated OSR park & street lighting'
    ],
    specifications: [
      { title: 'Internal Roads', detail: `${roadW.toFixed(1)} m blacktop avenue road` },
      { title: 'Plot Sizes', detail: `${Math.round(plotW * plotD * M2_TO_FT2)} ft² standard rectangular plots` },
      { title: 'OSR / Park', detail: '10% reserved landscaped open space' }
    ]
  };
}

const NEARBY_MOCK_PROJECTS: SiteProject[] = [
  createNearbyProject({
    id: 'evergreen-melakottaiyur',
    name: 'Evergreen Enclave · Melakottaiyur',
    tagline: '18 Villa Plots · 9.0 m Blacktop Avenue',
    developer: 'Find a Plot Curated',
    rera: 'TN/01/Layout/2025/114',
    locality: 'Melakottaiyur',
    origin: { lat: 12.8588, lng: 80.1415 },
    rotationDeg: -8,
    rows: 9,
    cols: 2,
    plotW: 10.5,
    plotD: 9.2,
    roadW: 9.0,
    baseRate: 3950,
    bookedNos: [2, 6, 11],
    holdNos: [4],
    reservedNos: [14],
    soldNos: [1, 7, 15]
  }),
  createNearbyProject({
    id: 'vandalur-greens',
    name: 'Vandalur Greens · Rathinamangalam',
    tagline: '20 Residential Plots · Near Outer Ring Road',
    developer: 'Find a Plot Curated',
    rera: 'TN/01/Layout/2025/208',
    locality: 'Rathinamangalam',
    origin: { lat: 12.8565, lng: 80.1105 },
    rotationDeg: 12,
    rows: 10,
    cols: 2,
    plotW: 9.8,
    plotD: 8.8,
    roadW: 7.5,
    baseRate: 3600,
    bookedNos: [3, 9, 17],
    holdNos: [12],
    reservedNos: [5],
    soldNos: [2, 8, 13, 19]
  }),
  createNearbyProject({
    id: 'mambakkam-heights',
    name: 'Mambakkam Heights · Mambakkam',
    tagline: '16 Corner & Park-Facing Plots · Gated',
    developer: 'Find a Plot Curated',
    rera: 'TN/01/Layout/2025/319',
    locality: 'Mambakkam',
    origin: { lat: 12.8382, lng: 80.1585 },
    rotationDeg: -22,
    rows: 8,
    cols: 2,
    plotW: 11.2,
    plotD: 9.6,
    roadW: 9.0,
    baseRate: 4100,
    bookedNos: [4, 10],
    holdNos: [7],
    reservedNos: [13],
    soldNos: [1, 6, 12]
  }),
  createNearbyProject({
    id: 'ponmar-lakeview',
    name: 'Ponmar Lakeview · Ponmar',
    tagline: '22 Ready-to-Build Plots · Sweet Ground Water',
    developer: 'Find a Plot Curated',
    rera: 'TN/01/Layout/2025/412',
    locality: 'Ponmar',
    origin: { lat: 12.8832, lng: 80.1340 },
    rotationDeg: 5,
    rows: 11,
    cols: 2,
    plotW: 9.5,
    plotD: 8.6,
    roadW: 7.2,
    baseRate: 3750,
    bookedNos: [5, 11, 18],
    holdNos: [9],
    reservedNos: [20],
    soldNos: [1, 3, 14, 16]
  }),
  createNearbyProject({
    id: 'kelambakkam-palms',
    name: 'Kelambakkam Palms · Pudupakkam',
    tagline: '14 Boutique Plots · 5 Mins to OMR Corridor',
    developer: 'Find a Plot Curated',
    rera: 'TN/01/Layout/2025/526',
    locality: 'Pudupakkam',
    origin: { lat: 12.8155, lng: 80.1575 },
    rotationDeg: -14,
    rows: 7,
    cols: 2,
    plotW: 11.5,
    plotD: 10.0,
    roadW: 9.0,
    baseRate: 4300,
    bookedNos: [2, 8],
    holdNos: [5],
    reservedNos: [11],
    soldNos: [1, 9]
  })
];

export const MOCK_PROJECTS: SiteProject[] = [MOCK_PROJECT, ...NEARBY_MOCK_PROJECTS];

export function formatINR(value: number): string {
  if (value >= 1e7) return `₹${(value / 1e7).toFixed(2)} Cr`;
  if (value >= 1e5) return `₹${(value / 1e5).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}
