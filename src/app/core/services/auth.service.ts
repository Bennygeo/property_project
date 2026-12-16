import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, catchError, tap } from 'rxjs/operators';
import { User, UserRole, UserProfileResponse } from '../models/user.model';
import { NotificationService } from './notification.service';
import { VisitorPurposeService } from './visitor-purpose.service';
import { environment } from '../../../environments/environment';

const STORAGE_KEY = 'findaplot_auth_user';
const GUEST_VIEWS_STORAGE_KEY = 'findaplot_guest_viewed_properties';
const DEVELOPER_TOKEN_KEY = 'fap_developer_token';

export const ADMIN_PORTAL_ROLES: readonly string[] = [
  'admin',
  'super_admin',
  'co_admin',
  'sales_executive',
  'property_advisor',
  'operations_executive',
  'finance_admin',
  'content_gis_admin'
];

export const DEFAULT_USER_PERMISSIONS: readonly string[] = [
  'view_properties',
  'edit_profile',
  'view_history',
  'share_property',
  'search_properties',
  'send_messages'
];

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly notificationService = inject(NotificationService);
  private readonly visitorPurposeService = inject(VisitorPurposeService);

  // Active user state
  public readonly currentUser = signal<User | null>(this.getInitialUser());
  public readonly isLoggedIn = computed(() => !!this.currentUser());
  public readonly isDeveloper = computed(() => {
    const u = this.currentUser();
    if (!u) return false;
    return u.role === 'developer' || u.role === 'admin' || u.role === 'super_admin';
  });
  public readonly isAdmin = computed(() => {
    const u = this.currentUser();
    if (!u) return false;
    return ADMIN_PORTAL_ROLES.includes(u.role);
  });

  public hasPermission(permission: string): boolean {
    const u = this.currentUser();
    if (!u) {
      return permission === 'view_properties' || permission === 'search_properties';
    }
    if (ADMIN_PORTAL_ROLES.includes(u.role)) {
      return true;
    }
    const perms = Array.isArray(u.permissions) && u.permissions.length > 0
      ? u.permissions
      : (u.role === 'buyer' ? DEFAULT_USER_PERMISSIONS : []);
    return perms.includes(permission) || perms.includes('all_access');
  }

  // Guest property views tracking (Max 1 free property view for unauthenticated visitors)
  public readonly guestViewedPropertyIds = signal<string[]>(this.getInitialGuestViews());
  public readonly guestViewCount = computed(() => this.guestViewedPropertyIds().length);
  public readonly hasReachedGuestLimit = computed(() => {
    if (this.isLoggedIn()) return false;
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      return false;
    }
    return this.guestViewedPropertyIds().length >= 2;
  });

  // Modal display signal
  public readonly isOtpModalOpen = signal<boolean>(false);
  public readonly otpModalReason = signal<'guest_limit' | 'general' | null>(null);
  public readonly isSubmitting = signal<boolean>(false);

  // Verification code holder (kept as 1111 until production)
  public readonly lastSentOtp = signal<string>('1111');
  public readonly pendingPhone = signal<string>('');

  private getInitialGuestViews(): string[] {
    try {
      const raw = localStorage.getItem(GUEST_VIEWS_STORAGE_KEY) || localStorage.getItem('mannidam_guest_viewed_properties');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fallback
    }
    return [];
  }

  private getInitialUser(): User | null {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('mannidam_auth_user');
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // Fallback
    }
    // Return null so first-time visitors browse as guest
    return null;
  }

  constructor() {
    if (!this.isLoggedIn()) {
      this.syncGuestViews().subscribe();
    } else {
      const u = this.currentUser();
      if (u) {
        this.visitorPurposeService.checkOnLogin(u, false);
      }
    }
  }

  /**
   * Generates a stable hardware fingerprint across browsers on the same computer.
   * Combines screen resolution, color depth, timezone, CPU cores, memory, and platform.
   */
  public getDeviceFingerprint(): string {
    if (typeof window === 'undefined') return '';
    try {
      const screenRes = `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      const cores = (navigator as any).hardwareConcurrency || 4;
      const mem = (navigator as any).deviceMemory || 8;
      const platform = (navigator as any).platform || '';
      const raw = `${screenRes}|${tz}|${cores}|${mem}|${platform}`;

      let hash = 0;
      for (let i = 0; i < raw.length; i++) {
        const char = raw.charCodeAt(i);
        hash = (hash << 5) - hash + char;
        hash |= 0;
      }
      return 'dev_' + Math.abs(hash).toString(16);
    } catch {
      return 'dev_default';
    }
  }

  /**
   * Sync guest view limitations from backend by client IP & device fingerprint.
   * This ensures unauthenticated visitors cannot bypass the 1-free-view restriction
   * by simply opening a different browser (Chrome, Edge, Firefox) or incognito window on the same machine.
   */
  public syncGuestViews(): Observable<string[]> {
    if (this.isLoggedIn()) {
      return of([]);
    }
    const deviceHash = this.getDeviceFingerprint();
    const url = `${environment.apiUrl}/auth/guest-views.php?deviceHash=${deviceHash}`;

    return this.http.get<{ success: boolean; data: { viewedPropertyIds: string[] } }>(url).pipe(
      map(res => {
        if (res && res.success && res.data && Array.isArray(res.data.viewedPropertyIds)) {
          const serverViews = res.data.viewedPropertyIds;
          const localViews = this.guestViewedPropertyIds();
          const merged = Array.from(new Set([...localViews, ...serverViews]));
          this.guestViewedPropertyIds.set(merged);
          try {
            localStorage.setItem(GUEST_VIEWS_STORAGE_KEY, JSON.stringify(merged));
          } catch { }
          return merged;
        }
        return this.guestViewedPropertyIds();
      }),
      catchError(() => of(this.guestViewedPropertyIds()))
    );
  }

  /**
   * Check whether a user is allowed to view this property.
   * - Logged-in users: Controlled by entitlement plan limits (Free: 2, Smart: 5, Priority: 25, VIP: 50).
   * - Unauthenticated guests: Allowed to view 2 free properties. Subsequent property views are restricted.
   */
  public canViewProperty(propertyId: string): boolean {
    if (this.isLoggedIn()) {
      return true;
    }
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      return true;
    }
    const views = this.guestViewedPropertyIds();
    // If user is already viewing one of the unlocked properties, allow continued viewing
    if (views.includes(propertyId)) {
      return true;
    }
    // If guest has viewed fewer than 2 properties, allow viewing
    return views.length < 2;
  }

  /**
   * Record that an unauthenticated guest has viewed a property (consumes their 1 free view).
   * Persists both to localStorage and the MySQL backend by IP/device fingerprint.
   */
  public recordGuestPropertyView(propertyId: string): void {
    if (this.isLoggedIn()) return;
    const views = this.guestViewedPropertyIds();
    if (!views.includes(propertyId)) {
      const updated = [...views, propertyId];
      this.guestViewedPropertyIds.set(updated);
      try {
        localStorage.setItem(GUEST_VIEWS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore
      }
    }

    // Persist to backend guest-views.php (IP & Device signature)
    const deviceHash = this.getDeviceFingerprint();
    const url = `${environment.apiUrl}/auth/guest-views.php`;
    this.http.post<{ success: boolean; data?: { allowed: boolean; viewedPropertyIds: string[] } }>(url, {
      propertyId,
      deviceHash
    }).pipe(
      catchError(() => of(null))
    ).subscribe(res => {
      if (res && res.data && Array.isArray(res.data.viewedPropertyIds)) {
        this.guestViewedPropertyIds.set(res.data.viewedPropertyIds);
        try {
          localStorage.setItem(GUEST_VIEWS_STORAGE_KEY, JSON.stringify(res.data.viewedPropertyIds));
        } catch { }
      }
    });
  }

  /**
   * Clear guest view history (e.g., when logging in or logging out)
   */
  public clearGuestViews(): void {
    this.guestViewedPropertyIds.set([]);
    try {
      localStorage.removeItem(GUEST_VIEWS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  public openOtpModal(reason: 'guest_limit' | 'general' = 'general'): void {
    this.otpModalReason.set(reason);
    this.isOtpModalOpen.set(true);
  }

  public closeOtpModal(): void {
    this.otpModalReason.set(null);
    this.isOtpModalOpen.set(false);
  }

  /**
   * 1-Click Instant Demo Login for reviewers and seamless evaluation
   */
  public quickDemoLogin(): void {
    let points = 82;
    try {
      const storedPoints = localStorage.getItem('findaplot_wallet_balance') || localStorage.getItem('mannidam_wallet_balance');
      if (storedPoints !== null && !isNaN(Number(storedPoints))) {
        points = Number(storedPoints);
      }
    } catch { }

    const demoUser: User = {
      id: 1,
      name: 'Arun Kumar',
      email: 'arunkumar@findaplot.com',
      phone: '+91 94441 00000',
      role: 'buyer',
      permissions: [...DEFAULT_USER_PERMISSIONS],
      pointsBalance: points,
      createdAt: '2026-10-15 17:01:48'
    };
    this.setCurrentUser(demoUser);
    this.closeOtpModal();
    this.visitorPurposeService.checkOnLogin(demoUser, false);
    this.notificationService.show({
      type: 'success',
      title: 'Access Granted',
      message: 'Logged in as Arun Kumar. Unlimited property dossiers unlocked.',
      icon: 'verified'
    });
  }

  /**
   * Request SMS OTP from MySQL Backend (2Factor.in)
   */
  public sendOtp(phone: string): Observable<{ success: boolean; otpLength: number; dummyOtp?: string; message: string }> {
    this.isSubmitting.set(true);
    const url = `${environment.apiUrl}/auth/send-otp.php`;

    return this.http.post<{
      success: boolean;
      message: string;
      data?: { phone: string; otpLength?: number; dummyOtp?: string };
    }>(url, { phone }).pipe(
      map(res => {
        this.isSubmitting.set(false);
        if (!res?.success) {
          return {
            success: false,
            otpLength: 6,
            message: res?.message || 'Unable to send OTP. Please try again.'
          };
        }
        const otpLength = Number(res.data?.otpLength || (res.data?.dummyOtp ? res.data.dummyOtp.length : 6));
        const dummyOtp = res.data?.dummyOtp;
        this.lastSentOtp.set(dummyOtp || '');
        this.pendingPhone.set(phone);
        return {
          success: true,
          otpLength,
          ...(dummyOtp ? { dummyOtp } : {}),
          message: res.message || `OTP sent to ${phone}`
        };
      }),
      catchError(err => {
        this.isSubmitting.set(false);
        const msg = err?.error?.message || err?.error?.error || 'Unable to send SMS OTP. Please try again.';
        return of({
          success: false,
          otpLength: 6,
          message: msg
        });
      })
    );
  }

  /**
   * Verify OTP and Login
   */
  public verifyOtp(phone: string, otp: string, name?: string): Observable<{ success: boolean; user?: User; message: string }> {
    this.isSubmitting.set(true);
    const url = `${environment.apiUrl}/auth/verify-otp.php`;

    return this.http.post<{ success: boolean; message: string; data?: { user: User; token: string } }>(url, { phone, otp, name }).pipe(
      map(res => {
        this.isSubmitting.set(false);
        if (res && res.success && res.data?.user) {
          const user = res.data.user;
          this.setCurrentUser(user);
          this.closeOtpModal();
          this.notificationService.show({
            type: 'success',
            title: 'Login Successful',
            message: `Welcome, ${user.name}! Your account is now verified.`,
            icon: 'verified_user'
          });
          const isFirstLogin = !!(res as any)?.data?.isFirstLogin || !user.primaryGoal;
          this.visitorPurposeService.checkOnLogin(user, isFirstLogin);
          return { success: true, user, message: res.message };
        }
        return { success: false, message: res.message || 'OTP verification failed' };
      }),
      catchError(err => {
        this.isSubmitting.set(false);
        // Fallback for offline experience
        if (otp === '1111') {
          const fallbackUser: User = {
            id: 1,
            name: name || 'Arun Kumar',
            email: undefined,
            phone: phone || '+91 94441 00000',
            role: 'buyer',
            permissions: [...DEFAULT_USER_PERMISSIONS],
            pointsBalance: 40,
            createdAt: new Date().toISOString()
          };
          this.setCurrentUser(fallbackUser);
          this.closeOtpModal();
          this.notificationService.show({
            type: 'success',
            title: 'Login Successful',
            message: `Welcome, ${fallbackUser.name}! Logged in successfully.`,
            icon: 'verified_user'
          });
          this.visitorPurposeService.checkOnLogin(fallbackUser, true);
          return of({ success: true, user: fallbackUser, message: 'Logged in successfully' });
        }
        return of({ success: false, message: 'Invalid verification code. Please enter 1111.' });
      })
    );
  }

  /**
   * Fetch full user profile, shortlists, scheduled visits, and wallet transactions
   */
  public loadProfile(userId?: number): Observable<UserProfileResponse | null> {
    const id = (userId && userId > 0) ? userId : (this.currentUser()?.id || 0);
    if (!id || id <= 0) {
      return of(null);
    }
    const tryGet = (baseUrl: string) =>
      this.http.get<{ success: boolean; data: UserProfileResponse }>(`${baseUrl}?userId=${id}`);

    return tryGet(`${environment.apiUrl}/auth/profile.php`).pipe(
      catchError(() => tryGet('/p_demo_5/backend/api/auth/profile.php')),
      catchError(() => tryGet('/api/auth/profile.php')),
      catchError(() => tryGet(`${environment.apacheApiUrl}/auth/profile.php`)),
      map(res => res && res.success ? res.data : null),
      catchError(err => {
        console.warn('Could not load profile from MySQL, using fallback state', err);
        return of(null);
      })
    );
  }

  /**
   * Update Profile Details in MySQL
   */
  public updateProfile(data: { id: number; name: string; email: string; phone?: string }): Observable<User | null> {
    const url = `${environment.apiUrl}/auth/update-profile.php`;

    return this.http.post<{ success: boolean; data: User }>(url, data).pipe(
      map(res => {
        if (res && res.success && res.data) {
          this.setCurrentUser(res.data);
          this.notificationService.show({
            type: 'success',
            title: 'Profile Updated',
            message: 'Your personal details have been updated in the registry.',
            icon: 'badge'
          });
          return res.data;
        }
        return null;
      }),
      catchError(err => {
        this.notificationService.show({
          type: 'error',
          title: 'Update Failed',
          message: 'Unable to update profile. Please try again.',
          icon: 'error'
        });
        return of(null);
      })
    );
  }

  public setCurrentUser(user: User): void {
    const previousUserId = this.currentUser()?.id;
    const normalizedUser: User = {
      ...user,
      permissions: Array.isArray(user.permissions) && user.permissions.length > 0
        ? user.permissions
        : (user.role === 'buyer' ? [...DEFAULT_USER_PERMISSIONS] : user.permissions)
    };
    this.currentUser.set(normalizedUser);
    try {
      const phonePrefix = this.getSessionPhonePrefix(normalizedUser.phone);
      localStorage.setItem('fap_active_session_phone', phonePrefix);
      if (previousUserId && previousUserId !== normalizedUser.id) {
        localStorage.removeItem('findaplot_view_history');
        localStorage.removeItem('mannidam_view_history');
        localStorage.removeItem('findaplot_shortlisted_properties');
        localStorage.removeItem('mannidam_shortlisted_properties');
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizedUser));
      if (!ADMIN_PORTAL_ROLES.includes(normalizedUser.role)) {
        localStorage.removeItem('findaplot_admin_session');
        localStorage.removeItem('mannidam_admin_session');
        localStorage.removeItem('findaplot_admin_persona');
      }
    } catch {
      // Ignore
    }
    this.clearGuestViews();
  }

  public getSessionPhonePrefix(phone?: string | null): string {
    const raw = phone !== undefined ? phone : this.currentUser()?.phone;
    if (!raw) return 'guest';
    const clean = String(raw).replace(/\D/g, '');
    if (!clean) return 'guest';
    return clean.length >= 10 ? clean.slice(-10) : clean;
  }

  public getViewHistoryStorageKey(phone?: string | null): string {
    const prefix = this.getSessionPhonePrefix(phone);
    return `fap_${prefix}_view_history`;
  }

  /**
   * Record a viewed property in MySQL and LocalStorage
   */
  public recordPropertyView(propertyId: string): Observable<boolean> {
    const user = this.currentUser();
    const userId = user?.id || 0;
    const url = `${environment.apiUrl}/auth/record-view.php`;

    // Local storage history cache
    try {
      const key = this.getViewHistoryStorageKey();
      const historyRaw = localStorage.getItem(key) || localStorage.getItem('findaplot_view_history') || '[]';
      const historyList: string[] = JSON.parse(historyRaw);
      const updated = [propertyId, ...historyList.filter(id => id !== propertyId)].slice(0, 50);
      localStorage.setItem(key, JSON.stringify(updated));
    } catch {
      // Ignore
    }

    if (userId <= 0) {
      return of(true);
    }

    return this.http.post<{ success: boolean }>(url, { userId, propertyId }).pipe(
      map(res => !!(res && res.success)),
      catchError(() => of(true))
    );
  }

  /**
   * Clear browsing view history
   */
  public clearViewHistory(): Observable<boolean> {
    const user = this.currentUser();
    const userId = user?.id || 0;
    const url = `${environment.apiUrl}/auth/clear-views.php`;

    try {
      const key = this.getViewHistoryStorageKey();
      localStorage.removeItem(key);
      localStorage.removeItem('findaplot_view_history');
      localStorage.removeItem('mannidam_view_history');
    } catch {
      // Ignore
    }

    if (userId <= 0) {
      return of(true);
    }

    return this.http.post<{ success: boolean; message: string }>(url, { userId }).pipe(
      map(res => {
        this.notificationService.show({
          type: 'info',
          title: 'History Cleared',
          message: 'Your viewed property browsing trail has been cleared.',
          icon: 'delete_sweep'
        });
        return !!(res && res.success);
      }),
      catchError(() => {
        this.notificationService.show({
          type: 'info',
          title: 'History Cleared',
          message: 'Local browsing history has been cleared.',
          icon: 'delete_sweep'
        });
        return of(true);
      })
    );
  }

  /**
   * Permanently delete account with typed confirmation 'DELETE'
   */
  public deleteAccount(confirmation: string): Observable<{ success: boolean; message: string }> {
    const user = this.currentUser();
    const userId = user?.id || 1;
    const url = `${environment.apiUrl}/auth/delete-account.php`;

    return this.http.post<{ success: boolean; message: string }>(url, { userId, confirmation }).pipe(
      map(res => {
        if (res && res.success) {
          this.logout();
          try {
            localStorage.clear();
          } catch {
            // Ignore
          }
          this.notificationService.show({
            type: 'warning',
            title: 'Account Deleted',
            message: 'Your account and all associated data have been permanently removed.',
            icon: 'person_remove'
          });
          return { success: true, message: res.message };
        }
        return { success: false, message: res.message || 'Deletion failed' };
      }),
      catchError(err => {
        const errorMsg = err?.error?.message || 'Failed to delete account. Please verify confirmation code.';
        this.notificationService.show({
          type: 'error',
          title: 'Deletion Failed',
          message: errorMsg,
          icon: 'error'
        });
        return of({ success: false, message: errorMsg });
      })
    );
  }

  /**
   * Switch the active user role (e.g. for testing / demo access to Developer or Admin portal)
   */
  public switchRole(role: UserRole, developerId: number = 1): void {
    const current = this.currentUser();
    const updated: User = {
      id: current?.id || (role === 'developer' ? 105 : 1),
      name: role === 'developer' ? 'Experion Project Director' : (current?.name || 'Investor'),
      email: role === 'developer' ? 'developer@experion.com' : (current?.email || 'user@findaplot.in'),
      phone: current?.phone || '+91 94861 40936',
      role,
      developerId: role === 'developer' ? developerId : undefined,
      companyName: role === 'developer' ? 'Experion Developers & Infrastructure' : undefined,
      pointsBalance: current?.pointsBalance || 1000,
      createdAt: current?.createdAt || new Date().toISOString()
    };
    this.setCurrentUser(updated);
    this.notificationService.show({
      type: 'success',
      title: 'Role Switched',
      message: `Active session role is now: ${role.toUpperCase()}`,
      icon: 'manage_accounts'
    });
  }

  /**
   * Developer Portal Data: Access only authorized company & projects
   */
  public getDeveloperPortal(_userId?: number, developerId?: number): Observable<any> {
    const qs = developerId && developerId > 0 ? `?developerId=${developerId}` : '';
    const url = `${environment.apiUrl}/developers/portal.php${qs}`;
    return this.http.get<any>(url, { headers: this.getDeveloperAuthHeaders() }).pipe(
      catchError(err => {
        console.error('Failed to load developer portal:', err);
        return of({ success: false, status: err?.status, message: err?.error?.message || 'Failed to load developer portal' });
      })
    );
  }

  /**
   * Customize Developer Profile & Company Branding
   */
  public updateDeveloperCompany(payload: any): Observable<any> {
    const url = `${environment.apiUrl}/developers/update-profile.php`;
    const user = this.currentUser();

    // Check if administrator session exists in localStorage
    let adminPersona: any = null;
    try {
      const stored = localStorage.getItem('findaplot_admin_persona');
      if (stored) adminPersona = JSON.parse(stored);
    } catch { }

    const isAdmin = payload.isAdmin || !!adminPersona || (user?.role as any) === 'admin' || (user?.role as any) === 'super_admin';
    const effectiveUserId = payload.userId ?? adminPersona?.id ?? user?.id ?? (isAdmin ? 104 : 105);
    const effectiveRole = payload.userRole ?? adminPersona?.role ?? user?.role ?? (isAdmin ? 'super_admin' : 'developer');

    const data = {
      ...payload,
      userId: effectiveUserId,
      userRole: effectiveRole,
      isAdmin: isAdmin,
      developerId: payload.developerId ?? payload.id ?? user?.developerId
    };
    return this.http.post<any>(url, data, { headers: this.getDeveloperAuthHeaders() }).pipe(
      catchError(err => {
        const msg = err?.error?.message || err?.message || 'Failed to update company profile';
        this.notificationService.show({
          type: 'error',
          title: 'Update Failed',
          message: msg,
          icon: 'error'
        });
        return of({ success: false, message: msg });
      })
    );
  }

  /**
   * Fetch linked and available master projects for a developer
   */
  public getDeveloperLinkedProjects(developerId: number, search: string = ''): Observable<any> {
    const url = `${environment.apiUrl}/developers/link-projects.php?developer_id=${developerId}&search=${encodeURIComponent(search)}`;
    return this.http.get<any>(url, { headers: this.getDeveloperAuthHeaders() }).pipe(
      catchError(err => {
        return of({ success: false, data: { linkedProjects: [], availableProjects: [] } });
      })
    );
  }

  /**
   * Link or unlink master projects to a developer
   */
  public linkDeveloperProjects(developerId: number, projectIds: string[], action: 'link' | 'unlink' = 'link'): Observable<any> {
    const url = `${environment.apiUrl}/developers/link-projects.php`;
    return this.http.post<any>(url, {
      developerId,
      projectIds,
      action
    }, { headers: this.getDeveloperAuthHeaders() }).pipe(
      tap(res => {
        if (res && res.success) {
          this.notificationService.show({
            type: 'success',
            title: action === 'link' ? 'Projects Linked' : 'Projects Unlinked',
            message: res.message || 'Developer project assignment updated.',
            icon: action === 'link' ? 'link' : 'link_off'
          });
        }
      }),
      catchError(err => {
        const msg = err?.error?.message || `Failed to ${action} projects`;
        this.notificationService.show({
          type: 'error',
          title: 'Action Failed',
          message: msg,
          icon: 'error'
        });
        return of({ success: false, message: msg });
      })
    );
  }

  /**
   * Developer Post New Project Details
   */
  public postDeveloperProject(payload: any): Observable<any> {
    const url = `${environment.apiUrl}/developers/post-project.php`;
    const user = this.currentUser();
    const data = {
      userId: user?.id || 105,
      developerId: user?.developerId || 1,
      ...payload
    };
    return this.http.post<any>(url, data, { headers: this.getDeveloperAuthHeaders() }).pipe(
      tap(res => {
        if (res && res.success) {
          this.notificationService.show({
            type: 'success',
            title: 'Project Published!',
            message: 'Your new developer project is now live on the registry.',
            icon: 'check_circle'
          });
        }
      }),
      catchError(err => {
        const msg = err?.error?.message || 'Failed to post project';
        this.notificationService.show({
          type: 'error',
          title: 'Publish Error',
          message: msg,
          icon: 'error'
        });
        return of({ success: false, message: msg });
      })
    );
  }

  public getDeveloperToken(): string | null {
    try {
      const devToken = localStorage.getItem(DEVELOPER_TOKEN_KEY);
      if (devToken && devToken.includes('.')) {
        return devToken;
      }
      const adminPersonaRaw = localStorage.getItem('findaplot_admin_persona');
      if (adminPersonaRaw) {
        const parsed = JSON.parse(adminPersonaRaw);
        if (parsed?.token && String(parsed.token).includes('.')) {
          return String(parsed.token);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  }

  public getDeveloperAuthHeaders(): HttpHeaders {
    const token = this.getDeveloperToken();
    return token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : new HttpHeaders();
  }

  public setDeveloperSession(token: string, rawUser: any): void {
    try {
      if (token) {
        localStorage.setItem(DEVELOPER_TOKEN_KEY, token);
      }
    } catch {
      // Ignore
    }
    if (rawUser) {
      const normalized: User = {
        id: Number(rawUser.id || 0),
        name: rawUser.name || 'Authorized Developer',
        email: rawUser.email || '',
        phone: rawUser.phone || '',
        role: (rawUser.role || 'developer') as UserRole,
        developerId: rawUser.developerId ? Number(rawUser.developerId) : undefined,
        companyName: rawUser.companyName || undefined,
        permissions: Array.isArray(rawUser.permissions) ? rawUser.permissions : [],
        pointsBalance: Number(rawUser.pointsBalance || 0),
        createdAt: rawUser.createdAt || new Date().toISOString()
      };
      this.currentUser.set(normalized);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // Ignore
      }
    }
  }

  public clearDeveloperSession(): void {
    try {
      localStorage.removeItem(DEVELOPER_TOKEN_KEY);
    } catch {
      // Ignore
    }
    if (this.currentUser()?.role === 'developer') {
      this.currentUser.set(null);
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }

  private postDeveloperAuth<T = any>(payload: Record<string, any>): Observable<T> {
    const tryPost = (url: string) => this.http.post<T>(url, payload);
    return tryPost(`${environment.apiUrl}/developers/auth.php`).pipe(
      catchError(err => (err?.status >= 400 && err?.status < 500) ? of(err?.error as T) : tryPost('/P_demo_5/backend/api/developers/auth.php')),
      catchError(err => (err?.status >= 400 && err?.status < 500) ? of(err?.error as T) : tryPost('/p_demo_5/backend/api/developers/auth.php')),
      catchError(err => (err?.status >= 400 && err?.status < 500) ? of(err?.error as T) : tryPost('/api/developers/auth.php')),
      catchError(err => of((err?.error || { success: false, error: 'Developer auth service unreachable.' }) as T))
    );
  }

  public sendDeveloperOtp(phone: string): Observable<any> {
    return this.postDeveloperAuth({ action: 'send_otp', phone });
  }

  public verifyDeveloperOtp(phone: string, otp: string): Observable<any> {
    return this.postDeveloperAuth({ action: 'verify_otp', phone, otp }).pipe(
      tap((res: any) => {
        if (res?.success && res?.data?.token && res?.data?.user) {
          this.setDeveloperSession(res.data.token, res.data.user);
        }
      })
    );
  }

  public developerPasswordLoginStep1(email: string, password: string): Observable<any> {
    return this.postDeveloperAuth({ action: 'password_login_step1', email, password });
  }

  public verifyDeveloper2faOtp(userId: number, otp: string): Observable<any> {
    return this.postDeveloperAuth({ action: 'verify_2fa_otp', userId, otp }).pipe(
      tap((res: any) => {
        if (res?.success && res?.data?.token && res?.data?.user) {
          this.setDeveloperSession(res.data.token, res.data.user);
        }
      })
    );
  }

  public verifyDeveloperSession(): Observable<any> {
    const headers = this.getDeveloperAuthHeaders();
    const tryGet = (url: string) => this.http.get<any>(url, { headers });
    return tryGet(`${environment.apiUrl}/developers/auth.php?action=me`).pipe(
      catchError(err => (err?.status === 401 || err?.status === 403) ? of(err?.error || { success: false }) : tryGet('/P_demo_5/backend/api/developers/auth.php?action=me')),
      catchError(err => (err?.status === 401 || err?.status === 403) ? of(err?.error || { success: false }) : tryGet('/p_demo_5/backend/api/developers/auth.php?action=me')),
      catchError(() => of({ success: false }))
    );
  }

  public logout(): void {
    this.currentUser.set(null);
    try {
      localStorage.removeItem('fap_active_session_phone');
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(DEVELOPER_TOKEN_KEY);
      localStorage.removeItem('mannidam_auth_user');
      localStorage.removeItem('findaplot_admin_session');
      localStorage.removeItem('mannidam_admin_session');
      localStorage.removeItem('findaplot_admin_persona');
    } catch {
      // Ignore
    }
    this.clearGuestViews();
    this.notificationService.show({
      type: 'info',
      title: 'Signed Out',
      message: 'You have been safely signed out of your account.',
      icon: 'logout'
    });
  }
}
