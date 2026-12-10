/// <reference types="google.maps" />
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { ColorMode, PlotStatus, SiteProject } from '../data/site-explorer.models';
import { SiteScene } from './site-scene';

/**
 * SiteMapEngine — renders the plotted layout with Three.js either
 *  (a) inside Google Maps through `WebGLOverlayView` (shared WebGL context, camera synced
 *      by `transformer.fromLatLngAltitude`), or
 *  (b) standalone with MapControls over stitched Esri World Imagery satellite tiles
 *      (used automatically when no Google Maps API key is configured / it fails).
 */

export type MapType = 'satellite' | 'hybrid' | 'roadmap';
export type EngineMode = 'google' | 'fallback';

export interface ViewState {
  heading: number;
  tilt: number;
  zoom: number;
}

export interface CameraTarget {
  x: number;
  y: number;
  zoom: number;
  tilt: number;
  heading: number;
}

export interface MeasureState {
  points: number;
  segments: number[];
  total: number;
}

export interface EngineOptions {
  apiKey?: string;
  mapId?: string;
  onPlotClick: (id: string | null) => void;
  onPlotHover: (id: string | null, clientX: number, clientY: number) => void;
  onView: (v: ViewState) => void;
  onMeasure: (m: MeasureState) => void;
  onProjectActivate?: (projectId: string) => void;
  onPoiClick?: (poiId: string) => void;
  onGoogleError?: (message: string) => void;
}

interface Driver {
  init(): Promise<void>;
  viewProjection(out: THREE.Matrix4): THREE.Matrix4;
  setRay(ndc: THREE.Vector2, raycaster: THREE.Raycaster): void;
  getCamera(): CameraTarget;
  setCamera(t: CameraTarget): void;
  requestRender(): void;
  setMapType(t: MapType): void;
  viewport(): { w: number; h: number };
  dispose(): void;
}

const EARTH_M_PER_DEG = 111320;
const MPP_Z0 = 156543.03392;
const LAYOUT_ZOOM_THRESHOLD = 16.0;

// ───────────────────────────── Google Maps loader ─────────────────────────────

