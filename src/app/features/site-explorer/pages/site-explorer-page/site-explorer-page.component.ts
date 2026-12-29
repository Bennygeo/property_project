import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MOCK_PROJECTS, M2_TO_CENTS, M2_TO_SQYD, distanceKmBetween, formatINR } from '../../data/mock-project';
import {
  CancellationBreakdown,
  ColorMode,
  PaymentMethodId,
  Plot,
  PlotBookingRecord,
  PlotStatus,
  Poi,
  SiteProject,
  ZoneId
} from '../../data/site-explorer.models';
import { MapType, MeasureState, SiteMapEngine } from '../../engine/site-map-engine';
import { GMAPS_KEY_STORAGE, GMAPS_MAPID_STORAGE, SITE_EXPLORER_CONFIG } from '../../site-explorer.config';
import { PAYMENT_METHODS, PlotBookingService } from '../../services/plot-booking.service';

type Panel =
  | 'filters'
  | 'share'
  | 'gallery'
  | 'brochure'
  | 'info'
  | 'layers'
  | 'nearby'
  | 'shortlist'
  | 'settings'
  | 'book'
  | 'bookings'
  | 'cancel'
  | null;

const SHORTLIST_KEY = 'sx.shortlist';
const STATUS_CODES: Record<PlotStatus, string> = { available: 'A', booked: 'B', hold: 'H', reserved: 'R', sold: 'S' };
const HIST_BINS = 18;

