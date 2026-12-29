import { Component, inject, signal, HostListener, OnInit, OnDestroy, OnChanges, SimpleChanges, NgZone, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { PropertyService } from '../../../../core/services/property.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { AuthService } from '../../../../core/services/auth.service';
import { LocationService } from '../../../../core/services/location.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterModule],
  host: {
    '[class.drawer-open]': 'isMobileMenuOpen()'
  },
  template: `
    <header class="main-header" [class.is-scrolled]="isScrolled()" [class.has-sticky-search]="showStickySearch()">
      <div class="max-w-content header-inner">
        <!-- Brand -->
        <div class="header-brand-group">
          <a class="nav-link nav-ask-ai" routerLink="/ask-ai" title="Ask Find A Plot AI">
            <span class="material-symbols-outlined" style="font-size:15px; margin-right:4px;">auto_awesome</span>
            <span>Ask AI</span>
          </a>
          <a class="brand-link" routerLink="/">
            <img 
              alt="Find a Plot Real Estate Marketplace Logo" 
              class="brand-logo" 
              src="logo.svg">
          </a>
        </div>

        <!-- Navigation Links OR Scroll-Activated Sticky Search Bar -->
        @if (showStickySearch()) {
          <div class="header-sticky-search desktop-sticky-search" (click)="$event.stopPropagation()">
            <div class="hss-mode-wrap">
              <button type="button" class="hss-mode-btn" (click)="toggleHeaderModeDropdown($event)" [class.is-open]="isHeaderModeDropdownOpen()" aria-haspopup="listbox" [attr.aria-expanded]="isHeaderModeDropdownOpen()">
                <span>{{ getHeaderModeLabel() }}</span>
                <span class="material-symbols-outlined hss-mode-caret">expand_more</span>
              </button>
              @if (isHeaderModeDropdownOpen()) {
                <div class="hss-mode-menu" role="listbox">
                  <button type="button" class="hss-mode-option" [class.active]="headerSearchMode() === 'buy'" (click)="selectHeaderSearchMode('buy', $event)">New Plots</button>
                  <button type="button" class="hss-mode-option" [class.active]="headerSearchMode() === 'resale-plots'" (click)="selectHeaderSearchMode('resale-plots', $event)">Resale Plots</button>
                  <button type="button" class="hss-mode-option" [class.active]="headerSearchMode() === 'apartments'" (click)="selectHeaderSearchMode('apartments', $event)">Apartments</button>
                  <button type="button" class="hss-mode-option" [class.active]="headerSearchMode() === 'commercial'" (click)="selectHeaderSearchMode('commercial', $event)">Commercial</button>
                </div>
              }
            </div>
            <span class="hss-divider" aria-hidden="true"></span>
            <input
              type="text"
              class="hss-input"
              [value]="headerSearchText()"
              (input)="onHeaderSearchInput($any($event.target).value)"
              (focus)="onHeaderSearchFocus($event)"
              (keydown.enter)="onHeaderSearchSubmit($event)"
              autocomplete="off"
              [placeholder]="getHeaderSearchPlaceholder()"
              aria-label="Search locality, city, builder, or project">
            @if (headerSearchText()) {
              <button
                type="button"
                class="hss-clear-btn"
                (click)="clearHeaderSearch($event)"
                aria-label="Clear search">
                <span class="material-symbols-outlined">close</span>
              </button>
            }
            <button
              type="button"
              class="hss-submit-btn"
              (click)="onHeaderSearchSubmit($event)"
              aria-label="Search">
              <span class="material-symbols-outlined hss-btn-icon">search</span>
              <span class="hss-btn-label">Search</span>
            </button>

            @if (isHeaderSuggestOpen() && headerSuggestions().length > 0) {
              <div class="hss-dropdown">
                <ul class="hss-suggest-list">
                  @for (item of headerSuggestions(); track (item.query || item.label) + $index) {
                    <li class="hss-suggest-item" (mousedown)="onHeaderSuggestionSelect(item)">
                      <span class="material-symbols-outlined hss-sugg-icon">{{ item.icon || (item.type === 'developer' ? 'apartment' : 'location_on') }}</span>
                      <div class="hss-sugg-texts">
                        <span class="hss-sugg-label">{{ item.label }}</span>
                        @if (item.sub) {
                          <span class="hss-sugg-sub">{{ item.sub }}</span>
                        }
                      </div>
                    </li>
                  }
                </ul>
              </div>
            }
          </div>
        } @else {
          <nav class="nav-links">
            <a class="nav-link" routerLink="/search" [queryParams]="{ type: 'Gated CMDA Plots' }">New Plots</a>
            <a class="nav-link" routerLink="/search" [queryParams]="{ type: 'Resale Plots' }">Resale Plots</a>
            <a class="nav-link" routerLink="/search" [queryParams]="{ type: 'Apartments & Flats' }">Apartments</a>
            <a class="nav-link" routerLink="/developers">Developers</a>
            <a class="nav-link" routerLink="/subscriptions">Membership Plans</a>
          </nav>
        }

        <!-- Right Actions -->
        <div class="header-actions">

          <!-- Post Property FREE Button -->
          <a class="post-prop-free-btn" routerLink="/post-property" title="Post your plot or apartment for free">
            <span>Post Property</span>
            <span class="free-tag">FREE</span>
          </a>

          <!-- Shortlist Counter -->
          <a class="shortlist-btn" [routerLink]="['/profile']" [queryParams]="{ tab: 'favourites' }" (click)="onShortlistNavClick($event)" title="Saved Shortlisted Properties">
            <span class="material-symbols-outlined text-red">{{ propertyService.shortlistCount() > 0 ? 'favorite' : 'favorite_border' }}</span>
            <span class="hidden-sm">Shortlist</span>
            <span class="shortlist-count">{{ propertyService.shortlistCount() }}</span>
          </a>



          <!-- Account / User Menu Dropdown (Desktop Only) -->
          @if (authService.isLoggedIn()) {
            <div class="user-menu-wrapper desktop-only-user" (click)="$event.stopPropagation()">
              <button 
                class="user-profile-btn" 
                aria-label="User Account Menu" 
                (click)="toggleUserMenu()">
                <div class="user-avatar-mini" aria-hidden="true">
                  <span class="material-symbols-outlined avatar-gender-icon">{{ getUserGenderIcon() }}</span>
                </div>
                <div class="user-btn-details">
                  <span class="user-btn-name">{{ getFirstName() }}</span>
                </div>
                <span class="material-symbols-outlined user-expand-icon" [class.rotated]="isUserMenuOpen()">expand_more</span>
              </button>

              @if (isUserMenuOpen()) {
                <div class="user-dropdown-panel">
                  <div class="user-dropdown-header">
                    <div class="dd-name">{{ authService.currentUser()?.name }}</div>
                    <div class="dd-phone">{{ authService.currentUser()?.phone }}</div>
                  </div>

                  <div class="user-dropdown-body">
                    @if (authService.isDeveloper()) {
                      <a routerLink="/developer" class="dropdown-item" (click)="isUserMenuOpen.set(false)">
                        <span class="material-symbols-outlined text-green">apartment</span>
                        <span>Developer Workspace (Authorized Projects)</span>
                      </a>
                    }
                    @if (authService.isAdmin()) {
                      <a routerLink="/admin" class="dropdown-item" (click)="isUserMenuOpen.set(false)">
                        <span class="material-symbols-outlined text-purple">admin_panel_settings</span>
                        <span>Admin Review Portal (Maker-Checker)</span>
                      </a>
                    }
                    <a routerLink="/profile" class="dropdown-item" (click)="isUserMenuOpen.set(false)">
                      <span class="material-symbols-outlined">dashboard</span>
                      <span>My Dashboard</span>
                    </a>
                    <a routerLink="/subscriptions" class="dropdown-item" (click)="isUserMenuOpen.set(false)">
                      <span class="material-symbols-outlined text-green">card_membership</span>
                      <span>Membership &amp; Credits</span>
                    </a>
                    <a [routerLink]="['/profile']" [queryParams]="{ tab: 'favourites' }" class="dropdown-item" (click)="isUserMenuOpen.set(false)">
                      <span class="material-symbols-outlined">favorite</span>
                      <span>Saved Shortlists ({{ propertyService.shortlistCount() }})</span>
                    </a>
                    <a routerLink="/profile" class="dropdown-item" (click)="isUserMenuOpen.set(false)">
                      <span class="material-symbols-outlined">event_available</span>
                      <span>Scheduled Site Visits</span>
                    </a>
                    <div class="dropdown-divider"></div>
                    <button type="button" class="dropdown-item text-red" (click)="onSignOut()">
                      <span class="material-symbols-outlined">logout</span>
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              }
            </div>
          } @else {
            <button class="signin-btn desktop-only-signin" (click)="authService.openOtpModal()">
              <span class="material-symbols-outlined">login</span>
              <span>Sign In</span>
            </button>
          }

          <!-- Mobile Menu Hamburger Button -->
          <button 
            type="button" 
            class="mobile-menu-btn" 
            [class.is-active]="isMobileMenuOpen()"
            (click)="toggleMobileMenu($event)"
            aria-label="Toggle navigation menu">
            <span class="material-symbols-outlined">{{ isMobileMenuOpen() ? 'close' : 'menu' }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Mobile Navigation Drawer (mounted outside header to prevent backdrop-filter trap) -->
    @if (isMobileMenuOpen()) {
      <div class="mobile-drawer-backdrop" (click)="onBackdropClick($event)">
        <div class="mobile-drawer-panel" (click)="$event.stopPropagation()">
            <!-- Drawer Header (Profile Card Style on --brand-teal) -->
            <div class="drawer-header">
              @if (authService.isLoggedIn()) {
                <div class="drawer-header-user">
                  <div class="drawer-user-avatar" (click)="router.navigate(['/profile']); closeMobileMenu()">
                    <!-- Illustrated Vector Profile Portrait Avatar -->
                    <svg class="avatar-portrait-svg" viewBox="0 0 48 48" fill="none">
                      <circle cx="24" cy="24" r="23" fill="#3d2b1f" stroke="#d6b24c" stroke-width="2"/>
                      <circle cx="24" cy="24" r="20" fill="rgba(52, 211, 153, 0.14)"/>
                      <!-- Shoulders / Suit -->
                      <path d="M10 42C11.5 34.5 17 31 24 31C31 31 36.5 34.5 38 42" fill="#0f2937"/>
                      <!-- Collar Accent -->
                      <path d="M20 31L24 36L28 31" fill="#d6b24c"/>
                      <!-- Neck -->
                      <rect x="21.5" y="25" width="5" height="7" rx="2.5" fill="#f3c6a5"/>
                      <!-- Face -->
                      <path d="M16.5 18.5C16.5 14.35 19.85 11 24 11C28.15 11 31.5 14.35 31.5 18.5V21C31.5 25.14 28.14 28.5 24 28.5C19.86 28.5 16.5 25.14 16.5 21V18.5Z" fill="#fad2b8"/>
                      <!-- Hair -->
                      <path d="M16 19C16 13.5 19.2 10 24.2 10C28.8 10 32 13 32 18.5C30.8 15.8 28.5 14.5 24.5 14.5C20.2 14.5 17.8 16.2 16 19Z" fill="#1e293b"/>
                    </svg>
                  </div>
                  <div class="drawer-user-meta">
                    <span class="drawer-header-user-name">{{ authService.currentUser()?.name }}</span>
                    @if (authService.currentUser()?.phone) {
                      <span class="drawer-header-user-phone">{{ authService.currentUser()?.phone }}</span>
                    }
                    <a routerLink="/profile" class="drawer-my-account-pill" (click)="closeMobileMenu()">
                      <svg class="verified-shield-svg" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2L4 5.5V11.5C4 16.8 7.4 21.6 12 23C16.6 21.6 20 16.8 20 11.5V5.5L12 2ZM10.5 15.5L7 12L8.4 10.6L10.5 12.7L15.6 7.6L17 9L10.5 15.5Z"/>
                      </svg>
                      <span>My Account</span>
                    </a>
                  </div>
                </div>
              } @else {
                <div class="drawer-header-user">
                  <div class="drawer-user-avatar" (click)="authService.openOtpModal(); closeMobileMenu()">
                    <svg class="avatar-portrait-svg" viewBox="0 0 48 48" fill="none">
                      <circle cx="24" cy="24" r="23" fill="#3d2b1f" stroke="rgba(255,255,255,0.25)" stroke-width="1.8"/>
                      <circle cx="24" cy="18" r="6.5" fill="rgba(255,255,255,0.75)"/>
                      <path d="M11 40C12.8 33 17.8 29.5 24 29.5C30.2 29.5 35.2 33 37 40" fill="rgba(255,255,255,0.55)"/>
                    </svg>
                  </div>
                  <div class="drawer-user-meta">
                    <span class="drawer-header-user-name">Guest Visitor</span>
                    <span class="drawer-header-user-phone">Find a Plot Registry</span>
                  </div>
                </div>
              }
              <button type="button" class="drawer-close-btn" (click)="closeMobileMenu()" aria-label="Close menu">
                <span class="material-symbols-outlined">close</span>
              </button>
            </div>

            <div class="drawer-scroll-body">
              <!-- Sign In (if guest) -->
              @if (!authService.isLoggedIn()) {
                <button type="button" class="drawer-btn-signin" (click)="authService.openOtpModal(); closeMobileMenu()">
                  <span class="material-symbols-outlined">login</span>
                  <span>Sign In</span>
                </button>
              }

              <!-- Post Property FREE CTA (moved from mobile top bar) -->
              <a class="drawer-post-prop-btn" routerLink="/post-property" (click)="closeMobileMenu()">
                <span class="material-symbols-outlined">add_home_work</span>
                <span>Post Property</span>
                <span class="free-tag">FREE</span>
              </a>

              <!-- Main Navigation Links in Drawer -->
              <div class="drawer-section">
                <nav class="drawer-nav">
                  <a class="drawer-nav-item" routerLink="/ask-ai" (click)="closeMobileMenu()">
                    <span class="nav-icon-tile">
                      <span class="material-symbols-outlined" style="font-size:20px; color:#7a5e18;">auto_awesome</span>
                    </span>
                    <span class="nav-item-label">Ask AI Search</span>
                    <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                  </a>
                  <a class="drawer-nav-item" routerLink="/search" [queryParams]="{ type: 'Gated CMDA Plots' }" (click)="closeMobileMenu()">
                    <span class="nav-icon-tile">
                      <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                        <polygon points="3,6 15,3 21,9 9,13"/>
                        <polygon points="3,6 9,13 9,20 3,13"/>
                        <polygon points="9,13 21,9 21,16 9,20"/>
                        <line x1="9" y1="5" x2="9" y2="13" stroke-dasharray="1.5 1.5"/>
                      </svg>
                    </span>
                    <span class="nav-item-label">Plots &amp; Land</span>
                    <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                  </a>
                  <a class="drawer-nav-item" routerLink="/search" [queryParams]="{ type: 'Commercial Spaces' }" (click)="closeMobileMenu()">
                    <span class="nav-icon-tile">
                      <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M4 21V4C4 3.45 4.45 3 5 3H19C19.55 3 20 3.45 20 4V21"/>
                        <line x1="2" y1="21" x2="22" y2="21"/>
                        <line x1="8" y1="7" x2="16" y2="7"/>
                        <line x1="8" y1="11" x2="16" y2="11"/>
                        <line x1="8" y1="15" x2="16" y2="15"/>
                        <rect x="10" y="18" width="4" height="3"/>
                      </svg>
                    </span>
                    <span class="nav-item-label">Commercial Spaces</span>
                    <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                  </a>
                  <a class="drawer-nav-item" routerLink="/developers" (click)="closeMobileMenu()">
                    <span class="nav-icon-tile">
                      <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M3 21H21"/>
                        <path d="M5 21V7L13 3V21"/>
                        <path d="M13 10L19 7V21"/>
                        <circle cx="18" cy="11" r="2.8" fill="rgba(255, 255, 255, 0.15)"/>
                        <path d="M16.8 11L17.7 11.9L19.3 10.1"/>
                      </svg>
                    </span>
                    <span class="nav-item-label"> Developers</span>
                    <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                  </a>
                  <a class="drawer-nav-item" routerLink="/subscriptions" (click)="closeMobileMenu()">
                    <span class="nav-icon-tile">
                      <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="8" cy="8" r="5"/>
                        <circle cx="8" cy="8" r="1.5" fill="currentColor"/>
                        <path d="M12 11L20 19M16.5 15.5L18.5 17.5M18 14L20 16"/>
                      </svg>
                    </span>
                    <span class="nav-item-label">Membership &amp; Plans</span>
                    <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                  </a>
                  <a class="drawer-nav-item" [routerLink]="['/profile']" [queryParams]="{ tab: 'favourites' }" (click)="onShortlistNavClick($event); closeMobileMenu()">
                    <span class="nav-icon-tile">
                      <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 21.35L10.55 20.03C5.4 15.36 2 12.28 2 8.5C2 5.42 4.42 3 7.5 3C9.24 3 10.91 3.81 12 5.09C13.09 3.81 14.76 3 16.5 3C19.58 3 22 5.42 22 8.5C22 12.28 18.6 15.36 13.45 20.04L12 21.35Z"/>
                      </svg>
                    </span>
                    <span class="nav-item-label">Shortlists</span>
                    <span class="pts-badge">{{ propertyService.shortlistCount() }}</span>
                    <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                  </a>
                  @if (authService.isLoggedIn()) {
                    @if (authService.isDeveloper()) {
                      <a class="drawer-nav-item" routerLink="/developer" (click)="closeMobileMenu()">
                        <span class="nav-icon-tile">
                          <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2"/>
                            <path d="M7 17L12 7L17 17"/>
                            <line x1="9" y1="13" x2="15" y2="13"/>
                          </svg>
                        </span>
                        <span class="nav-item-label">Developer Workspace</span>
                        <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                      </a>
                    }
                    <a class="drawer-nav-item" routerLink="/profile" (click)="closeMobileMenu()">
                      <span class="nav-icon-tile">
                        <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                          <rect x="3" y="3" width="7" height="7" rx="1.5"/>
                          <rect x="14" y="3" width="7" height="4.5" rx="1.5"/>
                          <rect x="14" y="11" width="7" height="10" rx="1.5"/>
                          <rect x="3" y="13.5" width="7" height="7.5" rx="1.5"/>
                        </svg>
                      </span>
                      <span class="nav-item-label">My Dashboard</span>
                      <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                    </a>
                    @if (authService.isAdmin()) {
                      <a class="drawer-nav-item" routerLink="/admin" (click)="closeMobileMenu()">
                        <span class="nav-icon-tile">
                          <svg class="nav-flaticon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 2L4 5V11C4 16.5 7.4 21.6 12 23C16.6 21.6 20 16.5 20 11V5L12 2Z"/>
                            <path d="M8.5 11.5L11 14L15.5 9.5"/>
                          </svg>
                        </span>
                        <span class="nav-item-label">Compliance Portal</span>
                        <span class="material-symbols-outlined nav-item-chevron">chevron_right</span>
                      </a>
                    }
                  }
                </nav>
              </div>



              <!-- Sign Out (if logged in) -->
              @if (authService.isLoggedIn()) {
                <div class="drawer-signout-row">
                  <button type="button" class="btn-drawer-signout" (click)="onSignOut(); closeMobileMenu()">
                    <svg class="signout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M9 21H5C3.9 21 3 20.1 3 19V5C3 3.9 3.9 3 5 3H9"/>
                      <path d="M16 17L21 12L16 7"/>
                      <line x1="21" y1="12" x2="9" y2="12"/>
                    </svg>
                    <span>Sign Out</span>
                  </button>
                </div>
              }
            </div>

            <!-- Drawer Footer with Footer Logo -->
            <div class="drawer-footer">
              <a routerLink="/" (click)="closeMobileMenu()" class="drawer-footer-brand" aria-label="Find a Plot Home">
                <img src="logo_footer.svg" alt="Find a Plot" class="drawer-footer-logo">
              </a>
              <span class="drawer-footer-tagline">Exclusive platform for plots</span>
            </div>
          </div>
        </div>
      }
  `,
  styles: [`
    :host {
      display: block;
      position: sticky;
      top: 0;
      z-index: 1000;
      width: 100%;
    }
    :host.drawer-open {
      z-index: 999999 !important;
    }
    .main-header {
      position: relative;
      z-index: 1000;
      width: 100%;
      background: #ffffff;
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--hairline-border);
      box-shadow: none;
      transition: border-color 0.25s ease, box-shadow 0.25s ease;
    }
    .main-header.is-scrolled {
      background: #ffffff;
      border-bottom-color: #cbd5e1;
      box-shadow: 0 4px 14px -2px rgba(15, 23, 42, 0.06);
    }
    .header-inner {
      height: 62px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }
    @media (min-width: 768px) {
      .header-inner {
        height: 68px;
        gap: 1.5rem;
      }
    }
    .header-brand-group {
      display: flex;
      align-items: center;
      gap: 1rem;
      flex-shrink: 0;
    }
    .header-district-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px 4px 8px;
      height: 36px;
      background: #fff;
      border: 1px solid #ddd6d0;
      border-radius: 9999px;
      color: #000000;
      cursor: pointer;
      text-decoration: none;
      transition: all 0.15s ease;
      box-sizing: border-box;

      &:hover {
        background: #ffffff;
        border-color: #cbd5e1;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
      }

      .loc-pin-icon {
        font-size: 17px;
        color: #9a7118;

        &.detecting {
          animation: spin 1s linear infinite;
          color: #0284c7;
        }
      }

      .loc-text-col {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        line-height: 1.1;
      }

      .loc-state-label {
        font-size: 9px;
        font-weight: 700;
        color: #94a3b8;
        text-transform: uppercase;
        letter-spacing: 0.05em;
      }

      .loc-district-name {
        font-size: 12.5px;
        font-weight: 700;
        color: #000000;
        max-width: 95px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;

        @media (min-width: 640px) {
          max-width: 140px;
        }
      }

      .loc-caret {
        font-size: 16px;
        color: #333333;
        margin-left: -2px;
      }

      @media (max-width: 480px) {
        padding: 4px 8px;
        height: 32px;
        .loc-state-label {
          display: none;
        }
        .loc-district-name {
          max-width: 75px;
          font-size: 11.5px;
        }
      }
    }

    .drawer-district-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 8px 10px;
      background: rgba(255, 255, 255, 0.05);
      border-radius: 12px;
      border: none;
      cursor: pointer;
      text-align: left;
      box-sizing: border-box;
      transition: all 0.15s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.09);
        border-color: rgba(255, 255, 255, 0.18);
      }

      .drawer-district-left {
        display: flex;
        align-items: center;
        gap: 10px;

        .material-symbols-outlined {
          font-size: 20px;
          color: #d6b24c;
        }
      }

      .drawer-district-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .drawer-dist-name {
        font-size: 13.5px;
        font-weight: 700;
        color: #ffffff;
      }

      .drawer-dist-sub {
        font-size: 11px;
        color: #94a3b8;
      }

      .drawer-arrow {
        font-size: 18px;
        color: #94a3b8;
      }
    }
    .brand-link {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      text-decoration: none;
      color: inherit;
    }
    .brand-logo {
      height: 36px;
      width: auto;
      object-fit: contain;
    }
    .brand-text {
      display: flex;
      flex-direction: column;
    }
    .brand-name {
      color: var(--text-slate-950);
      letter-spacing: 0.12em;
      font-size: 13px;
      font-weight: 900;
      line-height: 1.1;
      display: inline-flex;
      align-items: center;
    }
    .brand-plot-bracket {
      display: inline-block;
      margin-left: 3px;
      padding: 0 4px;
      color: var(--brand-green, #c9a23f);
      background: rgba(201, 162, 63, 0.12);
      border: 1px dashed rgba(61, 43, 31, 0.4);
      border-radius: 3px;
      font-weight: 900;
      letter-spacing: 0.12em;
    }
    .brand-tagline {
      font-size: 10px;
      color: var(--text-slate-500);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      line-height: 1.2;
    }
    .header-city-dropdown {
      display: none;
      position: relative;
      width: auto;
    }
    @media (min-width: 768px) {
      .header-city-dropdown {
        display: block;
      }
    }
    .header-city-panel {
      min-width: 250px;
      left: 0;
      top: calc(100% + 6px);
      z-index: 1200;
    }
    .city-selected-name {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-slate-800);
      white-space: nowrap;
      user-select: none;
    }
    .city-selector-box {
      display: flex;
      align-items: center;
      background: #faf6ee;
      border: 1px solid #ddd6d0;
      border-radius: 9999px;
      padding: 0.35rem 0.75rem;
      gap: 5px;
      position: relative;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      cursor: pointer;
    }
    .city-selector-box:hover {
      background: #f4ede0;
      border-color: #cbd5e1;
    }
    .header-city-dropdown.is-open .city-selector-box {
      background: #ffffff;
      border-color: var(--brand-red);
    }
    .loc-icon {
      font-size: 18px;
      margin-right: 2px;
      color: var(--brand-red);
      transition: transform 0.2s ease;
    }
    .header-city-dropdown.is-open .loc-icon {
      transform: scale(1.1);
    }
    .expand-icon {
      font-size: 18px;
      color: var(--text-slate-500);
      transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), color 0.15s ease;
    }
    .expand-icon.rotated {
      transform: rotate(180deg);
      color: var(--brand-red);
    }
    .text-red {
      color: var(--brand-red);
    }
    .nav-links {
      display: none;
      align-items: center;
      gap: 1.5rem;
      font-size: 13px;
      font-weight: 500;
      letter-spacing: 0.01em;
      color: #000;
      white-space: nowrap;
      flex-shrink: 0;
    }
    @media (min-width: 1024px) {
      .nav-links {
        display: flex;
      }
    }
    .nav-link {
      text-decoration: none;
      color: inherit;
      padding-bottom: 4px;
      border-bottom: 2px solid transparent;
      transition: all 0.15s;
      cursor: pointer;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
    }
    .nav-link:hover {
      color: var(--text-slate-950);
    }
    .nav-ask-ai {
      padding: 5px 12px;
      font-size: 13px;
      border-radius: 6px;
      /* background: rgb(154 113 24); */
      color: #3f2d21 !important;
      border: 1px solid rgb(61 43 31);
      font-weight: 700;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
    }
    .nav-link.active {
      color: var(--brand-red);
      font-weight: 600;
      border-bottom-color: var(--brand-red);
    }

    /* Scroll-Activated Sticky Search Bar inside Header */
    .header-sticky-search {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 44px;
      background: #faf8f5;
      border: 1px solid #d6cec6;
      border-radius: 6px;
      padding: 4px 5px 4px 4px;
      position: relative;
      box-sizing: border-box;
      transition: border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease;
      animation: hssSlideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .header-sticky-search:focus-within {
      background: #ffffff;
      border-color: #3d2b1f;
      box-shadow: 0 2px 10px rgba(61, 43, 31, 0.08);
    }
    @keyframes hssSlideIn {
      from {
        opacity: 0;
        transform: translateY(-6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .desktop-sticky-search {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      max-width: none;
      margin-right: 0;
    }
    .hss-mode-wrap {
      position: relative;
      flex-shrink: 0;
    }
    .hss-mode-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 34px;
      padding: 0 10px 0 12px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: #3d2b1f;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      transition: background 0.15s ease;
    }
    .hss-mode-btn:hover {
      background: #f2ece6;
    }
    .hss-mode-caret {
      font-size: 17px;
      color: #6e5546;
      transition: transform 0.15s ease;
    }
    .hss-mode-btn.is-open .hss-mode-caret {
      transform: rotate(180deg);
    }
    .hss-mode-menu {
      position: absolute;
      top: calc(100% + 8px);
      left: 0;
      min-width: 148px;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      border-radius: 6px;
      box-shadow: 0 10px 26px rgba(61, 43, 31, 0.14);
      padding: 4px;
      z-index: 1250;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .hss-mode-option {
      width: 100%;
      text-align: left;
      border: none;
      background: transparent;
      padding: 8px 12px;
      border-radius: 4px;
      font-size: 13px;
      font-weight: 500;
      color: #000000;
      cursor: pointer;
      font-family: inherit;
    }
    .hss-mode-option:hover {
      background: #faf6ee;
    }
    .hss-mode-option.active {
      background: #f2ece6;
      color: #3d2b1f;
      font-weight: 600;
    }
    .hss-divider {
      width: 1px;
      height: 22px;
      background: #ddd6d0;
      flex-shrink: 0;
    }
    .hss-icon {
      font-size: 18px;
      color: #6e5546;
      flex-shrink: 0;
    }
    .hss-input {
      flex: 1;
      min-width: 0;
      border: none;
      outline: none;
      background: transparent;
      font-size: 13px;
      font-weight: 500;
      color: #000000;
      font-family: inherit;
      padding-left: 4px;
    }
    .hss-input::placeholder {
      color: #78716c;
      font-weight: 400;
    }
    .hss-clear-btn {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: none;
      background: #f2ece6;
      color: #3d2b1f;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      padding: 0;
      transition: background 0.15s ease;
    }
    .hss-clear-btn:hover {
      background: #e5ddd4;
    }
    .hss-clear-btn .material-symbols-outlined {
      font-size: 15px;
    }
    .hss-submit-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 34px;
      padding: 0 1rem;
      border-radius: 4px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.02em;
      border: 2px solid #3d2b1f;
      color: #3d2b1f;
      background-color: #ffffff;
      cursor: pointer;
      flex-shrink: 0;
      font-family: inherit;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .hss-submit-btn .hss-btn-icon {
      font-size: 16px;
      color: #3d2b1f;
      transition: color 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .hss-submit-btn:hover {
      background-color: #3d2b1f;
      color: #ffffff;
    }
    .hss-submit-btn:hover .hss-btn-icon {
      color: #ffffff;
    }
    .hss-dropdown {
      position: absolute;
      top: calc(100% + 8px);
      left: 0;
      right: 0;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      border-radius: 6px;
      box-shadow: 0 14px 32px rgba(61, 43, 31, 0.14);
      z-index: 1200;
      max-height: 320px;
      overflow-y: auto;
    }
    .hss-suggest-list {
      list-style: none;
      margin: 0;
      padding: 6px;
    }
    .hss-suggest-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 4px;
      cursor: pointer;
      transition: background 0.12s ease;
    }
    .hss-suggest-item:hover {
      background: #faf6ee;
    }
    .hss-sugg-icon {
      font-size: 18px;
      color: #9a7118;
      flex-shrink: 0;
    }
    .hss-sugg-texts {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .hss-sugg-label {
      font-size: 13px;
      font-weight: 600;
      color: #000000;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hss-sugg-sub {
      font-size: 11.5px;
      color: #57534e;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    @media (max-width: 768px) {
      .header-sticky-search {
        height: 38px;
        padding: 3px 10px 3px 2px;
        gap: 4px;
        margin: 0 6px 0 6px;
      }
      .hss-mode-btn {
        height: 30px;
        padding: 0 4px 0 8px;
        font-size: 12px;
        gap: 2px;
      }
      .hss-mode-caret {
        font-size: 15px;
      }
      .hss-divider {
        height: 18px;
      }
      .hss-input {
        font-size: 12px;
        padding-left: 2px;
      }
      .hss-submit-btn {
        display: none;
      }
      .main-header.has-sticky-search .shortlist-btn {
        display: none;
      }
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-shrink: 0;
    }
    @media (min-width: 640px) {
      .header-actions {
        gap: 0.85rem;
      }
    }
    @media (max-width: 640px) {
      .header-inner {
        height: 58px;
        gap: 0.5rem;
      }
      .brand-logo {
        height: 30px;
      }
      .brand-name {
        font-size: 11.5px;
        letter-spacing: 0.15em;
      }
      .header-actions {
        gap: 0.45rem;
      }
      .signin-btn {
        height: 36px;
        padding: 0 0.65rem;
        font-size: 12px;
      }
    }
    @media (max-width: 440px) {
      .brand-tagline {
        display: none;
      }
      .signin-btn span:not(.material-symbols-outlined) {
        display: none;
      }
      .signin-btn {
        padding: 0 0.5rem;
      }
    }

    /* Minimalistic Points Pill */

    /* Shortlist Button */
    .post-prop-free-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0.42rem 0.78rem;
      border-radius: 8px;
      background: #3d2b1f;
      color: #faf6ee;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      border: 1px solid #3d2b1f;
      white-space: nowrap;
      transition: background 0.15s ease;
    }
    .post-prop-free-btn:hover {
      background: #2b1e16;
    }
    .post-prop-free-btn .free-tag {
      padding: 1px 6px;
      border-radius: 4px;
      background: #eedb72;
      color: #2b1e16;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.04em;
    }

    .shortlist-btn {
      display: none;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      font-weight: 600;
      color: black;
      padding: 0.4rem 0.65rem;
      border-radius: 6px;
      text-decoration: none;
      border: 1px solid transparent;
      transition: all 0.15s ease;
    }
    @media (min-width: 640px) {
      .shortlist-btn {
        display: inline-flex;
      }
    }

    .shortlist-count {
      padding: 1px 6px;
      background: #ddd6d0;
      color: #000000;
      font-size: 10px;
      font-weight: 600;
      border-radius: 9999px;
    }

    /* Post Property CTA Button */
    .post-property-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      height: 38px;
      padding: 0 0.875rem;
      border-radius: 6px;
      color: #ffffff;
      font-weight: 700;
      font-size: 11.5px;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      background: var(--brand-green, #c9a23f);
      border: none;
      outline: none;
      cursor: pointer;
    }
    .post-property-btn .material-symbols-outlined {
      font-size: 18px;
      line-height: 1;
    }
    .post-property-btn:hover {
      background: var(--brand-green, #c9a23f);
      transform: translateY(-1px);
    }
    .post-property-btn:active {
      transform: translateY(0);
    }
    .badge-free {
      background: #ffffff;
      color: var(--brand-green, #c9a23f);
      font-size: 10px;
      font-weight: 700;
      line-height: 1;
      padding: 2.5px 7px;
      border-radius: 9999px;
      letter-spacing: 0.04em;
      display: inline-flex;
      align-items: center;
      transition: transform 0.15s ease;
    }
    .post-property-btn:hover .badge-free {
      transform: scale(1.05);
    }
    .signin-btn {
      height: 38px;
      padding: 0 1.25rem;
      border-radius: 9999px;
      border: 1.5px solid var(--brand-red);
      background: #ffffff;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      font-size: 13px;
      font-weight: 600;
      color: var(--brand-red);
      cursor: pointer;
    }

    .signin-btn span.material-symbols-outlined {
      font-size: 18px;
    }

    /* User Profile Pill & Dropdown */
    .user-menu-wrapper {
      position: relative;
    }
    .user-profile-btn {
      height: 42px;
      padding: 0 0.75rem 0 0.375rem;
      border-radius: 9px;
      background: #ffffff;
      border: 1.5px solid #ddd6d0;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      cursor: pointer;
      transition: all 0.15s;
    }

    .user-avatar-mini {
      width: 32px;
      height: 32px;
      border-radius: 9999px;
      background: #eeeeee;
      color: #0c0c0cff;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .avatar-gender-icon {
      font-size: 20px;
      line-height: 1;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .user-btn-details {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      line-height: 1.15;
    }
    .user-btn-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-slate-900);
      max-width: 100px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .user-expand-icon {
      font-size: 16px;
      color: var(--text-slate-400);
      transition: transform 0.2s;
    }
    .user-expand-icon.rotated {
      transform: rotate(180deg);
    }
    .user-dropdown-panel {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      width: 260px;
      background: #ffffff;
      border-radius: 1rem;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
      border: 1px solid #ddd6d0;
      overflow: hidden;
      z-index: 1200;
      animation: ddFadeIn 0.15s ease-out;
    }
    @keyframes ddFadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .user-dropdown-header {
      padding: 1rem;
      background: #faf6ee;
      border-bottom: 1px solid #ddd6d0;
    }
    .dd-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--text-slate-950);
    }
    .dd-phone {
      font-size: 12px;
      color: var(--text-slate-500);
      margin-top: 2px;
    }
    .user-dropdown-body {
      padding: 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dropdown-item {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      padding: 0.625rem 0.75rem;
      border-radius: 0.5rem;
      font-size: 13px;
      font-weight: normal;
      color: var(--text-slate-700);
      text-decoration: none;
      background: none;
      border: none;
      width: 100%;
      text-align: left;
      cursor: pointer;
      transition: background 0.15s, color 0.15s;
    }
    .dropdown-item:hover {
      background: #f4ede0;
      color: var(--text-slate-950);
    }
    .dropdown-item.text-red {
      color: var(--brand-sold, #c76f56);
    }
    .dropdown-item.text-red:hover {
      background: #fbf0ee;
    }
    .dropdown-item span.material-symbols-outlined {
      font-size: 18px;
    }
    .dropdown-divider {
      height: 1px;
      background: #f4ede0;
      margin: 0.25rem 0;
    }

    .desktop-only-btn {
      display: none !important;
    }
    @media (min-width: 768px) {
      .desktop-only-btn {
        display: inline-flex !important;
      }
    }
    .desktop-only-user, .desktop-only-signin {
      display: none !important;
    }
    @media (min-width: 640px) {
      .desktop-only-user, .desktop-only-signin {
        display: inline-flex !important;
      }
    }
    .mobile-menu-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1.5px solid #cbd5e1;
      background: #faf6ee;
      color: var(--text-slate-800);
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .mobile-menu-btn:hover, .mobile-menu-btn.is-active {
      background: rgba(61, 43, 31, 0.08);
      border-color: var(--brand-teal, #3d2b1f);
      color: var(--brand-teal, #3d2b1f);
    }
    @media (min-width: 1024px) {
      .mobile-menu-btn {
        display: none !important;
      }
    }

    /* Mobile Drawer */
    .mobile-drawer-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      width: 100vw;
      height: 100vh;
      height: 100dvh;
      background: rgba(4, 18, 24, 0.7);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      z-index: 99999;
      display: flex;
      justify-content: flex-end;
      animation: fadeInDrawer 0.2s ease-out;
      touch-action: pan-y;
    }
    .mobile-drawer-panel {
      position: relative;
      width: 86vw;
      max-width: 340px;
      height: 100vh;
      height: 100dvh;
      background: #ffffff;
      color: #000000;
      display: flex;
      flex-direction: column;
      animation: slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      z-index: 100000;
      overflow: hidden;
      border-radius: 22px 0 0 22px !important;
      box-shadow: -8px 0 32px rgba(61, 43, 31, 0.22);
      font-family: var(--font-sans);
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      text-rendering: optimizeLegibility;
    }
    @keyframes fadeInDrawer {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes slideInRight {
      from { transform: translateX(100%); }
      to { transform: translateX(0); }
    }
    .drawer-header {
      padding: 1.25rem 1.15rem 1.15rem;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      background: linear-gradient(135deg, #f2e8dc 0%, #faf6ee 65%, #f4ece0 100%);
      border-bottom: 1px solid #ebe2d8;
      flex-shrink: 0;
    }
    .drawer-header-user {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      min-width: 0;
      flex: 1;
    }
    .drawer-user-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      min-width: 0;
      flex: 1;
    }
    .drawer-header-user-name {
      font-size: 16px;
      font-weight: 700;
      color: #000000;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      letter-spacing: -0.01em;
      line-height: 1.2;
      max-width: 100%;
    }
    .drawer-header-user-phone {
      font-size: 12.5px;
      font-weight: 500;
      color: #555555;
      letter-spacing: 0.02em;
      line-height: 1.25;
    }
    .drawer-my-account-pill {
      margin-top: 4px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 10px 3px 7px;
      border-radius: 9999px;
      background: rgba(61, 43, 31, 0.09);
      border: 1px solid rgba(61, 43, 31, 0.16);
      color: #3d2b1f;
      font-size: 11px;
      font-weight: 600;
      text-decoration: none;
      letter-spacing: 0.01em;
      transition: all 0.15s ease;
    }
    .drawer-my-account-pill:hover {
      background: rgba(61, 43, 31, 0.15);
      color: #3d2b1f;
    }
    .verified-shield-svg {
      width: 13px;
      height: 13px;
      color: #3d2b1f;
      flex-shrink: 0;
    }
    .drawer-user-avatar {
      width: 54px;
      height: 54px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      transition: transform 0.15s ease;
    }
    .drawer-user-avatar:hover {
      transform: scale(1.04);
    }
    .avatar-portrait-svg {
      width: 54px;
      height: 54px;
      display: block;
    }
    .drawer-close-btn {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 1px solid #e6ddd4;
      background: #ffffff;
      color: #3d2b1f;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 2px 8px rgba(61, 43, 31, 0.12);
      transition: all 0.15s;

      .material-symbols-outlined {
        font-size: 18px;
      }
    }
    .drawer-close-btn:hover {
      background: #faf6ee;
      border-color: #3d2b1f;
      color: #000000;
    }
    .drawer-scroll-body {
      padding: 1rem 1.25rem 1.5rem;
      overflow-y: auto;
      flex: 1;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
      scrollbar-width: thin;
      scrollbar-color: rgba(61, 43, 31, 0.2) transparent;
    }
    .drawer-scroll-body::-webkit-scrollbar {
      width: 4px;
    }
    .drawer-scroll-body::-webkit-scrollbar-thumb {
      background: rgba(61, 43, 31, 0.2);
      border-radius: 4px;
    }
    .drawer-btn-signin {
      font-family: var(--font-sans);
      width: 100%;
      height: 42px;
      border-radius: 10px;
      background: #3d2b1f;
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(61, 43, 31, 0.2);
      transition: all 0.15s ease;
      -webkit-font-smoothing: antialiased;
    }
    .drawer-btn-signin:hover {
      background: #2b1e15;
      transform: translateY(-1px);
    }
    .drawer-section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      font-family: var(--font-sans);
    }
    .drawer-section-title {
      font-family: var(--font-sans);
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #6b7280;
      -webkit-font-smoothing: antialiased;
    }
    .drawer-nav {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      font-family: var(--font-sans);
    }
    .drawer-nav-item {
      font-family: var(--font-sans);
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.5rem 0.65rem;
      border-radius: 12px;
      font-size: 13.5px;
      font-weight: 500;
      color: #000000;
      letter-spacing: 0.01em;
      text-decoration: none;
      cursor: pointer;
      transition: all 0.15s ease;
      -webkit-font-smoothing: antialiased;
    }
    .drawer-nav-item:hover {
      background: #faf6ee;
      color: #000000;
    }
    .nav-icon-tile {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: #f4f1ed;
      border: 1px solid #eee8e1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.2s ease;
    }
    .drawer-nav-item:hover .nav-icon-tile,
    .drawer-district-card:hover .nav-icon-tile {
      background: #ece5dc;
      border-color: #ddd6d0;
    }
    .nav-item-label {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .nav-flaticon {
      width: 19px;
      height: 19px;
      flex-shrink: 0;
      opacity: 0.9;
      display: inline-block;
      vertical-align: middle;
      color: #57534e;
      stroke: currentColor;
      transition: all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .drawer-nav-item:hover .nav-flaticon,
    .drawer-district-card:hover .nav-flaticon {
      transform: scale(1.08);
      opacity: 1;
      color: #3d2b1f;
    }
    .nav-item-chevron {
      font-size: 18px !important;
      color: #9ca3af !important;
      margin-left: auto;
      flex-shrink: 0;
      transition: transform 0.15s ease, color 0.15s ease;
    }
    .drawer-nav-item:hover .nav-item-chevron {
      color: #3d2b1f !important;
      transform: translateX(2px);
    }
    .pts-badge {
      font-size: 10px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 9999px;
      background: #f2ece6;
      color: #3d2b1f;
      border: 1px solid #ddd6d0;
      font-family: ui-monospace, monospace;
    }
    .drawer-signout-row {
      margin-top: auto;
      padding-top: 0.875rem;
      border-top: 1px solid #eee8e1;
    }
    .btn-drawer-signout {
      width: 100%;
      height: 44px;
      border-radius: 10px;
      border: none;
      background: #ef5a3c;
      box-shadow: 0 4px 12px rgba(239, 90, 60, 0.24);
      color: #ffffff;
      font-family: var(--font-sans);
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      -webkit-font-smoothing: antialiased;
    }
    .btn-drawer-signout .signout-icon {
      width: 19px;
      height: 19px;
      flex-shrink: 0;
      color: #ffffff;
      stroke: #ffffff;
      transition: transform 0.2s ease, stroke 0.2s ease;
    }
    .btn-drawer-signout:hover,
    .btn-drawer-signout:active {
      background: #dc482a;
      color: #ffffff;
      box-shadow: 0 6px 16px rgba(220, 72, 42, 0.3);
    }
    .btn-drawer-signout:hover .signout-icon {
      transform: translateX(2px);
      stroke: #ffffff;
    }
    .drawer-footer {
      padding: 1.25rem 1rem 1.5rem;
      background: #302218;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      flex-direction: row;
      align-items: inherit;
      justify-content: space-between;
      gap: 0.5rem;
      flex-shrink: 0;
      text-align: right;
    }
    .drawer-footer-brand {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      transition: opacity 0.15s ease;
    }
    .drawer-footer-brand:hover {
      opacity: 0.85;
    }
    .drawer-footer-logo {
      height: 28px;
      width: auto;
      max-width: 180px;
      object-fit: contain;
      image-rendering: -webkit-optimize-contrast;
      display: block;
    }
    .drawer-footer-tagline {
      font-size: 10px;
      font-weight: 400;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      color: rgba(250, 246, 238, 0.4);
    }
    @media (max-width: 1023px) {
      .main-header {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        box-shadow: none !important;
      }
      .main-header.is-scrolled {
        box-shadow: none !important;
      }
      .mobile-menu-btn {
        box-shadow: none !important;
      }
      .city-selector-box {
        box-shadow: none !important;
      }
    }
    @media (max-width: 480px) {
      .brand-tagline { display: none; }
      .brand-name { font-size: 12px; }
      .brand-logo { height: 30px; }
      .wallet-pill { padding: 0.25rem 0.5rem; gap: 0.35rem; }
      .pts-number { font-size: 11px; }
      .topup-btn { padding: 1px 4px; font-size: 9px; }
    }
    .drawer-post-prop-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 11px 14px;
      margin-bottom: 12px;
      border-radius: 8px;
      background: #3d2b1f;
      color: #ffffff;
      font-size: 13.5px;
      font-weight: 600;
      text-decoration: none;
      box-sizing: border-box;
    }
    .drawer-post-prop-btn .material-symbols-outlined {
      font-size: 18px;
    }
    @media (max-width: 768px) {
      .brand-link { display: none !important; }
      .post-prop-free-btn { display: none !important; }
    }
    @media (max-width: 640px) {
      .hidden-sm { display: none; }
    }
  `]
})
export class HeaderComponent implements OnInit, OnDestroy, OnChanges {
  private readonly router = inject(Router);
  private readonly ngZone = inject(NgZone);
  readonly propertyService = inject(PropertyService);
  readonly notificationService = inject(NotificationService);
  readonly locationService = inject(LocationService);