let gmapsPromise: Promise<void> | null = null;
function loadGoogleMaps(apiKey: string): Promise<void> {
  const w = window as any;
  if (w.google?.maps?.importLibrary) return Promise.resolve();
  if (gmapsPromise) return gmapsPromise;
  gmapsPromise = new Promise<void>((resolve, reject) => {
    const cb = '__sxGoogleMapsReady';
    w[cb] = () => resolve();
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async&callback=${cb}`;
    s.async = true;
    s.onerror = () => {
      gmapsPromise = null;
      reject(new Error('Could not load the Google Maps script (network / blocked).'));
    };
    document.head.appendChild(s);
  });
  return gmapsPromise;
}

// ───────────────────────────── Engine ─────────────────────────────

export class SiteMapEngine {
  mode: EngineMode = 'fallback';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 40000);
  readonly worldOrigin: { lat: number; lng: number };
  content!: SiteScene;
  private activeProject: SiteProject;
  private lastColorMode: ColorMode = 'status';
  private lastVisibleIds: Set<string> | null = null;
  private lastDim = 0;
  private lastShowLabels = true;

  private driver!: Driver;
  private mapEl!: HTMLDivElement;
  private labelLayer!: HTMLDivElement;
  private labels = new Map<string, { el: HTMLElement; pos: THREE.Vector3 }>();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private vp = new THREE.Matrix4();
  private v4 = new THREE.Vector4();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.5);
  private tween: { from: CameraTarget; to: CameraTarget; start: number; dur: number } | null = null;
  private tweenRaf = 0;
  private hoverRaf = 0;
  private viewRaf = 0;
  private down: { x: number; y: number; t: number } | null = null;
  private hoveredId: string | null = null;
  private measureOn = false;
  private measurePts: THREE.Vector3[] = [];
  private disposed = false;
  private listeners: [string, EventListener, boolean][] = [];

  constructor(private host: HTMLElement, readonly projects: SiteProject[], activeProjectId: string, private opts: EngineOptions) {
    this.worldOrigin = projects[0].origin;
    this.activeProject = projects.find(p => p.id === activeProjectId) ?? projects[0];
    this.mountProjectScene(this.activeProject);
  }

  get project(): SiteProject {
    return this.activeProject;
  }

  private mountProjectScene(proj: SiteProject): void {
    if (this.content) {
      this.scene.remove(this.content.root);
      this.content.dispose();
    }
    this.activeProject = proj;
    this.content = new SiteScene(proj);
    const off = this.latLngToWorld(proj.origin.lat, proj.origin.lng);
    this.content.root.position.set(off.x, off.y, 0);
    this.scene.add(this.content.root);
    this.content.applyStyle({ colorMode: this.lastColorMode, visible: this.lastVisibleIds });
    this.content.setDim(this.lastDim);
    this.content.setLayer('labels', this.lastShowLabels);
  }

  // ── lifecycle ──

  async init(): Promise<{ mode: EngineMode; error?: string }> {
    this.mapEl = document.createElement('div');
    this.mapEl.className = 'sx-map-surface';
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'sx-label-layer';
    this.host.append(this.mapEl, this.labelLayer);
    this.bindPointer();

    let error: string | undefined;
    if (this.opts.apiKey) {
      try {
        const g = new GoogleDriver(this, this.mapEl, this.opts.apiKey, this.opts.mapId || 'DEMO_MAP_ID', msg => this.opts.onGoogleError?.(msg));
        await g.init();
        this.driver = g;
        this.mode = 'google';
      } catch (e: any) {
        error = e?.message ?? String(e);
        this.mapEl.innerHTML = '';
      }
    }
    if (!this.driver) {
      const f = new FallbackDriver(this, this.mapEl);
      await f.init();
      this.driver = f;
      this.mode = 'fallback';
    }
    this.driver.setCamera(this.homeTarget(false));
    this.refreshPoiMarkers();
    this.emitView();
    return { mode: this.mode, error };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.tweenRaf);
    for (const [type, fn, cap] of this.listeners) this.host.removeEventListener(type, fn, cap);
    this.driver?.dispose();
    this.content.dispose();
    this.host.innerHTML = '';
  }

  // ── called by drivers ──

  /** Per-frame update before render; returns true when continuous redraw is needed. */
  frame(time: number): boolean {
    return this.content.tick(time) || !!this.tween;
  }

  afterRender(): void {
    this.updateLabels();
  }

  emitView(): void {
    if (this.viewRaf || !this.driver) return;
    this.viewRaf = requestAnimationFrame(() => {
      this.viewRaf = 0;
      const c = this.driver.getCamera();
      const showLayout = c.zoom >= LAYOUT_ZOOM_THRESHOLD;

      // Auto-switch active project if user pans & zooms closely into another project.
      if (showLayout && !this.tween) {
        for (const p of this.projects) {
          if (p.id === this.activeProject.id) continue;
          const pos = this.latLngToWorld(p.origin.lat, p.origin.lng);
          if (Math.hypot(c.x - pos.x, c.y - pos.y) < 220) {
            this.setActiveProject(p.id, false);
            this.opts.onProjectActivate?.(p.id);
            break;
          }
        }
      }

      if (this.content.root.visible !== showLayout) {
        this.content.root.visible = showLayout;
        if (!showLayout) {
          this.hoveredId = null;
          this.host.style.cursor = '';
          this.opts.onPlotHover(null, 0, 0);
        }
        this.driver.requestRender();
      }

      this.content.setZoom(c.zoom);
      this.syncPoiVisibility(showLayout, c.zoom >= 13.5);
      this.syncProjectPins(showLayout);
      this.opts.onView({ heading: c.heading, tilt: c.tilt, zoom: c.zoom });
    });
  }

  private getPoiIllustrationSvg(category: string, icon: string): string {
    switch (category) {
      case 'school':
        return `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
          <rect x="6" y="14" width="36" height="19" rx="2" fill="#e2b488" stroke="#3d2b1f" stroke-width="1.5"/>
          <polygon points="4,15 24,4 44,15" fill="#c2410c" stroke="#3d2b1f" stroke-width="1.5"/>
          <rect x="20" y="21" width="8" height="12" rx="1" fill="#3d2b1f"/>
          <rect x="10" y="19" width="6" height="5" fill="#faf6ee" stroke="#3d2b1f" stroke-width="1"/>
          <rect x="32" y="19" width="6" height="5" fill="#faf6ee" stroke="#3d2b1f" stroke-width="1"/>
          <circle cx="24" cy="11" r="2.2" fill="#eedb72"/>
        </svg>`;
      case 'college':
        return `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
          <rect x="5" y="16" width="38" height="17" rx="2" fill="#ede9fe" stroke="#3d2b1f" stroke-width="1.5"/>
          <polygon points="3,16 24,5 45,16" fill="#5b21b6" stroke="#3d2b1f" stroke-width="1.5"/>
          <rect x="11" y="18" width="4" height="13" fill="#c4b5fd"/>
          <rect x="22" y="18" width="4" height="13" fill="#c4b5fd"/>
          <rect x="33" y="18" width="4" height="13" fill="#c4b5fd"/>
          <rect x="2" y="32" width="44" height="3" rx="1" fill="#3d2b1f"/>
        </svg>`;
      case 'hospital':
        return `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
          <rect x="8" y="8" width="32" height="25" rx="3" fill="#ffffff" stroke="#3d2b1f" stroke-width="1.5"/>
          <rect x="21" y="12" width="6" height="12" rx="1" fill="#dc2626"/>
          <rect x="18" y="15" width="12" height="6" rx="1" fill="#dc2626"/>
          <rect x="19" y="26" width="10" height="7" fill="#93c5fd" stroke="#3d2b1f" stroke-width="1"/>
        </svg>`;
      case 'transit':
        return `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
          <rect x="9" y="7" width="30" height="22" rx="4" fill="#0f766e" stroke="#3d2b1f" stroke-width="1.5"/>
          <rect x="13" y="11" width="22" height="9" rx="1.5" fill="#ccfbf1"/>
          <circle cx="15" cy="24" r="2.2" fill="#eedb72"/>
          <circle cx="33" cy="24" r="2.2" fill="#eedb72"/>
          <rect x="13" y="29" width="4" height="4" rx="1" fill="#3d2b1f"/>
          <rect x="31" y="29" width="4" height="4" rx="1" fill="#3d2b1f"/>
        </svg>`;
      case 'highway':
        return `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
          <path d="M16 33 L21 6 L27 6 L32 33 Z" fill="#334155" stroke="#3d2b1f" stroke-width="1.5"/>
          <line x1="24" y1="9" x2="24" y2="30" stroke="#eedb72" stroke-width="2" stroke-dasharray="4 3"/>
        </svg>`;
      default:
        return icon === 'temple_hindu'
          ? `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
              <polygon points="24,3 14,16 34,16" fill="#d97706" stroke="#3d2b1f" stroke-width="1.5"/>
              <rect x="12" y="16" width="24" height="17" fill="#fde68a" stroke="#3d2b1f" stroke-width="1.5"/>
              <rect x="20" y="23" width="8" height="10" fill="#3d2b1f"/>
            </svg>`
          : `<svg class="sx-pin-illus" viewBox="0 0 48 36" width="38" height="28" aria-hidden="true">
              <rect x="8" y="12" width="32" height="21" rx="3" fill="#d1fae5" stroke="#3d2b1f" stroke-width="1.5"/>
              <polygon points="6,13 24,5 42,13" fill="#047857" stroke="#3d2b1f" stroke-width="1.5"/>
              <rect x="19" y="21" width="10" height="12" fill="#3d2b1f"/>
            </svg>`;
    }
  }

  private refreshPoiMarkers(): void {
    for (const key of [...this.labels.keys()]) {
      if (key.startsWith('poi-mark-') || key === 'site-origin-pin') this.removeLabel(key);
    }
    const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);

    // "Our Project" Gold Pill Pin at the layout center (matching reference)
    this.setLabel(
      'site-origin-pin',
      new THREE.Vector3(off.x, off.y + 18, 2.2),
      `<div class="sx-our-project-pin">` +
        `<span class="sx-op-dot"><span class="material-symbols-outlined">location_on</span></span>` +
        `<span>Our Project</span>` +
      `</div>`
    );

    for (const poi of this.activeProject.pois) {
      const key = `poi-mark-${poi.id}`;
      const estKm = +(Math.hypot(poi.offset.x, poi.offset.y) / 1000 * 1.25).toFixed(1);
      const illus = this.getPoiIllustrationSvg(poi.category, poi.icon);
      this.setLabel(
        key,
        new THREE.Vector3(off.x + poi.offset.x, off.y + poi.offset.y, 1.4),
        `<button type="button" class="sx-3d-map-pin sx-poi-cat-${poi.category}" data-poi-id="${poi.id}" data-poi-cat="${poi.category}" title="Click to calculate road route to ${poi.name}">` +
          `<span class="sx-pin-teardrop sx-cat-${poi.category}"><span class="material-symbols-outlined">${poi.icon}</span></span>` +
          illus +
          `<span class="sx-3d-pin-label"><b>${poi.name}</b><small class="sx-pin-km">(${estKm.toFixed(1)} km)</small></span>` +
        `</button>`
      );
      const entry = this.labels.get(key);
      if (entry) {
        entry.el.addEventListener('click', (e: MouseEvent) => {
          e.stopPropagation();
          this.opts.onPoiClick?.(poi.id);
        });
      }
    }
  }

  private syncPoiVisibility(showEdges: boolean, showPois: boolean = showEdges): void {
    for (const [key, entry] of this.labels) {
      if (key.startsWith('edge-')) {
        entry.el.classList.toggle('sx-hidden-lod', !showEdges);
      } else if (key.startsWith('poi-mark-')) {
        const isSelected = entry.el.classList.contains('is-selected');
        entry.el.classList.toggle('sx-hidden-lod', !showPois && !isSelected);
      }
    }
  }

  private syncProjectPins(layoutVisible: boolean): void {
    for (const proj of this.projects) {
      const key = `site-pin-${proj.id}`;
      const isCurrent = proj.id === this.activeProject.id;
      const shouldShow = !layoutVisible || !isCurrent;
      if (!shouldShow) {
        this.removeLabel(key);
        continue;
      }
      const existing = this.labels.get(key);
      if (!existing) {
        const pos = this.latLngToWorld(proj.origin.lat, proj.origin.lng);
        this.setLabel(
          key,
          new THREE.Vector3(pos.x, pos.y, 0),
          `<button type="button" class="sx-site-pin ${isCurrent ? 'is-active' : ''}" title="Fly to ${proj.name}"><span class="sx-site-pin-dot"></span><span>${proj.name}</span></button>`
        );
        const btn = this.labels.get(key)?.el.querySelector('button');
        btn?.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          this.setActiveProject(proj.id, true);
          this.opts.onProjectActivate?.(proj.id);
        });
      } else {
        const btn = existing.el.querySelector('button');
        btn?.classList.toggle('is-active', isCurrent);
      }
    }
  }

  // ── public API ──

  setActiveProject(projectId: string, fly = true): void {
    const target = this.projects.find(p => p.id === projectId);
    if (!target) return;
    if (target.id !== this.activeProject.id) {
      this.hoveredId = null;
      this.lastVisibleIds = null;
      this.mountProjectScene(target);
      for (const key of [...this.labels.keys()]) if (key.startsWith('edge-')) this.removeLabel(key);
      this.refreshPoiMarkers();
    }
    if (fly && this.driver) {
      this.flyTo(this.homeTarget(false));
    } else {
      this.driver?.requestRender();
    }
    this.emitView();
  }

  showAllProjects(): void {
    if (!this.driver || !this.projects.length) return;
    const pts = this.projects.map(p => this.latLngToWorld(p.origin.lat, p.origin.lng));
    const xs = pts.map(p => p.x);
    const ys = pts.map(p => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 2400) * 1.38;
    this.flyTo({ x: cx, y: cy, zoom: Math.min(13.8, this.zoomForSpan(span)), tilt: 0, heading: 0 }, 1100);
  }

  setColorMode(mode: ColorMode): void {
    this.lastColorMode = mode;
    this.content.applyStyle({ colorMode: mode });
    this.driver?.requestRender();
  }

  setPlotStatuses(statuses: Record<string, PlotStatus>): void {
    this.content.setPlotStatuses(statuses);
    this.driver?.requestRender();
  }

  setVisible(ids: Set<string> | null): void {
    this.lastVisibleIds = ids;
    this.content.applyStyle({ visible: ids });
    this.driver?.requestRender();
  }

  select(id: string | null, fly = true): void {
    this.content.applyStyle({ selectedId: id });
    this.refreshEdgeLabels();
    if (id && fly) {
      const c = this.content.plotWorldCenter(id)!;
      const cur = this.driver.getCamera();
      this.flyTo({ x: c.x, y: c.y, zoom: Math.max(cur.zoom, 19.6), tilt: cur.tilt, heading: cur.heading });
    }
    this.driver?.requestRender();
  }

  home(): void {
    const cur = this.driver.getCamera();
    this.flyTo(this.homeTarget(cur.tilt > 5));
  }

  set3D(on: boolean): void {
    const cur = this.driver.getCamera();
    this.flyTo({ ...cur, tilt: on ? 55 : 0 }, 900);
  }

  resetNorth(): void {
    const cur = this.driver.getCamera();
    this.flyTo({ ...cur, heading: 0 }, 700);
  }

  rotateBy(deg: number): void {
    const cur = this.driver.getCamera();
    this.flyTo({ ...cur, heading: (cur.heading + deg + 360) % 360 }, 450);
  }

  zoomBy(delta: number): void {
    const cur = this.driver.getCamera();
    this.flyTo({ ...cur, zoom: Math.min(21.5, Math.max(3, cur.zoom + delta)) }, 350);
  }

  flyToWorld(x: number, y: number, zoom: number): void {
    const cur = this.driver.getCamera();
    this.flyTo({ ...cur, x, y, zoom });
  }

  setMapType(t: MapType): void {
    this.driver.setMapType(t);
  }

  setDim(v: number): void {
    this.lastDim = v;
    this.content.setDim(v);
    this.driver?.requestRender();
  }

  setLayer(layer: 'labels', visible: boolean): void {
    if (layer === 'labels') this.lastShowLabels = visible;
    this.content.setLayer(layer, visible);
    this.driver?.requestRender();
  }

  setMeasureMode(on: boolean): void {
    this.measureOn = on;
    this.host.classList.toggle('sx-measuring', on);
    if (!on) this.clearMeasure();
  }

  clearMeasure(): void {
    this.measurePts = [];
    this.syncMeasure();
  }

  undoMeasure(): void {
    this.measurePts.pop();
    this.syncMeasure();
  }

  setPoiCategoryFilter(filter: string): void {
    for (const [key, entry] of this.labels) {
      if (!key.startsWith('poi-mark-')) continue;
      const btn = entry.el.querySelector('[data-poi-cat]') as HTMLElement | null;
      const cat = btn?.getAttribute('data-poi-cat') || '';
      const matches =
        filter === 'all' ||
        (filter === 'other' ? !['school', 'college', 'hospital', 'transit'].includes(cat) : cat === filter);
      entry.el.classList.toggle('sx-poi-dimmed', !matches);
    }
  }

  clearPoiRoute(selectedPoiId: string | null = null): void {
    for (const [key, entry] of this.labels) {
      if (key.startsWith('poi-mark-')) {
        entry.el.classList.toggle('is-selected', !!selectedPoiId && key === `poi-mark-${selectedPoiId}`);
      }
    }
    this.content.setPoiLine(null);
    this.removeLabel('poi-active');
    this.driver.requestRender();
  }

  showPoi(poi: { id: string; name: string; category?: string; icon: string; offset: { x: number; y: number }; distanceKm: number; driveMins?: number; distanceText?: string; routeOffsets?: { x: number; y: number }[] } | null): void {
    for (const [key, entry] of this.labels) {
      if (key.startsWith('poi-mark-')) {
        entry.el.classList.toggle('is-selected', !!poi && key === `poi-mark-${poi.id}`);
      }
    }

    if (!poi) {
      this.content.setPoiLine(null);
      this.removeLabel('poi-active');
      this.driver.requestRender();
      return;
    }

    // Never draw a straight line before real road routeOffsets arrive
    if (!poi.routeOffsets || poi.routeOffsets.length < 2) {
      this.content.setPoiLine(null);
      this.removeLabel('poi-active');
      this.driver.requestRender();
      return;
    }

    const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
    const routePts = poi.routeOffsets.map(pt => new THREE.Vector3(pt.x, pt.y, 0));
    this.content.setPoiLine(routePts);

    const distLabel = poi.distanceText || `${poi.distanceKm.toFixed(1)} km`;
    const minsLabel = poi.driveMins ? `${poi.driveMins} min drive` : '';

    // Update the pin's (X.X km) label with the exact calculated road distance
    const pinEntry = this.labels.get(`poi-mark-${poi.id}`);
    const kmEl = pinEntry?.el.querySelector('.sx-pin-km');
    if (kmEl) {
      kmEl.textContent = `(${distLabel})`;
    }

    const midPt = routePts[Math.floor(routePts.length / 2)];
    const labelX = off.x + midPt.x;
    const labelY = off.y + midPt.y;
    this.setLabel(
      'poi-active',
      new THREE.Vector3(labelX, labelY, 1.8),
      `<div class="sx-poi-pin">
        <span class="sx-3d-pin-badge sx-cat-${poi.category || 'school'}"><span class="material-symbols-outlined">${poi.icon}</span></span>
        <div class="sx-poi-pin-txt">
          <b>${poi.name}</b>
          <small>${distLabel}${minsLabel ? ' · ' + minsLabel : ''}</small>
        </div>
      </div>`
    );

    const distMeters = Math.hypot(poi.offset.x, poi.offset.y);
    const cur = this.driver.getCamera();
    this.flyTo({
      x: off.x + poi.offset.x * 0.5,
      y: off.y + poi.offset.y * 0.5,
      zoom: this.zoomForSpan(Math.max(distMeters * 1.45, 550)),
      tilt: 38,
      heading: cur.heading
    }, 1100);
    this.driver.requestRender();
  }

  showUser(lat: number, lng: number): number {
    const p = this.latLngToWorld(lat, lng);
    const dist = Math.hypot(p.x, p.y);
    this.setLabel('user', new THREE.Vector3(p.x, p.y, 0), `<div class="sx-user-dot"></div>`);
    if (dist < 25000) {
      const cur = this.driver.getCamera();
      this.flyTo({ x: p.x / 2, y: p.y / 2, zoom: this.zoomForSpan(Math.max(dist * 1.6, 500)), tilt: 0, heading: cur.heading }, 1400);
    }
    return dist;
  }

  latLngToWorld(lat: number, lng: number): { x: number; y: number } {
    const o = this.worldOrigin;
    return {
      x: (lng - o.lng) * EARTH_M_PER_DEG * Math.cos((o.lat * Math.PI) / 180),
      y: (lat - o.lat) * EARTH_M_PER_DEG
    };
  }

  worldToLatLng(x: number, y: number): { lat: number; lng: number } {
    const o = this.worldOrigin;
    return {
      lat: o.lat + y / EARTH_M_PER_DEG,
      lng: o.lng + x / (EARTH_M_PER_DEG * Math.cos((o.lat * Math.PI) / 180))
    };
  }

  /** Map zoom ↔ metres-per-pixel at the site latitude. */
  metersPerPixel(zoom: number): number {
    return (MPP_Z0 * Math.cos((this.worldOrigin.lat * Math.PI) / 180)) / Math.pow(2, zoom);
  }

  zoomForSpan(meters: number): number {
    const { w, h } = this.driver?.viewport() ?? { w: 1200, h: 800 };
    const px = Math.max(320, Math.min(w, h));
    const mpp = meters / px;
    return Math.log2((MPP_Z0 * Math.cos((this.worldOrigin.lat * Math.PI) / 180)) / mpp);
  }

  // ── internals ──

  private homeTarget(tilted: boolean): CameraTarget {
    const b = this.activeProject.bounds;
    const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
    const span = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) * (tilted ? 0.9 : 1.05);
    return {
      x: off.x,
      y: off.y + (tilted ? -25 : 0),
      zoom: this.zoomForSpan(span),
      tilt: tilted ? 52 : 0,
      heading: (360 - this.activeProject.rotationDeg) % 360
    };
  }

  flyTo(to: CameraTarget, dur = 1100): void {
    if (!this.driver) return;
    cancelAnimationFrame(this.tweenRaf);
    const from = this.driver.getCamera();
    let dh = ((to.heading - from.heading + 540) % 360) - 180;
    this.tween = { from, to: { ...to, heading: from.heading + dh }, start: performance.now(), dur };
    const step = () => {
      if (!this.tween || this.disposed) return;
      const { from: f, to: t, start, dur: d } = this.tween;
      const k = Math.min(1, (performance.now() - start) / d);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const lerp = (a: number, b: number) => a + (b - a) * e;
      this.driver.setCamera({
        x: lerp(f.x, t.x),
        y: lerp(f.y, t.y),
        zoom: lerp(f.zoom, t.zoom),
        tilt: lerp(f.tilt, t.tilt),
        heading: (lerp(f.heading, t.heading) + 360) % 360
      });
      if (k < 1) this.tweenRaf = requestAnimationFrame(step);
      else this.tween = null;
      this.emitView();
    };
    this.tweenRaf = requestAnimationFrame(step);
  }

  private stopTween(): void {
    cancelAnimationFrame(this.tweenRaf);
    this.tween = null;
  }

  private on(type: string, fn: (e: any) => void, capture = true): void {
    this.host.addEventListener(type, fn, capture);
    this.listeners.push([type, fn, capture]);
  }

  private bindPointer(): void {
    const isPinTarget = (e: Event) => !!(e.target as HTMLElement | null)?.closest('.sx-site-pin');
    this.on('pointerdown', (e: PointerEvent) => {
      if (isPinTarget(e)) return;
      this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.stopTween();
    });
    this.on('pointerup', (e: PointerEvent) => {
      if (isPinTarget(e)) return;
      const d = this.down;
      this.down = null;
      if (!d || e.button > 0) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 700) return;
      this.handleClick(e.clientX, e.clientY);
    });
    this.on('pointermove', (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      if (this.hoverRaf) return;
      const { clientX, clientY } = e;
      this.hoverRaf = requestAnimationFrame(() => {
        this.hoverRaf = 0;
        const id = this.measureOn ? null : this.pick(clientX, clientY);
        if (id !== this.hoveredId) {
          this.hoveredId = id;
          this.content.applyStyle({ hoveredId: id });
          this.host.style.cursor = id ? 'pointer' : '';
          this.driver?.requestRender();
        }
        this.opts.onPlotHover(id, clientX, clientY);
      });
    });
    this.on('pointerleave', () => {
      if (this.hoveredId) {
        this.hoveredId = null;
        this.content.applyStyle({ hoveredId: null });
        this.driver?.requestRender();
      }
      this.opts.onPlotHover(null, 0, 0);
    }, false);
  }

  private setNdc(clientX: number, clientY: number): void {
    const r = this.host.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.scene.updateMatrixWorld();
    this.driver.setRay(this.ndc, this.raycaster);
  }

  private pick(clientX: number, clientY: number): string | null {
    if (!this.driver || !this.content.root.visible) return null;
    this.setNdc(clientX, clientY);
    const hit = this.raycaster.intersectObjects(this.content.plotMeshes, false)[0];
    return (hit?.object.userData['plotId'] as string) ?? null;
  }

  private handleClick(clientX: number, clientY: number): void {
    if (!this.driver) return;
    if (this.measureOn) {
      this.setNdc(clientX, clientY);
      const p = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.groundPlane, p)) {
        this.measurePts.push(p);
        this.syncMeasure();
      }
      return;
    }
    this.opts.onPlotClick(this.pick(clientX, clientY));
  }

  private syncMeasure(): void {
    this.content.setMeasurePoints(this.measurePts);
    for (const key of [...this.labels.keys()]) if (key.startsWith('m-')) this.removeLabel(key);
    const segments: number[] = [];
    for (let i = 1; i < this.measurePts.length; i++) {
      const a = this.measurePts[i - 1];
      const b = this.measurePts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      segments.push(len);
      const mid = a.clone().lerp(b, 0.5);
      this.setLabel(`m-${i}`, mid, `<div class="sx-measure-tag">${len.toFixed(2)} m <small>${(len * 3.28084).toFixed(1)} ft</small></div>`);
    }
    const total = segments.reduce((s, v) => s + v, 0);
    if (segments.length > 1) {
      this.setLabel('m-total', this.measurePts[this.measurePts.length - 1], `<div class="sx-measure-tag sx-total">Total ${total.toFixed(2)} m</div>`);
    }
    this.opts.onMeasure({ points: this.measurePts.length, segments, total });
    this.driver?.requestRender();
  }

  private refreshEdgeLabels(): void {
    for (const key of [...this.labels.keys()]) if (key.startsWith('edge')) this.removeLabel(key);
    this.content.selectedEdgeAnchors().forEach((a, i) => this.setLabel(`edge-${i}`, a.pos, `<div class="sx-edge-tag">${a.text}</div>`));
  }

  private setLabel(key: string, pos: THREE.Vector3, html: string): void {
    let entry = this.labels.get(key);
    if (!entry) {
      const el = document.createElement('div');
      el.className = 'sx-html-label';
      this.labelLayer.appendChild(el);
      entry = { el, pos };
      this.labels.set(key, entry);
    }
    entry.pos = pos;
    entry.el.innerHTML = html;
    this.updateLabels();
  }

  private removeLabel(key: string): void {
    const e = this.labels.get(key);
    if (e) {
      e.el.remove();
      this.labels.delete(key);
    }
  }

  private updateLabels(): void {
    if (!this.driver || !this.labels.size) return;
    const { w, h } = this.driver.viewport();
    this.driver.viewProjection(this.vp);
    for (const { el, pos } of this.labels.values()) {
      this.v4.set(pos.x, pos.y, pos.z, 1).applyMatrix4(this.vp);
      if (this.v4.w <= 0) {
        el.style.display = 'none';
        continue;
      }
      const x = ((this.v4.x / this.v4.w + 1) / 2) * w;
      const y = ((1 - this.v4.y / this.v4.w) / 2) * h;
      if (x < -200 || y < -200 || x > w + 200 || y > h + 200) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }
}

// ───────────────────────────── Google driver ─────────────────────────────

class GoogleDriver implements Driver {
  private map!: google.maps.Map;
  private overlay!: google.maps.WebGLOverlayView;
  private renderer: THREE.WebGLRenderer | null = null;
  private inv = new THREE.Matrix4();

  constructor(
    private engine: SiteMapEngine,
    private el: HTMLDivElement,
    private apiKey: string,
    private mapId: string,
    private onError: (msg: string) => void
  ) {}

  async init(): Promise<void> {
    (window as any).gm_authFailure = () => this.onError('Google Maps rejected the API key (check billing, referrer restrictions and that "Maps JavaScript API" is enabled).');
    await loadGoogleMaps(this.apiKey);
    const { Map, RenderingType } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
    const o = this.engine.worldOrigin;
    this.map = new Map(this.el, {
      center: o,
      zoom: 17,
      tilt: 0,
      heading: 0,
      mapId: this.mapId,
      mapTypeId: 'hybrid',
      renderingType: RenderingType.VECTOR,
      disableDefaultUI: true,
      gestureHandling: 'greedy',
      clickableIcons: false,
      keyboardShortcuts: false,
      isFractionalZoomEnabled: true,
      backgroundColor: '#0b0f14',
      maxZoom: 22,
      minZoom: 3
    });

    const overlay = new google.maps.WebGLOverlayView();
    const camera = this.engine.camera;
    camera.matrixAutoUpdate = false;
    camera.matrixWorldAutoUpdate = false;
    overlay.onAdd = () => {};
    overlay.onContextRestored = ({ gl }) => {
      this.renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, ...gl.getContextAttributes() });
      this.renderer.autoClear = false;
    };
    overlay.onContextLost = () => {
      this.renderer?.dispose();
      this.renderer = null;
    };
    overlay.onDraw = ({ transformer }) => {
      if (!this.renderer) return;
      const m = transformer.fromLatLngAltitude({ lat: o.lat, lng: o.lng, altitude: 0 });
      camera.projectionMatrix.fromArray(m);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      const animating = this.engine.frame(performance.now());
      this.renderer.clearDepth();
      this.renderer.render(this.engine.scene, camera);
      this.renderer.resetState();
      this.engine.afterRender();
      if (animating) overlay.requestRedraw();
    };
    overlay.setMap(this.map);
    this.overlay = overlay;

    for (const evt of ['heading_changed', 'tilt_changed', 'zoom_changed', 'center_changed']) {
      this.map.addListener(evt, () => this.engine.emitView());
    }

    await new Promise<void>(resolve => {
      const t = setTimeout(resolve, 4000);
      google.maps.event.addListenerOnce(this.map, 'tilesloaded', () => {
        clearTimeout(t);
        resolve();
      });
    });
    if (this.map.getRenderingType && this.map.getRenderingType() === RenderingType.RASTER) {
      this.onError('Map loaded in raster mode — tilt/rotation and the 3D overlay need a vector Map ID and WebGL.');
    }
  }

  viewProjection(out: THREE.Matrix4): THREE.Matrix4 {
    return out.copy(this.engine.camera.projectionMatrix);
  }

  setRay(ndc: THREE.Vector2, raycaster: THREE.Raycaster): void {
    this.inv.copy(this.engine.camera.projectionMatrix).invert();
    raycaster.ray.origin.set(ndc.x, ndc.y, 0).applyMatrix4(this.inv);
    raycaster.ray.direction.set(ndc.x, ndc.y, 0.5).applyMatrix4(this.inv).sub(raycaster.ray.origin).normalize();
  }

  getCamera(): CameraTarget {
    const c = this.map.getCenter()!;
    const p = this.engine.latLngToWorld(c.lat(), c.lng());
    return { x: p.x, y: p.y, zoom: this.map.getZoom() ?? 17, tilt: this.map.getTilt() ?? 0, heading: this.map.getHeading() ?? 0 };
  }

  setCamera(t: CameraTarget): void {
    this.map.moveCamera({ center: this.engine.worldToLatLng(t.x, t.y), zoom: t.zoom, tilt: t.tilt, heading: t.heading });
  }

  requestRender(): void {
    this.overlay?.requestRedraw();
  }

  setMapType(t: MapType): void {
    this.map.setMapTypeId(t);
  }

  viewport(): { w: number; h: number } {
    return { w: this.el.clientWidth || 1, h: this.el.clientHeight || 1 };
  }

  dispose(): void {
    this.overlay?.setMap(null);
    this.renderer?.dispose();
    google.maps.event.clearInstanceListeners(this.map);
  }
}

// ───────────────────────────── Fallback (no key) driver ─────────────────────────────

class FallbackDriver implements Driver {
  private renderer!: THREE.WebGLRenderer;
  private controls!: MapControls;
  private raf = 0;
  private ro?: ResizeObserver;
  private imagery = new THREE.Group();
  private tiles = new Map<string, { mesh: THREE.Mesh; lastUsed: number }>();
  private tileTimer: any = null;
  private tileTick = 0;
  private dirty = true;
  private tmp = new THREE.Vector3();

  constructor(private engine: SiteMapEngine, private el: HTMLDivElement) {}

  async init(): Promise<void> {
    const cam = this.engine.camera;
    cam.matrixAutoUpdate = true;
    cam.matrixWorldAutoUpdate = true;
    cam.fov = 40;
    cam.near = 1;
    cam.far = 200000;
    cam.up.set(0, 0, 1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.el.appendChild(this.renderer.domElement);

    const scene = this.engine.scene;
    scene.background = new THREE.Color(0x0b0f14);
    scene.add(this.imagery);

    this.controls = new MapControls(cam, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(67.5);
    this.controls.minDistance = 20;
    this.controls.maxDistance = 9_000_000;
    this.controls.zoomSpeed = 1.25;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => {
      this.updateClipPlanes();
      this.dirty = true;
      this.engine.emitView();
      this.scheduleTiles();
    });

    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el);

    this.seedBaseTiles();
    this.updateTiles();

    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      this.controls.update();
      const animating = this.engine.frame(t);
      if (!this.dirty && !animating) return;
      this.dirty = false;
      this.renderer.render(scene, cam);
      this.engine.afterRender();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private resize(): void {
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.engine.camera.aspect = w / h;
    this.engine.camera.updateProjectionMatrix();
    this.dirty = true;
    this.scheduleTiles();
  }

  private updateClipPlanes(): void {
    const cam = this.engine.camera;
    const d = cam.position.distanceTo(this.controls.target);
    const nextNear = Math.max(0.5, d * 0.002);
    const nextFar = Math.max(50000, d * 12);
    if (Math.abs(cam.near - nextNear) / cam.near > 0.25 || Math.abs(cam.far - nextFar) / cam.far > 0.25) {
      cam.near = nextNear;
      cam.far = nextFar;
      cam.updateProjectionMatrix();
    }
  }

  private toTile(lat: number, lng: number, z: number): { x: number; y: number } {
    const n = 2 ** z;
    const x = ((lng + 180) / 360) * n;
    const rad = (lat * Math.PI) / 180;
    const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    return { x, y };
  }

  private fromTile(x: number, y: number, z: number): { lat: number; lng: number } {
    const n = 2 ** z;
    const lng = (x / n) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    return { lat, lng };
  }

  private seedBaseTiles(): void {
    const { lat, lng } = this.engine.worldOrigin;
    const z = 4;
    const n = 2 ** z;
    const t = this.toTile(lat, lng, z);
    const cx = Math.floor(t.x);
    const cy = Math.floor(t.y);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const ty = cy + dy;
        if (ty < 0 || ty >= n) continue;
        const tx = ((cx + dx) % n + n) % n;
        this.ensureTile(z, tx, ty);
      }
    }
  }

  private scheduleTiles(): void {
    if (this.tileTimer) return;
    this.tileTimer = setTimeout(() => {
      this.tileTimer = null;
      this.updateTiles();
    }, 80);
  }

  private updateTiles(): void {
    const camState = this.getCamera();
    const tz = Math.max(3, Math.min(18, Math.round(camState.zoom)));
    const center = this.engine.worldToLatLng(camState.x, camState.y);
    const clampedLat = Math.max(-82, Math.min(82, center.lat));
    const { w, h } = this.viewport();
    const rx = Math.min(4, Math.ceil((w / 256) * 0.85) + 1);
    const ry = Math.min(4, Math.ceil((h / 256) * 0.85) + 1);

    const requestAround = (z: number, radX: number, radY: number) => {
      const n = 2 ** z;
      const t = this.toTile(clampedLat, center.lng, z);
      const cx = Math.floor(t.x);
      const cy = Math.floor(t.y);
      for (let dx = -radX; dx <= radX; dx++) {
        for (let dy = -radY; dy <= radY; dy++) {
          const ty = cy + dy;
          if (ty < 0 || ty >= n) continue;
          const tx = ((cx + dx) % n + n) % n;
          this.ensureTile(z, tx, ty);
        }
      }
    };

    requestAround(tz, rx, ry);
    if (tz > 3) requestAround(Math.max(3, tz - 2), 1, 1);
    this.evictTiles();
  }

  private ensureTile(z: number, tx: number, ty: number): void {
    const key = `${z}/${tx}/${ty}`;
    const existing = this.tiles.get(key);
    if (existing) {
      existing.lastUsed = ++this.tileTick;
      return;
    }

    const nw = this.fromTile(tx, ty, z);
    const se = this.fromTile(tx + 1, ty + 1, z);
    const a = this.engine.latLngToWorld(nw.lat, nw.lng);
    const b = this.engine.latLngToWorld(se.lat, se.lng);

    const mat = new THREE.MeshBasicMaterial({ color: 0x161c24, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry((b.x - a.x) * 1.004, (a.y - b.y) * 1.004), mat);
    mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, -0.04 * (19 - z) - 0.15);
    mesh.renderOrder = -40 + z;
    this.imagery.add(mesh);
    this.tiles.set(key, { mesh, lastUsed: ++this.tileTick });

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!this.tiles.has(key)) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      mat.color.setHex(0xffffff);
      mat.map = tex;
      mat.needsUpdate = true;
      this.dirty = true;
    };
    img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
  }

  private evictTiles(): void {
    const MAX_TILES = 150;
    if (this.tiles.size <= MAX_TILES) return;
    const entries = [...this.tiles.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    const removeCount = this.tiles.size - MAX_TILES;
    for (let i = 0; i < removeCount; i++) {
      const [key, entry] = entries[i];
      if (key.startsWith('4/')) continue; // keep coarse base tiles
      this.imagery.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      const mat = entry.mesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.tiles.delete(key);
    }
  }

  private zoomToDistance(zoom: number): number {
    const h = this.el.clientHeight || 800;
    const visible = this.engine.metersPerPixel(zoom) * h;
    return visible / 2 / Math.tan(THREE.MathUtils.degToRad(this.engine.camera.fov / 2));
  }

  private distanceToZoom(d: number): number {
    const h = this.el.clientHeight || 800;
    const mpp = (2 * d * Math.tan(THREE.MathUtils.degToRad(this.engine.camera.fov / 2))) / h;
    return Math.log2(this.engine.metersPerPixel(0) / mpp);
  }

  viewProjection(out: THREE.Matrix4): THREE.Matrix4 {
    const cam = this.engine.camera;
    cam.updateMatrixWorld();
    return out.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }

  setRay(ndc: THREE.Vector2, raycaster: THREE.Raycaster): void {
    raycaster.setFromCamera(ndc, this.engine.camera);
  }

  getCamera(): CameraTarget {
    const cam = this.engine.camera;
    const target = this.controls.target;
    const off = this.tmp.copy(cam.position).sub(target);
    const d = off.length();
    const tilt = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(off.z / d, -1, 1)));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const heading = (THREE.MathUtils.radToDeg(Math.atan2(up.x, up.y)) + 360) % 360;
    return { x: target.x, y: target.y, zoom: this.distanceToZoom(d), tilt, heading };
  }

  setCamera(t: CameraTarget): void {
    const cam = this.engine.camera;
    const d = this.zoomToDistance(t.zoom);
    const tilt = THREE.MathUtils.degToRad(Math.max(0.15, t.tilt));
    const h = THREE.MathUtils.degToRad(t.heading);
    const fx = Math.sin(h);
    const fy = Math.cos(h);
    this.controls.target.set(t.x, t.y, 0);
    cam.position.set(t.x - fx * Math.sin(tilt) * d, t.y - fy * Math.sin(tilt) * d, Math.cos(tilt) * d);
    cam.lookAt(this.controls.target);
    this.controls.update();
    this.updateClipPlanes();
    this.dirty = true;
    this.scheduleTiles();
  }

  requestRender(): void {
    this.dirty = true;
  }

  setMapType(_t: MapType): void {
    /* Esri imagery only in fallback mode. */
  }

  viewport(): { w: number; h: number } {
    return { w: this.el.clientWidth || 1, h: this.el.clientHeight || 1 };
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.tileTimer);
    this.ro?.disconnect();
    this.controls?.dispose();
    for (const { mesh } of this.tiles.values()) {
      mesh.geometry.dispose();
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.tiles.clear();
    this.renderer?.dispose();
    this.engine.scene.remove(this.imagery);
  }
}
