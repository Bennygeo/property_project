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
const PRICE_STOPS = ['#10b981', '#c9a23f', '#f59e0b', '#f97316', '#ef4444'].map(c => new THREE.Color(c));

export interface StyleState {
  colorMode: ColorMode;
  visible: Set<string> | null;
  selectedId: string | null;
  hoveredId: string | null;
}

export interface SurroundingRoad {
  points: Vec2[];
  width: number;
  name?: string;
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
  private projectLinkGroup = new THREE.Group();
  private surroundingRoadsGroup = new THREE.Group();
  private radiusRingGroup = new THREE.Group();
  private radiusMeters = 5000;
  private radiusFillMat!: THREE.MeshBasicMaterial;
  private radiusInnerGlowMat!: THREE.MeshBasicMaterial;
  private radiusOutsideMaskMat!: THREE.MeshBasicMaterial;
  private radiusBorderMat!: THREE.MeshBasicMaterial;
  private radiusDashMat!: THREE.LineDashedMaterial;
  private radiusHalfDashMat!: THREE.LineDashedMaterial;
  private lastPoiPoints: THREE.Vector3[] | null = null;
  private lastProjectLinks: { to: THREE.Vector3; isNearest: boolean; archSign: number }[] | null = null;
  private currentZoom = 17.5;
  private lastRenderedRouteZoom = 17.5;
  private lastRenderedLinkZoom = 17.5;
  private layoutVisible = true;
  private selectedOutline: THREE.LineLoop | null = null;
  private priceMin = 0;
  private priceMax = 1;
  private style: StyleState = { colorMode: 'status', visible: null, selectedId: null, hoveredId: null };

  constructor(private project: SiteProject) {
    this.site.rotation.z = (project.rotationDeg * Math.PI) / 180;
    this.root.add(this.site);
    this.root.add(this.measureGroup, this.poiGroup, this.poiModelsGroup, this.projectLinkGroup, this.surroundingRoadsGroup, this.radiusRingGroup);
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
      new THREE.MeshBasicMaterial({ color: 0x0f1419, transparent: true, opacity: 0, depthTest: false, depthWrite: false })
    );
    this.dimPlane.position.z = 0.03;
    this.dimPlane.renderOrder = -5;
    this.dimPlane.visible = false;
    this.root.add(this.dimPlane);

    this.buildRoads();
    this.buildAmenities();
    this.buildPlots();
    this.buildRoadLabels();
    this.buildOuterDimensions();
    this.buildOuterBoundary();
    this.buildPhaseDivider();
    this.buildRadiusRing();
    this.buildPoiMarkers();