  @Input() stickySearchMode: 'none' | 'home' | 'search' = 'none';
  @Input() searchValue: string = '';
  @Output() stickySearchSubmit = new EventEmitter<string>();
  @Output() stickySearchClear = new EventEmitter<void>();
  @Output() stickyModeChange = new EventEmitter<'buy' | 'commercial'>();
  @Output() mobileSearchFocus = new EventEmitter<void>();

  readonly isCityDropdownOpen = signal<boolean>(false);
  readonly isMobileMenuOpen = signal<boolean>(false);
  readonly isScrolled = signal<boolean>(false);
  readonly showStickySearch = signal<boolean>(false);
  readonly headerSearchText = signal<string>('');
  readonly headerSearchMode = signal<'buy' | 'resale-plots' | 'apartments' | 'commercial'>('buy');
  readonly isHeaderModeDropdownOpen = signal<boolean>(false);
  readonly isHeaderSuggestOpen = signal<boolean>(false);
  readonly headerSuggestions = signal<any[]>([]);
  private headerSuggestDebounce: any = null;
  private readonly boundScrollHandler = () => this.checkScroll();
  private drawerOpenedAt = 0;

  ngOnInit(): void {
    this.checkScroll();
    if (typeof window !== 'undefined') {
      this.ngZone.runOutsideAngular(() => {
        window.addEventListener('scroll', this.boundScrollHandler, { passive: true });
        window.addEventListener('resize', this.boundScrollHandler, { passive: true });
      });
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['searchValue'] && this.stickySearchMode === 'search') {
      this.headerSearchText.set(this.searchValue || '');
    }
  }