@Component({
  selector: 'app-site-explorer-page',
  standalone: true,
  imports: [DecimalPipe, DatePipe],
  templateUrl: './site-explorer-page.component.html',
  styleUrl: './site-explorer-page.component.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SiteExplorerPageComponent implements AfterViewInit, OnDestroy {
  readonly bookingService = inject(PlotBookingService);
  readonly paymentMethods = PAYMENT_METHODS;
  readonly projects = MOCK_PROJECTS;
  activeProject = signal<SiteProject>(MOCK_PROJECTS[0]);
  get project(): SiteProject {
    return this.activeProject();
  }
  projectsOpen = signal(typeof window !== 'undefined' ? window.innerWidth >= 1024 : true);
  readonly formatINR = formatINR;
  readonly M2_TO_SQYD = M2_TO_SQYD;
  readonly M2_TO_CENTS = M2_TO_CENTS;

  private mapHost = viewChild.required<ElementRef<HTMLDivElement>>('mapHost');
  private qrHost = viewChild<ElementRef<HTMLDivElement>>('qrHost');
  private searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private engine: SiteMapEngine | null = null;
  private qr: any = null;
  private toastTimer: any;

  // ── engine / view state ──
  loading = signal(true);
  mode = signal<'google' | 'fallback'>('fallback');
  modeNote = signal<string | null>(null);
  heading = signal(0);
  tilt = signal(0);
  zoom = signal(17);
  is3D = computed(() => this.tilt() > 5);

  // ── interaction state ──
  colorMode = signal<ColorMode>('status');
  selectedId = signal<string | null>(null);
  hover = signal<{ plot: Plot; x: number; y: number } | null>(null);
  measuring = signal(false);
  measure = signal<MeasureState>({ points: 0, segments: [], total: 0 });
  panel = signal<Panel>(null);
  lightbox = signal<number | null>(null);
  brochurePage = signal(0);
  query = signal('');
  searchFocused = signal(false);
  toast = signal<string | null>(null);
  activePoi = signal<string | null>(null);
  poiCategoryFilter = signal<'all' | 'school' | 'college' | 'hospital' | 'transit' | 'other'>('all');
  poiDistanceCache = signal<Record<string, {
    distanceKm: number;
    distanceText: string;
    driveMins: number;
    durationText: string;
    routeOffsets?: { x: number; y: number }[];
    source: 'google' | 'osrm' | 'estimated';
    loading?: boolean;
  }>>({});
  shortlist = signal<Set<string>>(new Set(JSON.parse(localStorage.getItem(SHORTLIST_KEY) || '[]')));

  // ── HUD theme & Pro Analytics state ──
  hudTheme = signal<'dark' | 'light'>(
    (() => {
      try {
        const saved = localStorage.getItem('sx.hudTheme.v2');
        if (saved === 'light' || saved === 'dark') return saved;
      } catch {}
      return 'light';
    })(),
  );
  projectInfoOpen = signal(false);
  nearbyDismissed = signal(false);
  infraOpen = signal(false);
  isFullscreen = signal(false);

  // ── plot detail tabs, shape diagram & EMI calculator ──
  plotCardTab = signal<'papers' | 'cost'>('papers');
  dimUnit = signal<'ft' | 'm'>('ft');
  buildFloors = signal<0 | 1 | 2>(0);
  emiDownPct = signal(30);
  emiRate = signal(9);
  emiYears = signal(15);

  // ── layers ──
  mapType = signal<MapType>(
    (() => {
      try {
        const saved = localStorage.getItem('sx.mapTheme');
        if (saved === 'satellite' || saved === 'hybrid' || saved === 'roadmap' || saved === 'warm' || saved === 'dark') {
          return saved;
        }
      } catch {}
      return 'satellite';
    })(),
  );
  dim = signal(0);
  showLabels = signal(true);

  // ── settings ──
  apiKeyInput = signal('');
  mapIdInput = signal('');

  // ── share ──
  shareIncludeStatus = signal(true);
  shareIncludePlot = signal(true);

  // ── booking & cancellation state ──
  bookingStep = signal<'form' | 'razorpay' | 'receipt'>('form');
  bookingPlot = signal<Plot | null>(null);
  buyerName = signal('Arun Kumar');
  buyerPhone = signal('9876543210');
  buyerEmail = signal('arun@example.com');
  paymentMethod = signal<PaymentMethodId>('credit_card');
  bookingBusy = signal(false);
  bookingError = signal<string | null>(null);
  confirmedBooking = signal<PlotBookingRecord | null>(null);
  cancelTarget = signal<PlotBookingRecord | null>(null);
  cancelReceipt = signal<{ bookingId: string; plotNo: number; refundId: string; breakdown: CancellationBreakdown } | null>(null);

  // ── filters ──
  private areaBoundsSignal = computed<[number, number]>(() => {
    const plots = this.activeProject().plots;
    return [
      Math.floor(Math.min(...plots.map(p => p.areaFt2))),
      Math.ceil(Math.max(...plots.map(p => p.areaFt2)))
    ];
  });
  get areaBounds(): [number, number] {
    return this.areaBoundsSignal();
  }
  areaMin = signal(Math.floor(Math.min(...MOCK_PROJECTS[0].plots.map(p => p.areaFt2))));
  areaMax = signal(Math.ceil(Math.max(...MOCK_PROJECTS[0].plots.map(p => p.areaFt2))));
  sizeBucket = signal<'all' | 'compact' | 'medium' | 'large'>('all');
  expandedProjectId = signal<string>(MOCK_PROJECTS[0].id);
  zoneFilter = signal<Set<ZoneId>>(new Set());
  statusFilter = signal<Set<PlotStatus>>(new Set());
  facingFilter = signal<Set<string>>(new Set());
  cornerOnly = signal(false);
  parkOnly = signal(false);
  mobileToolsOpen = signal(false);
  plotView = signal<'list' | 'grid'>((() => {
    try { return localStorage.getItem('sx.plotView.v1') === 'grid' ? 'grid' : 'list'; } catch { return 'list'; }
  })());
  plotSearch = signal('');
  plotSort = signal<'no' | 'price-asc' | 'price-desc' | 'area-desc'>('no');
  drawerTab = signal<'projects' | 'plots' | 'nearby'>('projects');
  readonly nearbyCats: { id: 'all' | 'school' | 'college' | 'hospital' | 'transit' | 'other'; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'school', label: 'Schools' },
    { id: 'college', label: 'Colleges' },
    { id: 'hospital', label: 'Hospitals' },
    { id: 'transit', label: 'Transit' },
    { id: 'other', label: 'Other' }
  ];

  readonly facings = ['North', 'East', 'South', 'West'];

  plotsByIdSignal = computed(() => new Map(this.activeProject().plots.map(p => [p.id, p])));
  get plotsById(): Map<string, Plot> {
    return this.plotsByIdSignal();
  }
  drawerHasFilter = computed(
    () =>
      this.statusFilter().size > 0 ||
      this.facingFilter().size > 0 ||
      this.sizeBucket() !== 'all' ||
      this.cornerOnly()
  );

  private plotMatchesDrawerFilters(plot: Plot, status: PlotStatus): boolean {
    const statuses = this.statusFilter();
    const facings = this.facingFilter();
    const bucket = this.sizeBucket();
    if (statuses.size && !statuses.has(status)) return false;
    if (facings.size && !facings.has(plot.facing.split('-')[0])) return false;
    if (bucket === 'compact' && plot.areaFt2 >= 1000) return false;
    if (bucket === 'medium' && (plot.areaFt2 < 1000 || plot.areaFt2 > 1250)) return false;
    if (bucket === 'large' && plot.areaFt2 <= 1250) return false;
    if (this.cornerOnly() && !plot.corner) return false;
    return true;
  }

  projectCards = computed(() => {
    const anchor = this.projects[0].origin;
    const active = this.activeProject();
    const activeStates = this.bookingService.plotStates();
    // Subscribe to drawer filter signals
    this.statusFilter();
    this.facingFilter();
    this.sizeBucket();
    this.cornerOnly();

    return this.projects.map((proj, idx) => {
      const seats = proj.plots.map(plot => {
        const status = proj.id === active.id ? (activeStates[plot.id]?.status ?? plot.status) : plot.status;
        const matchesFilter = this.plotMatchesDrawerFilters(plot, status);
        return { plot, status, matchesFilter };
      });
      const avail = seats.filter(s => s.status === 'available').length;
      const matchingCount = seats.filter(s => s.matchesFilter).length;
      const availableMatchingCount = seats.filter(s => s.matchesFilter && s.status === 'available').length;
      const minPrice = Math.min(...proj.plots.map(p => p.price));
      const distKm = idx === 0 ? 0 : distanceKmBetween(anchor, proj.origin);
      return {
        id: proj.id,
        index: idx + 1,
        name: proj.name,
        location: proj.location,
        distanceKm: distKm,
        totalPlots: proj.plots.length,
        availablePlots: avail,
        matchingCount,
        availableMatchingCount,
        startingPrice: minPrice,
        seats
      };
    });
  });

  activeCard = computed(() => this.projectCards().find(c => c.id === this.activeProject().id) ?? null);
  nearbyProjectCards = computed(() => this.projectCards().filter(c => c.id !== this.activeProject().id));

  expandedPlotList = computed(() => {
    const card = this.activeCard();
    if (!card) return { rows: [] as { plot: Plot; status: PlotStatus; matchesFilter: boolean }[], total: 0, available: 0 };
    const q = this.plotSearch().trim().toLowerCase().replace(/^plot\s*/, '');
    let rows = card.seats.filter(s => s.matchesFilter);
    if (q) rows = rows.filter(s => String(s.plot.no).startsWith(q) || `phase 3/${s.plot.no}`.includes(q));
    const sort = this.plotSort();
    rows = [...rows].sort((a, b) =>
      sort === 'price-asc' ? a.plot.price - b.plot.price :
      sort === 'price-desc' ? b.plot.price - a.plot.price :
      sort === 'area-desc' ? b.plot.areaFt2 - a.plot.areaFt2 :
      a.plot.no - b.plot.no);
    return { rows, total: rows.length, available: rows.filter(r => r.status === 'available').length };
  });
  livePlots = computed(() => {
    const states = this.bookingService.plotStates();
    return this.activeProject().plots.map(p => ({ ...p, status: states[p.id]?.status ?? p.status }));
  });
  selected = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    const base = this.plotsById.get(id);
    if (!base) return null;
    const st = this.bookingService.plotStates()[id]?.status ?? base.status;
    return { ...base, status: st };
  });
  selectedState = computed(() => {
    const id = this.selectedId();
    return id ? this.bookingService.plotStates()[id] ?? null : null;
  });
  selectedHoldRemainingSec = computed(() => {
    const st = this.selectedState();
    if (!st || st.status !== 'hold' || !st.holdExpiresAt) return 0;
    return Math.max(0, Math.ceil((st.holdExpiresAt - this.bookingService.now()) / 1000));
  });
  cancelBreakdown = computed(() => {
    const bk = this.cancelTarget();
    return bk ? this.bookingService.calculateCancellationBreakdown(bk.advanceAmount, bk.paymentMethod) : null;
  });
  confirmedBookingsCount = computed(() => this.bookingService.bookings().filter(b => b.status === 'confirmed').length);

  filtersActive = computed(
    () =>
      this.areaMin() > this.areaBounds[0] ||
      this.areaMax() < this.areaBounds[1] ||
      this.sizeBucket() !== 'all' ||
      this.zoneFilter().size > 0 ||
      this.statusFilter().size > 0 ||
      this.facingFilter().size > 0 ||
      this.cornerOnly() ||
      this.parkOnly()
  );

  filtered = computed(() => {
    const zones = this.zoneFilter();
    const min = this.areaMin();
    const max = this.areaMax();
    return this.livePlots().filter(
      p =>
        p.areaFt2 >= min - 0.5 &&
        p.areaFt2 <= max + 0.5 &&
        (!zones.size || zones.has(p.zone)) &&
        this.plotMatchesDrawerFilters(p, p.status) &&
        (!this.parkOnly() || p.parkFacing)
    );
  });

  histogram = computed(() => {
    const [lo, hi] = this.areaBounds;
    const step = (hi - lo) / HIST_BINS;
    const bins = new Array(HIST_BINS).fill(0);
    for (const p of this.project.plots) bins[Math.min(HIST_BINS - 1, Math.floor((p.areaFt2 - lo) / step))]++;
    const max = Math.max(...bins);
    return bins.map((c, i) => {
      const from = lo + i * step;
      return { h: (c / max) * 100, active: from + step >= this.areaMin() && from <= this.areaMax(), count: c };
    });
  });

  statusCounts = computed(() => {
    const m: Record<string, number> = {};
    for (const p of this.livePlots()) m[p.status] = (m[p.status] ?? 0) + 1;
    return m;
  });

  zoneCounts = computed(() => {
    const m: Record<string, number> = {};
    for (const p of this.project.plots) m[p.zone] = (m[p.zone] ?? 0) + 1;
    return m;
  });

  availableCount = computed(() => this.statusCounts()['available'] ?? 0);
  reservedCount = computed(() => this.statusCounts()['reserved'] ?? 0);
  soldCount = computed(() => this.statusCounts()['sold'] ?? 0);
  avgPricePerSqft = computed(() => {
    const plots = this.livePlots();
    if (!plots.length) return 0;
    const sum = plots.reduce((acc, p) => acc + (p.ratePerFt2 || 0), 0);
    return Math.round(sum / plots.length);
  });
  projectCoords = computed(() => {
    const o = this.activeProject().origin;
    return `${o.lat.toFixed(6)}, ${o.lng.toFixed(6)}`;
  });
  infraItems = computed(() => {
    const activeId = this.activePoi();
    return this.nearby().slice(0, 5).map(poi => {
      const iconMap: Record<string, string> = {
        school: 'school',
        college: 'account_balance',
        hospital: 'local_hospital',
        transit: 'directions_bus',
        highway: 'alt_route'
      };
      const icon = iconMap[poi.category] || 'place';
      const metricLabel = !poi.loading && poi.distanceText
        ? poi.distanceText
        : `${poi.distanceKm.toFixed(1)} km`;
      const scorePct = Math.max(25, Math.min(96, Math.round(100 - poi.distanceKm * 18)));
      return {
        poi,
        icon,
        metricLabel,
        scorePct,
        active: activeId === poi.id
      };
    });
  });
  availableOnlyQuick = computed(() => this.statusFilter().size === 1 && this.statusFilter().has('available'));
  soldAndBookedCount = computed(
    () => (this.statusCounts()['booked'] ?? 0) + (this.statusCounts()['sold'] ?? 0) + (this.statusCounts()['reserved'] ?? 0)
  );

  toggleAvailableOnly(): void {
    if (this.availableOnlyQuick()) {
      this.statusFilter.set(new Set());
    } else {
      this.statusFilter.set(new Set(['available']));
    }
  }

  suggestions = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return [];
    return this.project.plots
      .filter(p => String(p.no).startsWith(q.replace(/^plot\s*/, '')) || p.facing.toLowerCase().startsWith(q))
      .slice(0, 6);
  });

  shortlistPlots = computed(() => [...this.shortlist()].map(id => this.plotsById.get(id)!).filter(Boolean));

  priceRange = computed(() => {
    const prices = this.project.plots.map(p => p.price);
    return [Math.min(...prices), Math.max(...prices)];
  });

  nearby = computed(() => {
    const proj = this.activeProject();
    const cache = this.poiDistanceCache();
    return proj.pois.map(p => {
      const straightKm = Math.hypot(p.offset.x, p.offset.y) / 1000;
      const roadEstKm = +(straightKm * 1.25).toFixed(1);
      const cached = cache[`${proj.id}:${p.id}`];
      return {
        ...p,
        distanceKm: cached?.distanceKm ?? roadEstKm,
        distanceText: cached?.distanceText ?? `${roadEstKm.toFixed(1)} km`,
        driveMins: cached?.driveMins ?? p.driveMins,
        durationText: cached?.durationText ?? `${p.driveMins} min`,
        routeOffsets: cached?.routeOffsets,
        source: cached?.source ?? null,
        loading: !!cached?.loading
      };
    }).sort((a, b) => a.distanceKm - b.distanceKm);
  });

  filteredNearby = computed(() => {
    const filter = this.poiCategoryFilter();
    const list = this.nearby();
    if (filter === 'all') return list;
    if (filter === 'other') {
      return list.filter(p => !['school', 'college', 'hospital', 'transit'].includes(p.category));
    }
    return list.filter(p => p.category === filter);
  });

  activePoiDetail = computed(() => {
    const id = this.activePoi();
    if (!id) return null;
    return this.nearby().find(p => p.id === id) ?? null;
  });

  poiCategoryCards = computed(() => {
    const list = this.nearby();
    const defs = [
      { id: 'all' as const, label: 'All Nearby', icon: 'explore', catClass: 'all' },
      { id: 'school' as const, label: 'Schools', icon: 'school', catClass: 'school' },
      { id: 'college' as const, label: 'Colleges', icon: 'account_balance', catClass: 'college' },
      { id: 'hospital' as const, label: 'Hospitals', icon: 'local_hospital', catClass: 'hospital' },
      { id: 'transit' as const, label: 'Transit', icon: 'directions_bus', catClass: 'transit' },
      { id: 'other' as const, label: 'Highways & More', icon: 'signpost', catClass: 'highway' }
    ];
    return defs.map(d => {
      const matching = d.id === 'all'
        ? list
        : d.id === 'other'
          ? list.filter(p => !['school', 'college', 'hospital', 'transit'].includes(p.category))
          : list.filter(p => p.category === d.id);
      const closest = matching[0];
      return {
        ...d,
        count: matching.length,
        closestText: closest ? `${closest.distanceText}` : '—'
      };
    });
  });

  emi = computed(() => {
    const p = this.selected();
    if (!p) return 0;
    const principal = p.price * (1 - this.emiDownPct() / 100);
    const r = (this.emiRate() / 100) / 12;
    const n = this.emiYears() * 12;
    if (r <= 0 || n <= 0) return principal / Math.max(1, n);
    return (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  });

  nearestOtherProject = computed(() => {
    const active = this.activeProject();
    const others = this.projects.filter(p => p.id !== active.id);
    if (!others.length) return null;
    let best = others[0];
    let bestKm = distanceKmBetween(active.origin, best.origin);
    for (let i = 1; i < others.length; i++) {
      const km = distanceKmBetween(active.origin, others[i].origin);
      if (km < bestKm) {
        bestKm = km;
        best = others[i];
      }
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pl of best.plots) {
      for (const pt of pl.polygon) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const pad = 2;
    const vw = 56 - pad * 2;
    const vh = 42 - pad * 2;
    const s = Math.min(vw / w, vh / h);
    const ox = pad + (vw - w * s) / 2;
    const oy = pad + (vh - h * s) / 2;
    const miniPlots = best.plots.map(pl => ({
      points: pl.polygon.map(pt => `${(ox + (pt.x - minX) * s).toFixed(1)},${(oy + (maxY - pt.y) * s).toFixed(1)}`).join(' '),
      fill: pl.status === 'available' ? '#0d9468' : pl.status === 'booked' ? '#a34949' : '#52525b'
    }));
    const availablePlots = best.plots.filter(p => p.status === 'available').length;
    const startingPrice = Math.min(...best.plots.map(p => p.price));
    return {
      id: best.id,
      name: best.name,
      distanceKm: bestKm,
      driveMins: Math.max(2, Math.round(bestKm * 2.4)),
      availablePlots,
      totalPlots: best.plots.length,
      startingPrice,
      miniPlots
    };
  });

  showNearbyCard = computed(
    () => this.zoom() < 16.0 && !this.selected() && !this.activePoi() && !this.nearbyDismissed() && !!this.nearestOtherProject()
  );

  hoverDetail = computed(() => {
    const h = this.hover();
    if (!h) return null;
    const p = h.plot;
    const widthFt = (p.width * 3.28084).toFixed(1);
    const depthFt = (p.depth * 3.28084).toFixed(1);
    const cents = (p.areaM2 / 40.4686).toFixed(2);
    const roadLabel = p.corner ? '30 ft Corner Rd' : '24 ft Layout Rd';
    const surveyNo = `Phase 3 / #${p.no}`;
    const advanceAmount = p.advanceAmount ?? (p.corner ? 50000 : 25000);
    const loan = p.price * 0.7;
    const r = 0.09 / 12;
    const n = 15 * 12;
    const estEmi = Math.round((loan * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
    const maxW = typeof window !== 'undefined' ? window.innerWidth - 290 : 1000;
    const maxH = typeof window !== 'undefined' ? window.innerHeight - 260 : 700;
    const left = Math.max(12, Math.min(h.x + 14, maxW));
    const top = Math.max(12, Math.min(h.y - 12, maxH));
    return { plot: p, left, top, widthFt, depthFt, cents, roadLabel, surveyNo, advanceAmount, estEmi };
  });

  selectedPlotDiagram = computed(() => {
    const p = this.selected();
    if (!p) return null;
    const isFt = this.dimUnit() === 'ft';
    const factor = isFt ? 3.28084 : 1;
    const unit = isFt ? 'ft' : 'm';
    const nsLen = p.front === 'n' || p.front === 's' ? p.width : p.depth;
    const ewLen = p.front === 'n' || p.front === 's' ? p.depth : p.width;
    const fmt = (m: number) => `${isFt ? Math.round(m * factor) : (m * factor).toFixed(1)} ${unit}`;

    const maxW = 148;
    const maxH = 82;
    const scale = Math.min(maxW / Math.max(1, nsLen), maxH / Math.max(1, ewLen));
    const boxW = Math.max(76, Math.round(nsLen * scale));
    const boxH = Math.max(48, Math.round(ewLen * scale));
    const boxX = Math.round((260 - boxW) / 2);
    const boxY = Math.round((136 - boxH) / 2);

    const sideNames: Record<'n' | 's' | 'e' | 'w', string> = { n: 'North', s: 'South', e: 'East', w: 'West' };
    return {
      northLabel: fmt(nsLen),
      southLabel: fmt(nsLen),
      eastLabel: fmt(ewLen),
      westLabel: fmt(ewLen),
      roadEdge: p.front,
      roadSideLabel: `${sideNames[p.front]} side`,
      roadWidthLabel: p.corner ? '30 ft Road' : '24 ft Road',
      surveyNo: `Phase 3 / #${p.no}`,
      shapeLabel: Math.abs(p.width - p.depth) < 1.2 ? 'Square / Regular' : 'Rectangular',
      buildablePerFloorFt2: Math.round(p.areaFt2 * 0.58),
      boxW,
      boxH,
      boxX,
      boxY
    };
  });

  selectedCostBreakdown = computed(() => {
    const p = this.selected();
    if (!p) return null;
    const plotPrice = p.price;
    const stampDuty = Math.round(plotPrice * 0.07);
    const regFee = Math.round(plotPrice * 0.02);
    const totalAllIn = plotPrice + stampDuty + regFee;
    const downPct = this.emiDownPct();
    const downPayment = Math.round(plotPrice * (downPct / 100));
    const loanAmount = Math.max(0, plotPrice - downPayment);
    const r = (this.emiRate() / 100) / 12;
    const n = this.emiYears() * 12;
    const monthlyEmi = r > 0 && n > 0
      ? Math.round((loanAmount * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1))
      : Math.round(loanAmount / Math.max(1, n));
    return { plotPrice, stampDuty, regFee, totalAllIn, downPct, downPayment, loanAmount, monthlyEmi };
  });

  readonly selectedPapersList = [
    { name: 'Approved Layout Plan', status: 'Verified · Ready to view' },
    { name: 'Patta / Chitta', status: 'Clear & Verified' },
    { name: 'Encumbrance Certificate (EC)', status: 'Nil Encumbrance · Verified' },
    { name: 'Parent Deed Chain', status: '30-Year Clear Title' },
    { name: 'RERA Registration', status: 'Registered Layout' }
  ];

  whatsappLink = computed(() => {
    const p = this.selected();
    const text = p
      ? `Hi, I'm interested in Plot ${p.no} (${Math.round(p.areaFt2).toLocaleString('en-IN')} ft², ${p.facing} facing) at ${this.project.name}. Please share details.`
      : `Hi, I'd like to know more about ${this.project.name}.`;
    return `https://wa.me/${this.project.contact.whatsapp}?text=${encodeURIComponent(text)}`;
  });

  shareUrl = computed(() => {
    const url = new URL(window.location.href.split('?')[0]);
    if (this.shareIncludePlot() && this.selectedId()) url.searchParams.set('plot', String(this.selected()!.no));
    url.searchParams.set('color', this.colorMode());
    url.searchParams.set('view', this.is3D() ? '3d' : '2d');
    if (this.shareIncludeStatus() && this.statusFilter().size) {
      url.searchParams.set('status', [...this.statusFilter()].map(s => STATUS_CODES[s]).join(''));
    }
    return url.toString();
  });

  brochurePages = ['Overview', 'Masterplan', 'Amenities', 'Specifications', 'Price List', 'Location'];

  constructor() {
    // Push filter + colour state into the 3D engine.
    effect(() => {
      const visible = this.filtersActive() ? new Set(this.filtered().map(p => p.id)) : null;
      this.engine?.setVisible(visible);
    });
    effect(() => this.engine?.setColorMode(this.colorMode()));
    effect(() => this.engine?.setDim(this.dim()));
    effect(() => {
      this.engine?.setLayer('labels', this.showLabels());
    });
    effect(() => localStorage.setItem(SHORTLIST_KEY, JSON.stringify([...this.shortlist()])));
    effect(() => {
      const states = this.bookingService.plotStates();
      const map: Record<string, PlotStatus> = {};
      for (const [id, st] of Object.entries(states)) map[id] = st.status;
      this.engine?.setPlotStatuses(map);
    });
    effect(() => {
      const url = this.shareUrl();
      if (this.panel() === 'share') this.renderQr(url);
    });
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  async ngAfterViewInit(): Promise<void> {
    this.readUrlState();
    await this.bookingService.init(this.project.id, this.project.plots);
    await this.startEngine();
  }

  ngOnDestroy(): void {
    this.engine?.dispose();
    clearTimeout(this.toastTimer);
  }

  private resolveKeys(): { key: string; mapId: string } {
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('gmapsKey');
    const urlMap = params.get('mapId');
    if (urlKey) localStorage.setItem(GMAPS_KEY_STORAGE, urlKey);
    if (urlMap) localStorage.setItem(GMAPS_MAPID_STORAGE, urlMap);
    return {
      key: urlKey || localStorage.getItem(GMAPS_KEY_STORAGE) || SITE_EXPLORER_CONFIG.googleMapsApiKey,
      mapId: urlMap || localStorage.getItem(GMAPS_MAPID_STORAGE) || SITE_EXPLORER_CONFIG.googleMapId
    };
  }

  private async startEngine(): Promise<void> {
    this.loading.set(true);
    this.engine?.dispose();
    const { key, mapId } = this.resolveKeys();
    this.apiKeyInput.set(key);
    this.mapIdInput.set(mapId);

    const engine = new SiteMapEngine(this.mapHost().nativeElement, this.projects, this.activeProject().id, {
      apiKey: key,
      mapId,
      onPlotClick: id => this.selectPlot(id, false),
      onPlotHover: (id, x, y) => {
        if (!id) {
          this.hover.set(null);
          return;
        }
        const base = this.plotsById.get(id)!;
        const st = this.bookingService.plotStates()[id]?.status ?? base.status;
        if (st === 'sold') {
          this.hover.set(null);
          return;
        }
        this.hover.set({ plot: { ...base, status: st }, x, y });
      },
      onView: v => {
        this.heading.set(v.heading);
        this.tilt.set(v.tilt);
        this.zoom.set(v.zoom);
        if (v.zoom >= 16.0 && this.nearbyDismissed()) {
          this.nearbyDismissed.set(false);
        }
      },
      onMeasure: m => this.measure.set(m),
      onProjectActivate: projectId => this.onEngineProjectActivated(projectId),
      onPoiClick: poiId => {
        const poi = this.nearby().find(p => p.id === poiId);
        if (poi) {
          this.focusPoi(poi);
        }
      },
      onGoogleError: msg => {
        this.modeNote.set(msg);
        this.showToast(msg, 7000);
      }
    });
    this.engine = engine;
    this.syncMapInsets();
    const res = await engine.init();
    this.mode.set(res.mode);
    if (res.error) this.modeNote.set(res.error);
    else if (res.mode === 'fallback') this.modeNote.set(key ? null : 'No Google Maps API key configured — showing satellite preview.');

    // Apply current state to the fresh engine.
    engine.setColorMode(this.colorMode());
    engine.setDim(this.dim());
    engine.setVisible(this.filtersActive() ? new Set(this.filtered().map(p => p.id)) : null);
    engine.setLayer('labels', this.showLabels());
    if (res.mode === 'fallback' && this.mapType() === 'hybrid') {
      this.mapType.set('satellite');
    }
    engine.setMapType(this.mapType());
    this.prefetchPoiDistances();

    const params = new URLSearchParams(window.location.search);
    setTimeout(() => {
      this.loading.set(false);
      if (params.get('view') === '3d') engine.set3D(true);
      const plotNo = params.get('plot');
      const plot = plotNo ? this.project.plots.find(p => String(p.no) === plotNo) : null;
      if (plot) setTimeout(() => this.selectPlot(plot.id, true), 900);
    }, 350);
  }

  private readUrlState(): void {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    if (projectId) {
      const found = this.projects.find(p => p.id === projectId);
      if (found) {
        this.activeProject.set(found);
        this.expandedProjectId.set(found.id);
      }
    }
    const color = params.get('color') as ColorMode | null;
    if (color && ['status', 'zone', 'price'].includes(color)) this.colorMode.set(color);
    const st = params.get('status');
    if (st) {
      const inv = Object.fromEntries(Object.entries(STATUS_CODES).map(([k, v]) => [v, k])) as Record<string, PlotStatus>;
      this.statusFilter.set(new Set(st.split('').map(c => inv[c]).filter(Boolean)));
    }
  }

  // ───────────────────────────── actions ─────────────────────────────

  private syncMapInsets(): void {
    if (!this.engine || typeof window === 'undefined') return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 768) {
      this.engine.setViewInsets({
        left: 0,
        right: 0,
        top: 64,
        bottom: this.selectedId() ? Math.min(380, Math.round(h * 0.48)) : 98
      });
    } else {
      this.engine.setViewInsets({
        left: this.projectsOpen() ? 348 : 16,
        right: this.selectedId() ? 408 : 68,
        top: 68,
        bottom: 72
      });
    }
  }

  setProjectsOpen(open: boolean): void {
    if (open && typeof window !== 'undefined' && window.innerWidth < 1180 && this.selectedId()) {
      this.selectPlot(null, false);
    }
    this.projectsOpen.set(open);
    this.syncMapInsets();
    if (this.selectedId()) {
      this.engine?.select(this.selectedId(), true);
    }
  }

  selectProject(projectId: string, fly = true): void {
    const target = this.projects.find(p => p.id === projectId);
    if (!target) return;
    this.expandedProjectId.set(projectId);
    this.plotSearch.set('');
    this.nearbyDismissed.set(false);
    this.onEngineProjectActivated(projectId);
    this.syncMapInsets();
    this.engine?.setActiveProject(projectId, fly);
    this.prefetchPoiDistances();
  }

  toggleProjectExpand(projectId: string): void {
    if (this.expandedProjectId() === projectId) {
      this.expandedProjectId.set('');
      return;
    }
    this.selectProject(projectId, true);
  }

  openProjectPlots(projectId: string): void {
    this.selectProject(projectId, true);
    this.drawerTab.set('plots');
  }

  pickSeatPlot(projectId: string, plot: Plot, fly = true): void {
    if (projectId !== this.activeProject().id) {
      // Switch project without its own home-fly; the plot fly below handles the camera.
      this.selectProject(projectId, false);
    }
    if (fly && typeof window !== 'undefined' && window.innerWidth < 1180) {
      this.projectsOpen.set(false);
    }
    this.selectedId.set(plot.id);
    this.syncMapInsets();
    this.engine?.select(plot.id, fly);
    if (fly && this.panel() && this.panel() !== 'shortlist') this.panel.set(null);
  }

  setPlotView(v: 'list' | 'grid'): void {
    this.plotView.set(v);
    try { localStorage.setItem('sx.plotView.v1', v); } catch {}
  }

  clearPlotListFilters(): void {
    this.plotSearch.set('');
    this.resetFilters();
  }

  bookSeatPlot(projectId: string, plot: Plot): void {
    if (projectId !== this.activeProject().id) {
      this.selectProject(projectId, false);
    }
    this.selectedId.set(plot.id);
    this.engine?.select(plot.id, false);
    this.openBooking(plot);
  }

  showAllProjects(): void {
    this.selectedId.set(null);
    this.hover.set(null);
    this.syncMapInsets();
    this.engine?.select(null, false);
    this.engine?.showAllProjects();
  }

  openProjectDetails(projectId?: string): void {
    if (projectId && projectId !== this.activeProject().id) {
      this.selectProject(projectId, false);
    }
    this.panel.set('info');
  }

  private onEngineProjectActivated(projectId: string): void {
    const target = this.projects.find(p => p.id === projectId);
    if (!target) return;
    this.expandedProjectId.set(projectId);
    if (target.id !== this.activeProject().id) {
      this.activeProject.set(target);
      this.selectedId.set(null);
      this.hover.set(null);
      this.syncMapInsets();
      this.areaMin.set(this.areaBounds[0]);
      this.areaMax.set(this.areaBounds[1]);
      void this.bookingService.init(target.id, target.plots);
    }
  }

  selectPlot(id: string | null, fly = true): void {
    if (this.measuring()) return;
    if (id) {
      const st = this.bookingService.plotStates()[id]?.status ?? this.plotsById.get(id)?.status;
      if (st === 'sold') {
        this.selectedId.set(null);
        this.syncMapInsets();
        this.engine?.select(null, false);
        return;
      }
    }
    if (id && typeof window !== 'undefined' && window.innerWidth < 1180) {
      this.projectsOpen.set(false);
    }
    this.selectedId.set(id);
    this.syncMapInsets();
    this.engine?.select(id, fly || !!id);
    if (id && this.panel() && this.panel() !== 'shortlist') this.panel.set(null);
  }

  stepPlot(dir: number): void {
    const baseList = this.filtersActive() ? this.filtered() : this.project.plots;
    const states = this.bookingService.plotStates();
    const list = baseList.filter(p => (states[p.id]?.status ?? p.status) !== 'sold');
    if (!list.length) return;
    const idx = list.findIndex(p => p.id === this.selectedId());
    const next = list[(idx + dir + list.length) % list.length];
    this.selectPlot(next.id);
  }

  togglePanel(p: Panel): void {
    this.panel.set(this.panel() === p ? null : p);
    if (p === 'brochure') this.brochurePage.set(0);
  }

  toggle3D(): void {
    this.engine?.set3D(!this.is3D());
  }

  set3D(on: boolean): void {
    this.engine?.set3D(on);
  }

  toggleHudTheme(mode?: 'dark' | 'light'): void {
    const next = mode ?? (this.hudTheme() === 'dark' ? 'light' : 'dark');
    this.hudTheme.set(next);
    try { localStorage.setItem('sx.hudTheme.v2', next); } catch {}
  }

  toggleFullscreen(): void {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.();
      } else {
        document.exitFullscreen?.();
      }
    } catch {}
  }

  toggleMeasure(): void {
    const on = !this.measuring();
    this.measuring.set(on);
    if (on) {
      this.selectPlot(null, false);
      this.panel.set(null);
    }
    this.engine?.setMeasureMode(on);
  }

  home(): void {
    this.engine?.home();
  }

  resetNorth(): void {
    this.engine?.resetNorth();
  }

  rotate(deg: number): void {
    this.engine?.rotateBy(deg);
  }

  zoomBy(d: number): void {
    this.engine?.zoomBy(d);
  }

  undoMeasure(): void {
    this.engine?.undoMeasure();
  }

  clearMeasure(): void {
    this.engine?.clearMeasure();
  }

  setColorMode(m: ColorMode): void {
    this.colorMode.set(m);
  }

  setMapType(t: MapType): void {
    this.mapType.set(t);
    try { localStorage.setItem('sx.mapTheme', t); } catch {}
    this.engine?.setMapType(t);
  }

  toggleSet<T>(sig: { (): Set<T>; set(v: Set<T>): void }, value: T): void {
    const next = new Set(sig());
    next.has(value) ? next.delete(value) : next.add(value);
    sig.set(next);
  }

  toggleZone(z: ZoneId): void {
    this.toggleSet(this.zoneFilter, z);
  }

  toggleStatus(s: PlotStatus): void {
    this.toggleSet(this.statusFilter, s);
  }

  toggleFacing(f: string): void {
    this.toggleSet(this.facingFilter, f);
  }

  /** Legend click = quick filter on that status / zone. */
  legendClick(id: string): void {
    if (this.colorMode() === 'status') this.toggleStatus(id as PlotStatus);
    else if (this.colorMode() === 'zone') this.toggleZone(id as ZoneId);
  }

  isLegendActive(id: string): boolean {
    const set = this.colorMode() === 'status' ? (this.statusFilter() as Set<string>) : (this.zoneFilter() as Set<string>);
    return !set.size || set.has(id);
  }

  setAreaMin(v: number): void {
    this.areaMin.set(Math.min(v, this.areaMax() - 50));
  }

  setAreaMax(v: number): void {
    this.areaMax.set(Math.max(v, this.areaMin() + 50));
  }

  resetFilters(): void {
    this.areaMin.set(this.areaBounds[0]);
    this.areaMax.set(this.areaBounds[1]);
    this.sizeBucket.set('all');
    this.zoneFilter.set(new Set());
    this.statusFilter.set(new Set());
    this.facingFilter.set(new Set());
    this.cornerOnly.set(false);
    this.parkOnly.set(false);
  }

  onSearch(value: string): void {
    this.query.set(value);
  }

  submitSearch(): void {
    const first = this.suggestions()[0];
    if (first) this.pickSuggestion(first);
    else if (this.query()) this.showToast(`No plot matches “${this.query()}”`);
  }

  pickSuggestion(p: Plot): void {
    this.query.set('');
    this.searchInput()?.nativeElement.blur();
    this.selectPlot(p.id);
  }

  toggleShortlist(id: string): void {
    const next = new Set(this.shortlist());
    if (next.has(id)) {
      next.delete(id);
      this.showToast('Removed from shortlist');
    } else {
      next.add(id);
      this.showToast('Added to shortlist ♥');
    }
    this.shortlist.set(next);
  }

  shortlistTotal = computed(() => this.shortlistPlots().reduce((s, p) => s + p.price, 0));

  focusPoi(poi: Poi & { distanceKm: number; distanceText?: string; driveMins: number; routeOffsets?: { x: number; y: number }[] }): void {
    if (this.activePoi() === poi.id) {
      this.activePoi.set(null);
      this.engine?.showPoi(null);
      this.engine?.home();
      return;
    }
    this.activePoi.set(poi.id);
    if (poi.routeOffsets && poi.routeOffsets.length >= 2) {
      this.engine?.showPoi(poi);
    } else {
      this.engine?.clearPoiRoute(poi.id);
      void this.calculateGoogleDistance(poi);
    }
  }

  clearActivePoi(): void {
    this.activePoi.set(null);
    this.engine?.showPoi(null);
    this.engine?.home();
  }

  setPoiCategory(cat: 'all' | 'school' | 'college' | 'hospital' | 'transit' | 'other'): void {
    this.poiCategoryFilter.set(cat);
    this.engine?.setPoiCategoryFilter(cat);
  }

  poiCategoryLabel(cat: Poi['category']): string {
    switch (cat) {
      case 'school': return 'School';
      case 'college': return 'College';
      case 'hospital': return 'Hospital';
      case 'transit': return 'Transit';
      case 'highway': return 'Highway';
      case 'shopping': return 'Shopping';
      default: return 'Landmark';
    }
  }

  private prefetchPoiDistances(): void {
    const proj = this.activeProject();
    const cache = this.poiDistanceCache();
    for (const poi of proj.pois) {
      const cacheKey = `${proj.id}:${poi.id}`;
      const existing = cache[cacheKey];
      if (!existing || (!existing.loading && (!existing.routeOffsets || existing.routeOffsets.length < 2))) {
        const distanceKm = +(Math.hypot(poi.offset.x, poi.offset.y) / 1000 * 1.25).toFixed(1);
        void this.calculateGoogleDistance({ ...poi, distanceKm });
      }
    }
  }

  private async calculateGoogleDistance(poi: Poi & { distanceKm: number }): Promise<void> {
    const proj = this.activeProject();
    const cacheKey = `${proj.id}:${poi.id}`;
    const existing = this.poiDistanceCache()[cacheKey];
    if (existing && !existing.loading && existing.routeOffsets && existing.routeOffsets.length >= 2) {
      this.engine?.showPoi({ ...poi, ...existing });
      return;
    }

    const origin = proj.origin;
    const cosLat = Math.cos((origin.lat * Math.PI) / 180);
    // Start route from the layout's frontage road entrance (south edge) instead of inside Plot 12
    const startLat = origin.lat + (proj.bounds.y0 - 6) / 111320;
    const startLng = origin.lng;
    const destLat = origin.lat + poi.offset.y / 111320;
    const destLng = origin.lng + poi.offset.x / (111320 * cosLat);
    const toOffset = (lat: number, lng: number) => ({
      x: (lng - origin.lng) * 111320 * cosLat,
      y: (lat - origin.lat) * 111320
    });

    const fallbackKm = +(Math.hypot(poi.offset.x, poi.offset.y) / 1000 * 1.25).toFixed(1);
    const fallbackMins = Math.max(1, Math.round(fallbackKm / 0.45));

    this.poiDistanceCache.update(c => ({
      ...c,
      [cacheKey]: {
        distanceKm: existing?.distanceKm ?? fallbackKm,
        distanceText: existing?.distanceText ?? `${fallbackKm.toFixed(1)} km`,
        driveMins: existing?.driveMins ?? fallbackMins,
        durationText: existing?.durationText ?? `${fallbackMins} mins`,
        routeOffsets: existing?.routeOffsets,
        source: existing?.source ?? 'estimated',
        loading: true
      }
    }));

    // 1. Try Google Maps Directions API (actual road route polyline + distance + duration)
    try {
      const g = (window as any).google;
      if (g?.maps) {
        let DirectionsCtor = g.maps.DirectionsService;
        if (!DirectionsCtor && typeof g.maps.importLibrary === 'function') {
          const routesLib = await g.maps.importLibrary('routes');
          DirectionsCtor = routesLib?.DirectionsService || g.maps.DirectionsService;
        }
        if (DirectionsCtor) {
          const directions = new DirectionsCtor();
          const result: any = await new Promise((resolve, reject) => {
            directions.route(
              {
                origin: { lat: startLat, lng: startLng },
                destination: { lat: destLat, lng: destLng },
                travelMode: g.maps.TravelMode.DRIVING
              },
              (res: any, status: string) => {
                if (status === 'OK' && res?.routes?.[0]) resolve(res);
                else reject(new Error(status));
              }
            );
          });

          const route = result.routes[0];
          const leg = route.legs?.[0];
          const rawPath: any[] = route.overview_path || [];
          const routeOffsets = rawPath.map((pt: any) =>
            toOffset(typeof pt.lat === 'function' ? pt.lat() : pt.lat, typeof pt.lng === 'function' ? pt.lng() : pt.lng)
          );
          if (leg?.distance && leg?.duration) {
            const km = +(leg.distance.value / 1000).toFixed(2);
            const mins = Math.max(1, Math.round(leg.duration.value / 60));
            const entry = {
              distanceKm: km,
              distanceText: leg.distance.text || `${km} km`,
              driveMins: mins,
              durationText: leg.duration.text || `${mins} mins`,
              routeOffsets,
              source: 'google' as const,
              loading: false
            };
            this.poiDistanceCache.update(c => ({ ...c, [cacheKey]: entry }));
            this.engine?.updatePoiPinDistance(poi.id, entry.distanceText);
            if (this.activePoi() === poi.id) {
              this.engine?.showPoi({ ...poi, ...entry });
            }
            return;
          }
        }
      }
    } catch {
      // Fall through to OSRM real road routing
    }

    // 2. Real Road Route Fallback via OSRM (exact street geometry + distance + drive time)
    try {
      const osrmUrl =
        `https://router.project-osrm.org/route/v1/driving/` +
        `${startLng.toFixed(6)},${startLat.toFixed(6)};${destLng.toFixed(6)},${destLat.toFixed(6)}` +
        `?overview=simplified&geometries=geojson`;
      const resp = await fetch(osrmUrl);
      if (resp.ok) {
        const json = await resp.json();
        const r = json?.routes?.[0];
        const coords: [number, number][] = r?.geometry?.coordinates || [];
        if (r && coords.length >= 2) {
          const km = +(r.distance / 1000).toFixed(2);
          const mins = Math.max(1, Math.round(r.duration / 60));
          const routeOffsets = coords.map(([lng, lat]) => toOffset(lat, lng));
          const entry = {
            distanceKm: km,
            distanceText: `${km.toFixed(1)} km`,
            driveMins: mins,
            durationText: `${mins} mins`,
            routeOffsets,
            source: 'osrm' as const,
            loading: false
          };
          this.poiDistanceCache.update(c => ({ ...c, [cacheKey]: entry }));
          this.engine?.updatePoiPinDistance(poi.id, entry.distanceText);
          if (this.activePoi() === poi.id) {
            this.engine?.showPoi({ ...poi, ...entry });
          }
          return;
        }
      }
    } catch {
      // Final offline fallback below
    }

    const fallbackEntry = {
      distanceKm: fallbackKm,
      distanceText: `${fallbackKm.toFixed(1)} km`,
      driveMins: fallbackMins,
      durationText: `${fallbackMins} mins`,
      routeOffsets: [{ x: 0, y: 0 }, { x: poi.offset.x, y: poi.offset.y }],
      source: 'estimated' as const,
      loading: false
    };
    this.poiDistanceCache.update(c => ({ ...c, [cacheKey]: fallbackEntry }));
    this.engine?.updatePoiPinDistance(poi.id, fallbackEntry.distanceText);
    if (this.activePoi() === poi.id) {
      this.engine?.showPoi({ ...poi, ...fallbackEntry });
    }
    if (this.activePoi() === poi.id) {
      this.engine?.showPoi({ ...poi, ...fallbackEntry });
    }
  }

  locateMe(): void {
    if (!navigator.geolocation) {
      this.showToast('Geolocation is not supported on this device');
      return;
    }
    this.showToast('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      pos => {
        const d = this.engine?.showUser(pos.coords.latitude, pos.coords.longitude) ?? 0;
        this.showToast(d < 25000 ? `You are ${(d / 1000).toFixed(1)} km from the site` : `You are ${(d / 1000).toFixed(0)} km away — tap Directions to navigate`, 5000);
      },
      () => this.showToast('Location permission denied'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  directionsUrl(): string {
    const { lat, lng } = this.project.origin;
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  async copyShare(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareUrl());
      this.showToast('Link copied to clipboard');
    } catch {
      this.showToast('Copy failed — select the link manually');
    }
  }

  async nativeShare(): Promise<void> {
    const data = { title: this.project.name, text: this.project.tagline, url: this.shareUrl() };
    if ((navigator as any).share) {
      try {
        await (navigator as any).share(data);
      } catch {
        /* cancelled */
      }
    } else {
      this.copyShare();
    }
  }

  downloadQr(): void {
    this.qr?.download({ name: `${this.project.id}-qr`, extension: 'png' });
  }

  private async renderQr(url: string): Promise<void> {
    const host = this.qrHost()?.nativeElement;
    if (!host) {
      setTimeout(() => this.panel() === 'share' && this.renderQr(url), 30);
      return;
    }
    const QRCodeStyling = (await import('qr-code-styling')).default;
    const options = {
      width: 220,
      height: 220,
      type: 'svg' as const,
      data: url,
      margin: 6,
      image: 'logo.svg',
      qrOptions: { errorCorrectionLevel: 'H' as const },
      dotsOptions: { type: 'rounded' as const, gradient: { type: 'linear' as const, rotation: 0.8, colorStops: [{ offset: 0, color: '#3d2b1f' }, { offset: 1, color: '#c9a23f' }] } },
      cornersSquareOptions: { type: 'extra-rounded' as const, color: '#0f3d3a' },
      cornersDotOptions: { type: 'dot' as const, color: '#16a34a' },
      backgroundOptions: { color: '#ffffff' },
      imageOptions: { margin: 4, imageSize: 0.32, crossOrigin: 'anonymous', hideBackgroundDots: true }
    };
    if (!this.qr || !host.firstChild) {
      host.innerHTML = '';
      this.qr = new QRCodeStyling(options);
      this.qr.append(host);
    } else {
      this.qr.update(options);
    }
  }

  saveSettings(): void {
    const key = this.apiKeyInput().trim();
    const mapId = this.mapIdInput().trim() || 'DEMO_MAP_ID';
    key ? localStorage.setItem(GMAPS_KEY_STORAGE, key) : localStorage.removeItem(GMAPS_KEY_STORAGE);
    localStorage.setItem(GMAPS_MAPID_STORAGE, mapId);
    // Google's script can only be loaded once per page — reload to switch keys cleanly.
    const url = new URL(window.location.href);
    url.searchParams.delete('gmapsKey');
    url.searchParams.delete('mapId');
    window.location.href = url.toString();
  }

  clearKey(): void {
    this.apiKeyInput.set('');
    this.saveSettings();
  }

  openLightbox(i: number): void {
    this.lightbox.set(i);
  }

  stepLightbox(dir: number): void {
    const n = this.project.gallery.length;
    this.lightbox.set(((this.lightbox() ?? 0) + dir + n) % n);
  }

  stepBrochure(dir: number): void {
    const n = this.brochurePages.length;
    this.brochurePage.set(Math.min(n - 1, Math.max(0, this.brochurePage() + dir)));
  }

  zoneOf(id: ZoneId) {
    return this.project.zones.find(z => z.id === id)!;
  }

  statusOf(id: PlotStatus) {
    return this.project.statuses.find(s => s.id === id)!;
  }

  zonePlots(id: ZoneId): Plot[] {
    return this.project.plots.filter(p => p.zone === id);
  }

  zoneMinPrice(id: ZoneId): number {
    return Math.min(...this.zonePlots(id).map(p => p.price));
  }

  zoneAreaRange(id: ZoneId): string {
    const a = this.zonePlots(id).map(p => p.areaFt2);
    return `${Math.round(Math.min(...a)).toLocaleString('en-IN')} – ${Math.round(Math.max(...a)).toLocaleString('en-IN')} ft²`;
  }

  zoneAvailable(id: ZoneId): number {
    return this.livePlots().filter(p => p.zone === id && p.status === 'available').length;
  }

  // ───────────────────────────── booking & cancellation ─────────────────────────────

  openBooking(plot: Plot): void {
    this.bookingError.set(null);
    this.confirmedBooking.set(null);
    this.bookingPlot.set(plot);
    const active = this.bookingService.activeHold();
    if (active && active.plotId === plot.id && active.holdExpiresAt > Date.now()) {
      this.bookingStep.set('razorpay');
    } else {
      this.bookingStep.set('form');
    }
    this.panel.set('book');
  }

  async lockAndProceedToRazorpay(): Promise<void> {
    const plot = this.bookingPlot();
    if (!plot) return;
    const name = this.buyerName().trim();
    const phone = this.buyerPhone().trim();
    const email = this.buyerEmail().trim();
    if (!name || phone.length < 8) {
      this.bookingError.set('Please enter your name and valid mobile number.');
      return;
    }

    this.bookingBusy.set(true);
    this.bookingError.set(null);
    const res = await this.bookingService.startHold(plot, {
      name,
      phone,
      email: email || 'buyer@example.com',
      paymentMethod: this.paymentMethod()
    });
    this.bookingBusy.set(false);

    if (!res.ok) {
      this.bookingError.set(res.error);
      return;
    }

    this.bookingStep.set('razorpay');
    this.showToast(`Plot ${plot.no} locked for 15:00 minutes`);

    // If a live Razorpay test key is configured on the server, open official Checkout SDK
    const official = await this.bookingService.openOfficialRazorpayIfConfigured(res.hold);
    if (official.handled) {
      if (official.error) {
        this.bookingError.set(official.error);
        return;
      }
      if (official.paymentId && official.signature) {
        await this.finishRazorpayBooking(official.paymentId, official.signature);
      }
    }
  }

  async payWithRazorpayDemo(): Promise<void> {
    await this.finishRazorpayBooking();
  }

  private async finishRazorpayBooking(paymentId?: string, signature?: string): Promise<void> {
    const hold = this.bookingService.activeHold();
    if (!hold) {
      this.bookingError.set('Your 15-minute hold expired. Please lock the plot again.');
      this.bookingStep.set('form');
      return;
    }
    this.bookingBusy.set(true);
    this.bookingError.set(null);
    const res = await this.bookingService.confirmBooking(hold, paymentId, signature);
    this.bookingBusy.set(false);
    if (!res.ok) {
      this.bookingError.set(res.error);
      return;
    }
    this.confirmedBooking.set(res.booking);
    this.bookingStep.set('receipt');
    this.showToast(`Plot ${res.booking.plotNo} booked successfully!`);
  }

  simulatePaymentFailure(): void {
    this.bookingError.set('Razorpay Test Error: Bank declined authorization. Your 15-minute lock is still active — retry or switch method.');
  }

  async abandonHoldAndClose(): Promise<void> {
    await this.bookingService.releaseHold();
    this.panel.set(null);
    this.showToast('Plot hold released');
  }

  openCancelModal(booking: PlotBookingRecord): void {
    this.cancelTarget.set(booking);
    this.cancelReceipt.set(null);
    this.bookingError.set(null);
    this.panel.set('cancel');
  }

  openCancelByPlotId(plotId: string): void {
    const bk = this.bookingService.bookings().find(b => b.plotId === plotId && b.status === 'confirmed');
    if (bk) {
      this.openCancelModal(bk);
    } else {
      this.panel.set('bookings');
    }
  }

  async confirmCancelBooking(): Promise<void> {
    const bk = this.cancelTarget();
    if (!bk) return;
    this.bookingBusy.set(true);
    this.bookingError.set(null);
    const res = await this.bookingService.cancelBooking(bk.bookingId);
    this.bookingBusy.set(false);
    if (!res.ok) {
      this.bookingError.set(res.error);
      return;
    }
    this.cancelReceipt.set({
      bookingId: bk.bookingId,
      plotNo: bk.plotNo,
      refundId: res.refundId,
      breakdown: res.breakdown
    });
    this.showToast(`Booking ${bk.bookingId} cancelled · Plot ${bk.plotNo} is now Available`);
  }

  paymentMethodLabel(id: PaymentMethodId): string {
    return PAYMENT_METHODS.find(m => m.id === id)?.label ?? id;
  }

  showToast(msg: string, ms = 2600): void {
    this.toast.set(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), ms);
  }

  compassStyle = computed(() => `rotate(${-this.heading()}deg)`);
  compassBearing = computed(() => {
    const deg = ((Math.round(this.heading()) % 360) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(deg / 45) % 8];
    return { deg, cardinal };
  });

  // ───────────────────────────── keyboard ─────────────────────────────

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen.set(!!document.fullscreenElement);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.key === 'Escape') (e.target as HTMLElement).blur();
      return;
    }
    if (e.key === 'Escape') {
      if (this.lightbox() !== null) this.lightbox.set(null);
      else if (this.panel()) this.panel.set(null);
      else if (this.measuring()) this.toggleMeasure();
      else this.selectPlot(null, false);
    } else if (e.key === '/') {
      e.preventDefault();
      this.searchInput()?.nativeElement.focus();
    } else if (this.lightbox() !== null && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      this.stepLightbox(e.key === 'ArrowRight' ? 1 : -1);
    } else if (this.selectedId() && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      this.stepPlot(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.key.toLowerCase() === 'h') {
      this.home();
    } else if (e.key === '3') {
      this.toggle3D();
    }
  }
}