    this.site.add(this.labels);
  }

  private buildRoads(): void {
    const defaultRoadMat = new THREE.MeshBasicMaterial({ color: 0x2d3138, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false });
    const approachRoadMat = new THREE.MeshBasicMaterial({ color: 0x2d3138, transparent: true, opacity: 0.78, depthTest: false, depthWrite: false });
    const curbMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, depthTest: false, depthWrite: false });
    const dash = new THREE.LineDashedMaterial({ color: 0xe2e8f0, dashSize: 2.2, gapSize: 2.2, depthTest: false, depthWrite: false });
    const existingDash = new THREE.LineDashedMaterial({ color: 0xe2e8f0, dashSize: 2.4, gapSize: 2.4, transparent: true, opacity: 0.38, depthTest: false, depthWrite: false });
    const crosswalkMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, depthTest: false, depthWrite: false });

    for (const road of this.project.roads) {
      const r = road.rect;
      const cx = (r.x0 + r.x1) / 2;
      const cy = (r.y0 + r.y1) / 2;
      const isApproach = road.id === 'rd-existing' || road.id.startsWith('rd-east-branch') || road.id === 'r5';
      const mat = isApproach ? approachRoadMat : defaultRoadMat;
      if (road.polygon?.length) {
        let mesh: THREE.Mesh;
        if (isApproach) {
          const shape = new THREE.Shape(road.polygon.map(p => new THREE.Vector2(p.x, p.y)));
          const geom = new THREE.ShapeGeometry(shape);
          const pos = geom.getAttribute('position');
          const alphas = new Float32Array(pos.count);
          const minX = Math.min(...road.polygon.map(p => p.x));
          const maxX = Math.max(...road.polygon.map(p => p.x));
          const minY = Math.min(...road.polygon.map(p => p.y));
          const maxY = Math.max(...road.polygon.map(p => p.y));
          for (let i = 0; i < pos.count; i++) {
            const px = pos.getX(i);
            const py = pos.getY(i);
            let t = 1;
            if (road.id.startsWith('rd-east-branch')) {
              const span = Math.max(1, maxX - minX);
              t = Math.max(0, Math.min(1, 1 - (px - minX) / span));
            } else {
              if (py < -25) t = Math.max(0, Math.min(1, (py - minY) / Math.max(1, -25 - minY)));
              else if (py > 102) t = Math.max(0, Math.min(1, (maxY - py) / Math.max(1, maxY - 102)));
            }
            alphas[i] = t * t * (3 - 2 * t);
          }
          geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
          const fadeMat = new THREE.ShaderMaterial({
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
              uColor: { value: new THREE.Color('#2d3138') },
              uOpacity: { value: 0.78 }
            },
            vertexShader: `
              attribute float aAlpha;
              varying float vAlpha;
              void main() {
                vAlpha = aAlpha;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform vec3 uColor;
              uniform float uOpacity;
              varying float vAlpha;
              void main() {
                gl_FragColor = vec4(uColor, uOpacity * vAlpha);
              }
            `
          });
          mesh = new THREE.Mesh(geom, fadeMat);
        } else {
          const shape = new THREE.Shape(road.polygon.map(p => new THREE.Vector2(p.x, p.y)));
          mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
        }
        mesh.position.z = 0.08;
        mesh.renderOrder = isApproach ? 1 : 2;
        this.site.add(mesh);
        if (!isApproach) {
          const curb = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(road.polygon.map(p => new THREE.Vector3(p.x, p.y, 0.1))),
            curbMat
          );
          curb.renderOrder = 3;
          this.site.add(curb);
        }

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
          centerLine.renderOrder = 4;
          this.site.add(centerLine);

          for (let i = 0; i < 5; i++) {
            const x = 0.95 + i * 1.32 + 6;
            const bar = flatRect({ x0: x - 0.35, x1: x + 0.35, y0: -74.5 + 36, y1: -72.7 + 36 }, 0.12, crosswalkMat);
            bar.renderOrder = 4;
            this.site.add(bar);
          }
        } else {
          let centerPts: THREE.Vector3[] = [];
          if (road.polygon.length === 4) {
            const [p0, p1, p2, p3] = road.polygon;
            centerPts = road.axis === 'x'
              ? [new THREE.Vector3((p0.x + p3.x) / 2, (p0.y + p3.y) / 2, 0.11), new THREE.Vector3((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, 0.11)]
              : [new THREE.Vector3((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, 0.11), new THREE.Vector3((p2.x + p3.x) / 2, (p2.y + p3.y) / 2, 0.11)];
          } else if (road.polygon.length >= 6 && road.polygon.length % 2 === 0) {
            const half = road.polygon.length / 2;
            for (let i = 0; i < half; i++) {
              const a = road.polygon[i];
              const b = road.polygon[road.polygon.length - 1 - i];
              centerPts.push(new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, 0.11));
            }
          }
          if (centerPts.length >= 2) {
            const centerLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(centerPts), isApproach ? existingDash : dash);
            centerLine.computeLineDistances();
            centerLine.renderOrder = 4;
            this.site.add(centerLine);
          }
        }
        continue;
      }
      const roadMesh = flatRect(r, 0.08, mat);
      roadMesh.renderOrder = 2;
      this.site.add(roadMesh);

      const pts =
        road.axis === 'x'
          ? [new THREE.Vector3(r.x0 + 1, cy, 0.11), new THREE.Vector3(r.x1 - 1, cy, 0.11)]
          : [new THREE.Vector3(cx, r.y0 + 1, 0.11), new THREE.Vector3(cx, r.y1 - 1, 0.11)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), dash);
      line.computeLineDistances();
      line.renderOrder = 4;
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
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
      );
      mesh.renderOrder = 9;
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
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
      );
      mesh.position.set(dim.pos.x, dim.pos.y, 0.25);
      mesh.renderOrder = 9;
      if (dim.angleDeg) mesh.rotation.z = (dim.angleDeg * Math.PI) / 180;
      this.labels.add(mesh);
    }
  }

  private buildPlots(): void {
    for (const plot of this.project.plots) {
      const shape = new THREE.Shape(plot.polygon.map(p => new THREE.Vector2(p.x, p.y)));
      const geom = new THREE.ShapeGeometry(shape);
      const top = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false });
      const mesh = new THREE.Mesh(geom, top);
      mesh.position.z = 0.09;
      mesh.userData['plotId'] = plot.id;
      mesh.renderOrder = 5;

      const outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(plot.polygon.map(p => new THREE.Vector3(p.x, p.y, 0.04))),
        new THREE.LineBasicMaterial({ color: 0xd6ccbc, depthTest: false, depthWrite: false })
      );
      outline.renderOrder = 6;
      mesh.add(outline);

      const { texture, aspect } = textTexture(String(plot.no), {
        height: 72,
        color: '#ffffff',
        stroke: 'rgba(15, 23, 42, 0.78)'
      });
      const lh = Math.min(plot.width, plot.depth) * 0.34;
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(lh * aspect, lh),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
      );
      label.position.set(plot.center.x, plot.center.y, 0.06);
      label.renderOrder = 9;
      mesh.add(label);

      this.site.add(mesh);
      this.plotMeshes.push(mesh);
      this.visuals.set(plot.id, { plot, mesh, top, outline, label });
    }
  }

  private buildPhaseDivider(): void {
    const hasPhase4 = this.project.plots.some(p => p.id.startsWith('P4-'));
    const hasPhase3 = this.project.plots.some(p => p.id.startsWith('P') && !p.id.startsWith('P4-'));
    if (!hasPhase4 || !hasPhase3) return;
    const pts = [
      new THREE.Vector3(-57.5, 45.2, 0.2),
      new THREE.Vector3(2.2, 40.72, 0.2),
      new THREE.Vector3(61.3, 36.33, 0.2)
    ];
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineDashedMaterial({ color: 0xfbbf24, dashSize: 2.0, gapSize: 1.2, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false })
    );
    line.computeLineDistances();
    line.renderOrder = 8;
    this.site.add(line);
  }

  private buildAmenities(): void {
    const lawn = new THREE.MeshBasicMaterial({ color: 0x5c6e49, depthTest: false, depthWrite: false });
    const track = new THREE.MeshBasicMaterial({ color: 0x946b50, depthTest: false, depthWrite: false });

    for (const a of this.project.amenities) {
      if (a.kind !== 'park') continue;
      const r = a.rect;
      const w = r.x1 - r.x0;
      const d = r.y1 - r.y0;
      const mat = a.color ? new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, depthWrite: false }) : lawn;
      if (a.polygon?.length) {
        const shape = new THREE.Shape(a.polygon.map(p => new THREE.Vector2(p.x, p.y)));
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
        mesh.position.z = 0.09;
        mesh.renderOrder = 3;
        this.site.add(mesh);
        if (a.color) {
          const border = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(a.polygon.map(p => new THREE.Vector3(p.x, p.y, 0.14))),
            new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false })
          );
          border.renderOrder = 4;
          this.site.add(border);
        }
      } else {
        const parkMesh = flatRect(r, 0.09, mat);
        parkMesh.renderOrder = 3;
        this.site.add(parkMesh);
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
          new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
        );
        const pts = a.polygon?.length ? a.polygon : [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }];
        const lx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const ly = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        lbl.position.set(lx, ly, 0.24);
        lbl.renderOrder = 9;
        this.labels.add(lbl);
      }
      if (!a.polygon?.length && w >= 20 && d >= 10) {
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
    if (plot.id.startsWith('P4-')) {
      if (plot.status === 'available') return new THREE.Color('#15803d');
      if (plot.status === 'sold') return new THREE.Color('#9f3b58');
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
      const isPhase4 = v.plot.id.startsWith('P4-');
      v.top.color.copy(color);
      if (!isVisible) {
        v.top.opacity = 0.28;
      } else if (id === selectedId) {
        v.top.opacity = 0.94;
      } else if (v.plot.status === 'available') {
        v.top.opacity = 0.95;
      } else if (v.plot.status === 'hold') {
        v.top.opacity = 0.84;
      } else if (v.plot.status === 'booked' || v.plot.status === 'reserved') {
        v.top.opacity = 0.45;
      } else {
        v.top.opacity = isPhase4 ? 0.29 : 0.34;
      }
      v.label.visible = isVisible || id === selectedId;
      const outlineHex = !isVisible
        ? 0x64748b
        : v.plot.status === 'available'
          ? (isPhase4 ? 0xfde68a : 0xffffff)
          : v.plot.status === 'hold'
            ? 0xfef3c7
            : (isPhase4 ? 0xc49aa8 : 0x94a3b8);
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
      return { pos: this.localToWorld(mid, z), text: `${(e.length * 3.28084).toFixed(1)} ft` };
    });
  }

  // ───────────────────────────── frame update ─────────────────────────────

  tick(_timeMs: number): boolean {
    return false;
  }

  // ───────────────────────────── layers & helpers ─────────────────────────────

  isLayoutVisible(): boolean {
    return this.layoutVisible;
  }

  setLayoutVisible(visible: boolean): void {
    this.layoutVisible = visible;
    this.site.visible = visible;
    this.measureGroup.visible = visible;
    this.surroundingRoadsGroup.visible = visible;
  }

  setDim(value: number): void {
    this.baseDim = value;
    this.syncDim();
  }

  setRadiusCenter(x: number, y: number): void {
    this.radiusRingGroup.position.set(x, y, 0);
  }

  setRadiusKm(km: number): void {
    this.radiusMeters = km * 1000;
    this.radiusRingGroup.clear();
    this.buildRadiusRing();
    this.setZoom(this.currentZoom);
  }

  setZoom(zoom: number): void {
    this.currentZoom = zoom;
    this.zoomDimFactor = THREE.MathUtils.clamp((zoom - 13) / 2.5, 0, 1);
    this.syncDim();
    const radiusFactor = THREE.MathUtils.clamp((15.2 - zoom) / 1.0, 0, 1);
    this.radiusRingGroup.visible = radiusFactor > 0.02;
    if (this.radiusOutsideMaskMat) this.radiusOutsideMaskMat.opacity = 0.22 * radiusFactor;
    if (this.radiusFillMat) this.radiusFillMat.opacity = 0.14 * radiusFactor;
    if (this.radiusInnerGlowMat) this.radiusInnerGlowMat.opacity = 0.14 * radiusFactor;
    if (this.radiusHalfDashMat) this.radiusHalfDashMat.opacity = 0.35 * radiusFactor;
    if (this.radiusBorderMat) this.radiusBorderMat.opacity = 0.6 * radiusFactor;
    if (this.radiusDashMat) this.radiusDashMat.opacity = 0.95 * radiusFactor;
    if (this.lastPoiPoints && Math.abs(zoom - this.lastRenderedRouteZoom) >= 0.25) {
      this.renderPoiRibbon(this.lastPoiPoints, zoom);
    }
    if (this.lastProjectLinks && Math.abs(zoom - this.lastRenderedLinkZoom) >= 0.25) {
      this.renderProjectLinks(this.lastProjectLinks, zoom);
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

  private buildRadiusRing(): void {
    const R = this.radiusMeters;
    const segments = 128;
    const halfW = Math.max(15, R * 0.005);

    this.radiusOutsideMaskMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.22,
      depthTest: false,
      depthWrite: false
    });
    const outsideMask = new THREE.Mesh(
      new THREE.RingGeometry(R, Math.max(45000, R * 5), segments),
      this.radiusOutsideMaskMat
    );
    outsideMask.position.z = 0.03;
    outsideMask.renderOrder = -4;
    this.radiusRingGroup.add(outsideMask);

    this.radiusFillMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.14,
      depthTest: false,
      depthWrite: false
    });
    const fill = new THREE.Mesh(new THREE.CircleGeometry(R, segments), this.radiusFillMat);
    fill.position.z = 0.04;
    fill.renderOrder = -3;
    this.radiusRingGroup.add(fill);

    this.radiusInnerGlowMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.14,
      depthTest: false,
      depthWrite: false
    });
    const innerGlow = new THREE.Mesh(new THREE.RingGeometry(R * 0.9, R, segments), this.radiusInnerGlowMat);
    innerGlow.position.z = 0.05;
    innerGlow.renderOrder = -2;
    this.radiusRingGroup.add(innerGlow);

    const halfPts: THREE.Vector3[] = [];
    const halfR = R * 0.5;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      halfPts.push(new THREE.Vector3(Math.cos(a) * halfR, Math.sin(a) * halfR, 0.12));
    }
    this.radiusHalfDashMat = new THREE.LineDashedMaterial({
      color: 0xffffff,
      dashSize: R * 0.025,
      gapSize: R * 0.025,
      transparent: true,
      opacity: 0.35,
      depthTest: false,
      depthWrite: false
    });
    const halfLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(halfPts), this.radiusHalfDashMat);
    halfLine.computeLineDistances();
    halfLine.renderOrder = -1;
    this.radiusRingGroup.add(halfLine);

    this.radiusBorderMat = new THREE.MeshBasicMaterial({
      color: 0x3d2b1f,
      transparent: true,
      opacity: 0.6,
      depthTest: false,
      depthWrite: false
    });
    const border = new THREE.Mesh(new THREE.RingGeometry(R - halfW, R + halfW, segments), this.radiusBorderMat);
    border.position.z = 0.14;
    border.renderOrder = 0;
    this.radiusRingGroup.add(border);

    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0.16));
    }
    this.radiusDashMat = new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: R * 0.036,
      gapSize: R * 0.02,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false
    });
    const dashLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.radiusDashMat);
    dashLine.computeLineDistances();
    dashLine.renderOrder = 1;
    this.radiusRingGroup.add(dashLine);

    this.radiusRingGroup.visible = false;
  }

  private buildOuterBoundary(): void {
    const b = this.project.bounds;
    const rawPts: Vec2[] = this.project.boundary?.length
      ? [...this.project.boundary, this.project.boundary[0]]
      : [
          { x: b.x0 - 0.6, y: b.y0 - 0.6 },
          { x: b.x1 + 0.6, y: b.y0 - 0.6 },
          { x: b.x1 + 0.6, y: b.y1 + 0.6 },
          { x: b.x0 - 0.6, y: b.y1 + 0.6 },
          { x: b.x0 - 0.6, y: b.y0 - 0.6 }
        ];

    const wallMat = new THREE.MeshBasicMaterial({ color: 0xe6dfd3, depthTest: false, depthWrite: false });
    const copingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
    const pillarMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
    const capMat = new THREE.MeshBasicMaterial({ color: 0x3d2b1f, depthTest: false, depthWrite: false });

    const ent = this.project.entrance;
    for (let i = 0; i < rawPts.length - 1; i++) {
      const a = rawPts[i];
      const c = rawPts[i + 1];
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.2) continue;

      const mx = (a.x + c.x) / 2;
      const my = (a.y + c.y) / 2;
      // Leave the main entrance arch gap open.
      if (ent && len < 10 && Math.hypot(mx - ent.x, my - ent.y) < 4.5) continue;

      const angle = Math.atan2(dy, dx);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 0.46, 0.85), wallMat);
      wall.position.set(mx, my, 0.425);
      wall.rotation.z = angle;
      wall.renderOrder = 7;
      this.site.add(wall);

      const coping = new THREE.Mesh(new THREE.BoxGeometry(len, 0.58, 0.14), copingMat);
      coping.position.set(mx, my, 0.88);
      coping.rotation.z = angle;
      coping.renderOrder = 7;
      this.site.add(coping);
    }

    const pillarGeo = new THREE.BoxGeometry(0.82, 0.82, 1.15);
    const capGeo = new THREE.BoxGeometry(0.96, 0.96, 0.14);
    for (let i = 0; i < rawPts.length - 1; i++) {
      const pt = rawPts[i];
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(pt.x, pt.y, 0.575);
      pillar.renderOrder = 7;
      this.site.add(pillar);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(pt.x, pt.y, 1.18);
      cap.renderOrder = 7;
      this.site.add(cap);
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
    const casingHalf = THREE.MathUtils.clamp(7.5 * mpp, 2.2, 600);
    const innerHalf = THREE.MathUtils.clamp(4.5 * mpp, 1.3, 360);
    const pinOuterR = THREE.MathUtils.clamp(10.0 * mpp, 3.2, 720);
    const pinInnerR = THREE.MathUtils.clamp(6.0 * mpp, 1.9, 440);

    const casingMat = new THREE.MeshBasicMaterial({ color: 0x3d2b1f, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, depthTest: false, depthWrite: false });

    const casingMesh = new THREE.Mesh(this.buildRibbonGeometry(pathPts, casingHalf, 0.18), casingMat);
    casingMesh.renderOrder = 2;
    casingMesh.frustumCulled = false;
    const innerMesh = new THREE.Mesh(this.buildRibbonGeometry(pathPts, innerHalf, 0.18), innerMat);
    innerMesh.renderOrder = 3;
    innerMesh.frustumCulled = false;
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

  setProjectLinks(links: { to: THREE.Vector3; isNearest: boolean; archSign: number }[] | null): void {
    if (!links || links.length === 0) {
      this.lastProjectLinks = null;
      this.projectLinkGroup.clear();
      return;
    }
    this.lastProjectLinks = links;
    this.renderProjectLinks(links, this.currentZoom);
  }

  private renderProjectLinks(links: { to: THREE.Vector3; isNearest: boolean; archSign: number }[], zoom: number): void {
    this.lastRenderedLinkZoom = zoom;
    this.projectLinkGroup.clear();

    const cosLat = Math.cos((this.project.origin.lat * Math.PI) / 180);
    const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
    const origin = new THREE.Vector3(0, 0, 0.2);

    const casingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const nearestMat = new THREE.MeshBasicMaterial({ color: 0x0d9468, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const otherMat = new THREE.MeshBasicMaterial({ color: 0x3f3f46, side: THREE.DoubleSide, depthTest: false, depthWrite: false });

    const originOuterR = THREE.MathUtils.clamp(7.5 * mpp, 2.5, 520);
    const originInnerR = THREE.MathUtils.clamp(4.5 * mpp, 1.5, 320);

    for (const link of links) {
      const b = link.to;
      const dx = b.x;
      const dy = b.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) continue;

      const nx = -dy / dist;
      const ny = dx / dist;
      const arch = Math.min(dist * 0.14, 340) * link.archSign;
      const ctrl = new THREE.Vector3(dx / 2 + nx * arch, dy / 2 + ny * arch, 0.2);

      const arcPts: THREE.Vector3[] = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const omt = 1 - t;
        arcPts.push(new THREE.Vector3(
          2 * omt * t * ctrl.x + t * t * b.x,
          2 * omt * t * ctrl.y + t * t * b.y,
          0.2
        ));
      }

      const casingHalf = link.isNearest ? THREE.MathUtils.clamp(5.2 * mpp, 2.0, 380) : THREE.MathUtils.clamp(4.0 * mpp, 1.6, 300);
      const innerHalf = link.isNearest ? THREE.MathUtils.clamp(3.0 * mpp, 1.2, 220) : THREE.MathUtils.clamp(2.2 * mpp, 1.0, 170);
      const dotOuterR = link.isNearest ? originOuterR : THREE.MathUtils.clamp(6.0 * mpp, 2.0, 400);
      const dotInnerR = link.isNearest ? originInnerR : THREE.MathUtils.clamp(3.5 * mpp, 1.2, 240);
      const innerMat = link.isNearest ? nearestMat : otherMat;

      const casingMesh = new THREE.Mesh(this.buildRibbonGeometry(arcPts, casingHalf, 0.2), casingMat);
      casingMesh.renderOrder = link.isNearest ? 3 : 1;
      casingMesh.frustumCulled = false;
      const innerMesh = new THREE.Mesh(this.buildRibbonGeometry(arcPts, innerHalf, 0.2), innerMat);
      innerMesh.renderOrder = link.isNearest ? 4 : 2;
      innerMesh.frustumCulled = false;
      this.projectLinkGroup.add(casingMesh, innerMesh);

      const destOuter = new THREE.Mesh(new THREE.CircleGeometry(dotOuterR, 20), casingMat);
      destOuter.position.set(b.x, b.y, 0.2);
      destOuter.renderOrder = 5;
      const destInner = new THREE.Mesh(new THREE.CircleGeometry(dotInnerR, 20), innerMat);
      destInner.position.set(b.x, b.y, 0.2);
      destInner.renderOrder = 6;
      this.projectLinkGroup.add(destOuter, destInner);
    }

    const startOuter = new THREE.Mesh(new THREE.CircleGeometry(originOuterR, 20), casingMat);
    startOuter.position.copy(origin);
    startOuter.renderOrder = 5;
    const startInner = new THREE.Mesh(new THREE.CircleGeometry(originInnerR, 20), nearestMat);
    startInner.position.copy(origin);
    startInner.renderOrder = 6;
    this.projectLinkGroup.add(startOuter, startInner);
  }

  setSurroundingRoads(roads: SurroundingRoad[]): void {
    while (this.surroundingRoadsGroup.children.length) {
      const child = this.surroundingRoadsGroup.children.pop() as THREE.Object3D;
      const obj = child as THREE.Mesh;
      obj.geometry?.dispose?.();
      const mat = obj.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach(m => m.dispose());
      else mat?.dispose?.();
    }
    if (!roads.length) return;

    const rad = (-this.project.rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const b = this.project.bounds;
    const distOutsideBounds = (p: Vec2): number => {
      const lx = p.x * cosR - p.y * sinR;
      const ly = p.x * sinR + p.y * cosR;
      const dx = lx < b.x0 ? b.x0 - lx : lx > b.x1 ? lx - b.x1 : 0;
      const dy = ly < b.y0 ? b.y0 - ly : ly > b.y1 ? ly - b.y1 : 0;
      return Math.hypot(dx, dy);
    };

    const roadColor = new THREE.Color('#2d3138');
    const dashMat = new THREE.LineDashedMaterial({
      color: 0xe2e8f0,
      dashSize: 2.4,
      gapSize: 2.4,
      transparent: true,
      opacity: 0.35
    });

    for (const road of roads) {
      const pts = road.points;
      if (pts.length < 2) continue;
      const halfW = road.width / 2;
      const n = pts.length;
      const positions = new Float32Array(n * 2 * 3);
      const alphas = new Float32Array(n * 2);
      const indices: number[] = [];
      const linePts: THREE.Vector3[] = [];

      for (let i = 0; i < n; i++) {
        const p = pts[i];
        linePts.push(new THREE.Vector3(p.x, p.y, 0.055));

        let nx = 0;
        let ny = 0;
        if (i === 0) {
          const dx = pts[1].x - p.x;
          const dy = pts[1].y - p.y;
          const len = Math.hypot(dx, dy) || 1;
          nx = -dy / len;
          ny = dx / len;
        } else if (i === n - 1) {
          const dx = p.x - pts[i - 1].x;
          const dy = p.y - pts[i - 1].y;
          const len = Math.hypot(dx, dy) || 1;
          nx = -dy / len;
          ny = dx / len;
        } else {
          const dx1 = p.x - pts[i - 1].x;
          const dy1 = p.y - pts[i - 1].y;
          const l1 = Math.hypot(dx1, dy1) || 1;
          const n1x = -dy1 / l1;
          const n1y = dx1 / l1;

          const dx2 = pts[i + 1].x - p.x;
          const dy2 = pts[i + 1].y - p.y;
          const l2 = Math.hypot(dx2, dy2) || 1;
          const n2x = -dy2 / l2;
          const n2y = dx2 / l2;

          let mx = n1x + n2x;
          let my = n1y + n2y;
          const mLen = Math.hypot(mx, my);
          if (mLen < 0.001) {
            nx = n1x;
            ny = n1y;
          } else {
            mx /= mLen;
            my /= mLen;
            const dot = mx * n1x + my * n1y;
            const scale = Math.min(1.6, 1 / Math.max(0.4, dot));
            nx = mx * scale;
            ny = my * scale;
          }
        }

        const t = Math.max(0, Math.min(1, 1 - distOutsideBounds(p) / 50));
        const alpha = t * t * (3 - 2 * t);

        const idx = i * 2;
        positions[idx * 3] = p.x + nx * halfW;
        positions[idx * 3 + 1] = p.y + ny * halfW;
        positions[idx * 3 + 2] = 0.05;
        alphas[idx] = alpha;

        positions[(idx + 1) * 3] = p.x - nx * halfW;
        positions[(idx + 1) * 3 + 1] = p.y - ny * halfW;
        positions[(idx + 1) * 3 + 2] = 0.05;
        alphas[idx + 1] = alpha;

        if (i < n - 1) {
          indices.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
      geom.setIndex(indices);

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uColor: { value: roadColor },
          uOpacity: { value: 0.82 }
        },
        vertexShader: `
          attribute float aAlpha;
          varying float vAlpha;
          void main() {
            vAlpha = aAlpha;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vAlpha;
          void main() {
            gl_FragColor = vec4(uColor, uOpacity * vAlpha);
          }
        `
      });

      const mesh = new THREE.Mesh(geom, mat);
      mesh.renderOrder = -1;
      mesh.frustumCulled = false;
      this.surroundingRoadsGroup.add(mesh);

      const centerLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts), dashMat);
      centerLine.computeLineDistances();
      centerLine.renderOrder = 0;
      this.surroundingRoadsGroup.add(centerLine);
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