  ngOnDestroy(): void {
    this.setBodyScroll(true);
    if (this.headerSuggestDebounce) {
      clearTimeout(this.headerSuggestDebounce);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.boundScrollHandler);
      window.removeEventListener('resize', this.boundScrollHandler);
    }
  }

  private checkScroll(): void {
    if (typeof window !== 'undefined') {
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const next = scrollY > 15;
      if (this.isScrolled() !== next) {
        this.ngZone.run(() => this.isScrolled.set(next));
      }

      if (this.stickySearchMode !== 'none') {
        const isMobileSearch = this.stickySearchMode === 'search' && window.innerWidth <= 768;
        const selector = this.stickySearchMode === 'home' ? '.search-pill-wrapper' : '.search-omnibox-row';
        const targetEl = document.querySelector(selector);
        const shouldShow = isMobileSearch
          ? true
          : (targetEl
            ? targetEl.getBoundingClientRect().bottom <= 68
            : scrollY > (this.stickySearchMode === 'home' ? 340 : 120));

        if (this.showStickySearch() !== shouldShow) {
          this.ngZone.run(() => {
            this.showStickySearch.set(shouldShow);
            if (shouldShow) {
              if (this.stickySearchMode === 'home' && !this.headerSearchText()) {
                this.headerSearchText.set(this.propertyService.searchQuery() || '');
              } else if (this.stickySearchMode === 'search') {
                this.headerSearchText.set(this.searchValue || '');
              }
            } else {
              this.isHeaderSuggestOpen.set(false);
              this.isHeaderModeDropdownOpen.set(false);
            }
          });
        }
      } else if (this.showStickySearch()) {
        this.ngZone.run(() => {
          this.showStickySearch.set(false);
          this.isHeaderSuggestOpen.set(false);
          this.isHeaderModeDropdownOpen.set(false);
        });
      }
    }
  }

  getHeaderModeLabel(): string {
    const m = this.headerSearchMode();
    if (m === 'resale-plots') return 'Resale Plots';
    if (m === 'apartments') return 'Apartments';
    if (m === 'commercial') return 'Commercial';
    return 'New Plots';
  }

  private getHeaderSearchType(): string | null {
    const m = this.headerSearchMode();
    if (m === 'resale-plots') return 'Resale Plots';
    if (m === 'apartments') return 'Apartments & Flats';
    if (m === 'commercial') return 'Commercial Spaces';
    return null;
  }

  toggleHeaderModeDropdown(event: Event): void {
    event.stopPropagation();
    this.isHeaderModeDropdownOpen.update(v => !v);
    this.isHeaderSuggestOpen.set(false);
  }

  selectHeaderSearchMode(mode: 'buy' | 'resale-plots' | 'apartments' | 'sell' | 'commercial', event: Event): void {
    event.stopPropagation();
    this.isHeaderModeDropdownOpen.set(false);
    if (mode === 'sell') {
      this.router.navigate(['/post-property']);
      return;
    }
    this.headerSearchMode.set(mode);
    this.stickyModeChange.emit(mode === 'commercial' ? 'commercial' : 'buy');
  }

  getHeaderSearchPlaceholder(): string {
    return 'Search locality, city, builder, or project...';
  }

  onHeaderSearchInput(val: string): void {
    this.headerSearchText.set(val);
    this.isHeaderSuggestOpen.set(true);

    if (this.headerSuggestDebounce) {
      clearTimeout(this.headerSuggestDebounce);
    }

    this.headerSuggestDebounce = setTimeout(() => {
      const trimmed = val.trim();
      const dist = this.locationService.selectedDistrict();

      this.propertyService.fetchSuggestions(trimmed, dist).subscribe(dbItems => {
        const merged = [...(dbItems || [])];
        if (trimmed.length >= 2) {
          this.propertyService.fetchGooglePlaces(trimmed, dist).subscribe(places => {
            const seen = new Set(merged.map(i => (i.query || i.label || '').toLowerCase()));
            for (const p of places || []) {
              const key = (p.query || p.label || '').toLowerCase();
              if (key && !seen.has(key)) {
                seen.add(key);
                merged.push(p);
              }
            }
            this.headerSuggestions.set(merged.slice(0, 8));
          });
        } else {
          this.headerSuggestions.set(merged.slice(0, 8));
        }
      });
    }, 220);
  }

  onHeaderSearchFocus(event?: FocusEvent): void {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      (event?.target as HTMLInputElement | null)?.blur();
      this.isHeaderSuggestOpen.set(false);
      this.isHeaderModeDropdownOpen.set(false);
      if (this.stickySearchMode === 'search' && this.mobileSearchFocus.observed) {
        this.mobileSearchFocus.emit();
      } else {
        this.router.navigate(['/search'], {
          queryParams: {
            openMobileSearch: '1',
            type: this.getHeaderSearchType()
          }
        });
      }
      return;
    }
    this.isHeaderSuggestOpen.set(true);
    const trimmed = this.headerSearchText().trim();
    const dist = this.locationService.selectedDistrict();
    this.propertyService.fetchSuggestions(trimmed, dist).subscribe(dbItems => {
      this.headerSuggestions.set((dbItems || []).slice(0, 8));
    });
  }

  onHeaderSearchSubmit(event?: Event): void {
    event?.preventDefault();
    this.isHeaderSuggestOpen.set(false);
    this.isHeaderModeDropdownOpen.set(false);
    const q = this.headerSearchText().trim();
    if (this.stickySearchMode === 'search') {
      this.stickySearchSubmit.emit(q);
    } else {
      this.propertyService.searchQuery.set(q);
      this.router.navigate(['/search'], {
        queryParams: {
          q: q || null,
          type: this.getHeaderSearchType()
        }
      });
    }
  }

  onHeaderSuggestionSelect(item: any): void {
    this.isHeaderSuggestOpen.set(false);
    this.isHeaderModeDropdownOpen.set(false);
    if (item?.type === 'developer') {
      this.router.navigate(['/builder', item.query || item.label]);
      return;
    }
    const q = (item?.query || item?.label || '').trim();
    this.headerSearchText.set(q);
    if (this.stickySearchMode === 'search') {
      this.stickySearchSubmit.emit(q);
    } else {
      this.propertyService.searchQuery.set(q);
      this.router.navigate(['/search'], {
        queryParams: {
          q: q || null,
          type: this.getHeaderSearchType()
        }
      });
    }
  }

  clearHeaderSearch(event?: Event): void {
    event?.stopPropagation();
    this.headerSearchText.set('');
    this.headerSuggestions.set([]);
    if (this.stickySearchMode === 'search') {
      this.stickySearchClear.emit();
    } else {
      this.propertyService.searchQuery.set('');
    }
  }

  toggleMobileMenu(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.isMobileMenuOpen.update(v => {
      const next = !v;
      if (next) {
        this.drawerOpenedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      }
      this.setBodyScroll(!next);
      return next;
    });
  }

  onBackdropClick(event: MouseEvent): void {
    // Only close on an intentional human click directly on the backdrop,
    // ignoring synthetic/ghost clicks immediately following the hamburger tap.
    if (event.target !== event.currentTarget) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.drawerOpenedAt < 300) return;
    this.closeMobileMenu();
  }

  closeMobileMenu(): void {
    this.isMobileMenuOpen.set(false);
    this.setBodyScroll(true);
  }

  private setBodyScroll(enableScroll: boolean): void {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = enableScroll ? '' : 'hidden';
      document.documentElement.style.overflow = enableScroll ? '' : 'hidden';
    }
  }

  readonly cities = [
    { value: 'chennai', label: 'Chennai (HQ)', sub: 'CMDA Jurisdiction' }
  ];

  toggleCityDropdown(): void {
    this.isCityDropdownOpen.update(v => !v);
  }

  selectCity(cityKey: string): void {
    this.propertyService.selectedCity.set(cityKey);
    this.isCityDropdownOpen.set(false);
    this.notificationService.show({
      type: 'info',
      title: 'City Switched',
      message: `Active cadastral jurisdiction switched to ${cityKey.toUpperCase()}.`,
      icon: 'location_city'
    });
  }

  getSelectedCityLabel(): string {
    const found = this.cities.find(c => c.value === this.propertyService.selectedCity());
    return found ? found.label : 'Chennai (HQ)';
  }

  readonly authService = inject(AuthService);
  readonly isUserMenuOpen = signal<boolean>(false);

  toggleUserMenu(): void {
    this.isUserMenuOpen.update(v => !v);
  }

  getUserGenderIcon(): string {
    const user = this.authService.currentUser();
    const gender = (user as any)?.gender;
    if (gender === 'female') return 'woman';
    if (gender === 'male') return 'man';
    const name = (user?.name || '').toLowerCase();
    // Feminine names or keywords
    if (/anita|priya|lakshmi|deepa|kavitha|pooja|swetha|sneha|divya|sharmila|shreya|radha|geetha|female|she|her|woman/i.test(name)) {
      return 'woman';
    }
    if (/arun|kumar|rahul|raj|vijay|suresh|ramesh|karthik|ajay|male|he|his|man/i.test(name)) {
      return 'man';
    }
    return 'person';
  }

  getUserInitials(): string {
    const name = this.authService.currentUser()?.name || 'User';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  getFirstName(): string {
    const name = this.authService.currentUser()?.name || 'User';
    return name.split(' ')[0];
  }

  onShortlistNavClick(event: Event): void {
    if (!this.authService.isLoggedIn()) {
      event.preventDefault();
      event.stopPropagation();
      this.authService.openOtpModal('general');
    }
  }

  onSignOut(): void {
    this.isUserMenuOpen.set(false);
    this.authService.logout();
    this.propertyService.clearShortlistsOnLogout();
    this.router.navigate(['/']);
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.isCityDropdownOpen.set(false);
    this.isUserMenuOpen.set(false);
    this.isHeaderSuggestOpen.set(false);
    this.isHeaderModeDropdownOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isCityDropdownOpen.set(false);
    this.isUserMenuOpen.set(false);
    this.isHeaderSuggestOpen.set(false);
    this.isHeaderModeDropdownOpen.set(false);
    this.closeMobileMenu();
  }

  setTab(tab: 'buy' | 'rent'): void {
    this.propertyService.activeTab.set(tab);
    this.router.navigate(['/search'], { queryParams: { mode: tab } });
  }

  onPostPropertyClick(): void {
    this.router.navigate(['/post-property']);
  }

  onAccountClick(): void {
    if (this.authService.isLoggedIn()) {
      this.router.navigate(['/profile']);
    } else {
      this.authService.openOtpModal();
    }
  }
}
