/// <reference types="google.maps" />
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { ColorMode, PlotStatus, SiteProject, Vec2 } from '../data/site-explorer.models';
import { SiteScene, SurroundingRoad } from './site-scene';

/**
 * SiteMapEngine — renders the plotted layout with Three.js either
 *  (a) inside Google Maps through `WebGLOverlayView` (shared WebGL context, camera synced
 *      by `transformer.fromLatLngAltitude`), or
 *  (b) standalone with MapControls over stitched Esri World Imagery satellite tiles
 *      (used automatically when no Google Maps API key is configured / it fails).
 */

export type MapType = 'satellite' | 'hybrid' | 'roadmap' | 'warm' | 'dark';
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
  onPinDropped?: (lat: number, lng: number) => void;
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
  private viewInsets = { left: 0, right: 0, top: 0, bottom: 0 };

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
  private surroundingRoadsCache = new Map<string, SurroundingRoad[]>();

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
    void this.loadSurroundingRoads(proj);
  }

  private distOutsideBounds(p: Vec2, proj: SiteProject): number {
    const rad = (-proj.rotationDeg * Math.PI) / 180;
    const lx = p.x * Math.cos(rad) - p.y * Math.sin(rad);
    const ly = p.x * Math.sin(rad) + p.y * Math.cos(rad);
    const b = proj.bounds;
    const dx = lx < b.x0 ? b.x0 - lx : lx > b.x1 ? lx - b.x1 : 0;
    const dy = ly < b.y0 ? b.y0 - ly : ly > b.y1 ? ly - b.y1 : 0;
    return Math.hypot(dx, dy);
  }

  private async loadSurroundingRoads(proj: SiteProject): Promise<void> {
    const cached = this.surroundingRoadsCache.get(proj.id);
    if (cached) {
      this.content.setSurroundingRoads(cached);
      this.driver?.requestRender();
      return;
    }

    const b = proj.bounds;
    const maxCorner = Math.max(
      Math.hypot(b.x0, b.y0),
      Math.hypot(b.x1, b.y0),
      Math.hypot(b.x1, b.y1),
      Math.hypot(b.x0, b.y1)
    );
    const queryRadius = Math.ceil(maxCorner + 55);
    const query = `[out:json][timeout:10];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street)$"](around:${queryRadius},${proj.origin.lat},${proj.origin.lng});out body;>;out skel qt;`;

    const widthByHighway: Record<string, number> = {
      motorway: 12,
      trunk: 12,
      primary: 11,
      secondary: 9.5,
      tertiary: 8.5,
      residential: 7.0,
      unclassified: 7.0,
      service: 5.0,
      living_street: 5.0
    };

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const resp = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (!resp.ok) return;

      const data = await resp.json() as {
        elements?: Array<{ type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }>;
      };
      const elements = data?.elements ?? [];
      const cosLat = Math.cos((proj.origin.lat * Math.PI) / 180);
      const nodes = new Map<number, Vec2>();
      for (const el of elements) {
        if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
          nodes.set(el.id, {
            x: (el.lon - proj.origin.lng) * EARTH_M_PER_DEG * cosLat,
            y: (el.lat - proj.origin.lat) * 110540
          });
        }
      }

      const roads: SurroundingRoad[] = [];
      for (const el of elements) {
        if (el.type !== 'way' || !el.nodes?.length) continue;
        const hw = el.tags?.['highway'] ?? 'residential';
        const width = widthByHighway[hw] ?? 7.0;
        const rawPts = el.nodes.map(id => nodes.get(id)).filter((p): p is Vec2 => !!p);
        if (rawPts.length < 2) continue;

        // Subdivide long segments into ~4m steps for smooth 50m clipping and fade-out.
        const dense: Vec2[] = [rawPts[0]];
        for (let i = 1; i < rawPts.length; i++) {
          const a = rawPts[i - 1];
          const c = rawPts[i];
          const segLen = Math.hypot(c.x - a.x, c.y - a.y);
          const steps = Math.max(1, Math.ceil(segLen / 4));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            dense.push({ x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t });
          }
        }

        let current: Vec2[] = [];
        for (const pt of dense) {
          if (this.distOutsideBounds(pt, proj) <= 50) {
            current.push(pt);
          } else if (current.length >= 2) {
            roads.push({ points: current, width, name: el.tags?.['name'] });
            current = [];
          } else {
            current = [];
          }
        }
        if (current.length >= 2) {
          roads.push({ points: current, width, name: el.tags?.['name'] });
        }
      }

      this.surroundingRoadsCache.set(proj.id, roads);
      if (!this.disposed && this.activeProject.id === proj.id) {
        this.content.setSurroundingRoads(roads);
        this.driver?.requestRender();
      }
    } catch {
      // Silently ignore network/timeout errors when offline.
    }
  }

  // ── lifecycle ──
  private radiusKm = 5;
  private dropPinMode = false;
  private customRadiusCenter: { x: number; y: number } | null = null;

  setDropPinMode(on: boolean): void {
    this.dropPinMode = on;
    if (this.host) {
      this.host.style.cursor = on ? 'crosshair' : '';
    }
  }

  resetRadiusCenter(): void {
    this.customRadiusCenter = null;
    this.content.setRadiusCenter(0, 0);
    this.removeLabel('custom-radius-pin');
    if (this.driver) {
      this.syncRadiusLabel(this.driver.getCamera().zoom);
      this.syncProjectPins(this.content.isLayoutVisible());
      this.driver.requestRender();
    }
  }

  setRadiusKm(km: number, zoomToFit = true, durationMs = 950): void {
    this.radiusKm = km;
    this.content.setRadiusKm(km);
    if (this.driver) {
      if (zoomToFit) {
        const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
        const target: CameraTarget = {
          x: off.x,
          y: off.y,
          zoom: this.zoomForSpan(km * 2350),
          tilt: 0,
          heading: 0
        };
        if (durationMs <= 0) {
          this.driver.setCamera(target);
          this.syncRadiusLabel(target.zoom);
          this.syncProjectPins(this.content.isLayoutVisible());
          this.emitView();
        } else {
          this.syncRadiusLabel(this.driver.getCamera().zoom);
          this.flyTo(target, durationMs);
        }
      } else {
        this.syncRadiusLabel(this.driver.getCamera().zoom);
      }
      this.driver.requestRender();
    }
  }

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

      if (this.content.isLayoutVisible() !== showLayout) {
        this.content.setLayoutVisible(showLayout);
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
      this.syncRadiusLabel(c.zoom);
      this.opts.onView({ heading: c.heading, tilt: c.tilt, zoom: c.zoom });
    });
  }

  private refreshPoiMarkers(): void {
    for (const key of [...this.labels.keys()]) {
      if (key.startsWith('poi-mark-') || key === 'site-origin-pin') this.removeLabel(key);
    }
    const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);

    // "Our Project" Gold Pill Pin placed cleanly above the north edge of the layout (no plot/road overlap)
    const b = this.activeProject.bounds;
    const cx = (b.x0 + b.x1) / 2;
    const topY = b.y1 + 10;
    const rad = (this.activeProject.rotationDeg * Math.PI) / 180;
    const rx = cx * Math.cos(rad) - topY * Math.sin(rad);
    const ry = cx * Math.sin(rad) + topY * Math.cos(rad);
    const availCount = this.activeProject.plots.filter(p => p.status === 'available').length;
    const totalCount = this.activeProject.plots.length;
    this.setLabel(
      'site-origin-pin',
      new THREE.Vector3(off.x + rx, off.y + ry, 2.2),
      `<div class="sx-our-project-pin">` +
        (this.activeProject.logo
          ? `<span class="sx-site-thumb"><img class="sx-site-logo" src="${this.activeProject.logo}" alt="${this.activeProject.name}" /></span>`
          : `<span class="sx-op-badge"><span class="material-symbols-outlined">home</span></span>`) +
        `<div class="sx-op-txt">` +
          `<span class="sx-op-eyebrow">OUR PROJECT</span>` +
          `<b>${this.activeProject.name}</b>` +
          `<small>${availCount} / ${totalCount} plots available</small>` +
        `</div>` +
      `</div>`
    );

    for (const poi of this.activeProject.pois) {
      const key = `poi-mark-${poi.id}`;
      const estKm = +(Math.hypot(poi.offset.x, poi.offset.y) / 1000 * 1.25).toFixed(1);
      this.setLabel(
        key,
        new THREE.Vector3(off.x + poi.offset.x, off.y + poi.offset.y, 1.6),
        `<button type="button" class="sx-poi-map-pin sx-poi-cat-${poi.category}" data-poi-id="${poi.id}" data-poi-cat="${poi.category}" title="Click to calculate road route to ${poi.name}">` +
          `<span class="sx-poi-gold-pill">` +
            `<span class="sx-pin-circle sx-cat-${poi.category}"><span class="material-symbols-outlined">${poi.icon}</span></span>` +
            `<span class="sx-poi-pill-txt"><b>${poi.name}</b><small class="sx-pin-km">· ${estKm.toFixed(1)} km</small></span>` +
          `</span>` +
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
      } else if (key === 'site-origin-pin') {
        entry.el.classList.toggle('sx-hidden-lod', !showEdges);
      } else if (key.startsWith('poi-mark-')) {
        const isSelected = entry.el.classList.contains('is-selected');
        entry.el.classList.toggle('sx-hidden-lod', !showPois && !isSelected);
      }
    }
  }

  private miniLayoutSvg(proj: SiteProject): string {
    if (!proj.plots.length) return '';
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pl of proj.plots) {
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
    const vw = 44 - pad * 2;
    const vh = 32 - pad * 2;
    const s = Math.min(vw / w, vh / h);
    const ox = pad + (vw - w * s) / 2;
    const oy = pad + (vh - h * s) / 2;
    const polys = proj.plots.map(pl => {
      const fill = pl.status === 'available' ? '#0d9468' : pl.status === 'booked' ? '#a34949' : '#52525b';
      const pts = pl.polygon.map(pt => `${(ox + (pt.x - minX) * s).toFixed(1)},${(oy + (maxY - pt.y) * s).toFixed(1)}`).join(' ');
      return `<polygon points="${pts}" fill="${fill}" stroke="#ffffff" stroke-width="0.45"/>`;
    }).join('');
    return `<svg viewBox="0 0 44 32" class="sx-site-mini-svg" aria-hidden="true">${polys}</svg>`;
  }

  private syncRadiusLabel(zoom: number): void {
    if (zoom <= 15.0) {
      const anchor = this.customRadiusCenter ?? this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
      this.setLabel(
        'radius-5km-label',
        new THREE.Vector3(anchor.x, anchor.y + this.radiusKm * 1000, 1.5),
        `<div class="sx-radius-badge">${this.radiusKm} km radius</div>`
      );
    } else {
      this.removeLabel('radius-5km-label');
    }
  }

  private syncProjectPins(layoutVisible: boolean): void {
    const activePos = this.customRadiusCenter ?? this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
    let nearestProj: SiteProject | null = null;
    let nearestDistM = Infinity;
    const distByProj = new Map<string, number>();
    const within5Km: { proj: SiteProject; dx: number; dy: number; dist: number; angle: number }[] = [];

    for (const proj of this.projects) {
      if (proj.id === this.activeProject.id) {
        distByProj.set(proj.id, 0);
        continue;
      }
      const pos = this.latLngToWorld(proj.origin.lat, proj.origin.lng);
      const dx = pos.x - activePos.x;
      const dy = pos.y - activePos.y;
      const d = Math.hypot(dx, dy);
      distByProj.set(proj.id, d);
      if (d < nearestDistM) {
        nearestDistM = d;
        nearestProj = proj;
      }
      if (d <= this.radiusKm * 1000) {
        within5Km.push({ proj, dx, dy, dist: d, angle: Math.atan2(dy, dx) });
      }
    }

    const activeCtaKeys = new Set<string>();
    if (!layoutVisible && within5Km.length > 0 && !this.labels.has('poi-active')) {
      within5Km.sort((a, b) => a.angle - b.angle);
      const links = within5Km.map((item, idx) => {
        const archSign = idx % 2 === 0 ? 1 : -1;
        const isNearest = item.proj.id === nearestProj?.id;
        return { to: new THREE.Vector3(item.dx, item.dy, 0.2), isNearest, archSign, item };
      });
      this.content.setProjectLinks(links.map(l => ({ to: l.to, isNearest: l.isNearest, archSign: l.archSign })));

      for (const l of links) {
        const { proj, dx, dy, dist } = l.item;
        const ctaKey = `project-link-cta-${proj.id}`;
        activeCtaKeys.add(ctaKey);
        const arch = Math.min(dist * 0.14, 340) * l.archSign;
        const nx = -dy / (dist || 1);
        const ny = dx / (dist || 1);
        const ctrlX = dx / 2 + nx * arch;
        const ctrlY = dy / 2 + ny * arch;
        const t = 0.56;
        const omt = 1 - t;
        const midX = activePos.x + 2 * omt * t * ctrlX + t * t * dx;
        const midY = activePos.y + 2 * omt * t * ctrlY + t * t * dy;

        const existingCta = this.labels.get(ctaKey);
        const tagLabel = l.isNearest ? 'NEAREST PROJECT' : 'NEARBY PROJECT';
        const distText = `${(dist / 1000).toFixed(1)} km`;
        if (!existingCta) {
          const targetId = proj.id;
          this.setLabel(
            ctaKey,
            new THREE.Vector3(midX, midY, 0.3),
            `<button type="button" class="sx-link-cta ${l.isNearest ? 'is-nearest' : ''}" title="Explore ${proj.name}">` +
              `<span class="sx-link-meta">` +
                `<span class="sx-link-tag">${tagLabel}</span>` +
                `<span class="sx-link-dist">${distText}</span>` +
              `</span>` +
              `<span class="sx-link-action">View →</span>` +
            `</button>`
          );
          const ctaEntry = this.labels.get(ctaKey);
          ctaEntry?.el.querySelector('button')?.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            this.setActiveProject(targetId, true);
            this.opts.onProjectActivate?.(targetId);
          });
        } else {
          existingCta.pos.set(midX, midY, 0.3);
          const btn = existingCta.el.querySelector('button');
          btn?.classList.toggle('is-nearest', l.isNearest);
          const tagEl = existingCta.el.querySelector('.sx-link-tag');
          if (tagEl) tagEl.textContent = tagLabel;
          const distEl = existingCta.el.querySelector('.sx-link-dist');
          if (distEl) distEl.textContent = distText;
        }
      }
    } else {
      this.content.setProjectLinks(null);
    }

    for (const key of [...this.labels.keys()]) {
      if (key.startsWith('project-link-cta') && !activeCtaKeys.has(key)) {
        this.removeLabel(key);
      }
    }

    for (const proj of this.projects) {
      const key = `site-pin-${proj.id}`;
      const isCurrent = proj.id === this.activeProject.id;
      const isNearest = !layoutVisible && nearestProj?.id === proj.id;
      const hasActiveRoute = this.labels.has('poi-active');
      const shouldShow = (!layoutVisible || !isCurrent) && !(isCurrent && hasActiveRoute);
      if (!shouldShow) {
        this.removeLabel(key);
        continue;
      }
      const existing = this.labels.get(key);
      const avail = proj.plots.filter(p => p.status === 'available').length;
      const distKm = ((distByProj.get(proj.id) ?? 0) / 1000).toFixed(1);
      const eyebrow = isCurrent ? 'OUR PROJECT' : isNearest ? `NEAREST · ${distKm} km` : `${distKm} km AWAY`;
      if (!existing) {
        const pos = this.latLngToWorld(proj.origin.lat, proj.origin.lng);
        this.setLabel(
          key,
          new THREE.Vector3(pos.x, pos.y, 0),
          `<button type="button" class="sx-site-pin ${isCurrent ? 'is-active' : ''} ${isNearest ? 'is-nearest' : ''}" title="View ${proj.name}">` +
            `<span class="sx-site-thumb">${proj.logo ? `<img class="sx-site-logo" src="${proj.logo}" alt="${proj.name}" />` : this.miniLayoutSvg(proj)}</span>` +
            `<div class="sx-op-txt">` +
              `<span class="sx-op-eyebrow">${eyebrow}</span>` +
              `<b>${proj.name}</b>` +
              `<small>${avail} / ${proj.plots.length} open · View →</small>` +
            `</div>` +
          `</button>`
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
        btn?.classList.toggle('is-nearest', isNearest);
        const eb = existing.el.querySelector('.sx-op-eyebrow');
        if (eb) eb.textContent = eyebrow;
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

  setViewInsets(insets: Partial<{ left: number; right: number; top: number; bottom: number }>): void {
    this.viewInsets = {
      left: Math.max(0, insets.left ?? this.viewInsets.left),
      right: Math.max(0, insets.right ?? this.viewInsets.right),
      top: Math.max(0, insets.top ?? this.viewInsets.top),
      bottom: Math.max(0, insets.bottom ?? this.viewInsets.bottom)
    };
  }

  select(id: string | null, fly = true): void {
    this.content.applyStyle({ selectedId: id });
    this.refreshEdgeLabels();
    if (id && fly) {
      const c = this.content.plotWorldCenter(id)!;
      const cur = this.driver.getCamera();
      const zoom = Math.max(cur.zoom, 19.3);
      const pos = this.offsetForInsets(c.x, c.y, zoom, cur.heading);
      this.flyTo({ x: pos.x, y: pos.y, zoom, tilt: cur.tilt, heading: cur.heading });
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

  updatePoiPinDistance(poiId: string, distanceText: string): void {
    const kmEl = this.labels.get(`poi-mark-${poiId}`)?.el.querySelector('.sx-pin-km');
    if (kmEl) {
      kmEl.textContent = `· ${distanceText}`;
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
      kmEl.textContent = `· ${distLabel}`;
    }

    const midPt = routePts[Math.floor(routePts.length / 2)];
    const labelX = off.x + midPt.x;
    const labelY = off.y + midPt.y;
    this.setLabel(
      'poi-active',
      new THREE.Vector3(labelX, labelY, 1.8),
      `<div class="sx-poi-pin">
        <span class="sx-poi-badge sx-cat-${poi.category || 'school'}"><span class="material-symbols-outlined">${poi.icon}</span></span>
        <div class="sx-poi-pin-txt">
          <span class="sx-route-eyebrow">ACTIVE ROUTE</span>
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
      tilt: distMeters > 850 ? 18 : 38,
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

  private offsetForInsets(x: number, y: number, zoom: number, headingDeg: number): { x: number; y: number } {
    const { left, right, top, bottom } = this.viewInsets;
    const shiftX = (left - right) / 2;
    const shiftY = (top - bottom) / 2;
    if (Math.abs(shiftX) < 1 && Math.abs(shiftY) < 1) return { x, y };
    const mpp = this.metersPerPixel(zoom);
    const h = THREE.MathUtils.degToRad(headingDeg);
    const fx = Math.sin(h);
    const fy = Math.cos(h);
    const rx = fy;
    const ry = -fx;
    return {
      x: x - shiftX * mpp * rx + shiftY * mpp * fx,
      y: y - shiftX * mpp * ry + shiftY * mpp * fy
    };
  }

  private homeTarget(tilted: boolean): CameraTarget {
    const b = this.activeProject.bounds;
    let minX = b.x0, maxX = b.x1, minY = b.y0, maxY = b.y1;
    if (this.activeProject.plots.length) {
      minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
      for (const plot of this.activeProject.plots) {
        for (const p of plot.polygon) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      }
    }
    const plotW = Math.max(10, maxX - minX);
    const plotH = Math.max(10, maxY - minY);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const { w, h } = this.driver?.viewport() ?? { w: 1200, h: 800 };
    const { left, right, top, bottom } = this.viewInsets;
    const availW = Math.max(240, w - left - right - 48);
    const availH = Math.max(240, h - top - bottom - 56);
    const occ = tilted ? 0.85 : 0.75;
    const mpp = Math.max((plotW * 1.15) / (availW * occ), (plotH * 1.15) / (availH * occ));
    const zoom = Math.log2((MPP_Z0 * Math.cos((this.worldOrigin.lat * Math.PI) / 180)) / mpp);

    const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
    const localCy = cy - (tilted ? 25 : 22 * mpp);
    const r = (this.activeProject.rotationDeg * Math.PI) / 180;
    const heading = (360 - this.activeProject.rotationDeg) % 360;
    const wx = off.x + cx * Math.cos(r) - localCy * Math.sin(r);
    const wy = off.y + cx * Math.sin(r) + localCy * Math.cos(r);
    const pos = this.offsetForInsets(wx, wy, zoom, heading);
    return {
      x: pos.x,
      y: pos.y,
      zoom,
      tilt: tilted ? 52 : 0,
      heading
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
    if (this.dropPinMode) {
      this.setNdc(clientX, clientY);
      const p = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.groundPlane, p)) {
        this.customRadiusCenter = { x: p.x, y: p.y };
        const off = this.latLngToWorld(this.activeProject.origin.lat, this.activeProject.origin.lng);
        this.content.setRadiusCenter(p.x - off.x, p.y - off.y);
        this.setLabel(
          'custom-radius-pin',
          new THREE.Vector3(p.x, p.y, 1.8),
          '<div class="sx-dropped-pin"><span class="material-symbols-outlined">push_pin</span><span>Radius Center</span></div>'
        );
        this.setDropPinMode(false);
        const cur = this.driver.getCamera();
        const targetZoom = cur.zoom > 14.5 ? this.zoomForSpan(this.radiusKm * 2350) : cur.zoom;
        this.flyTo({ x: p.x, y: p.y, zoom: targetZoom, tilt: 0, heading: 0 }, 750);
        this.syncRadiusLabel(targetZoom);
        this.syncProjectPins(this.content.isLayoutVisible());
        this.driver.requestRender();
        const ll = this.worldToLatLng(p.x, p.y);
        this.opts.onPinDropped?.(ll.lat, ll.lng);
      }
      return;
    }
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
      this.setLabel(`m-${i}`, mid, `<div class="sx-measure-tag">${(len * 3.28084).toFixed(1)} ft</div>`);
    }
    const total = segments.reduce((s, v) => s + v, 0);
    if (segments.length > 1) {
      this.setLabel('m-total', this.measurePts[this.measurePts.length - 1], `<div class="sx-measure-tag sx-total">Total ${(total * 3.28084).toFixed(1)} ft</div>`);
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

    const projected = new Map<string, { el: HTMLElement; x: number; y: number }>();
    for (const [key, { el, pos }] of this.labels) {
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
      if (!key.startsWith('site-pin-') && !key.startsWith('project-link-cta-')) {
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      } else {
        projected.set(key, { el, x, y });
      }
    }

    // Zero-overlap collision resolution for zoomed-out project cards & connector CTAs
    if (projected.size > 0) {
      const placed: { l: number; r: number; t: number; b: number }[] = [];
      const pad = 6;
      const overlaps = (box: { l: number; r: number; t: number; b: number }) =>
        placed.some(p => box.l < p.r + pad && box.r + pad > p.l && box.t < p.b + pad && box.b + pad > p.t);

      const siteEntries = [...projected.entries()]
        .filter(([k]) => k.startsWith('site-pin-'))
        .sort((a, b) => {
          const aAct = a[1].el.querySelector('.is-active') ? 0 : a[1].el.querySelector('.is-nearest') ? 1 : 2;
          const bAct = b[1].el.querySelector('.is-active') ? 0 : b[1].el.querySelector('.is-nearest') ? 1 : 2;
          return aAct - bAct;
        });

      for (const [, item] of siteEntries) {
        const bw = item.el.offsetWidth || 210;
        const bh = item.el.offsetHeight || 46;
        const offsets: [number, number][] = [[0, 0], [0, -52], [0, 52], [90, 0], [-90, 0], [90, -52], [-90, -52]];
        let chosen: { x: number; y: number; box: { l: number; r: number; t: number; b: number } } | null = null;
        for (const [ox, oy] of offsets) {
          const nx = item.x + ox;
          const ny = item.y + oy;
          const box = { l: nx - bw / 2, r: nx + bw / 2, t: ny - bh, b: ny };
          if (!overlaps(box)) {
            chosen = { x: nx, y: ny, box };
            break;
          }
        }
        if (chosen) {
          placed.push(chosen.box);
          item.el.style.transform = `translate(${chosen.x.toFixed(1)}px, ${chosen.y.toFixed(1)}px)`;
        } else {
          item.el.style.display = 'none';
        }
      }

      const ctaEntries = [...projected.entries()].filter(([k]) => k.startsWith('project-link-cta-'));
      for (const [, item] of ctaEntries) {
        const bw = item.el.offsetWidth || 110;
        const bh = item.el.offsetHeight || 26;
        const offsets: [number, number][] = [[0, 0], [0, -30], [0, 30]];
        let chosen: { x: number; y: number; box: { l: number; r: number; t: number; b: number } } | null = null;
        for (const [ox, oy] of offsets) {
          const nx = item.x + ox;
          const ny = item.y + oy;
          const box = { l: nx - bw / 2, r: nx + bw / 2, t: ny - bh / 2, b: ny + bh / 2 };
          if (!overlaps(box)) {
            chosen = { x: nx, y: ny, box };
            break;
          }
        }
        if (chosen) {
          placed.push(chosen.box);
          item.el.style.transform = `translate(${chosen.x.toFixed(1)}px, ${chosen.y.toFixed(1)}px)`;
        } else {
          item.el.style.display = 'none';
        }
      }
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
    const baseId = t === 'warm' || t === 'dark' ? 'roadmap' : t;
    this.map.setMapTypeId(baseId);
    if (t === 'warm') {
      this.el.style.filter = 'sepia(0.28) saturate(0.88) brightness(1.02)';
    } else if (t === 'dark') {
      this.el.style.filter = 'invert(0.92) hue-rotate(180deg) brightness(0.95) contrast(0.92)';
    } else {
      this.el.style.filter = '';
    }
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
  private mapType: MapType = 'satellite';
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
    const maxZoom = this.mapType === 'satellite' ? 18 : this.mapType === 'dark' ? 16 : 17;
    const tz = Math.max(3, Math.min(maxZoom, Math.round(camState.zoom)));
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
      mat.color.setHex(this.mapType === 'warm' ? 0xf7eedd : 0xffffff);
      mat.map = tex;
      mat.needsUpdate = true;
      this.dirty = true;
    };
    if (this.mapType === 'warm') {
      img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${ty}/${tx}`;
    } else if (this.mapType === 'roadmap') {
      img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${ty}/${tx}`;
    } else if (this.mapType === 'dark') {
      img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${ty}/${tx}`;
    } else {
      img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
    }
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

  setMapType(t: MapType): void {
    const normalized: MapType = t === 'hybrid' ? 'satellite' : t;
    if (this.mapType === normalized) return;
    this.mapType = normalized;
    for (const entry of this.tiles.values()) {
      this.imagery.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      const mat = entry.mesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.tiles.clear();
    this.dirty = true;
    this.scheduleTiles();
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
