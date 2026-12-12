import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { loadRazorpaySdk } from '../../../core/utils/razorpay-loader';
import {
  CancellationBreakdown,
  LivePlotState,
  PaymentMethodDef,
  PaymentMethodId,
  Plot,
  PlotBookingRecord,
  PlotHoldInfo
} from '../data/site-explorer.models';

export const HOLD_DURATION_MS = 15 * 60 * 1000;
export const DEMO_RAZORPAY_KEY = 'rzp_test_51MockFindAPlot';

export const PAYMENT_METHODS: PaymentMethodDef[] = [
  { id: 'upi', label: 'UPI / QR', feePct: 0.5, note: '0.50% Razorpay gateway fee' },
  { id: 'debit_card', label: 'Debit Card', feePct: 1.0, note: '1.00% Razorpay gateway fee' },
  { id: 'netbanking', label: 'Net Banking', feePct: 1.75, note: '1.75% Razorpay gateway fee' },
  { id: 'credit_card', label: 'Credit Card (Visa / MC / RuPay)', feePct: 2.0, note: '2.00% Razorpay gateway fee' },
  { id: 'wallet', label: 'Wallets (Paytm / PhonePe)', feePct: 2.0, note: '2.00% Razorpay gateway fee' },
  { id: 'corp_credit_card', label: 'Corporate / Amex Credit Card', feePct: 3.0, note: '3.00% Razorpay gateway fee' }
];

interface LocalInventoryEntry {
  status: 'available' | 'hold' | 'booked' | 'reserved' | 'sold';
  holdToken?: string;
  holdBySession?: string;
  holdExpiresAt?: number;
  bookingId?: string;
  bookedBySession?: string;
}

interface LocalStorePayload {
  projectId: string;
  plots: Record<string, LocalInventoryEntry>;
  bookings: PlotBookingRecord[];
}

const SESSION_KEY = 'sx.booking.sessionId';
const LOCAL_STORE_PREFIX = 'sx.booking.store.v1.';
const CHANNEL_NAME = 'sx_plot_booking_sync';

@Injectable({ providedIn: 'root' })
export class PlotBookingService implements OnDestroy {
  readonly sessionId: string = this.resolveSessionId();
  readonly paymentMethods = PAYMENT_METHODS;

  /** Live status map keyed by plotId (`P1`..`P24`). */
  readonly plotStates = signal<Record<string, LivePlotState>>({});
  /** Active 15-min hold owned by this session/tab, if any. */
  readonly activeHold = signal<PlotHoldInfo | null>(null);
  /** Bookings belonging to this session/tab. */
  readonly bookings = signal<PlotBookingRecord[]>([]);
  /** Current epoch ms ticked every 1s for live countdowns & auto-expiry. */
  readonly now = signal<number>(Date.now());
  /** Whether backend MySQL API is active vs. local cross-tab fallback. */
  readonly backendOnline = signal<boolean>(false);

  readonly holdRemainingSec = computed(() => {
    const h = this.activeHold();
    if (!h) return 0;
    return Math.max(0, Math.ceil((h.holdExpiresAt - this.now()) / 1000));
  });

