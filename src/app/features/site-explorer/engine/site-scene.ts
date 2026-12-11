import * as THREE from 'three';
import { Amenity, ColorMode, Plot, PlotStatus, Rect, SiteProject, Vec2 } from '../data/site-explorer.models';

/**
 * Builds and styles the Three.js content of the site (plots, roads, park,
 * 3D amenities, trees, measurement + selection helpers) using a light,
 * translucent architectural palette that blends into the satellite imagery.
 */

const FILTERED_COLOR = new THREE.Color('#5c564e');
const SELECTED_COLOR = new THREE.Color('#0ea5e9');
const WHITE = new THREE.Color('#ffffff');
const PRICE_STOPS = ['#10b981', '#14b8a6', '#f59e0b', '#f97316', '#ef4444'].map(c => new THREE.Color(c));

export interface StyleState {
  colorMode: ColorMode;
  visible: Set<string> | null;
  selectedId: string | null;
  hoveredId: string | null;
}

interface PlotVisual {
  plot: Plot;
  mesh: THREE.Mesh;
  top: THREE.MeshBasicMaterial;
  outline: THREE.LineLoop;
  label: THREE.Mesh;
}

function textTexture(
  text: string,
  opts: { font?: string; color?: string; bg?: string; padX?: number; height?: number; stroke?: string } = {}
): { texture: THREE.CanvasTexture; aspect: number } {
  const height = opts.height ?? 64;
  const font = opts.font ?? `700 ${Math.round(height * 0.6)}px Montserrat, 'Segoe UI', sans-serif`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  const padX = opts.padX ?? height * 0.3;
  const width = Math.ceil(ctx.measureText(text).width + padX * 2);
  canvas.width = width;
  canvas.height = height;
  ctx.font = font;
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    const r = height / 2;
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, r);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (opts.stroke) {
    ctx.lineWidth = height * 0.14;
    ctx.strokeStyle = opts.stroke;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, width / 2, height / 2 + 2);
  }
  ctx.fillStyle = opts.color ?? '#1e293b';
  ctx.fillText(text, width / 2, height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: width / height };
}

function rectShape(r: Rect): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(r.x0, r.y0);
  s.lineTo(r.x1, r.y0);
  s.lineTo(r.x1, r.y1);
  s.lineTo(r.x0, r.y1);
  s.closePath();
  return s;
}

function flatRect(r: Rect, z: number, material: THREE.Material): THREE.Mesh {
  const g = new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0);
  const m = new THREE.Mesh(g, material);
  m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z);
  return m;
}

function box(w: number, d: number, h: number, mat: THREE.Material, x: number, y: number, z0 = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), mat);
  m.position.set(x, y, z0 + h / 2);
  return m;
}

function inset(r: Rect, d: number): Rect {
  return { x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d };
}

export class SiteScene {
  readonly root = new THREE.Group();
  readonly site = new THREE.Group();
  readonly plotMeshes: THREE.Mesh[] = [];
  readonly visuals = new Map<string, PlotVisual>();

  private dimPlane!: THREE.Mesh;
  private baseDim = 0;
  private zoomDimFactor = 1;
  private labels = new THREE.Group();
  private selectionGroup = new THREE.Group();
  private measureGroup = new THREE.Group();
  private poiGroup = new THREE.Group();
  private poiModelsGroup = new THREE.Group();
  private lastPoiPoints: THREE.Vector3[] | null = null;
  private currentZoom = 17.5;
  private lastRenderedRouteZoom = 17.5;
  private selectedOutline: THREE.LineLoop | null = null;
  private priceMin = 0;
  private priceMax = 1;
  private style: StyleState = { colorMode: 'status', visible: null, selectedId: null, hoveredId: null };

  constructor(private project: SiteProject) {
    this.site.rotation.z = (project.rotationDeg * Math.PI) / 180;
    this.root.add(this.site);
    this.root.add(this.measureGroup, this.poiGroup, this.poiModelsGroup);
    this.site.add(this.selectionGroup);
    const prices = project.plots.map(p => p.price);
    this.priceMin = Math.min(...prices);
    this.priceMax = Math.max(...prices);
    this.build();
    this.applyStyle({});
  }

  // ───────────────────────────── build ─────────────────────────────

