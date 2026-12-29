/** Shared types for the Site Explorer (interactive plotted-layout viewer). */

export type PlotStatus = 'available' | 'booked' | 'hold' | 'reserved' | 'sold';
export type ZoneId = 'A' | 'B' | 'C' | 'D';
export type ColorMode = 'status' | 'zone' | 'price';
export type Side = 'n' | 's' | 'e' | 'w';
export type PaymentMethodId = 'upi' | 'debit_card' | 'netbanking' | 'credit_card' | 'wallet' | 'corp_credit_card';

export interface PaymentMethodDef {
  id: PaymentMethodId;
  label: string;
  feePct: number;
  note: string;
}

export interface PlotHoldInfo {
  plotId: string;
  plotNo: number;
  holdToken: string;
  holdExpiresAt: number;
  advanceAmount: number;
  razorpayOrderId: string;
  razorpayKeyId: string;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  paymentMethod: PaymentMethodId;
}

export interface CancellationBreakdown {
  advanceAmount: number;
  paymentMethod: PaymentMethodId;
  paymentMethodLabel: string;
  gatewayFeePct: number;
  gatewayFeeAmount: number;
  gstAmount: number;
  serviceChargeAmount: number;
  totalDeduction: number;
  refundAmount: number;
}

export interface PlotBookingRecord {
  bookingId: string;
  projectId: string;
  plotId: string;
  plotNo: number;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  advanceAmount: number;
  paymentMethod: PaymentMethodId;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  status: 'confirmed' | 'cancelled';
  createdAt: number;
  cancelledAt?: number;
  refundId?: string;
  cancellation?: CancellationBreakdown;
}

export interface LivePlotState {
  status: PlotStatus;
  holdExpiresAt?: number;
  holdBySelf?: boolean;
  bookingId?: string;
  bookedBySelf?: boolean;
}

/** Local site coordinates in metres. x = east, y = north (before site rotation). */
export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PlotEdge {
  a: Vec2;
  b: Vec2;
  length: number;
}

export interface Plot {
  id: string;
  no: number;
  polygon: Vec2[];
  center: Vec2;
  front: Side;
  width: number;
  depth: number;
  areaM2: number;
  areaFt2: number;
  zone: ZoneId;
  status: PlotStatus;
  facing: string;
  corner: boolean;
  parkFacing: boolean;
  ratePerFt2: number;
  price: number;
  advanceAmount?: number;
  edges: PlotEdge[];
  note?: string;
}

export interface Road {
  id: string;
  name: string;
  rect: Rect;
  polygon?: Vec2[];
  color?: string;
  labelPos?: Vec2;
  labelAngleDeg?: number;
  width: number;
  /** Axis the road runs along. */
  axis: 'x' | 'y';
  median?: boolean;
}

export type AmenityKind =
  | 'park'
  | 'clubhouse'
  | 'pool'
  | 'play'
  | 'gate'
  | 'commercial'
  | 'parking'
  | 'jogging';

export interface Amenity {
  id: string;
  name: string;
  kind: AmenityKind;
  rect: Rect;
  polygon?: Vec2[];
  color?: string;
  label?: string;
  height?: number;
  description: string;
}

export interface OuterDimension {
  pos: Vec2;
  text: string;
  angleDeg?: number;
}

export interface Poi {
  id: string;
  name: string;
  category: 'school' | 'college' | 'hospital' | 'work' | 'transit' | 'shopping' | 'highway';
  icon: string;
  /** Offset from site origin in metres (east / north). */
  offset: Vec2;
  driveMins: number;
}

export interface GalleryItem {
  src: string;
  title: string;
  caption: string;
}

export interface ZoneDef {
  id: ZoneId;
  label: string;
  color: string;
  ratePerFt2: number;
  description: string;
}

export interface StatusDef {
  id: PlotStatus;
  label: string;
  color: string;
}

export interface SiteProject {
  id: string;
  name: string;
  tagline: string;
  developer: string;
  logo?: string;
  rera: string;
  location: string;
  origin: { lat: number; lng: number };
  /** Rotation of the layout relative to true north, degrees (counter-clockwise). */
  rotationDeg: number;
  bounds: Rect;
  boundary?: Vec2[];
  outerDimensions?: OuterDimension[];
  entrance: Vec2;
  totalAreaAcres: number;
  plots: Plot[];
  roads: Road[];
  amenities: Amenity[];
  pois: Poi[];
  gallery: GalleryItem[];
  zones: ZoneDef[];
  statuses: StatusDef[];
  contact: { phone: string; whatsapp: string; email: string; website: string };
  highlights: string[];
  specifications: { title: string; detail: string }[];
}