  private projectId = '';
  private basePlots: Plot[] = [];
  private tickTimer: any = null;
  private pollTimer: any = null;
  private channel: BroadcastChannel | null = null;
  private apiBase = this.detectPlotterApiBase();
  private storageListener = (e: StorageEvent) => {
    if (e.key === this.localKey() && !this.backendOnline()) {
      this.syncFromLocalStore();
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.storageListener);
      if ('BroadcastChannel' in window) {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = () => {
          if (this.backendOnline()) {
            void this.refreshRemoteStatus();
          } else {
            this.syncFromLocalStore();
          }
        };
      }
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.tickTimer);
    clearInterval(this.pollTimer);
    this.channel?.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
    }
  }

  async init(projectId: string, basePlots: Plot[]): Promise<void> {
    this.projectId = projectId;
    this.basePlots = basePlots;

    // Seed local store immediately so UI has instant statuses
    this.ensureLocalStore();
    this.syncFromLocalStore();

    // Probe backend PHP/MySQL API; if reachable, switch to server-atomic mode
    const ok = await this.refreshRemoteStatus();
    if (ok) {
      this.backendOnline.set(true);
      await this.refreshRemoteBookings();
    }

    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => this.onSecondTick(), 1000);

    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (this.backendOnline()) {
        void this.refreshRemoteStatus();
      } else {
        this.syncFromLocalStore();
      }
    }, 8000);
  }

  // ───────────────────────────── Actions ─────────────────────────────

  async startHold(
    plot: Plot,
    buyer: { name: string; phone: string; email: string; paymentMethod: PaymentMethodId }
  ): Promise<{ ok: true; hold: PlotHoldInfo } | { ok: false; error: string }> {
    if (this.backendOnline()) {
      try {
        const res = await fetch(`${this.apiBase}/hold.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: this.projectId,
            plotId: plot.id,
            sessionId: this.sessionId
          })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          await this.refreshRemoteStatus();
          return { ok: false, error: data.error || 'Unable to lock plot.' };
        }
        const hold: PlotHoldInfo = {
          plotId: data.plotId,
          plotNo: data.plotNo,
          holdToken: data.holdToken,
          holdExpiresAt: data.holdExpiresAt,
          advanceAmount: data.advanceAmount,
          razorpayOrderId: data.razorpayOrderId,
          razorpayKeyId: data.razorpayKeyId || DEMO_RAZORPAY_KEY,
          buyerName: buyer.name,
          buyerPhone: buyer.phone,
          buyerEmail: buyer.email,
          paymentMethod: buyer.paymentMethod
        };
        this.activeHold.set(hold);
        await this.refreshRemoteStatus();
        this.channel?.postMessage({ type: 'hold', plotId: plot.id });
        return { ok: true, hold };
      } catch {
        // Fall through to local cross-tab lock if network failed
      }
    }

    const store = this.readLocalStore();
    this.expireLocalHolds(store);

    const existingOwn = Object.entries(store.plots).find(
      ([id, p]) => id !== plot.id && p.status === 'hold' && p.holdBySession === this.sessionId
    );
    if (existingOwn) {
      const pNo = this.basePlots.find(p => p.id === existingOwn[0])?.no ?? existingOwn[0];
      return { ok: false, error: `You already have Plot ${pNo} locked for payment. Complete or release it first.` };
    }

    const entry = store.plots[plot.id];
    if (!entry) return { ok: false, error: 'Plot not found.' };

    if (entry.status === 'sold' || entry.status === 'booked' || entry.status === 'reserved') {
      return { ok: false, error: `Plot ${plot.no} is already ${entry.status}.` };
    }

    if (entry.status === 'hold' && entry.holdBySession !== this.sessionId) {
      const rem = Math.max(1, Math.ceil(((entry.holdExpiresAt ?? 0) - Date.now()) / 1000));
      return {
        ok: false,
        error: `Plot ${plot.no} is currently locked by another buyer (${this.formatMMSS(rem)} remaining).`
      };
    }

    const holdToken = entry.status === 'hold' && entry.holdToken ? entry.holdToken : `hold_${this.randHex(10)}`;
    const holdExpiresAt = Date.now() + HOLD_DURATION_MS;
    const advanceAmount = plot.advanceAmount ?? 25000;

    store.plots[plot.id] = {
      ...entry,
      status: 'hold',
      holdToken,
      holdBySession: this.sessionId,
      holdExpiresAt
    };
    this.writeLocalStore(store);

    const hold: PlotHoldInfo = {
      plotId: plot.id,
      plotNo: plot.no,
      holdToken,
      holdExpiresAt,
      advanceAmount,
      razorpayOrderId: `order_demo_${this.randHex(6)}`,
      razorpayKeyId: DEMO_RAZORPAY_KEY,
      buyerName: buyer.name,
      buyerPhone: buyer.phone,
      buyerEmail: buyer.email,
      paymentMethod: buyer.paymentMethod
    };
    this.activeHold.set(hold);
    this.syncFromLocalStore();
    return { ok: true, hold };
  }

  async releaseHold(): Promise<void> {
    const hold = this.activeHold();
    if (!hold) return;
    this.activeHold.set(null);

    if (this.backendOnline()) {
      try {
        await fetch(`${this.apiBase}/release.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: this.projectId,
            plotId: hold.plotId,
            holdToken: hold.holdToken
          })
        });
        await this.refreshRemoteStatus();
        this.channel?.postMessage({ type: 'release', plotId: hold.plotId });
        return;
      } catch {
        /* fallback */
      }
    }

    const store = this.readLocalStore();
    const entry = store.plots[hold.plotId];
    if (entry && entry.status === 'hold' && entry.holdToken === hold.holdToken) {
      store.plots[hold.plotId] = { status: 'available' };
      this.writeLocalStore(store);
      this.syncFromLocalStore();
    }
  }

  async openOfficialRazorpayIfConfigured(hold: PlotHoldInfo): Promise<{
    handled: boolean;
    paymentId?: string;
    signature?: string;
    error?: string;
  }> {
    if (!hold.razorpayKeyId || hold.razorpayKeyId === DEMO_RAZORPAY_KEY) {
      return { handled: false };
    }
    const loaded = await loadRazorpaySdk();
    if (!loaded || !(window as any).Razorpay) {
      return { handled: false };
    }

    return new Promise(resolve => {
      const rzp = new (window as any).Razorpay({
        key: hold.razorpayKeyId,
        amount: hold.advanceAmount * 100,
        currency: 'INR',
        name: 'Plot Advance Booking',
        description: `Advance for Plot ${hold.plotNo}`,
        order_id: hold.razorpayOrderId,
        prefill: { name: hold.buyerName, email: hold.buyerEmail, contact: hold.buyerPhone },
        theme: { color: '#16a34a' },
        handler: (resp: any) =>
          resolve({
            handled: true,
            paymentId: resp.razorpay_payment_id,
            signature: resp.razorpay_signature
          }),
        modal: {
          ondismiss: () => resolve({ handled: true, error: 'Payment cancelled by user.' })
        }
      });
      rzp.on('payment.failed', (resp: any) =>
        resolve({ handled: true, error: resp?.error?.description || 'Payment failed.' })
      );
      rzp.open();
    });
  }

  async confirmBooking(
    hold: PlotHoldInfo,
    paymentId = `pay_rzp_test_${this.randHex(6)}`,
    signature = `sig_test_${this.randHex(8)}`
  ): Promise<{ ok: true; booking: PlotBookingRecord } | { ok: false; error: string }> {
    if (this.backendOnline()) {
      try {
        const res = await fetch(`${this.apiBase}/confirm.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: this.projectId,
            plotId: hold.plotId,
            holdToken: hold.holdToken,
            sessionId: this.sessionId,
            buyerName: hold.buyerName,
            buyerPhone: hold.buyerPhone,
            buyerEmail: hold.buyerEmail,
            paymentMethod: hold.paymentMethod,
            razorpayOrderId: hold.razorpayOrderId,
            razorpayPaymentId: paymentId,
            razorpaySignature: signature
          })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          await this.refreshRemoteStatus();
          return { ok: false, error: data.error || 'Booking confirmation failed.' };
        }
        this.activeHold.set(null);
        await Promise.all([this.refreshRemoteStatus(), this.refreshRemoteBookings()]);
        this.channel?.postMessage({ type: 'confirm', plotId: hold.plotId });
        return { ok: true, booking: data.booking };
      } catch {
        /* fallback */
      }
    }

    const store = this.readLocalStore();
    this.expireLocalHolds(store);
    const entry = store.plots[hold.plotId];
    if (!entry || entry.status !== 'hold' || entry.holdToken !== hold.holdToken) {
      this.activeHold.set(null);
      this.syncFromLocalStore();
      return { ok: false, error: 'Your 15-minute hold expired before payment completed. Please lock the plot again.' };
    }

    const bookingId = `BK-${this.randHex(4).toUpperCase()}`;
    const booking: PlotBookingRecord = {
      bookingId,
      projectId: this.projectId,
      plotId: hold.plotId,
      plotNo: hold.plotNo,
      buyerName: hold.buyerName,
      buyerPhone: hold.buyerPhone,
      buyerEmail: hold.buyerEmail,
      advanceAmount: hold.advanceAmount,
      paymentMethod: hold.paymentMethod,
      razorpayOrderId: hold.razorpayOrderId,
      razorpayPaymentId: paymentId,
      status: 'confirmed',
      createdAt: Date.now()
    };

    store.plots[hold.plotId] = {
      status: 'booked',
      bookingId,
      bookedBySession: this.sessionId
    };
    store.bookings.unshift(booking);
    this.writeLocalStore(store);

    this.activeHold.set(null);
    this.syncFromLocalStore();
    return { ok: true, booking };
  }

  async cancelBooking(
    bookingId: string
  ): Promise<{ ok: true; breakdown: CancellationBreakdown; refundId: string } | { ok: false; error: string }> {
    if (this.backendOnline()) {
      try {
        const res = await fetch(`${this.apiBase}/cancel.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: this.projectId, bookingId })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          return { ok: false, error: data.error || 'Cancellation failed.' };
        }
        await Promise.all([this.refreshRemoteStatus(), this.refreshRemoteBookings()]);
        this.channel?.postMessage({ type: 'cancel', bookingId });
        return { ok: true, breakdown: data.cancellation, refundId: data.refundId };
      } catch {
        /* fallback */
      }
    }

    const store = this.readLocalStore();
    const bk = store.bookings.find(b => b.bookingId === bookingId);
    if (!bk) return { ok: false, error: 'Booking not found.' };
    if (bk.status === 'cancelled') return { ok: false, error: 'Booking is already cancelled.' };

    const breakdown = this.calculateCancellationBreakdown(bk.advanceAmount, bk.paymentMethod);
    const refundId = `rfnd_demo_${this.randHex(5)}`;

    bk.status = 'cancelled';
    bk.cancelledAt = Date.now();
    bk.refundId = refundId;
    bk.cancellation = breakdown;

    store.plots[bk.plotId] = { status: 'available' };
    this.writeLocalStore(store);
    this.syncFromLocalStore();
    return { ok: true, breakdown, refundId };
  }

  calculateCancellationBreakdown(advanceAmount: number, method: PaymentMethodId): CancellationBreakdown {
    const def = PAYMENT_METHODS.find(m => m.id === method) ?? PAYMENT_METHODS[3];
    const gatewayFeeAmount = Math.round(advanceAmount * (def.feePct / 100));
    const gstAmount = Math.round(gatewayFeeAmount * 0.18);
    const serviceChargeAmount = 500 + Math.round(advanceAmount * 0.015);
    const totalDeduction = gatewayFeeAmount + gstAmount + serviceChargeAmount;
    const refundAmount = Math.max(0, advanceAmount - totalDeduction);

    return {
      advanceAmount,
      paymentMethod: method,
      paymentMethodLabel: def.label,
      gatewayFeePct: def.feePct,
      gatewayFeeAmount,
      gstAmount,
      serviceChargeAmount,
      totalDeduction,
      refundAmount
    };
  }

  formatMMSS(totalSec: number): string {
    const s = Math.max(0, Math.floor(totalSec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  // ───────────────────────────── Internals ─────────────────────────────

  private onSecondTick(): void {
    const t = Date.now();
    this.now.set(t);
    const hold = this.activeHold();
    if (hold && hold.holdExpiresAt <= t) {
      this.activeHold.set(null);
      if (this.backendOnline()) {
        void this.refreshRemoteStatus();
      } else {
        this.syncFromLocalStore();
      }
      return;
    }
    // Also auto-expire any other endpoint holds in local mode
    if (!this.backendOnline()) {
      const states = this.plotStates();
      const hasExpired = Object.values(states).some(s => s.status === 'hold' && s.holdExpiresAt && s.holdExpiresAt <= t);
      if (hasExpired) this.syncFromLocalStore();
    }
  }

  private async refreshRemoteStatus(): Promise<boolean> {
    try {
      const res = await fetch(
        `${this.apiBase}/status.php?projectId=${encodeURIComponent(this.projectId)}&sessionId=${encodeURIComponent(this.sessionId)}`
      );
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.success || !data.plots) return false;

      const next: Record<string, LivePlotState> = {};
      for (const [id, v] of Object.entries<any>(data.plots)) {
        next[id] = {
          status: v.status,
          holdExpiresAt: v.holdExpiresAt ?? undefined,
          holdBySelf: !!v.holdBySelf,
          bookingId: v.bookingId ?? undefined,
          bookedBySelf: !!v.bookedBySelf
        };
      }
      this.plotStates.set(next);
      return true;
    } catch {
      return false;
    }
  }

  private async refreshRemoteBookings(): Promise<void> {
    try {
      const res = await fetch(
        `${this.apiBase}/bookings.php?projectId=${encodeURIComponent(this.projectId)}&sessionId=${encodeURIComponent(this.sessionId)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.bookings)) {
        this.bookings.set(data.bookings);
      }
    } catch {
      /* ignore */
    }
  }

  private localKey(): string {
    return `${LOCAL_STORE_PREFIX}${this.projectId}`;
  }

  private ensureLocalStore(): void {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem(this.localKey())) return;
    const plots: Record<string, LocalInventoryEntry> = {};
    for (const p of this.basePlots) {
      plots[p.id] = { status: p.status };
    }
    const initial: LocalStorePayload = { projectId: this.projectId, plots, bookings: [] };
    localStorage.setItem(this.localKey(), JSON.stringify(initial));
  }

  private readLocalStore(): LocalStorePayload {
    this.ensureLocalStore();
    const raw = localStorage.getItem(this.localKey());
    if (!raw) return { projectId: this.projectId, plots: {}, bookings: [] };
    return JSON.parse(raw) as LocalStorePayload;
  }

  private writeLocalStore(store: LocalStorePayload): void {
    localStorage.setItem(this.localKey(), JSON.stringify(store));
    this.channel?.postMessage({ type: 'sync', ts: Date.now() });
  }

  private expireLocalHolds(store: LocalStorePayload): boolean {
    const t = Date.now();
    let changed = false;
    for (const [id, entry] of Object.entries(store.plots)) {
      if (entry.status === 'hold' && entry.holdExpiresAt && entry.holdExpiresAt <= t) {
        store.plots[id] = { status: 'available' };
        changed = true;
      }
    }
    return changed;
  }

  private syncFromLocalStore(): void {
    if (typeof localStorage === 'undefined' || !this.projectId) return;
    const store = this.readLocalStore();
    if (this.expireLocalHolds(store)) {
      localStorage.setItem(this.localKey(), JSON.stringify(store));
    }

    const next: Record<string, LivePlotState> = {};
    for (const p of this.basePlots) {
      const e = store.plots[p.id] ?? { status: p.status };
      next[p.id] = {
        status: e.status,
        holdExpiresAt: e.holdExpiresAt,
        holdBySelf: e.status === 'hold' && e.holdBySession === this.sessionId,
        bookingId: e.bookingId,
        bookedBySelf: e.status === 'booked' && e.bookedBySession === this.sessionId
      };
    }
    this.plotStates.set(next);
    this.bookings.set([...store.bookings]);
  }

  private resolveSessionId(): string {
    if (typeof sessionStorage === 'undefined') return `sess_${this.randHex(8)}`;
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = `sess_${this.randHex(8)}`;
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  }

  private detectPlotterApiBase(): string {
    if (typeof window === 'undefined') return '/api/plotter';
    const p = window.location.pathname || '';
    if (window.location.port === '4200') return '/api/plotter';
    if (/^\/plotter(\/|$)/i.test(p)) return '/plotter/backend/api/plotter';
    return `${environment.apiUrl}/plotter`;
  }

  private randHex(bytes: number): string {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }
}