  private build(): void {
    // Dim layer (0% by default; user can still adjust via Layers panel).
    this.dimPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(20000, 20000),
      new THREE.MeshBasicMaterial({ color: 0x0f1419, transparent: true, opacity: 0, depthWrite: false })
    );
    this.dimPlane.position.z = 0.03;
    this.dimPlane.renderOrder = -2;
    this.dimPlane.visible = false;
    this.root.add(this.dimPlane);

    this.buildRoads();
    this.buildAmenities();
    this.buildPlots();
    this.buildRoadLabels();
    this.buildOuterDimensions();
    this.buildOuterBoundary();
    this.buildPoiMarkers();

    this.site.add(this.labels);
  }

  private buildRoads(): void {
    const defaultRoadMat = new THREE.MeshBasicMaterial({ color: 0x26303c });
    const curbMat = new THREE.LineBasicMaterial({ color: 0x94a3b8 });
    const dash = new THREE.LineDashedMaterial({ color: 0xe2e8f0, dashSize: 2.2, gapSize: 2.2 });
    const existingDash = new THREE.LineDashedMaterial({ color: 0xe2e8f0, dashSize: 2.6, gapSize: 2.2 });
    const crosswalkMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });

    for (const road of this.project.roads) {
      const r = road.rect;
      const cx = (r.x0 + r.x1) / 2;
      const cy = (r.y0 + r.y1) / 2;
      const mat = road.color ? new THREE.MeshBasicMaterial({ color: road.color }) : defaultRoadMat;
      if (road.polygon?.length) {
        const shape = new THREE.Shape(road.polygon.map(p => new THREE.Vector2(p.x, p.y)));
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
        mesh.position.z = 0.08;
        this.site.add(mesh);
        const curb = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(road.polygon.map(p => new THREE.Vector3(p.x, p.y, 0.1))),
          curbMat
        );
        this.site.add(curb);

        if (road.id === 'r5') {
          const spinePts = [
            new THREE.Vector3(-66.5 + 6, -57.0 + 36, 0.12),
            new THREE.Vector3(-29.2 + 6, -56.4 + 36, 0.12),
            new THREE.Vector3(-10.8 + 6, -74.8 + 36, 0.12),
            new THREE.Vector3(20.4 + 6, -78.8 + 36, 0.12),
            new THREE.Vector3(25.4 + 6, -79.4 + 36, 0.12)
          ];
          const centerLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(spinePts), existingDash);
          centerLine.computeLineDistances();
          this.site.add(centerLine);

          for (let i = 0; i < 5; i++) {
            const x = 0.95 + i * 1.32 + 6;
            const bar = flatRect({ x0: x - 0.35, x1: x + 0.35, y0: -74.5 + 36, y1: -72.7 + 36 }, 0.12, crosswalkMat);
            this.site.add(bar);
          }
        }
        continue;
      }
      this.site.add(flatRect(r, 0.08, mat));

      const pts =
        road.axis === 'x'
          ? [new THREE.Vector3(r.x0 + 1, cy, 0.11), new THREE.Vector3(r.x1 - 1, cy, 0.11)]
          : [new THREE.Vector3(cx, r.y0 + 1, 0.11), new THREE.Vector3(cx, r.y1 - 1, 0.11)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), dash);
      line.computeLineDistances();
      this.site.add(line);
    }
  }

  private buildRoadLabels(): void {
    for (const road of this.project.roads) {
      if (!road.name) continue;
      const { texture, aspect } = textTexture(road.name.toUpperCase(), {
        height: 56,
        padX: 24,
        color: '#f8fafc',
        bg: 'rgba(15, 23, 42, 0.88)',
        font: `700 28px Montserrat, 'Segoe UI', sans-serif`
      });
      const h = 2.6;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(h * aspect, h),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
      );
      mesh.renderOrder = 4;
      if (road.labelPos) {
        mesh.position.set(road.labelPos.x, road.labelPos.y, 0.22);
        if (road.labelAngleDeg) mesh.rotation.z = (road.labelAngleDeg * Math.PI) / 180;
      } else {
        const r = road.rect;
        const cx = (r.x0 + r.x1) / 2;
        const cy = (r.y0 + r.y1) / 2;
        mesh.position.set(cx, cy, 0.22);
        if (road.axis === 'y') mesh.rotation.z = Math.PI / 2;
      }
      this.labels.add(mesh);
    }
  }

  private buildOuterDimensions(): void {
    for (const dim of this.project.outerDimensions ?? []) {
      const { texture, aspect } = textTexture(dim.text, {
        height: 44,
        padX: 18,
        color: '#f8fafc',
        bg: 'rgba(15, 23, 42, 0.82)',
        font: `700 24px Montserrat, 'Segoe UI', sans-serif`
      });
      const h = 2.1;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(h * aspect, h),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
      );
      mesh.position.set(dim.pos.x, dim.pos.y, 0.25);
      mesh.renderOrder = 4;
      if (dim.angleDeg) mesh.rotation.z = (dim.angleDeg * Math.PI) / 180;
      this.labels.add(mesh);
    }
  }

  private buildPlots(): void {
    for (const plot of this.project.plots) {
      const shape = new THREE.Shape(plot.polygon.map(p => new THREE.Vector2(p.x, p.y)));
      const geom = new THREE.ShapeGeometry(shape);
      const top = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
      const mesh = new THREE.Mesh(geom, top);
      mesh.position.z = 0.09;
      mesh.userData['plotId'] = plot.id;
      mesh.renderOrder = 1;

      const outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(plot.polygon.map(p => new THREE.Vector3(p.x, p.y, 0.04))),
        new THREE.LineBasicMaterial({ color: 0xd6ccbc })
      );
      mesh.add(outline);

      const { texture, aspect } = textTexture(String(plot.no), {
        height: 72,
        color: '#ffffff',
        stroke: 'rgba(15, 23, 42, 0.78)'
      });
      const lh = Math.min(plot.width, plot.depth) * 0.34;
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(lh * aspect, lh),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
      );
      label.position.set(plot.center.x, plot.center.y, 0.06);
      label.renderOrder = 2;
      mesh.add(label);

      this.site.add(mesh);
      this.plotMeshes.push(mesh);
      this.visuals.set(plot.id, { plot, mesh, top, outline, label });
    }
  }

  private buildAmenities(): void {
    const lawn = new THREE.MeshBasicMaterial({ color: 0x5c6e49 });
    const track = new THREE.MeshBasicMaterial({ color: 0x946b50 });

    for (const a of this.project.amenities) {
      if (a.kind !== 'park') continue;
      const r = a.rect;
      const w = r.x1 - r.x0;
      const d = r.y1 - r.y0;
      const mat = a.color ? new THREE.MeshBasicMaterial({ color: a.color }) : lawn;
      if (a.polygon?.length) {
        const shape = new THREE.Shape(a.polygon.map(p => new THREE.Vector2(p.x, p.y)));
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
        mesh.position.z = 0.09;
        this.site.add(mesh);
        if (a.color) {
          const border = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(a.polygon.map(p => new THREE.Vector3(p.x, p.y, 0.14))),
            new THREE.LineBasicMaterial({ color: 0xffffff })
          );
          this.site.add(border);
        }
      } else {
        this.site.add(flatRect(r, 0.09, mat));
      }
      if (a.label) {
        const { texture, aspect } = textTexture(a.label, {
          height: 44,
          color: '#ffffff',
          stroke: 'rgba(15, 23, 42, 0.85)',
          font: `700 24px Montserrat, 'Segoe UI', sans-serif`
        });
        const lh = 1.6;
        const lbl = new THREE.Mesh(
          new THREE.PlaneGeometry(lh * aspect, lh),
          new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
        );
        const pts = a.polygon?.length ? a.polygon : [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }];
        const lx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const ly = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        lbl.position.set(lx, ly, 0.24);
        lbl.renderOrder = 4;
        this.labels.add(lbl);
      }
      if (w >= 20 && d >= 10) {
        const outer = rectShape(inset(r, 1.2));
        const inner = rectShape(inset(r, 2.6));
        outer.holes.push(inner);
        const ring = new THREE.Mesh(new THREE.ShapeGeometry(outer), track);
        ring.position.z = 0.12;
        this.site.add(ring);
      }
    }
  }

  // ───────────────────────────── styling ─────────────────────────────

  baseColor(plot: Plot, mode: ColorMode): THREE.Color {
    if (mode === 'zone') return new THREE.Color(this.project.zones.find(z => z.id === plot.zone)!.color);
    if (mode === 'price') {
      const t = (plot.price - this.priceMin) / Math.max(1, this.priceMax - this.priceMin);
      const f = t * (PRICE_STOPS.length - 1);
      const i = Math.min(PRICE_STOPS.length - 2, Math.floor(f));
      return PRICE_STOPS[i].clone().lerp(PRICE_STOPS[i + 1], f - i);
    }
    return new THREE.Color(this.project.statuses.find(s => s.id === plot.status)!.color);
  }

  get priceRange(): [number, number] {
    return [this.priceMin, this.priceMax];
  }

  setPlotStatuses(statuses: Record<string, PlotStatus>): void {
    for (const v of this.visuals.values()) {
      const next = statuses[v.plot.id];
      if (next) v.plot.status = next;
    }
    this.applyStyle({});
  }

  applyStyle(next: Partial<StyleState>): void {
    const prevSelected = this.style.selectedId;
    this.style = { ...this.style, ...next };
    const { colorMode, visible, selectedId, hoveredId } = this.style;

    for (const v of this.visuals.values()) {
      const id = v.plot.id;
      const isVisible = !visible || visible.has(id);
      let color = this.baseColor(v.plot, colorMode);
      if (!isVisible) {
        color = FILTERED_COLOR.clone();
      }
      if (id === selectedId) {
        color = SELECTED_COLOR.clone();
      } else if (id === hoveredId && isVisible) {
        color.lerp(WHITE, 0.22);
      }
      v.top.color.copy(color);
      if (!isVisible) {
        v.top.opacity = 0.28;
      } else if (id === selectedId) {
        v.top.opacity = 0.94;
      } else if (v.plot.status === 'available') {
        v.top.opacity = 0.86;
      } else if (v.plot.status === 'hold') {
        v.top.opacity = 0.84;
      } else if (v.plot.status === 'booked' || v.plot.status === 'reserved') {
        v.top.opacity = 0.65;
      } else {
        v.top.opacity = 0.56;
      }
      v.label.visible = isVisible || id === selectedId;
      const outlineHex = !isVisible
        ? 0x64748b
        : v.plot.status === 'available'
          ? 0xffffff
          : v.plot.status === 'hold'
            ? 0xfef3c7
            : 0x94a3b8;
      (v.outline.material as THREE.LineBasicMaterial).color.setHex(outlineHex);
    }

    if (prevSelected !== selectedId) this.rebuildSelection();
  }

  private rebuildSelection(): void {
    this.selectionGroup.clear();
    this.selectedOutline = null;
    const id = this.style.selectedId;
    if (!id) return;
    const v = this.visuals.get(id)!;
    const z = 0.22;

    const glow = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(v.plot.polygon.map(p => new THREE.Vector3(p.x, p.y, z))),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 1, depthTest: false })
    );
    glow.renderOrder = 10;
    this.selectionGroup.add(glow);
    this.selectedOutline = glow;

    const dash = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.6, gapSize: 0.4, depthTest: false, transparent: true });
    for (const e of v.plot.edges) {
      const n = this.outwardNormal(e.a, e.b);
      const off = 1.1;
      const a = new THREE.Vector3(e.a.x + n.x * off, e.a.y + n.y * off, z);
      const b = new THREE.Vector3(e.b.x + n.x * off, e.b.y + n.y * off, z);
      const tickA0 = new THREE.Vector3(e.a.x + n.x * 0.35, e.a.y + n.y * 0.35, z);
      const tickA1 = new THREE.Vector3(e.a.x + n.x * 1.5, e.a.y + n.y * 1.5, z);
      const tickB0 = new THREE.Vector3(e.b.x + n.x * 0.35, e.b.y + n.y * 0.35, z);
      const tickB1 = new THREE.Vector3(e.b.x + n.x * 1.5, e.b.y + n.y * 1.5, z);
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a, b, tickA0, tickA1, tickB0, tickB1]), dash);
      line.computeLineDistances();
      line.renderOrder = 10;
      this.selectionGroup.add(line);
    }
  }

  private outwardNormal(a: Vec2, b: Vec2): Vec2 {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dy / len, y: -dx / len };
  }

  /** World-space anchors for HTML edge-length labels of the selected plot. */
  selectedEdgeAnchors(): { pos: THREE.Vector3; text: string }[] {
    const id = this.style.selectedId;
    if (!id) return [];
    const v = this.visuals.get(id)!;
    const z = 0.24;
    return v.plot.edges.map(e => {
      const n = this.outwardNormal(e.a, e.b);
      const mid = { x: (e.a.x + e.b.x) / 2 + n.x * 2.2, y: (e.a.y + e.b.y) / 2 + n.y * 2.2 };
      return { pos: this.localToWorld(mid, z), text: `${e.length.toFixed(2)} m` };
    });
  }

  // ───────────────────────────── frame update ─────────────────────────────

  tick(timeMs: number): boolean {
    if (this.selectedOutline) {
      (this.selectedOutline.material as THREE.LineBasicMaterial).opacity = 0.55 + 0.45 * Math.sin(timeMs / 260) ** 2;
      return true;
    }
    return false;
  }

  // ───────────────────────────── layers & helpers ─────────────────────────────

  setDim(value: number): void {
    this.baseDim = value;
    this.syncDim();
  }

  setZoom(zoom: number): void {
    this.currentZoom = zoom;
    this.zoomDimFactor = THREE.MathUtils.clamp((zoom - 13) / 2.5, 0, 1);
    this.syncDim();
    if (this.lastPoiPoints && Math.abs(zoom - this.lastRenderedRouteZoom) >= 0.5) {
      this.renderPoiRibbon(this.lastPoiPoints, zoom);
    }
  }

  private syncDim(): void {
    const opacity = this.baseDim * this.zoomDimFactor;
    (this.dimPlane.material as THREE.MeshBasicMaterial).opacity = opacity;
    this.dimPlane.visible = opacity > 0.002;
  }

  setLayer(layer: 'labels', visible: boolean): void {
    if (layer === 'labels') {
      this.labels.visible = visible;
      for (const v of this.visuals.values()) v.label.visible = visible && (this.style.visible ? this.style.visible.has(v.plot.id) : true);
    }
  }

  localToWorld(p: Vec2, z = 0): THREE.Vector3 {
    const r = this.site.rotation.z;
    return new THREE.Vector3(
      this.root.position.x + p.x * Math.cos(r) - p.y * Math.sin(r),
      this.root.position.y + p.x * Math.sin(r) + p.y * Math.cos(r),
      z
    );
  }

  plotWorldCenter(id: string): THREE.Vector3 | null {
    const v = this.visuals.get(id);
    return v ? this.localToWorld(v.plot.center, 0) : null;
  }

  setMeasurePoints(points: THREE.Vector3[]): void {
    this.measureGroup.clear();
    if (!points.length) return;
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x111827, depthTest: false });
    for (const p of points) {
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.85, 24), ringMat);
      ring.position.set(p.x, p.y, 1.1);
      ring.renderOrder = 20;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), dotMat);
      dot.position.set(p.x, p.y, 1.12);
      dot.renderOrder = 21;
      this.measureGroup.add(ring, dot);
    }
    if (points.length > 1) {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(p.x, p.y, 1.05))),
        new THREE.LineBasicMaterial({ color: 0xfacc15, depthTest: false })
      );
      line.renderOrder = 19;
      this.measureGroup.add(line);
    }
  }

  private buildOuterBoundary(): void {
    const isSurvey = this.project.id === 'samooha' || this.project.roads.some(r => r.id === 'r1');
    const b = this.project.bounds;
    const rawPts: Vec2[] = isSurvey
      ? [
          { x: -35.2 + 6, y: 0 + 36 },
          { x: 17.2 + 6, y: 0 + 36 },
          { x: 18.3 + 6, y: -8.8 + 36 },
          { x: 18.68 + 6, y: -17.0 + 36 },
          { x: 19.05 + 6, y: -25.2 + 36 },
          { x: 19.28 + 6, y: -33.4 + 36 },
          { x: 19.5 + 6, y: -41.6 + 36 },
          { x: 19.7 + 6, y: -49.8 + 36 },
          { x: 19.9 + 6, y: -58.0 + 36 },
          { x: 21.3 + 6, y: -58.0 + 36 },
          { x: 21.3 + 6, y: -72.55 + 36 },
          { x: -9.0 + 6, y: -72.0 + 36 },
          { x: -27.0 + 6, y: -53.8 + 36 },
          { x: -26.2 + 6, y: -50.2 + 36 },
          { x: -25.8 + 6, y: -47.05 + 36 },
          { x: -25.2 + 6, y: -43.85 + 36 },
          { x: -18.6 + 6, y: -43.85 + 36 },
          { x: -18.6 + 6, y: -32.5 + 36 },
          { x: -35.2 + 6, y: -32.5 + 36 },
          { x: -35.2 + 6, y: 0 + 36 }
        ]
      : [
          { x: b.x0 - 0.8, y: b.y0 - 0.8 },
          { x: b.x1 + 0.8, y: b.y0 - 0.8 },
          { x: b.x1 + 0.8, y: b.y1 + 0.8 },
          { x: b.x0 - 0.8, y: b.y1 + 0.8 },
          { x: b.x0 - 0.8, y: b.y0 - 0.8 }
        ];

    const casingPts = rawPts.map(p => new THREE.Vector3(p.x, p.y, 0.26));
    const casingMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide, depthTest: false });
    const casingRibbon = new THREE.Mesh(this.buildRibbonGeometry(casingPts, 0.72, 0.26), casingMat);
    casingRibbon.renderOrder = 13;
    this.site.add(casingRibbon);

    const casingJointGeo = new THREE.CircleGeometry(0.72, 12);
    for (let i = 0; i < casingPts.length - 1; i++) {
      const cj = new THREE.Mesh(casingJointGeo, casingMat);
      cj.position.set(casingPts[i].x, casingPts[i].y, 0.261);
      cj.renderOrder = 13;
      this.site.add(cj);
    }

    const pts3 = rawPts.map(p => new THREE.Vector3(p.x, p.y, 0.28));
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, depthTest: false });
    const ribbon = new THREE.Mesh(this.buildRibbonGeometry(pts3, 0.38, 0.28), yellowMat);
    ribbon.renderOrder = 14;
    this.site.add(ribbon);

    const jointGeo = new THREE.CircleGeometry(0.38, 12);
    for (let i = 0; i < pts3.length - 1; i++) {
      const jo = new THREE.Mesh(jointGeo, yellowMat);
      jo.position.set(pts3[i].x, pts3[i].y, 0.281);
      jo.renderOrder = 14;
      this.site.add(jo);
    }
  }

  private buildPoiMarkers(): void {
    // 3D landmark architectural models are rendered as high-detail isometric cutouts in SiteMapEngine
    this.poiModelsGroup.clear();
  }

  private buildRibbonGeometry(points: THREE.Vector3[], halfWidth: number, z: number): THREE.BufferGeometry {
    const positions: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.01) continue;
      const nx = (-dy / len) * halfWidth;
      const ny = (dx / len) * halfWidth;

      // Two triangles forming a thick segment quad
      positions.push(
        a.x + nx, a.y + ny, z,
        a.x - nx, a.y - ny, z,
        b.x + nx, b.y + ny, z,

        b.x + nx, b.y + ny, z,
        a.x - nx, a.y - ny, z,
        b.x - nx, b.y - ny, z
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return geo;
  }

  private isInsideLayoutDrawing(p: THREE.Vector3): boolean {
    const rad = (-this.project.rotationDeg * Math.PI) / 180;
    const lx = p.x * Math.cos(rad) - p.y * Math.sin(rad);
    const ly = p.x * Math.sin(rad) + p.y * Math.cos(rad);
    const b = this.project.bounds;
    return lx >= b.x0 - 6 && lx <= b.x1 + 6 && ly >= b.y0 - 14 && ly <= b.y1 + 6;
  }

  private localToRoot(lx: number, ly: number, z: number): THREE.Vector3 {
    const rad = (this.project.rotationDeg * Math.PI) / 180;
    return new THREE.Vector3(
      lx * Math.cos(rad) - ly * Math.sin(rad),
      lx * Math.sin(rad) + ly * Math.cos(rad),
      z
    );
  }

  setPoiLine(points: THREE.Vector3[] | null): void {
    this.lastPoiPoints = points && points.length >= 2 ? points : null;
    if (!this.lastPoiPoints) {
      this.poiGroup.clear();
      return;
    }
    this.renderPoiRibbon(this.lastPoiPoints, this.currentZoom);
  }

  private renderPoiRibbon(points: THREE.Vector3[], zoom: number): void {
    this.poiGroup.clear();
    this.lastRenderedRouteZoom = zoom;

    // Strip any starting waypoints inside the layout drawing so the route never touches plots
    let firstOutsideIdx = 0;
    while (firstOutsideIdx < points.length - 1 && this.isInsideLayoutDrawing(points[firstOutsideIdx])) {
      firstOutsideIdx++;
    }
    const clipped = points.slice(firstOutsideIdx);
    if (clipped.length < 2) return;

    // Prepend the layout's 7.2m road entrance -> 7.0m existing frontage road spine
    const radInv = (-this.project.rotationDeg * Math.PI) / 180;
    const firstOut = clipped[0];
    const firstOutLocalX = firstOut.x * Math.cos(radInv) - firstOut.y * Math.sin(radInv);

    const frontageSpine: THREE.Vector3[] = this.project.id === 'samooha' || this.project.roads.some(r => r.id === 'r1')
      ? (firstOutLocalX < 0
          ? [
              this.localToRoot(9.6, -37.5, 0.18),
              this.localToRoot(-4.5, -38.5, 0.18),
              this.localToRoot(-23.0, -20.4, 0.18),
              this.localToRoot(-52.0, -21.5, 0.18)
            ]
          : [
              this.localToRoot(9.6, -37.5, 0.18),
              this.localToRoot(29.0, -43.0, 0.18)
            ])
      : [this.localToRoot(0, this.project.bounds.y0 - 4, 0.18)];

    const pathPts = [
      ...frontageSpine,
      ...clipped.map(p => new THREE.Vector3(p.x, p.y, 0.18))
    ];

    // True screen-pixel sizing via meters-per-pixel: ~9px gold stroke + ~15px espresso border at any zoom
    const cosLat = Math.cos((this.project.origin.lat * Math.PI) / 180);
    const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
    const casingHalf = THREE.MathUtils.clamp(7.5 * mpp, 2.2, 60);
    const innerHalf = THREE.MathUtils.clamp(4.5 * mpp, 1.3, 36);
    const pinOuterR = THREE.MathUtils.clamp(10.0 * mpp, 3.2, 72);
    const pinInnerR = THREE.MathUtils.clamp(6.0 * mpp, 1.9, 44);

    const casingMat = new THREE.MeshBasicMaterial({ color: 0x3d2b1f, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, depthTest: false, depthWrite: false });

    const casingMesh = new THREE.Mesh(this.buildRibbonGeometry(pathPts, casingHalf, 0.18), casingMat);
    casingMesh.renderOrder = 2;
    const innerMesh = new THREE.Mesh(this.buildRibbonGeometry(pathPts, innerHalf, 0.18), innerMat);
    innerMesh.renderOrder = 3;
    this.poiGroup.add(casingMesh, innerMesh);

    // Smooth circular joint caps at vertices
    const jointOuterGeo = new THREE.CircleGeometry(casingHalf, 14);
    const jointInnerGeo = new THREE.CircleGeometry(innerHalf, 14);
    for (let i = 0; i < pathPts.length; i++) {
      const p = pathPts[i];
      const jo = new THREE.Mesh(jointOuterGeo, casingMat);
      jo.position.set(p.x, p.y, 0.18);
      jo.renderOrder = 2;
      const ji = new THREE.Mesh(jointInnerGeo, innerMat);
      ji.position.set(p.x, p.y, 0.18);
      ji.renderOrder = 3;
      this.poiGroup.add(jo, ji);
    }

    // Crisp start & destination pin discs
    const pinOuterMat = new THREE.MeshBasicMaterial({ color: 0x3d2b1f, depthTest: false, depthWrite: false });
    const pinInnerMat = new THREE.MeshBasicMaterial({ color: 0xc9a23f, depthTest: false, depthWrite: false });
    for (const p of [pathPts[0], pathPts[pathPts.length - 1]]) {
      const outer = new THREE.Mesh(new THREE.CircleGeometry(pinOuterR, 24), pinOuterMat);
      outer.position.set(p.x, p.y, 0.18);
      outer.renderOrder = 4;
      const inner = new THREE.Mesh(new THREE.CircleGeometry(pinInnerR, 24), pinInnerMat);
      inner.position.set(p.x, p.y, 0.18);
      inner.renderOrder = 5;
      this.poiGroup.add(outer, inner);
    }
  }

  dispose(): void {
    this.root.traverse(o => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose?.();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
      mats.forEach(m => {
        (m as THREE.MeshBasicMaterial).map?.dispose();
        m.dispose();
      });
    });
  }
}
