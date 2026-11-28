import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Property } from '../models/property.model';
import { NotificationService } from './notification.service';
import { SubscriptionService } from './subscription.service';
import { AuthService } from './auth.service';

export interface CompareUpgradePrompt {
  reason: 'explorer' | 'limit_reached';
  currentPlanId: string;
  currentPlanName: string;
  used: number;
  limit: number;
  recommendedPlanId: string;
  recommendedPlanName: string;
  recommendedPlanLimit: number;
  recommendedPlanPrice: string;
}

export interface CoreDifferenceItem {
  type: 'price' | 'rate' | 'road' | 'area' | 'approval' | 'facing' | 'location';
  title: string;
  summary: string;
  winnerIndex: 0 | 1 | 2 | null;
  winnerName?: string;
  badgeText: string;
  badgeType: 'advantage' | 'neutral' | 'info';
}

export type SpecImpact = 'best' | 'warn' | 'diff' | 'neutral';

export interface CompareSpecRow {
  category: 'Financials & Value' | 'Land & Dimensions' | 'Legal & Approvals' | 'Location & Accessibility' | 'Media & Verifications';
  label: string;
  icon: string;
  values: [string, string, string];
  value1: string;
  value2: string;
  value3: string;
  isDifferent: boolean;
  impacts: [SpecImpact, SpecImpact, SpecImpact];
  impactLabels: [string, string, string];
  advantageIndex?: 0 | 1 | 2 | null;
  advantageLabel?: string;
}

export function parseNumericPrice(priceStr: string | undefined): number {
  if (!priceStr) return 0;
  const cleaned = priceStr.replace(/,/g, '').trim();
  const crMatch = cleaned.match(/([\d.]+)\s*Cr/i);
  if (crMatch) return Math.round(parseFloat(crMatch[1]) * 10000000);
  const lMatch = cleaned.match(/([\d.]+)\s*(?:L|Lakh|Lakhs|Lacs)/i);
  if (lMatch) return Math.round(parseFloat(lMatch[1]) * 100000);
  const kMatch = cleaned.match(/([\d.]+)\s*K/i);
  if (kMatch) return Math.round(parseFloat(kMatch[1]) * 1000);
  const numMatch = cleaned.replace(/[^\d.]/g, '');
  const val = parseFloat(numMatch);
  return isNaN(val) ? 0 : Math.round(val);
}

export function parseNumericRate(rateStr: string | undefined): number {
  if (!rateStr) return 0;
  const cleaned = rateStr.replace(/,/g, '').replace(/[^\d.]/g, '');
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : Math.round(val);
}

export function formatPriceLakhsOrCrores(amount: number): string {
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)} Cr`;
  } else if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} Lakhs`;
  } else {
    return `₹${amount.toLocaleString('en-IN')}`;
  }
}

@Injectable({
  providedIn: 'root'
})
export class CompareService {
  private readonly notificationService = inject(NotificationService);
  private readonly subscriptionService = inject(SubscriptionService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  // Maximum properties to compare side-by-side at once is 3
  public readonly MAX_COMPARE_COUNT = 3;

  private readonly _isAdminRoute = signal<boolean>(this.router.url.startsWith('/admin'));

  // Selected properties signal (max length 2)
  private readonly _selectedProperties = signal<Property[]>([]);
  public readonly selectedProperties = this._selectedProperties.asReadonly();

  // Modal open/close state
  public readonly isCompareModalOpen = signal<boolean>(false);

  // Upgrade prompt modal state
  public readonly isUpgradeModalOpen = signal<boolean>(false);
  public readonly upgradePrompt = signal<CompareUpgradePrompt | null>(null);
  public readonly isConsumingComparison = signal<boolean>(false);

  // Toggle to show only different rows in specs matrix
  public readonly showOnlyDifferences = signal<boolean>(false);

  // Track unique pairs already compared under current user & plan
  private readonly _comparedPairs = signal<Set<string>>(new Set<string>());
  public readonly comparedPairs = this._comparedPairs.asReadonly();

  public readonly activePlanId = computed<string>(() => this.subscriptionService.activePlanId());
  public readonly activePlanName = computed<string>(() => this.subscriptionService.activePlanName());

  public readonly comparisonLimit = computed<number>(() => {
    if (this._isAdminRoute()) {
      return 999;
    }
    const planId = this.activePlanId();
    if (!this.authService.isLoggedIn() || planId === 'explorer') {
      return 0;
    }
    const tierFallback: Record<string, number> = {
      explorer: 0,
      smart_buyer: 2,
      priority_buyer: 5,
      vip_concierge: 20
    };
    const ent = this.subscriptionService.entitlements();
    if (ent && ent.planId === planId && typeof ent.comparisonLimit === 'number') {
      return ent.comparisonLimit;
    }
    return tierFallback[planId] ?? 0;
  });

  public readonly comparisonsUsed = computed<number>(() => {
    return this.subscriptionService.entitlements()?.comparisonsUsed ?? 0;
  });

  public readonly comparisonsRemaining = computed<number>(() => {
    return Math.max(0, this.comparisonLimit() - this.comparisonsUsed());
  });

  public readonly isExplorerOrGuest = computed<boolean>(() => {
    if (this._isAdminRoute()) {
      return false;
    }
    return !this.authService.isLoggedIn() || this.activePlanId() === 'explorer' || this.comparisonLimit() <= 0;
  });

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this._isAdminRoute.set(e.urlAfterRedirects.startsWith('/admin'));
      });

    effect(() => {
      const userId = this.authService.currentUser()?.id || 0;
      const planId = this.activePlanId();
      const used = this.comparisonsUsed();
      const localPairs = this.loadComparedPairs(userId, planId, used);
      const dbPairs = this.subscriptionService.comparedPairs();
      const merged = new Set<string>([...Array.from(localPairs), ...Array.from(dbPairs)]);
      this._comparedPairs.set(merged);

      if (!this._isAdminRoute() && (!this.authService.isLoggedIn() || planId === 'explorer')) {
        if (this._selectedProperties().length > 0) {
          this._selectedProperties.set([]);
        }
        if (this.isCompareModalOpen()) {
          this.isCompareModalOpen.set(false);
        }
      }
    });
  }

  public isAdminContext(): boolean {
    return this.router.url.startsWith('/admin');
  }

  private getPairStorageKey(userId: number, planId: string): string {
    return `fap_compared_pairs_${userId}_${planId}`;
  }

  private loadComparedPairs(userId: number, planId: string, usedCount: number): Set<string> {
    if (userId <= 0 || planId === 'explorer' || usedCount === 0 || typeof window === 'undefined' || !window.localStorage) {
      return new Set<string>();
    }
    try {
      const raw = localStorage.getItem(this.getPairStorageKey(userId, planId));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? new Set<string>(parsed) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  }

  private saveComparedPairs(pairs: Set<string>): void {
    const userId = this.authService.currentUser()?.id || 0;
    const planId = this.activePlanId();
    if (userId <= 0 || typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      localStorage.setItem(this.getPairStorageKey(userId, planId), JSON.stringify(Array.from(pairs)));
    } catch { }
  }

  private buildPairKey(id1: string, id2: string): string {
    return [id1.trim().toUpperCase(), id2.trim().toUpperCase()].sort().join('::');
  }

  public isCurrentPairAlreadyCompared(): boolean {
    const list = this._selectedProperties();
    if (list.length < 2) return false;
    return this._comparedPairs().has(this.buildPairKey(list[0].id, list[1].id));
  }

  /**
   * Property 1 (Left column)
   */
  public readonly propertyLeft = computed<Property | null>(() => {
    const list = this._selectedProperties();
    return list.length > 0 ? list[0] : null;
  });

  /**
   * Property 2 (Center column)
   */
  public readonly propertyRight = computed<Property | null>(() => {
    const list = this._selectedProperties();
    return list.length > 1 ? list[1] : null;
  });

  /**
   * Property 3 (Right column)
   */
  public readonly propertyThird = computed<Property | null>(() => {
    const list = this._selectedProperties();
    return list.length > 2 ? list[2] : null;
  });

  /**
   * Fixed 3-slot tuple for 3-column desktop grid rendering
   */
  public readonly propertySlots = computed<[Property | null, Property | null, Property | null]>(() => {
    const list = this._selectedProperties();
    return [list[0] ?? null, list[1] ?? null, list[2] ?? null];
  });

  private shortName(p: Property, idx: number): string {
    return p.projectName || p.title || `Project ${idx + 1}`;
  }

  /**
   * Computed Core Differences summary when 2 or 3 properties are compared
   */
  public readonly coreDifferences = computed<CoreDifferenceItem[]>(() => {
    const props = this._selectedProperties();
    if (props.length < 2) return [];

    const diffs: CoreDifferenceItem[] = [];

    // 1. Total Price Difference
    const prices = props.map((p, idx) => ({ idx, name: this.shortName(p, idx), val: parseNumericPrice(p.price) })).filter(x => x.val > 0);
    if (prices.length >= 2) {
      const sorted = [...prices].sort((a, b) => a.val - b.val);
      const low = sorted[0];
      const high = sorted[sorted.length - 1];
      if (low.val < high.val) {
        const diffAmount = high.val - low.val;
        const formattedDiff = formatPriceLakhsOrCrores(diffAmount);
        const pct = Math.round((diffAmount / high.val) * 100);
        diffs.push({
          type: 'price',
          title: 'Total Price Savings',
          summary: `${low.name} is ${formattedDiff} (${pct}%) lower than the highest-priced option (${high.name}).`,
          winnerIndex: low.idx as 0 | 1 | 2,
          winnerName: low.name,
          badgeText: `Saves ${formattedDiff}`,
          badgeType: 'advantage'
        });
      }
    }

    // 2. Price per Sq.Ft Rate Difference
    const rates = props.map((p, idx) => ({ idx, name: this.shortName(p, idx), val: parseNumericRate(p.pricePerSqFt) })).filter(x => x.val > 0);
    if (rates.length >= 2) {
      const sorted = [...rates].sort((a, b) => a.val - b.val);
      const low = sorted[0];
      const high = sorted[sorted.length - 1];
      if (low.val < high.val) {
        const rateDiff = high.val - low.val;
        diffs.push({
          type: 'rate',
          title: 'Economical Rate per Sq.Ft',
          summary: `${low.name} offers the lowest rate at ₹${low.val.toLocaleString('en-IN')}/sq.ft (₹${rateDiff.toLocaleString('en-IN')}/sq.ft less than ${high.name}).`,
          winnerIndex: low.idx as 0 | 1 | 2,
          winnerName: low.name,
          badgeText: `₹${rateDiff}/sq.ft Lower`,
          badgeType: 'advantage'
        });
      }
    }

    // 3. Road Width Access
    const roads = props.map((p, idx) => ({
      idx,
      name: this.shortName(p, idx),
      val: p.roadWidthFt || (p.plotDetails?.frontageRoadWidth ? parseInt(p.plotDetails.frontageRoadWidth, 10) : 0)
    })).filter(x => x.val > 0);
    if (roads.length >= 2) {
      const sorted = [...roads].sort((a, b) => b.val - a.val);
      const wide = sorted[0];
      const narrow = sorted[sorted.length - 1];
      if (wide.val > narrow.val) {
        const roadDiff = wide.val - narrow.val;
        diffs.push({
          type: 'road',
          title: 'Wider Approach Road',
          summary: `${wide.name} has the widest approach road at ${wide.val} ft (+${roadDiff} ft wider than ${narrow.name}).`,
          winnerIndex: wide.idx as 0 | 1 | 2,
          winnerName: wide.name,
          badgeText: `${wide.val} ft Road`,
          badgeType: 'advantage'
        });
      }
    }

    // 4. Patta Type & Legal Clearance
    const pattaFlags = props.map((p, idx) => ({
      idx,
      name: this.shortName(p, idx),
      isInd: (p.pattaType || p.plotDetails?.pattaStatus || '').toLowerCase().includes('individual')
    }));
    const indList = pattaFlags.filter(x => x.isInd);
    if (indList.length > 0 && indList.length < props.length) {
      const winner = indList[0];
      diffs.push({
        type: 'approval',
        title: 'Patta Certification',
        summary: `${indList.map(x => x.name).join(' & ')} ${indList.length === 1 ? 'carries' : 'carry'} Individual Patta title clearance.`,
        winnerIndex: winner.idx as 0 | 1 | 2,
        winnerName: winner.name,
        badgeText: 'Individual Patta',
        badgeType: 'advantage'
      });
    }

    // 5. Approvals (DTCP / CMDA / RERA)
    const approvalFlags = props.map((p, idx) => {
      const dtcp = (p.dtcpApproved || '').toLowerCase();
      return {
        idx,
        name: this.shortName(p, idx),
        approved: dtcp === 'yes' || dtcp.includes('approved') || !!p.badges?.rera
      };
    });
    const appList = approvalFlags.filter(x => x.approved);
    if (appList.length > 0 && appList.length < props.length) {
      const winner = appList[0];
      diffs.push({
        type: 'approval',
        title: 'Statutory Approval',
        summary: `${appList.map(x => x.name).join(' & ')} ${appList.length === 1 ? 'has' : 'have'} verified DTCP/CMDA/RERA sanction.`,
        winnerIndex: winner.idx as 0 | 1 | 2,
        winnerName: winner.name,
        badgeText: 'DTCP/RERA Approved',
        badgeType: 'advantage'
      });
    }

    // 6. Land Extent / Plot Area
    const areas = props.map((p, idx) => ({
      idx,
      name: this.shortName(p, idx),
      val: p.plotSizeSqft || parseInt((p.sqft || '').replace(/[^\d]/g, ''), 10) || 0
    })).filter(x => x.val > 0);
    if (areas.length >= 2) {
      const sorted = [...areas].sort((a, b) => b.val - a.val);
      const large = sorted[0];
      const small = sorted[sorted.length - 1];
      if (large.val - small.val >= 50) {
        const areaDiff = large.val - small.val;
        diffs.push({
          type: 'area',
          title: 'Larger Plot / Carpet Area',
          summary: `${large.name} offers ${large.val.toLocaleString('en-IN')} sq.ft (+${areaDiff.toLocaleString('en-IN')} sq.ft more than ${small.name}).`,
          winnerIndex: large.idx as 0 | 1 | 2,
          winnerName: large.name,
          badgeText: `+${areaDiff.toLocaleString('en-IN')} sq.ft`,
          badgeType: 'advantage'
        });
      }
    }

    // 7. Facing Orientation
    const facings = props.map(p => p.facing || p.facingOrView || '').filter(Boolean);
    const distinctFacings = Array.from(new Set(facings.map(f => f.toLowerCase())));
    if (distinctFacings.length > 1) {
      diffs.push({
        type: 'facing',
        title: 'Facing & Vastu Direction',
        summary: props.map((p, i) => `${this.shortName(p, i)}: ${p.facing || p.facingOrView || '—'}`).join(' · '),
        winnerIndex: null,
        badgeText: facings.join(' / '),
        badgeType: 'info'
      });
    }

    return diffs;
  });

  /**
   * Computed full specifications matrix with 3-column side-by-side values and diff indicators
   */
  public readonly comparisonSpecs = computed<CompareSpecRow[]>(() => {
    const p1 = this.propertyLeft();
    const p2 = this.propertyRight();
    const p3 = this.propertyThird();
    const selectedCount = this._selectedProperties().length;
    if (selectedCount === 0) return [];

    const rows: CompareSpecRow[] = [];

    const cleanVal = (raw: any): string =>
      raw !== undefined && raw !== null && raw !== '' ? String(raw).trim() : '—';

    const buildNumericImpacts = (
      nums: number[],
      prefer: 'min' | 'max',
      bestLabel: string,
      warnLabel: string
    ): { impacts: [SpecImpact, SpecImpact, SpecImpact]; labels: [string, string, string]; advIdx: 0 | 1 | 2 | null; advNote: string } => {
      const impacts: [SpecImpact, SpecImpact, SpecImpact] = ['neutral', 'neutral', 'neutral'];
      const labels: [string, string, string] = ['', '', ''];
      const valid = nums.map((v, i) => ({ v, i })).filter(x => x.i < selectedCount && x.v > 0);
      if (valid.length < 2) {
        return { impacts, labels, advIdx: null, advNote: '' };
      }
      const minVal = Math.min(...valid.map(x => x.v));
      const maxVal = Math.max(...valid.map(x => x.v));
      if (minVal === maxVal) {
        return { impacts, labels, advIdx: null, advNote: '' };
      }
      const bestVal = prefer === 'min' ? minVal : maxVal;
      const warnVal = prefer === 'min' ? maxVal : minVal;
      const bestWinners: number[] = [];
      for (const item of valid) {
        if (item.v === bestVal) {
          impacts[item.i] = 'best';
          labels[item.i] = bestLabel;
          bestWinners.push(item.i);
        } else if (item.v === warnVal) {
          impacts[item.i] = 'warn';
          labels[item.i] = warnLabel;
        } else {
          impacts[item.i] = 'diff';
          labels[item.i] = 'Mid Range';
        }
      }
      const advIdx = bestWinners.length === 1 ? (bestWinners[0] as 0 | 1 | 2) : null;
      return { impacts, labels, advIdx, advNote: advIdx !== null ? bestLabel : '' };
    };

    const addRow = (
      category: CompareSpecRow['category'],
      label: string,
      icon: string,
      v1Raw: any,
      v2Raw: any,
      v3Raw: any,
      custom?: { impacts: [SpecImpact, SpecImpact, SpecImpact]; labels: [string, string, string]; advIdx?: 0 | 1 | 2 | null; advNote?: string }
    ) => {
      const s1 = cleanVal(v1Raw);
      const s2 = cleanVal(v2Raw);
      const s3 = cleanVal(v3Raw);
      const activeVals = [s1, s2, s3].slice(0, selectedCount).map(v => v.toLowerCase());
      const isDiff = selectedCount > 1 && new Set(activeVals).size > 1;
      let impacts: [SpecImpact, SpecImpact, SpecImpact] = custom
        ? [...custom.impacts] as [SpecImpact, SpecImpact, SpecImpact]
        : ['neutral', 'neutral', 'neutral'];
      const impactLabels: [string, string, string] = custom
        ? [...custom.labels] as [string, string, string]
        : ['', '', ''];

      if (!custom && isDiff) {
        for (let i = 0; i < selectedCount; i++) {
          impacts[i] = 'diff';
        }
      }

      rows.push({
        category,
        label,
        icon,
        values: [s1, s2, s3],
        value1: s1,
        value2: s2,
        value3: s3,
        isDifferent: isDiff,
        impacts,
        impactLabels,
        advantageIndex: custom?.advIdx ?? null,
        advantageLabel: custom?.advNote ?? ''
      });
    };

    // Financials
    const priceRes = buildNumericImpacts(
      [parseNumericPrice(p1?.price), parseNumericPrice(p2?.price), parseNumericPrice(p3?.price)],
      'min',
      'Lowest Price',
      'Higher Price'
    );
    addRow('Financials & Value', 'Total Price', 'payments', p1?.price, p2?.price, p3?.price, priceRes);

    const rateRes = buildNumericImpacts(
      [parseNumericRate(p1?.pricePerSqFt), parseNumericRate(p2?.pricePerSqFt), parseNumericRate(p3?.pricePerSqFt)],
      'min',
      'Best Value',
      'Higher Rate'
    );
    addRow('Financials & Value', 'Rate / Sq.Ft', 'price_change', p1?.pricePerSqFt, p2?.pricePerSqFt, p3?.pricePerSqFt, rateRes);

    addRow('Financials & Value', 'Brokerage', 'percent', p1 ? (p1.badges?.brokerage || '0% Direct') : '', p2 ? (p2.badges?.brokerage || '0% Direct') : '', p3 ? (p3.badges?.brokerage || '0% Direct') : '');
    addRow('Financials & Value', 'Property Type', 'category', p1?.propertyType, p2?.propertyType, p3?.propertyType);
    addRow('Financials & Value', 'Configuration', 'bed', p1?.bhkBadge, p2?.bhkBadge, p3?.bhkBadge);

    // Land & Dimensions
    const sqftOf = (p: Property | null) => p?.plotSizeSqft || parseInt((p?.sqft || '').replace(/[^\d]/g, ''), 10) || 0;
    const areaRes = buildNumericImpacts([sqftOf(p1), sqftOf(p2), sqftOf(p3)], 'max', 'Largest Area', 'Smaller Area');
    addRow(
      'Land & Dimensions',
      'Plot / Area (Sq.Ft)',
      'square_foot',
      p1?.sqft || (p1?.plotSizeSqft ? `${p1.plotSizeSqft} sq.ft` : ''),
      p2?.sqft || (p2?.plotSizeSqft ? `${p2.plotSizeSqft} sq.ft` : ''),
      p3?.sqft || (p3?.plotSizeSqft ? `${p3.plotSizeSqft} sq.ft` : ''),
      areaRes
    );

    const centsNum = (p: Property | null) => {
      const raw = p?.plotSizeCents || p?.masterDetails?.plotSizeCents || '';
      const parsed = parseFloat(String(raw).replace(/[^\d.]/g, ''));
      return isNaN(parsed) ? 0 : parsed;
    };
    const centsOf = (p: Property | null) =>
      p?.plotSizeCents ? `${p.plotSizeCents} Cents` : (p?.masterDetails?.plotSizeCents ? `${p.masterDetails.plotSizeCents} Cents` : '');
    const centsRes = buildNumericImpacts([centsNum(p1), centsNum(p2), centsNum(p3)], 'max', 'Larger Extent', 'Smaller Extent');
    addRow('Land & Dimensions', 'Land Extent (Cents)', 'straighten', centsOf(p1), centsOf(p2), centsOf(p3), centsRes);

    const roadOf = (p: Property | null) =>
      p?.roadWidthFt || (p?.plotDetails?.frontageRoadWidth ? parseInt(p.plotDetails.frontageRoadWidth, 10) : 0);
    const roadRes = buildNumericImpacts([roadOf(p1), roadOf(p2), roadOf(p3)], 'max', 'Widest Road', 'Narrower Road');
    addRow(
      'Land & Dimensions',
      'Access Road Width',
      'signpost',
      roadOf(p1) ? `${roadOf(p1)} Feet` : '',
      roadOf(p2) ? `${roadOf(p2)} Feet` : '',
      roadOf(p3) ? `${roadOf(p3)} Feet` : '',
      roadRes
    );

    addRow('Land & Dimensions', 'Facing Direction', 'explore', p1?.facing || p1?.facingOrView, p2?.facing || p2?.facingOrView, p3?.facing || p3?.facingOrView);

    // Legal & Approvals
    const pList = [p1, p2, p3];
    const pattaFlags = pList.map((p, i) => i < selectedCount && ((p?.pattaType || p?.plotDetails?.pattaStatus || '').toLowerCase().includes('individual')));
    const pattaAnyBest = pattaFlags.some(Boolean) && pattaFlags.slice(0, selectedCount).some(x => !x);
    const pattaCustom = pattaAnyBest ? {
      impacts: pattaFlags.map((ok, i) => i >= selectedCount ? 'neutral' : (ok ? 'best' : 'warn')) as [SpecImpact, SpecImpact, SpecImpact],
      labels: pattaFlags.map((ok, i) => i >= selectedCount ? '' : (ok ? 'Individual Patta' : 'Check Patta')) as [string, string, string],
      advIdx: pattaFlags.indexOf(true) as 0 | 1 | 2,
      advNote: 'Individual Patta'
    } : undefined;
    addRow('Legal & Approvals', 'Patta Classification', 'assignment', p1?.pattaType || p1?.plotDetails?.pattaStatus, p2?.pattaType || p2?.plotDetails?.pattaStatus, p3?.pattaType || p3?.plotDetails?.pattaStatus, pattaCustom);

    const dtcpFlags = pList.map((p, i) => {
      if (i >= selectedCount || !p) return false;
      const d = (p.dtcpApproved || 'Sanctioned').toLowerCase();
      return d === 'yes' || d.includes('approved') || d.includes('sanctioned') || !!p.badges?.rera;
    });
    const dtcpAnyBest = dtcpFlags.some(Boolean) && dtcpFlags.slice(0, selectedCount).some(x => !x);
    const dtcpCustom = dtcpAnyBest ? {
      impacts: dtcpFlags.map((ok, i) => i >= selectedCount ? 'neutral' : (ok ? 'best' : 'warn')) as [SpecImpact, SpecImpact, SpecImpact],
      labels: dtcpFlags.map((ok, i) => i >= selectedCount ? '' : (ok ? 'Approved' : 'Verify Sanction')) as [string, string, string],
      advIdx: dtcpFlags.indexOf(true) as 0 | 1 | 2,
      advNote: 'Approved'
    } : undefined;
    addRow('Legal & Approvals', 'DTCP / CMDA Sanction', 'verified', p1 ? (p1.dtcpApproved || 'Sanctioned') : '', p2 ? (p2.dtcpApproved || 'Sanctioned') : '', p3 ? (p3.dtcpApproved || 'Sanctioned') : '', dtcpCustom);
    addRow('Legal & Approvals', 'Approval / Sanction No.', 'numbers', p1?.dtcpApprovalNo || p1?.plotDetails?.layoutSanctionNo, p2?.dtcpApprovalNo || p2?.plotDetails?.layoutSanctionNo, p3?.dtcpApprovalNo || p3?.plotDetails?.layoutSanctionNo);
    addRow('Legal & Approvals', 'RERA Registration', 'gavel', p1 ? (p1.badges?.rera || p1.plotDetails?.reraLayoutNo || 'Applicable') : '', p2 ? (p2.badges?.rera || p2.plotDetails?.reraLayoutNo || 'Applicable') : '', p3 ? (p3.badges?.rera || p3.plotDetails?.reraLayoutNo || 'Applicable') : '');
    addRow(
      'Legal & Approvals',
      'Survey Cadastral Audit',
      'fact_check',
      p1 ? (p1.cadastralAudit?.surveyNumber ? `Survey #${p1.cadastralAudit.surveyNumber}` : 'Registered SRO Deed') : '',
      p2 ? (p2.cadastralAudit?.surveyNumber ? `Survey #${p2.cadastralAudit.surveyNumber}` : 'Registered SRO Deed') : '',
      p3 ? (p3.cadastralAudit?.surveyNumber ? `Survey #${p3.cadastralAudit.surveyNumber}` : 'Registered SRO Deed') : ''
    );

    // Location & Accessibility
    addRow('Location & Accessibility', 'Locality / Area', 'location_city', p1?.locality, p2?.locality, p3?.locality);
    addRow(
      'Location & Accessibility',
      'City / Taluk',
      'apartment',
      p1 ? `${p1.city || ''} ${p1.taluk ? '(' + p1.taluk + ')' : ''}` : '',
      p2 ? `${p2.city || ''} ${p2.taluk ? '(' + p2.taluk + ')' : ''}` : '',
      p3 ? `${p3.city || ''} ${p3.taluk ? '(' + p3.taluk + ')' : ''}` : ''
    );
    addRow(
      'Location & Accessibility',
      'District & Corridor',
      'domain',
      p1 ? `${p1.district || ''} ${p1.corridor ? '· ' + p1.corridor : ''}` : '',
      p2 ? `${p2.district || ''} ${p2.corridor ? '· ' + p2.corridor : ''}` : '',
      p3 ? `${p3.district || ''} ${p3.corridor ? '· ' + p3.corridor : ''}` : ''
    );

    // Media & Verifications
    addRow(
      'Media & Verifications',
      'Photos & Blueprints',
      'photo_library',
      p1 ? `${p1.freePhotos?.length || 4} Photos Available` : '',
      p2 ? `${p2.freePhotos?.length || 4} Photos Available` : '',
      p3 ? `${p3.freePhotos?.length || 4} Photos Available` : ''
    );
    addRow(
      'Media & Verifications',
      'Promoter / Developer',
      'corporate_fare',
      p1 ? (p1.developerName || p1.masterDetails?.developer || p1.developer?.name || 'Registered Promoter') : '',
      p2 ? (p2.developerName || p2.masterDetails?.developer || p2.developer?.name || 'Registered Promoter') : '',
      p3 ? (p3.developerName || p3.masterDetails?.developer || p3.developer?.name || 'Registered Promoter') : ''
    );

    return rows;
  });

  /**
   * Filtered rows according to showOnlyDifferences toggle
   */
  public readonly filteredComparisonSpecs = computed<CompareSpecRow[]>(() => {
    const all = this.comparisonSpecs();
    if (!this.showOnlyDifferences()) {
      return all;
    }
    return all.filter(r => r.isDifferent);
  });

  /**
   * Check if a property is already selected for comparison
   */
  isInCompare(propertyId: string): boolean {
    return this._selectedProperties().some(p => p.id === propertyId);
  }

  /**
   * Check if a property is part of user's already compared history in DB or cache
   */
  isPropertyInComparedHistory(propertyId: string): boolean {
    if (!propertyId) return false;
    const cleanId = propertyId.trim().toUpperCase();
    if (this.subscriptionService.isPropertyCompared(cleanId)) {
      return true;
    }
    for (const key of this._comparedPairs()) {
      const parts = key.split('::');
      if (parts.includes(cleanId)) return true;
    }
    return false;
  }

  /**
   * Toggle comparison for a property:
   * - If already present: remove it
   * - Enforces plan limits (Explorer = 0, Smart Buyer = 2, Priority Buyer = 5, VIP = 20)
   * - Already compared projects remain selectable even when limit is reached
   * - If not present and length < 2: add it
   * - If not present and length >= 2: notify user of max 2 tray slots
   */
  toggleCompare(property: Property): void {
    const current = this._selectedProperties();
    const existingIndex = current.findIndex(p => p.id === property.id);

    if (existingIndex !== -1) {
      // Remove it
      this.removeProperty(property.id);
      this.notificationService.show({
        type: 'info',
        title: 'Removed from Compare',
        message: `"${property.title}" removed from comparison.`,
        icon: 'compare_arrows'
      });
      return;
    }

    if (!this.isAdminContext()) {
      if (this.isExplorerOrGuest()) {
        if (current.length > 0) {
          this._selectedProperties.set([]);
        }
        this.openUpgradeModal('explorer');
        this.notificationService.show({
          type: 'warning',
          title: 'Upgrade Required to Compare',
          message: 'Comparison is not available on the Explorer plan. Upgrade to Smart Buyer (2 comparisons), Priority Buyer (5 comparisons), or VIP Concierge (20 comparisons).',
          icon: 'workspace_premium'
        });
        return;
      }

      // Check if comparison limit is exhausted
      const isAlreadyCompared = this.isPropertyInComparedHistory(property.id);
      const isPairAlreadyCompared = current.length === 1 && (
        this._comparedPairs().has(this.buildPairKey(current[0].id, property.id)) ||
        this.subscriptionService.isPairCompared(current[0].id, property.id)
      );

      if (this.comparisonsRemaining() <= 0 && !isAlreadyCompared && !isPairAlreadyCompared) {
        this.openUpgradeModal('limit_reached');
        this.notificationService.show({
          type: 'warning',
          title: 'Comparison Limit Reached',
          message: `You have used all ${this.comparisonLimit()} comparisons on your ${this.activePlanName()} plan. Please upgrade your plan to compare more properties.`,
          icon: 'workspace_premium'
        });
        return;
      }
    }

    if (current.length >= this.MAX_COMPARE_COUNT) {
      // Limit exceeded (max 3 properties in side-by-side tray)
      this.notificationService.show({
        type: 'warning',
        title: 'Compare Tray Full (3 Selected)',
        message: 'You can compare up to 3 projects side-by-side at a time. Remove one from the tray to add another.',
        icon: 'compare_arrows'
      });
      return;
    }

    // Add property
    const updated = [...current, property];
    this._selectedProperties.set(updated);

    if (updated.length === 1) {
      this.notificationService.show({
        type: 'info',
        title: 'Project 1 Added',
        message: `Added "${property.title}". Select 1 or 2 more projects to compare side-by-side.`,
        icon: 'compare_arrows'
      });
    } else if (updated.length === 2) {
      this.notificationService.show({
        type: 'success',
        title: 'Ready to Compare (2/3)!',
        message: `2 projects selected. Click Compare now or add a 3rd project.`,
        icon: 'compare_arrows'
      });
    } else if (updated.length === 3) {
      this.notificationService.show({
        type: 'success',
        title: 'All 3 Slots Filled!',
        message: `3 projects ready. Click Compare to view side-by-side differences.`,
        icon: 'compare_arrows'
      });
    }
  }

  /**
   * Add a property directly from an empty compare column slot
   */
  addProperty(property: Property): boolean {
    const current = this._selectedProperties();
    if (current.some(p => p.id === property.id) || current.length >= this.MAX_COMPARE_COUNT) {
      return false;
    }
    this._selectedProperties.set([...current, property]);
    this.notificationService.show({
      type: 'success',
      title: 'Project Added',
      message: `Added "${property.projectName || property.title}" to comparison.`,
      icon: 'compare_arrows'
    });
    return true;
  }

  /**
   * Remove a specific property from comparison by ID
   */
  removeProperty(propertyId: string): void {
    const remaining = this._selectedProperties().filter(p => p.id !== propertyId);
    this._selectedProperties.set(remaining);

    if (remaining.length === 0 && this.isCompareModalOpen()) {
      this.closeCompare();
    }
  }

  /**
   * Clear all selected properties
   */
  clearAll(): void {
    this._selectedProperties.set([]);
    this.closeCompare();
    this.notificationService.show({
      type: 'info',
      title: 'Compare Cleared',
      message: 'All properties removed from comparison.',
      icon: 'delete'
    });
  }

  /**
   * Swap/rotate selected properties across columns
   */
  swapProperties(): void {
    const list = this._selectedProperties();
    if (list.length === 2) {
      this._selectedProperties.set([list[1], list[0]]);
    } else if (list.length === 3) {
      this._selectedProperties.set([list[1], list[2], list[0]]);
    }
  }

  /**
   * Open compare modal (consuming 1 comparison quota for new client pairs)
   */
  openCompare(): void {
    const selected = this._selectedProperties();

    if (this.isAdminContext()) {
      if (selected.length > 0) {
        this.isCompareModalOpen.set(true);
      } else {
        this.notificationService.show({
          type: 'info',
          title: 'No Properties Selected',
          message: 'Please pick up to 2 properties to compare.',
          icon: 'compare_arrows'
        });
      }
      return;
    }

    if (this.isExplorerOrGuest()) {
      this.openUpgradeModal('explorer');
      return;
    }

    if (selected.length === 0) {
      this.notificationService.show({
        type: 'info',
        title: 'No Properties Selected',
        message: 'Please select 2 properties to compare side-by-side.',
        icon: 'compare_arrows'
      });
      return;
    }

    if (selected.length < 2) {
      this.notificationService.show({
        type: 'info',
        title: 'Select 2nd Property',
        message: 'Please select 1 more property to launch your side-by-side comparison.',
        icon: 'compare_arrows'
      });
      return;
    }

    const p1 = selected[0];
    const p2 = selected[1];
    const pairKey = this.buildPairKey(p1.id, p2.id);

    // Re-opening the same pair under active subscription does not burn an additional credit
    if (this._comparedPairs().has(pairKey) || this.subscriptionService.isPairCompared(p1.id, p2.id)) {
      this.isCompareModalOpen.set(true);
      this.notificationService.show({
        type: 'info',
        title: 'Already Compared',
        message: 'Viewing previously compared properties (0 credits deducted).',
        icon: 'history'
      });
      return;
    }

    if (this.comparisonsRemaining() <= 0) {
      this.openUpgradeModal('limit_reached');
      return;
    }

    if (this.isConsumingComparison()) {
      return;
    }

    this.isConsumingComparison.set(true);
    this.subscriptionService.consumeEntitlement('comparison', p1.id, p2.id).subscribe({
      next: (res) => {
        this.isConsumingComparison.set(false);
        if (res && res.allowed) {
          const nextPairs = new Set(this._comparedPairs());
          nextPairs.add(pairKey);
          this._comparedPairs.set(nextPairs);
          this.saveComparedPairs(nextPairs);

          this.isCompareModalOpen.set(true);
          const rem = res.comparisonsRemaining ?? this.comparisonsRemaining();
          if (res.isRepeatComparison) {
            this.notificationService.show({
              type: 'info',
              title: 'Already Compared',
              message: 'This pair was already compared in database (0 credits deducted).',
              icon: 'history'
            });
          } else {
            this.notificationService.show({
              type: 'success',
              title: 'Comparison Unlocked & Tracked',
              message: `1 comparison credit used (${rem} remaining on your ${this.activePlanName()} plan). Activity recorded in database.`,
              icon: 'compare_arrows'
            });
          }
        } else {
          this.openUpgradeModal(this.isExplorerOrGuest() ? 'explorer' : 'limit_reached');
          this.notificationService.show({
            type: 'warning',
            title: 'Upgrade Plan to Compare',
            message: res?.message || 'Comparison limit reached. Please upgrade your plan to compare more properties.',
            icon: 'workspace_premium'
          });
        }
      },
      error: () => {
        this.isConsumingComparison.set(false);
        this.openUpgradeModal('limit_reached');
      }
    });
  }

  /**
   * Open the upgrade prompt modal when Explorer tries comparing or paid tier hits quota limit
   */
  openUpgradeModal(reason: 'explorer' | 'limit_reached'): void {
    const planId = this.activePlanId();
    const planName = !this.authService.isLoggedIn() ? 'Explorer (Guest)' : this.activePlanName();
    const used = this.comparisonsUsed();
    const limit = this.comparisonLimit();

    let recommendedPlanId = 'smart_buyer';
    let recommendedPlanName = 'Smart Buyer';
    let recommendedPlanLimit = 2;
    let recommendedPlanPrice = '₹750';

    if (planId === 'smart_buyer') {
      recommendedPlanId = 'priority_buyer';
      recommendedPlanName = 'Priority Buyer';
      recommendedPlanLimit = 5;
      recommendedPlanPrice = '₹7,500';
    } else if (planId === 'priority_buyer' || planId === 'vip_concierge') {
      recommendedPlanId = 'vip_concierge';
      recommendedPlanName = 'VIP Concierge';
      recommendedPlanLimit = 20;
      recommendedPlanPrice = '₹20,000';
    }

    this.upgradePrompt.set({
      reason,
      currentPlanId: planId,
      currentPlanName: planName,
      used,
      limit,
      recommendedPlanId,
      recommendedPlanName,
      recommendedPlanLimit,
      recommendedPlanPrice
    });
    this.isUpgradeModalOpen.set(true);
  }

  /**
   * Close the upgrade prompt modal
   */
  closeUpgradeModal(): void {
    this.isUpgradeModalOpen.set(false);
  }

  /**
   * Navigate to subscription plans page (optionally highlighting a recommended plan)
   */
  navigateToUpgrade(planId?: string): void {
    this.closeUpgradeModal();
    this.closeCompare();
    if (planId) {
      this.router.navigate(['/subscriptions'], { queryParams: { plan: planId } });
    } else {
      this.router.navigate(['/subscriptions']);
    }
  }

  /**
   * Close compare modal
   */
  closeCompare(): void {
    this.isCompareModalOpen.set(false);
  }

  /**
   * Toggle "Show Only Differences" filter
   */
  toggleShowOnlyDifferences(): void {
    this.showOnlyDifferences.update(v => !v);
  }
}

