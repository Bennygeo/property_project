import { Component, OnInit, inject, signal, computed, effect, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { PropertyService } from '../../../../core/services/property.service';
import { ListingMode, Property } from '../../../../core/models/property.model';
import { NotificationService } from '../../../../core/services/notification.service';
import { LocationService } from '../../../../core/services/location.service';
import { DealsScrollingBannerComponent } from '../deals-scrolling-banner/deals-scrolling-banner.component';

export interface LocationSuggestion {
  name: string;
  city: string;
  tag: string;
  sub: string;
  query?: string;
  propertyCount?: number;
}

export interface PropertyTypeOption {
  value: string;
  label: string;
  icon: string;
  desc: string;
}

@Component({
  selector: 'app-hero-search',
  standalone: true,
  imports: [CommonModule, RouterModule, DealsScrollingBannerComponent],
  host: {
    '[class.mobile-search-page-active]': 'isMobileQuestionnaireOpen()'
  },
  template: `
    <section class="hero-section" id="search-section">
      <!-- Creative Architectural Clean Background -->
      <div class="blueprint-bg" aria-hidden="true">
        <!-- 1. Creative Duo-tone Architectural Color Grading (Soft Warm/Cool Balance) -->
        <div class="hero-bg-tint"></div>

        <!-- 3. Creative Subtle Drafting Coordinate Linework (Hairline Blueprint Grid) -->
        <div class="hero-bg-drafting-grid"></div>

        <!-- 4. Multi-Stop Vertical Vignette (Seamless header to white transition) -->
        <div class="overlay-gradient-vertical"></div>

        <!-- 5. Radial Focus Spotlight (Crystal-Clear Contrast for Search Console) -->
        <div class="overlay-gradient-horizontal"></div>

        <!-- 6. Bottom Seamless Melt into Content -->
        <div class="hero-bg-bottom-melt"></div>
      </div>

      <!-- Docked Header Banner (Directly below header) -->
      <app-deals-scrolling-banner />

      <!-- Direct Registry Gateway & Buyer Matchmaking Cards (Below Banner, Above Search Console) -->
      <!-- <app-land-intent-strip /> -->

      <div class="max-w-content hero-content">
        <!-- Title & Subtitle -->
        <div class="hero-text-center">
          <h1 class="hero-headline"><span style='font-weight:400;'>Find Your Perfect Plot Without</span><br/>Visiting Everywhere.</h1>
          <p class="hero-subline">
            Explore multiple developers, compare projects, discover emerging locations and shortlist your ideal plot with professional guidance.
          </p>

          <!-- Buy / Resale Plots / Apartments / Post / Commercial Mode Tabs -->
          <div class="hero-buy-sell-tabs" role="tablist" aria-label="Search and listing modes">
            <button 
              type="button" 
              class="buy-sell-tab-btn" 
              [class.active]="activeHeroTab() === 'buy'" 
              (click)="setHeroTab('buy')" 
              title="Explore new gated plot projects">
              <span>New Plots</span>
            </button>
            <button 
              type="button" 
              class="buy-sell-tab-btn" 
              [class.active]="activeHeroTab() === 'resale-plots'" 
              (click)="setHeroTab('resale-plots')" 
              title="Explore verified resale plots from direct owners">
              <span>Resale Plots</span>
            </button>
            <button 
              type="button" 
              class="buy-sell-tab-btn" 
              [class.active]="activeHeroTab() === 'apartments'" 
              (click)="setHeroTab('apartments')" 
              title="Explore new apartment projects and ready-to-move flats">
              <span>Apartments</span>
            </button>
            <a 
              routerLink="/post-property" 
              class="buy-sell-tab-btn btn-post-link" 
              title="Post your plot or apartment">
              <span>Sell</span>
            </a>
            <button 
              type="button" 
              class="buy-sell-tab-btn" 
              [class.active]="activeHeroTab() === 'commercial'" 
              (click)="setHeroTab('commercial')" 
              title="Explore commercial plots and retail spaces">
              <span>Commercial</span>
            </button>
            @if (propertyService.hasAgriculturalProperties()) {
              <button 
                type="button" 
                class="buy-sell-tab-btn" 
                [class.active]="activeHeroTab() === 'agricultural'" 
                (click)="setHeroTab('agricultural')" 
                title="Explore agricultural land and farm plots">
                <span>Agriculture</span>
              </button>
            }
          </div>
        </div>

        <!-- Sleek Minimalist Floating Search Pill -->
        <div class="search-pill-wrapper">
          <div class="search-pill-bar">
            
            <!-- Segment 1: Locality / Project -->
            <div class="pill-segment segment-locality" (click)="onSearchInputClick($event)">
              <div class="segment-input-wrap">
                <label class="segment-label" for="hero-locality-input">Location / Project</label>
                <input 
                  id="hero-locality-input"
                  name="hero-locality-search"
                  type="text" 
                  class="pill-input-text" 
                  [value]="propertyService.searchQuery()"
                  (focus)="onSearchInputFocus()"
                  (click)="onSearchInputClick($event)"
                  (input)="onSearchInput($event)"
                  (keydown.enter)="onInputEnter($event)"
                  autocomplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  [attr.aria-expanded]="isLocationSuggestOpen() || isMobileQuestionnaireOpen()"
                  placeholder="City, locality or project...">
              </div>

              <!-- Clear Input Button -->
              @if (propertyService.searchQuery()) {
                <button type="button" class="btn-pill-clear" (click)="clearSearchInput(); $event.stopPropagation()" aria-label="Clear location input">
                  <span class="clear-cross">&times;</span>
                </button>
              }

              <!-- Mobile Search Button at the end of search text area -->
              <button type="button" class="btn-mobile-input-search" (click)="executeSearch(); $event.stopPropagation()" id="mobile-inline-search-btn" aria-label="Search properties">
                <span class="material-symbols-outlined search-icon">search</span>
                <!-- <span class="search-text-mobile">Search</span> -->
              </button>

              <!-- Trending & Auto-Suggest Dropdown Panel -->
              @if (isLocationSuggestOpen()) {
                <div class="suggest-dropdown-panel" (click)="$event.stopPropagation()">
                  <!-- Auto-Listing Mode (no manual custom query typed): strictly 3 tiers -->
                  @if (isHeroAutoListingMode()) {
                    @if (locationService.selectedDistrict()) {
                      <!-- Tier 1: District Selected -> Top Localities in Selected District -->
                      <div class="suggest-section">
                        <div class="suggest-header" style="display:flex;align-items:center;justify-content:space-between;">
                          <span>Top Localities in <strong>{{ locationService.selectedDistrict() }}</strong></span>
                          <span class="suggest-tag">{{ locationService.selectedDistrict() }} Targeted</span>
                        </div>
                        <div class="suggest-list">
                          @for (item of districtSuggestions(); track item.query + item.label) {
                            <div class="suggest-item" (click)="selectSuggestionItem(item)">
                              <div class="suggest-item-left" style="display:flex;align-items:center;gap:8px;">
                                <span class="material-symbols-outlined loc-pin" style="font-size:18px;color:#c9a23f;">{{ item.icon || (item.type === 'developer' ? 'apartment' : 'location_on') }}</span>
                                <div class="suggest-item-texts">
                                  <span class="suggest-name">{{ item.label }}</span>
                                  <span class="suggest-sub">{{ item.sub }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag">{{ item.type === 'developer' ? 'Developer' : (item.type === 'project' ? 'Project' : 'Locality') }}</span>
                            </div>
                          }
                          @if (districtSuggestions().length === 0) {
                            <div class="suggest-item" (click)="executeSearch()">
                              <div class="suggest-item-left" style="display:flex;align-items:center;gap:8px;">
                                <span class="material-symbols-outlined loc-pin" style="font-size:18px;color:#c9a23f;">location_on</span>
                                <div class="suggest-item-texts">
                                  <span class="suggest-name">{{ locationService.selectedDistrict() }}</span>
                                  <span class="suggest-sub">Search all verified properties in {{ locationService.selectedDistrict() }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag">District</span>
                            </div>
                          }
                        </div>
                      </div>
                    } @else if (userSearchHistory().length > 0) {
                      <!-- Tier 2: No District Selected + User Search History Exists -->
                      <div class="suggest-section">
                        <div class="suggest-header" style="display:flex;align-items:center;justify-content:space-between;">
                          <span>Recent Search History</span>
                          <div style="display:flex;align-items:center;gap:8px;">
                            <button type="button" (click)="clearSearchHistory($event)"
                              style="background:transparent;border:1px solid #d2c6be;color: #333333;font-size:10px;font-weight:600;padding:1px 7px;cursor:pointer;text-transform:uppercase;">
                              Clear History
                            </button>
                            <span class="suggest-tag">History</span>
                          </div>
                        </div>
                        <div class="suggest-list">
                          @for (item of userSearchHistory(); track item.query + item.label) {
                            <div class="suggest-item" (click)="selectHistoryItem(item)">
                              <div class="suggest-item-left" style="display:flex;align-items:center;gap:8px;">
                                <span class="material-symbols-outlined loc-pin" style="font-size:18px;color:#c9a23f;">{{ item.type === 'developer' ? 'apartment' : 'history' }}</span>
                                <div class="suggest-item-texts">
                                  <span class="suggest-name">{{ item.label }}</span>
                                  <span class="suggest-sub">{{ item.sub }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag">{{ item.type === 'developer' ? 'Developer' : 'History' }}</span>
                            </div>
                          }
                        </div>
                      </div>
                    } @else {
                      <!-- Tier 3: No District Selected + No History -> Popular Search Items -->
                      <div class="suggest-section">
                        <div class="suggest-header" style="display:flex;align-items:center;justify-content:space-between;">
                          <span>Popular &amp; Trending Searches</span>
                          <span class="suggest-tag">Popular</span>
                        </div>
                        <div class="suggest-list">
                          @if (popularSuggestions().length > 0) {
                            @for (item of popularSuggestions(); track item.query + item.label) {
                              <div class="suggest-item" (click)="selectSuggestionItem(item)">
                                <div class="suggest-item-left" style="display:flex;align-items:center;gap:8px;">
                                  <span class="material-symbols-outlined loc-pin" style="font-size:18px;color:#c9a23f;">{{ item.icon || (item.type === 'developer' ? 'apartment' : 'trending_up') }}</span>
                                  <div class="suggest-item-texts">
                                    <span class="suggest-name">{{ item.label }}</span>
                                    <span class="suggest-sub">{{ item.sub }}</span>
                                  </div>
                                </div>
                                <span class="suggest-tag">{{ item.type === 'developer' ? 'Developer' : 'Popular' }}</span>
                              </div>
                            }
                          } @else {
                            @for (loc of trendingLocations(); track loc.name) {
                              <div class="suggest-item" (click)="selectLocation(loc)">
                                <div class="suggest-item-left">
                                  <div class="suggest-item-texts">
                                    <span class="suggest-name">{{ loc.name }}</span>
                                    <span class="suggest-sub">{{ loc.sub }} • {{ loc.city }}</span>
                                  </div>
                                </div>
                                <span class="suggest-tag">Popular</span>
                              </div>
                            }
                          }
                        </div>
                      </div>
                    }

                    <!-- Verified Developers & Builders Section in Auto-Listing Mode -->
                    @if (autoListedDevelopers().length > 0) {
                      <div class="suggest-section">
                        <div class="suggest-header" style="display:flex;align-items:center;justify-content:space-between;">
                          <span>Developers &amp; Builders</span>
                          <span class="suggest-tag">Developer</span>
                        </div>
                        <div class="suggest-list">
                          @for (dev of autoListedDevelopers(); track dev.name) {
                            <div class="suggest-item" (click)="selectDeveloper(dev.name, dev.sub)">
                              <div class="suggest-item-left" style="display:flex;align-items:center;gap:8px;">
                                <span class="material-symbols-outlined loc-pin" style="font-size:18px;color:#3d2b1f;">apartment</span>
                                <div class="suggest-item-texts">
                                  <span class="suggest-name">{{ dev.name }}</span>
                                  <span class="suggest-sub">{{ dev.sub }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag">Developer</span>
                            </div>
                          }
                        </div>
                      </div>
                    }
                  } @else {
                    <!-- Live Typed Search Mode -->
                    <!-- 0. Matched Verified Developers & Builders Section -->
                    @if (matchedDevelopers().length > 0) {
                      <div class="suggest-section">
                        <div class="suggest-header" style="display:flex;align-items:center;justify-content:space-between;">
                          <span>Developers &amp; Builders ({{ matchedDevelopers().length }})</span>
                          <span class="suggest-tag">Developer</span>
                        </div>
                        <div class="suggest-list">
                          @for (dev of matchedDevelopers(); track dev.name) {
                            <div class="suggest-item" (click)="selectDeveloper(dev.name, dev.sub)">
                              <div class="suggest-item-left" style="display:flex;align-items:center;gap:8px;">
                                <span class="material-symbols-outlined loc-pin" style="font-size:18px;color:#3d2b1f;">apartment</span>
                                <div class="suggest-item-texts">
                                  <span class="suggest-name">{{ dev.name }}</span>
                                  <span class="suggest-sub">{{ dev.sub }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag">View Profile →</span>
                            </div>
                          }
                        </div>
                      </div>
                    }

                    <!-- 1. Matched Real-Time Properties Section -->
                    @if (matchedProperties().length > 0) {
                      <div class="suggest-section">
                        <div class="suggest-header suggest-header-props">
                          <span>Properties &amp; Projects ({{ matchedProperties().length }})</span>
                        </div>
                        <div class="suggest-list suggest-list-props">
                          @for (prop of matchedProperties(); track prop.id) {
                            <div class="suggest-prop-item" (click)="selectProperty(prop)">
                              <div class="prop-thumb-wrap">
                                <img 
                                  [src]="prop.imageUrl || 'hero-bg.jpg'" 
                                  [alt]="prop.title" 
                                  class="prop-thumb"
                                  loading="lazy"
                                  decoding="async"
                                  (error)="onThumbError($event)">
                                @if (prop.bhkBadge) {
                                  <span class="prop-bhk-tag">{{ prop.bhkBadge }}</span>
                                }
                              </div>
                              <div class="prop-info">
                                <div class="prop-title-row">
                                  <span class="prop-title" [title]="prop.title">{{ prop.title }}</span>
                                  <span class="prop-price">{{ prop.price }}</span>
                                </div>
                                <div class="prop-meta-row">
                                  <span class="prop-loc">
                                    {{ prop.locality }}, {{ prop.city }}
                                  </span>
                                  <span class="prop-type-pill">{{ prop.propertyType }}</span>
                                </div>
                              </div>
                            </div>
                          }
                        </div>
                      </div>
                    }

                    <!-- 2. Google Places & Geocoded Locations Section -->
                    @if (googlePlacesList().length > 0) {
                      <div class="suggest-section">
                        <div class="suggest-header suggest-header-places">
                          <span>Google Places Locations ({{ googlePlacesList().length }})</span>
                        </div>
                        <div class="suggest-list">
                          @for (place of googlePlacesList(); track place.placeId || place.label) {
                            <div class="suggest-item suggest-item-google" (click)="selectGooglePlace(place)">
                              <div class="suggest-item-left">
                                <span class="material-symbols-outlined loc-pin google-pin">explore</span>
                                <div class="suggest-item-texts">
                                  <div class="suggest-title-flex">
                                    <span class="suggest-name">{{ place.label }}</span>
                                    <span class="google-badge-tag">Google Place</span>
                                  </div>
                                  <span class="suggest-sub">{{ place.sub }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag-add">+ Select</span>
                            </div>
                          }
                        </div>
                      </div>
                    }

                    <!-- 3. Corridors & Localities Section -->
                    @if (filteredTrendingLocations().length > 0) {
                      <div class="suggest-section">
                        <div class="suggest-header">
                          <span>Matching Corridors &amp; Localities</span>
                        </div>
                        <div class="suggest-list">
                          @for (loc of filteredTrendingLocations(); track loc.name) {
                            <div class="suggest-item" (click)="selectLocation(loc)">
                              <div class="suggest-item-left">
                                <div class="suggest-item-texts">
                                  <span class="suggest-name">{{ loc.name }}</span>
                                  <span class="suggest-sub">{{ loc.sub }} • {{ loc.city }}</span>
                                </div>
                              </div>
                              <span class="suggest-tag">{{ loc.tag }}</span>
                            </div>
                          }
                        </div>
                      </div>
                    }

                    <!-- 4. Empty State -->
                    @if (matchedDevelopers().length === 0 && matchedProperties().length === 0 && googlePlacesList().length === 0 && filteredTrendingLocations().length === 0) {
                      <div class="suggest-empty-state">
                        <div class="empty-texts">
                          <p class="empty-title">No matching properties for "{{ propertyService.searchQuery() }}"</p>
                          <p class="empty-sub">Press SEARCH or Enter to check the entire registry.</p>
                        </div>
                      </div>
                    }
                  }
                </div>
              }
            </div>

            <!-- Vertical Hairline Divider -->
            <div class="pill-divider desktop-segment"></div>

            <!-- Segment 2: Property Type -->
            <div 
              class="pill-segment segment-dropdown desktop-segment" 
              [class.is-open]="isTypeDropdownOpen()"
              (click)="$event.stopPropagation()">
              <div 
                class="segment-trigger"
                (click)="toggleTypeDropdown()"
                role="button"
                tabindex="0">
                <div class="segment-texts">
                  <span class="segment-label">Property Type</span>
                  <span class="segment-value">{{ getSelectedTypeDisplay() }}</span>
                </div>
                <span class="material-symbols-outlined chevron-icon" [class.rotated]="isTypeDropdownOpen()" aria-hidden="true">expand_more</span>
              </div>

              <!-- Multi-Select Popover Panel -->
              @if (isTypeDropdownOpen()) {
                <div class="mat-dropdown-panel type-popover-panel" role="listbox" aria-label="Property Types">
                  <div class="popover-panel-header">
                    <span class="popover-title">Select Property Classes</span>
                    <div class="popover-header-actions">
                      <button type="button" class="btn-text-action" (click)="selectAllTypes()">All</button>
                      <span class="divider">|</span>
                      <button type="button" class="btn-text-action" (click)="clearAllTypes()">Clear</button>
                    </div>
                  </div>

                  <div class="popover-checklist">
                    @for (item of propertyTypes; track item.value) {
                      <div 
                        class="popover-check-row"
                        (click)="toggleTypeSelection(item.value)">
                        <div class="custom-chkbox" [class.checked]="isTypeChecked(item.value)">
                          @if (isTypeChecked(item.value)) {
                            <span class="chkbox-mark">✓</span>
                          }
                        </div>
                        <div class="check-texts">
                          <span class="check-label">{{ item.label }}</span>
                          <span class="check-sub">{{ item.desc }}</span>
                        </div>
                      </div>
                    }
                  </div>

                  <div class="popover-footer">
                    <span class="selection-summary">{{ selectedTypes().length }} Selected</span>
                    <button type="button" class="btn-apply-popover" (click)="applyTypeDropdown()">
                      Apply
                    </button>
                  </div>
                </div>
              }
            </div>

            <!-- Vertical Hairline Divider -->
            <div class="pill-divider desktop-segment"></div>

            <!-- Segment 3: Budget Range -->
            <div 
              class="pill-segment segment-dropdown desktop-segment" 
              [class.is-open]="isBudgetDropdownOpen()"
              (click)="$event.stopPropagation()">
              <div 
                class="segment-trigger"
                (click)="toggleBudgetDropdown()"
                role="button"
                tabindex="0">
                <div class="segment-texts">
                  <span class="segment-label">Budget</span>
                  <span class="segment-value">{{ propertyService.selectedBudget() }}</span>
                </div>
                <span class="material-symbols-outlined chevron-icon" [class.rotated]="isBudgetDropdownOpen()" aria-hidden="true">expand_more</span>
              </div>

              <!-- Budget Popover Panel -->
              @if (isBudgetDropdownOpen()) {
                <div class="mat-dropdown-panel budget-popover-panel" role="listbox" aria-label="Budget Ranges">
                  <div class="popover-panel-header">
                    <span class="popover-title">Choose Budget Bracket</span>
                  </div>

                  <div class="budget-tiers-grid">
                    @for (item of budgetRanges; track item.value) {
                      <button 
                        type="button" 
                        class="tier-pill"
                        [class.selected]="propertyService.selectedBudget() === item.value"
                        (click)="selectBudget(item.value)">
                        <span class="tier-label">{{ item.label }}</span>
                      </button>
                    }
                  </div>

                  <div class="popover-footer">
                    <button type="button" class="btn-text-action" (click)="resetBudget()">Reset</button>
                    <button type="button" class="btn-apply-popover" (click)="isBudgetDropdownOpen.set(false)">
                      Done
                    </button>
                  </div>
                </div>
              }
            </div>

            <!-- Segment 4: Search Button (Desktop) -->
            <div class="pill-action-wrap desktop-segment">
              <button type="button" class="btn-pill-search" (click)="executeSearch()" id="hero-search-btn">
                <span class="material-symbols-outlined search-btn-icon" aria-hidden="true">search</span>
                <span class="search-btn-text">Search</span>
              </button>
            </div>

          </div>

          <!-- Dedicated Full-Screen Mobile Search Page (NoBroker-Style Overlay) -->
          @if (isMobileQuestionnaireOpen()) {
            <div class="nb-mobile-search-page" (click)="isMobileSuggestDropdownOpen.set(false)">
              <!-- Top App Bar: Back Button + Brand Logo -->
              <div class="nb-top-bar" (click)="$event.stopPropagation()">
                <button type="button" class="nb-back-btn" (click)="closeMobileQuestionnaire()" aria-label="Back to Home">
                  <span class="material-symbols-outlined">arrow_back</span>
                </button>
                <img src="logo.svg" alt="Find a Plot" class="nb-brand-logo" />
              </div>

              <!-- Mode Tabs Strip: Buy | Sell | Commercial -->
              <div class="nb-mode-tabs" role="tablist" (click)="$event.stopPropagation()">
                <button 
                  type="button" 
                  class="nb-mode-tab" 
                  [class.active]="activeHeroTab() === 'buy'"
                  (click)="setHeroTab('buy'); setMobileCategory('plots')">
                  Buy
                </button>
                <a 
                  routerLink="/post-property" 
                  class="nb-mode-tab"
                  (click)="closeMobileQuestionnaire()">
                  Sell
                </a>
                <button 
                  type="button" 
                  class="nb-mode-tab" 
                  [class.active]="activeHeroTab() === 'commercial'"
                  (click)="setHeroTab('commercial'); setMobileCategory('commercial')">
                  Commercial
                </button>
                @if (propertyService.hasAgriculturalProperties()) {
                  <button 
                    type="button" 
                    class="nb-mode-tab" 
                    [class.active]="activeHeroTab() === 'agricultural'"
                    (click)="setHeroTab('agricultural'); setMobileCategory('agricultural')">
                    Agriculture
                  </button>
                }
              </div>

              <!-- Scrollable Filters Body -->
              <div class="nb-scroll-body">
                <!-- 1. District / City Selector Dropdown -->
                <div class="nb-district-select-wrap" (click)="$event.stopPropagation()">
                  <select 
                    class="nb-district-select" 
                    [value]="locationService.selectedDistrict()" 
                    (change)="onMobileDistrictChange($event)"
                    aria-label="Select District">
                    <option value="" [selected]="!locationService.selectedDistrict()">All Districts &amp; Regions</option>
                    @for (dist of locationService.districts; track dist.id) {
                      <option [value]="dist.name" [selected]="dist.name === locationService.selectedDistrict()">
                        {{ dist.name }}
                      </option>
                    }
                  </select>
                  <span class="material-symbols-outlined nb-select-chevron">expand_more</span>
                </div>

                <!-- 2. Search Type Toggle -->
                <div class="nb-section" (click)="$event.stopPropagation()">
                  <div class="nb-section-label">Search Type</div>
                  <div class="nb-search-type-bar">
                    <button 
                      type="button" 
                      class="nb-search-type-btn" 
                      [class.active]="mobileSearchType() === 'locality'"
                      (click)="setMobileSearchType('locality')">
                      <span class="material-symbols-outlined nb-type-icon">location_on</span>
                      <span>Locality Search</span>
                    </button>
                    <button 
                      type="button" 
                      class="nb-search-type-btn" 
                      [class.active]="mobileSearchType() === 'developer'"
                      (click)="setMobileSearchType('developer')">
                      <span class="material-symbols-outlined nb-type-icon">apartment</span>
                      <span>Builder / Project</span>
                    </button>
                  </div>

                  <!-- 3. Search Input + GPS Target + Live Suggestions -->
                  <div class="nb-input-container">
                    <div class="nb-input-box">
                      <span class="material-symbols-outlined nb-input-search-icon">search</span>
                      <input 
                        type="text" 
                        id="nb-mobile-locality-input"
                        class="nb-text-input" 
                        [value]="mobileSearchInputText()"
                        (focus)="onMobileDedicatedInputFocus()"
                        (input)="onMobileDedicatedSearchInput($event)"
                        (keydown.enter)="onMobileDedicatedInputEnter($event)"
                        [placeholder]="mobileSearchType() === 'developer' ? 'Search verified builders or projects...' : 'Search upto 3 localities or landmarks'"
                        autocomplete="off" />
                      @if (mobileSearchInputText()) {
                        <button type="button" class="nb-input-clear-btn" (click)="clearMobileDedicatedInput($event)" aria-label="Clear input">
                          &times;
                        </button>
                      }
                      <button 
                        type="button" 
                        class="nb-gps-btn" 
                        (click)="detectMobileGpsLocation($event)" 
                        [title]="'Detect current GPS location'">
                        <span class="material-symbols-outlined" [class.spin]="locationService.isDetecting()">my_location</span>
                      </button>
                    </div>

                    <!-- Live Suggestions Dropdown -->
                    @if (isMobileSuggestDropdownOpen()) {
                      <div class="nb-suggest-dropdown">
                        @if (mobileSearchType() === 'developer') {
                          <div class="nb-suggest-group-header">Builders &amp; Developers</div>
                          @for (dev of getMobileDeveloperSuggestions(); track dev.name) {
                            <div class="nb-suggest-row" (click)="selectMobileDeveloperItem(dev)">
                              <span class="material-symbols-outlined nb-s-icon">apartment</span>
                              <div class="nb-s-texts">
                                <span class="nb-s-title">{{ dev.name }}</span>
                                <span class="nb-s-sub">{{ dev.sub }}</span>
                              </div>
                              <span class="nb-s-tag">Builder</span>
                            </div>
                          }
                        } @else {
                          @if (googlePlacesList().length > 0) {
                            <div class="nb-suggest-group-header">Matching Locations</div>
                            @for (place of googlePlacesList(); track place.placeId || place.label) {
                              <div class="nb-suggest-row" (click)="addMobileLocalityChip(place.label || place.query)">
                                <span class="material-symbols-outlined nb-s-icon">location_on</span>
                                <div class="nb-s-texts">
                                  <span class="nb-s-title">{{ place.label }}</span>
                                  <span class="nb-s-sub">{{ place.sub }}</span>
                                </div>
                                <span class="nb-s-tag">Add +</span>
                              </div>
                            }
                          }
                          @if (mobileSearchInputText().trim().length >= 2 && matchedProperties().length > 0) {
                            <div class="nb-suggest-group-header">Projects ({{ matchedProperties().length }})</div>
                            @for (prop of matchedProperties().slice(0, 4); track prop.id) {
                              <div class="nb-suggest-row" (click)="addMobileLocalityChip(prop.locality || prop.title)">
                                <span class="material-symbols-outlined nb-s-icon">verified</span>
                                <div class="nb-s-texts">
                                  <span class="nb-s-title">{{ prop.title }}</span>
                                  <span class="nb-s-sub">{{ prop.locality }}, {{ prop.city }} • {{ prop.price }}</span>
                                </div>
                                <span class="nb-s-tag">Project</span>
                              </div>
                            }
                          }
                          @if (districtSuggestions().length > 0) {
                            <div class="nb-suggest-group-header">Top Localities in {{ locationService.selectedDistrict() }}</div>
                            @for (item of districtSuggestions().slice(0, 6); track item.query + item.label) {
                              <div class="nb-suggest-row" (click)="addMobileLocalityChip(item.query || item.label)">
                                <span class="material-symbols-outlined nb-s-icon">location_on</span>
                                <div class="nb-s-texts">
                                  <span class="nb-s-title">{{ item.label }}</span>
                                  <span class="nb-s-sub">{{ item.sub }}</span>
                                </div>
                                <span class="nb-s-tag">Add +</span>
                              </div>
                            }
                          } @else {
                            <div class="nb-suggest-group-header">Popular Corridors</div>
                            @for (loc of trendingLocations().slice(0, 5); track loc.name) {
                              <div class="nb-suggest-row" (click)="addMobileLocalityChip(loc.query || loc.name)">
                                <span class="material-symbols-outlined nb-s-icon">trending_up</span>
                                <div class="nb-s-texts">
                                  <span class="nb-s-title">{{ loc.name }}</span>
                                  <span class="nb-s-sub">{{ loc.sub }} • {{ loc.city }}</span>
                                </div>
                                <span class="nb-s-tag">Add +</span>
                              </div>
                            }
                          }
                        }
                      </div>
                    }
                  </div>

                  <!-- Selected Locality Chips (Up to 3, NoBroker Green Pill Style) -->
                  @if (mobileSelectedLocalities().length > 0) {
                    <div class="nb-chips-row">
                      @for (loc of mobileSelectedLocalities(); track loc) {
                        <span class="nb-selected-chip">
                          <span class="nb-chip-text">{{ loc }}</span>
                          <button type="button" class="nb-chip-remove" (click)="removeMobileLocalityChip(loc)" [attr.aria-label]="'Remove ' + loc">&times;</button>
                        </span>
                      }
                    </div>
                  }

                  <!-- Verified Builder Projects Checkbox with Badge -->
                  <label class="nb-checkbox-row nb-mt-12">
                    <input 
                      type="checkbox" 
                      class="nb-checkbox" 
                      [checked]="mobileVerifiedProjectsOnly()" 
                      (change)="toggleMobileVerifiedProjects()" />
                    <span class="nb-checkbox-text">New Builder Layouts</span>
                  </label>
                </div>

                <!-- 4. Looking For -->
                <div class="nb-section">
                  <div class="nb-section-label">Looking For</div>
                  <div class="nb-grid-2">
                    <button 
                      type="button" 
                      class="nb-option-btn" 
                      [class.selected]="selectedMobileCategory() === 'plots'"
                      (click)="setMobileCategory('plots')">
                      Residential Plots
                    </button>
                    <button 
                      type="button" 
                      class="nb-option-btn" 
                      [class.selected]="selectedMobileCategory() === 'commercial'"
                      (click)="setMobileCategory('commercial')">
                      Commercial Land
                    </button>
                  </div>
                  <label class="nb-checkbox-row nb-mt-10">
                    <input 
                      type="checkbox" 
                      class="nb-checkbox" 
                      [checked]="mobileIncludeNearby()" 
                      (change)="toggleMobileIncludeNearby()" />
                    <span class="nb-checkbox-text">Include Nearby Properties</span>
                  </label>
                </div>

                <!-- 5. Approval Authority (3-Column Grid) -->
                <div class="nb-section">
                  <div class="nb-section-label">Approval Authority</div>
                  <div class="nb-grid-3">
                    @for (auth of mobileApprovalOptions; track auth.value) {
                      <button 
                        type="button" 
                        class="nb-option-btn" 
                        [class.selected]="isMobileApprovalSelected(auth.value)"
                        (click)="toggleMobileApproval(auth.value)">
                        {{ auth.label }}
                      </button>
                    }
                  </div>
                </div>

                <!-- 6. Property Type (2-Column Grid) -->
                <div class="nb-section">
                  <div class="nb-section-label">Property Type</div>
                  <div class="nb-grid-2">
                    @for (ptype of mobilePlotTypeOptions; track ptype.value) {
                      <button 
                        type="button" 
                        class="nb-option-btn" 
                        [class.selected]="isMobilePlotSubtypeSelected(ptype.value)"
                        (click)="toggleMobilePlotSubtype(ptype.value)">
                        {{ ptype.label }}
                      </button>
                    }
                  </div>
                </div>

                <!-- 7. Price Range / Budget Bracket (3-Column Grid, No Custom Slider) -->
                <div class="nb-section">
                  <div class="nb-section-label">Price Range</div>
                  <div class="nb-grid-3">
                    @for (range of budgetRanges; track range.value) {
                      <button 
                        type="button" 
                        class="nb-option-btn nb-budget-btn" 
                        [class.selected]="propertyService.selectedBudget() === range.value"
                        (click)="selectMobileBudget(range.value)">
                        {{ range.label }}
                      </button>
                    }
                  </div>
                </div>

                <!-- 8. Property Status (2-Column Grid) -->
                <div class="nb-section">
                  <div class="nb-section-label">Property Status</div>
                  <div class="nb-grid-2">
                    <button 
                      type="button" 
                      class="nb-option-btn" 
                      [class.selected]="selectedMobileIntent() === 'ready'"
                      (click)="setMobileIntent('ready')">
                      Ready to Build
                    </button>
                    <button 
                      type="button" 
                      class="nb-option-btn" 
                      [class.selected]="selectedMobileIntent() === 'investment'"
                      (click)="setMobileIntent('investment')">
                      Investment Growth
                    </button>
                  </div>
                </div>
              </div>

              <!-- Sticky Bottom Search CTA Bar -->
              <div class="nb-bottom-bar" (click)="$event.stopPropagation()">
                <button type="button" class="nb-submit-search-btn" id="nb-mobile-search-submit-btn" (click)="executeMobileGuidedSearch()">
                  SEARCH
                </button>
              </div>
            </div>
          }

        </div>
      </div>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      position: relative;
      z-index: 10;
    }
    :host.mobile-search-page-active {
      z-index: 100000 !important;
    }
    :host.mobile-search-page-active .hero-section,
    :host.mobile-search-page-active .hero-content,
    :host.mobile-search-page-active .search-pill-wrapper {
      z-index: 100000 !important;
    }
    :host.mobile-search-page-active app-deals-scrolling-banner {
      display: none !important;
    }
    .hero-section {
      position: relative;
      z-index: 10;
      background-color: #ffffff;
      padding-top: 0;
      padding-bottom: 2.25rem;
      margin-top: 0;
      border-bottom: none;
    }
    app-deals-scrolling-banner {
      display: block;
      width: 100%;
      margin: 0;
      padding: 0;
    }
    app-land-intent-strip {
      display: block;
      width: 100%;
      margin: 0;
      padding: 0;
      position: relative;
      z-index: 15;
    }
    /* Creative Architectural Image View with Opacity (Static • High Contrast) */
    .blueprint-bg {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 0;
    }

    .bg-hero-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 30%;
      opacity: 0.38;
      filter: saturate(1.12) contrast(1.05);
      will-change: opacity;
    }

    /* Architectural Duo-tone Color Tint */
    .hero-bg-tint {
      position: absolute;
      inset: 0;
      background: 
        radial-gradient(circle at 12% 20%, rgba(199, 52, 52, 0.04) 0%, transparent 45%),
        radial-gradient(circle at 88% 20%, rgba(15, 23, 42, 0.035) 0%, transparent 45%);
      pointer-events: none;
    }

    /* Subtle Hairline Blueprint Drafting Grid (Creative Architectural Motif) */
    .hero-bg-drafting-grid {
      position: absolute;
      inset: 0;
      background-image: 
        linear-gradient(to right, rgba(148, 163, 184, 0.08) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(148, 163, 184, 0.08) 1px, transparent 1px);
      background-size: 48px 48px;
      pointer-events: none;
      opacity: 0.65;
    }

    /* Multi-Stop Vertical Vignette (Seamless Header to Crisp Base) */
    .overlay-gradient-vertical {
      position: absolute;
      inset: 0;
      background: linear-gradient(
        to bottom,
        rgba(255, 255, 255, 0.35) 0%,
        rgba(255, 255, 255, 0.15) 30%,
        rgba(255, 255, 255, 0.70) 65%,
        #ffffff 100%
      );
      pointer-events: none;
    }

    /* Radial Focus Spotlight (Clean, Crisp Foreground Readability) */
    .overlay-gradient-horizontal {
      position: absolute;
      inset: 0;
      background: radial-gradient(
        ellipse 75% 65% at 50% 48%,
        rgba(255, 255, 255, 0.94) 0%,
        rgba(255, 255, 255, 0.65) 55%,
        transparent 100%
      );
      pointer-events: none;
    }

    /* Bottom Seamless Gradient Melt */
    .hero-bg-bottom-melt {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 120px;
      background: linear-gradient(to bottom, transparent 0%, #ffffff 100%);
      pointer-events: none;
    }
    .hero-content {
      position: relative;
      z-index: 10;
    }
    .hero-text-center {
      text-align: center;
      /* max-width: 56rem; */
      margin-left: auto;
      margin-right: auto;
      margin-bottom: 1.5rem;
      margin-top: 3.5rem;
    }

    /* Buy / Sell / Commercial Mode Tabs (Unified Pill Capsule with Inset Hairline Dividers) */
    .hero-buy-sell-tabs {
      display: inline-flex;
      align-items: center;
      gap: 0;
      background: #ffffff;
      padding: 0;
      border: 1.5px solid #ddd6d0;
      border-radius: 50px !important;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    }

    .buy-sell-tab-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      position: relative;
      height: 38px;
      min-height: 38px;
      padding: 0 1.5rem;
      border-radius: 0;
      font-family: 'Montserrat', sans-serif;
      font-size: 13.5px;
      font-weight: 500;
      line-height: 1;
      color: #333333;
      text-decoration: none;
      border: none;
      background: #ffffff;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      box-shadow: none;
      user-select: none;
      outline: none;
      box-sizing: border-box;
      margin: 0;
      appearance: none;
      -webkit-appearance: none;
    }

    /* Inset Hairline Separator (Like search bar pill-divider, not fully covered) */
    .buy-sell-tab-btn:not(:last-child)::after {
      content: '';
      position: absolute;
      right: 0;
      top: 50%;
      transform: translateY(-50%);
      width: 1px;
      height: 20px;
      background: #cbd5e1;
      pointer-events: none;
      transition: opacity 0.15s ease;
    }

    .buy-sell-tab-btn.active {
      background: var(--brand-green, #c9a23f);
      color: #ffffff;
      font-weight: 600;
      box-shadow: none;
    }

    .buy-sell-tab-btn.active::after,
    .buy-sell-tab-btn:has(+ .active)::after {
      opacity: 0;
    }

    .buy-sell-tab-btn.btn-post-link {
      background: #ffffff;
      color: #333333;
    }

    .tab-badge-free {
      font-size: 10px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      background: var(--brand-green-subtle, #f2ece6);
      color: var(--brand-green, #c9a23f);
      border: 1px solid var(--brand-green, #6e5546);
      padding: 1px 6px;
      border-radius: 0;
    }
    .badge-hero-verified {
      display: inline-flex;
      align-items: center;
      gap: 0.625rem;
      padding: 0.3rem 0.85rem 0.3rem 0.35rem;
      border-radius: 6px;
      background: #ffffff;
      border: 1.5px solid #ddd6d0;
      /* box-shadow: 0 2px 10px -2px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.04); */
      margin-bottom: 1.25rem;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      cursor: default;
    }
    .badge-hero-verified:hover {
      border-color: #cbd5e1;
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.12);
      transform: translateY(-1px);
    }
    .badge-tag-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.25rem 0.65rem;
      background: #0f172a;
      color: #ffffff;
      border-radius: 9999px;
      font-size: 10.5px;
      font-weight: 500;
      letter-spacing: 0.06em;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
    }
    .badge-camera-icon {
      font-size: 13px;
      color: #f87171;
    }
    .badge-main-text {
      font-size: 12.5px;
      font-weight: 500;
      color: #000000;
      letter-spacing: -0.01em;
    }
    .badge-arrow-icon {
      font-size: 14px;
      color: #333333;
      transition: transform 0.2s ease, color 0.2s ease;
    }
    .badge-hero-verified:hover .badge-arrow-icon {
      color: var(--brand-red);
      transform: translateX(2px);
    }
    @media (max-width: 640px) {
      .badge-hero-verified {
        padding: 0.25rem 0.65rem 0.25rem 0.3rem;
        gap: 0.4rem;
        max-width: 100%;
      }
      .badge-tag-pill {
        padding: 0.2rem 0.5rem;
        font-size: 9.5px;
      }
      .badge-main-text {
        font-size: 11px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .badge-arrow-icon {
        display: none;
      }
    }
    .rera-badge-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.35rem 0.95rem;
      border-radius: 9999px;
      background: var(--brand-green-subtle, #f2ece6);
      color: #3d2b1f;
      border: 1.5px solid #d2c6be;
      font-family: 'Montserrat', sans-serif;
      font-size: 11.5px;
      font-weight: 500;
      letter-spacing: 0.05em;
      margin-bottom: 0.85rem;
      box-shadow: none;
    }

    .rera-shield-icon {
      font-size: 16px;
      color: var(--brand-green, #c9a23f);
    }

    .hero-headline {
      font-family: 'Montserrat', sans-serif;
      font-size: 1.2rem;
      font-weight: 500;
      color: #000000;
      letter-spacing: -0.02em;
      margin: 0 0 0.65rem 0;
      line-height: 1.25;
      word-break: break-word;
    }
    @media (min-width: 640px) {
      .hero-headline {
        font-size: 1.5rem;
        line-height: 1.2;
      }
    }
    @media (min-width: 1024px) {
      .hero-headline {
        font-size: 1.5rem;
      }
    }
    .hero-subline {
      font-family: 'Montserrat', sans-serif;
      color: #333333;
      font-size: 14px;
      margin-top: 0.65rem;
      margin-bottom: 1.25rem;
      font-weight: 400;
      max-width: 52rem;
      margin-left: auto;
      margin-right: auto;
      line-height: 1.65;
      letter-spacing: -0.01em;
    }

    .rera-badges-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      flex-wrap: wrap;
      margin-bottom: 1.25rem;
    }

    .rera-badge-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.4rem 0.85rem;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      font-family: 'Montserrat', sans-serif;
      font-size: 12.5px;
      font-weight: 500;
      color: #333333;
      box-shadow: none;
    }

    .rera-badge-chip .material-symbols-outlined {
      font-size: 16px;
      color: var(--brand-green, #c9a23f);
    }

    .rera-highlight-chip {
      background: #f2ece6;
      border-color: #6e5546;
      color: #3d2b1f;
      font-weight: 500;
      border-radius: 8px;
    }
    @media (min-width: 640px) {
      .hero-subline {
        font-size: 1rem;
        margin-top: 0.75rem;
        line-height: 1.65;
      }
    }
    @media (max-width: 640px) {
      .hero-section {
        padding-top: 0;
      }
      .hero-text-center {
        margin-bottom: 1.25rem;
        padding: 0 0.25rem;
      }
      .hero-subline {
        font-size: 0.88rem;
        line-height: 1.55;
        margin-top: 0.5rem;
      }
      .badge-hero-verified {
        font-size: 10px;
        padding: 0.2rem 0.6rem;
        margin-bottom: 0.75rem;
      }
    }

    /* Sleek Minimalist Floating Search Pill */
    .search-pill-wrapper {
      width: 100%;
      max-width: 58rem;
      margin: 0 auto;
      position: relative;
      z-index: 30;
    }

    .search-pill-bar {
      display: flex;
      align-items: center;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      border-radius: 9999px;
      padding: 0.35rem 0.5rem 0.35rem 1.25rem;
      box-shadow: 0 16px 36px -12px rgba(15, 23, 42, 0.10), 0 2px 8px -2px rgba(15, 23, 42, 0.04);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .search-pill-bar:hover {
      border-color: #cbd5e1;
      box-shadow: 0 20px 40px -10px rgba(15, 23, 42, 0.14), 0 4px 12px -2px rgba(15, 23, 42, 0.06);
    }

    .pill-segment {
      position: relative;
      display: flex;
      align-items: center;
      padding: 0.45rem 1rem;
      border-radius: 9999px;
      transition: background 0.15s ease;
      cursor: pointer;
    }
    .segment-locality {
      flex: 2.2;
      min-width: 0;
      cursor: text;
    }
    .segment-dropdown {
      flex: 1.4;
      min-width: 0;
    }

    .segment-icon {
      font-size: 1.25rem;
      color: var(--brand-green, #c9a23f);
      margin-right: 0.65rem;
      flex-shrink: 0;
    }

    .segment-input-wrap,
    .segment-texts {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }

    .segment-label {
      font-size: 0.68rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #333333;
      margin-bottom: 0.1rem;
      white-space: nowrap;
    }

    .pill-input-text {
      width: 100%;
      border: none;
      background: transparent;
      outline: none;
      font-size: 0.88rem;
      font-weight: 600;
      color: #000000;
      font-family: inherit;
      padding: 0;
    }
    .pill-input-text::placeholder {
      color: #333333;
      font-weight: 400;
    }

    .segment-value {
      font-size: 0.88rem;
      font-weight: 500;
      color: #000000;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chevron-icon {
      font-size: 1.15rem;
      color: #333333;
      margin-left: 0.35rem;
      transition: transform 0.2s ease;
      flex-shrink: 0;
    }
    .chevron-icon.rotated {
      transform: rotate(180deg);
    }

    .segment-trigger {
      display: flex;
      align-items: center;
      width: 100%;
      min-width: 0;
    }

    .pill-divider {
      width: 1px;
      height: 32px;
      background: #ddd6d0;
      margin: 0 0.25rem;
      flex-shrink: 0;
    }

    .btn-pill-clear {
      background: transparent;
      border: none;
      color: #333333;
      cursor: pointer;
      display: flex;
      align-items: center;
      padding: 2px 6px;
      border-radius: 9999px;
      margin-right: 0.25rem;
    }
    .btn-pill-clear:hover {
      color: #000000;
    }
    .clear-cross {
      font-size: 1.15rem;
      line-height: 1;
      font-weight: 600;
    }

    .pill-action-wrap {
      flex-shrink: 0;
      margin-left: 0.35rem;
    }

    .btn-pill-search {
      margin-right: 9px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 38px;
      padding: 0 1.5rem;
      border-radius: 9999px;
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
      border: 2px solid #3d2b1f;
      color: #3d2b1f;
      cursor: pointer;
      background-color: white;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .btn-pill-search .search-btn-icon {
      font-size: 17px;
      color: #3d2b1f;
    }

    /* Desktop Base: Hide Mobile-Only Search Button & Questionnaire */
    .btn-mobile-input-search {
      display: none;
    }
    .mobile-questionnaire-card {
      display: none;
    }

    /* Popover Panels Base */
    .mat-dropdown-panel {
      position: absolute;
      top: calc(100% + 12px);
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 16px;
      box-shadow: 0 20px 35px -8px rgba(15, 23, 42, 0.18), 0 6px 12px -2px rgba(15, 23, 42, 0.06);
      z-index: 100;
      animation: fadeInDown 0.18s ease-out;
    }
    .type-popover-panel {
      left: 0;
      min-width: 340px;
    }
    .budget-popover-panel {
      right: 0;
      min-width: 340px;
    }

    /* Mobile Responsive Pill Stack & Minimalist Underline Options */
    @media (max-width: 768px) {
      /* Option 2: Minimalist Underline Mode Tabs (Zero Box Borders) */
      .hero-buy-sell-tabs {
        display: flex;
        width: 100%;
        max-width: 100%;
        gap: 0;
        margin-top: 0.5rem;
        margin-bottom: 1rem;
        box-sizing: border-box;
        padding: 0;
        background: transparent;
        scroll-margin-top: 70px;
      }
      .buy-sell-tab-btn {
        flex: 1 1 0;
        min-width: 0;
        height: 44px;
        padding: 0 4px;
        border-radius: 0;
        border: none;
        background: transparent;
        border-bottom: 3.5px solid transparent;
        font-size: 13.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
        box-sizing: border-box;
        text-decoration: none;
        box-shadow: none;
        color: #333333;
        transition: all 0.2s ease;
      }
      .buy-sell-tab-btn .tab-icon {
        font-size: 18px;
        color: #333333;
        flex-shrink: 0;
        transition: color 0.15s ease;
      }
      .buy-sell-tab-btn.active {
        background: transparent;
        border: none;
        border-bottom: 3.5px solid var(--brand-green, #6e5546) !important;
        color: var(--brand-green, #c9a23f);
        font-weight: 700;
        box-shadow: none;
      }
      .buy-sell-tab-btn.active .tab-icon {
        color: var(--brand-green, #c9a23f);
      }
      .buy-sell-tab-btn:not(.active) {
        background: transparent;
        border: none;
        border-bottom: 3.5px solid transparent;
        color: #333333;
        box-shadow: none;
      }
      .buy-sell-tab-btn:not(.active) .tab-icon {
        color: #333333;
      }
      .buy-sell-tab-btn.btn-post-link {
        background: transparent;
        border: none;
        border-bottom: 3.5px solid transparent;
        color: #333333;
        box-shadow: none;
      }
      .buy-sell-tab-btn.btn-post-link .tab-icon {
        color: #333333;
      }

      /* Hide Desktop Segments on Mobile */
      .desktop-segment {
        display: none !important;
      }

      /* Mobile Search Bar: Clean single pill with curved border radius and integrated Search Button */
      .search-pill-bar {
        display: block;
        width: 100%;
        border-radius: 0;
        padding: 0;
        gap: 0;
        box-sizing: border-box;
        box-shadow: none;
        border: none;
        background: transparent;
      }

      .pill-segment.segment-locality {
        display: flex;
        align-items: stretch;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        height: 56px;
        border-radius: 50px !important; /* Curved border radius like the above buttons */
        background: #ffffff !important;
        border: 1.5px solid #ddd6d0 !important; /* Single border - no double border */
        padding: 0 !important;
        box-sizing: border-box;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
        position: relative;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }
      .pill-segment.segment-locality:active,
      .pill-segment.segment-locality:focus-within {
        background: #ffffff !important;
        border-color: var(--brand-green, #6e5546) !important;
        box-shadow: 0 2px 8px rgba(201, 162, 63, 0.15);
      }
      .pill-segment.segment-locality .segment-input-wrap {
        flex: 1 1 0;
        min-width: 0;
        padding: 0.35rem 0 0.35rem 1.35rem;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }
      .pill-segment.segment-locality .segment-label {
        font-size: 0.68rem;
        font-weight: 600;
        letter-spacing: 0.04em;
        color: #333333;
        text-transform: uppercase;
        margin-bottom: 2px;
        line-height: 1;
      }
      .pill-segment.segment-locality .pill-input-text {
        font-size: 14.5px;
        height: 25px;
        color: #000000;
        font-weight: 500;
        line-height: 25px;
      }

      /* Search Button at the end of the search text area */
      .btn-mobile-input-search {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        height: 100%;
        margin: 0;
        padding: 0 22px;
        background: var(--brand-green, #c9a23f);
        color: #ffffff;
        border: none !important;
        border-radius: 0px 999px 999px 0 !important;
        font-family: 'Montserrat', sans-serif;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
        box-shadow: none;
        box-sizing: border-box;
        transition: all 0.15s ease;
      }
      .btn-mobile-input-search:active {
        transform: none;
        background: var(--brand-green-hover, #b08a2e);
      }
      .btn-mobile-input-search .search-icon {
        font-size: 22px;
      }

      /* Dedicated Full-Screen Mobile Search Page (NoBroker-Style) */
      .nb-mobile-search-page {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        height: 100dvh;
        background: #ffffff;
        z-index: 100000;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        text-align: left;
        font-family: 'Montserrat', sans-serif;
        animation: nbSlideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes nbSlideIn {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: translateY(0); }
      }

      /* Top App Bar */
      .nb-top-bar {
        display: flex;
        align-items: center;
        gap: 12px;
        height: 54px;
        padding: 0 14px;
        background: #ffffff;
        border-bottom: 1px solid #f4ede0;
        flex-shrink: 0;
      }
      .nb-back-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        border: none;
        background: transparent;
        color: #333333;
        cursor: pointer;
        padding: 0;
        border-radius: 50%;
      }
      .nb-back-btn:active {
        background: #f4ede0;
      }
      .nb-back-btn .material-symbols-outlined {
        font-size: 23px;
      }
      .nb-brand-logo {
        height: 28px;
        width: auto;
        object-fit: contain;
      }

      /* Mode Tabs Strip */
      .nb-mode-tabs {
        display: flex;
        align-items: center;
        width: 100%;
        height: 46px;
        background: #ffffff;
        border-bottom: 1px solid #ddd6d0;
        padding: 0 12px;
        box-sizing: border-box;
        flex-shrink: 0;
      }
      .nb-mode-tab {
        flex: 1 1 0;
        height: 100%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        background: transparent;
        font-family: 'Montserrat', sans-serif;
        font-size: 14px;
        font-weight: 500;
        color: #333333;
        text-decoration: none;
        position: relative;
        cursor: pointer;
        border-bottom: 3px solid transparent;
        transition: color 0.15s ease, border-color 0.15s ease;
        box-sizing: border-box;
      }
      .nb-mode-tab.active {
        color: var(--brand-green, #c9a23f);
        font-weight: 700;
        border-bottom-color: var(--brand-green, #6e5546);
      }

      /* Scrollable Content Area */
      .nb-scroll-body {
        flex: 1 1 auto;
        overflow-y: auto;
        padding: 16px 16px 28px;
        box-sizing: border-box;
        -webkit-overflow-scrolling: touch;
      }

      /* 1. District Select Dropdown */
      .nb-district-select-wrap {
        position: relative;
        width: 100%;
        margin-bottom: 16px;
      }
      .nb-district-select {
        width: 100%;
        height: 46px;
        padding: 0 38px 0 14px;
        border: 1px solid #cbd5e1;
        border-radius: 4px;
        background: #ffffff;
        font-family: 'Montserrat', sans-serif;
        font-size: 14px;
        font-weight: 500;
        color: #333333;
        appearance: none;
        -webkit-appearance: none;
        outline: none;
        box-sizing: border-box;
      }
      .nb-district-select:focus {
        border-color: var(--brand-green, #6e5546);
      }
      .nb-select-chevron {
        position: absolute;
        right: 12px;
        top: 50%;
        transform: translateY(-50%);
        font-size: 20px;
        color: #333333;
        pointer-events: none;
      }

      /* Section Blocks */
      .nb-section {
        margin-bottom: 18px;
      }
      .nb-section-label {
        font-size: 13px;
        font-weight: 700;
        color: #333333;
        margin-bottom: 10px;
      }

      /* 2. Search Type Segmented Bar */
      .nb-search-type-bar {
        display: flex;
        width: 100%;
        background: #f4ede0;
        border-radius: 4px;
        padding: 3px;
        box-sizing: border-box;
        margin-bottom: 10px;
      }
      .nb-search-type-btn {
        flex: 1 1 0;
        height: 40px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        border: 1.5px solid transparent;
        border-radius: 4px;
        background: transparent;
        font-family: 'Montserrat', sans-serif;
        font-size: 13px;
        font-weight: 600;
        color: #333333;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .nb-search-type-btn .nb-type-icon {
        font-size: 18px;
      }
      .nb-search-type-btn.active {
        background: #ffffff;
        border-color: var(--brand-green, #6e5546);
        color: var(--brand-green, #c9a23f);
      }

      /* 3. Locality Search Input Box & Suggestions */
      .nb-input-container {
        position: relative;
        width: 100%;
      }
      .nb-input-box {
        display: flex;
        align-items: center;
        width: 100%;
        height: 44px;
        border: 1px solid #cbd5e1;
        border-radius: 4px;
        background: #ffffff;
        padding: 0 4px 0 10px;
        box-sizing: border-box;
      }
      .nb-input-box:focus-within {
        border-color: var(--brand-green, #6e5546);
      }
      .nb-input-search-icon {
        font-size: 20px;
        color: #333333;
        margin-right: 8px;
        flex-shrink: 0;
      }
      .nb-text-input {
        flex: 1 1 0;
        min-width: 0;
        height: 100%;
        border: none;
        outline: none;
        background: transparent;
        font-family: 'Montserrat', sans-serif;
        font-size: 13px;
        font-weight: 500;
        color: #000000;
      }
      .nb-text-input::placeholder {
        color: #333333;
        font-weight: 400;
      }
      .nb-input-clear-btn {
        border: none;
        background: transparent;
        color: #333333;
        font-size: 18px;
        padding: 0 6px;
        cursor: pointer;
        line-height: 1;
      }
      .nb-gps-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 28px;
        border: none;
        border-left: 1px solid #cbd5e1;
        background: transparent;
        color: #333333;
        cursor: pointer;
        flex-shrink: 0;
      }
      .nb-gps-btn .material-symbols-outlined {
        font-size: 19px;
      }
      .nb-gps-btn .spin {
        animation: nbSpin 1s linear infinite;
        color: var(--brand-green, #c9a23f);
      }
      @keyframes nbSpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      /* Live Suggestions Dropdown */
      .nb-suggest-dropdown {
        position: absolute;
        top: calc(100% + 4px);
        left: 0;
        right: 0;
        max-height: 250px;
        overflow-y: auto;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 4px;
        box-shadow: 0 10px 25px rgba(15, 23, 42, 0.14);
        z-index: 50;
      }
      .nb-suggest-group-header {
        padding: 6px 12px;
        background: #faf6ee;
        border-bottom: 1px solid #f4ede0;
        font-size: 10.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #333333;
      }
      .nb-suggest-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-bottom: 1px solid #faf6ee;
        cursor: pointer;
      }
      .nb-suggest-row:active {
        background: #f4ede0;
      }
      .nb-s-icon {
        font-size: 18px;
        color: var(--brand-green, #c9a23f);
        flex-shrink: 0;
      }
      .nb-s-texts {
        flex: 1 1 0;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .nb-s-title {
        font-size: 13px;
        font-weight: 600;
        color: #000000;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .nb-s-sub {
        font-size: 11px;
        color: #333333;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .nb-s-tag {
        font-size: 10.5px;
        font-weight: 700;
        color: var(--brand-green, #c9a23f);
        background: #eef6f1;
        padding: 2px 7px;
        border-radius: 4px;
        flex-shrink: 0;
      }

      /* Selected Locality Chips (Green Capsules) */
      .nb-chips-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
      }
      .nb-selected-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 30px;
        padding: 0 10px 0 12px;
        background: var(--brand-green, #c9a23f);
        color: #ffffff;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
      }
      .nb-chip-remove {
        border: none;
        background: transparent;
        color: #ffffff;
        font-size: 16px;
        line-height: 1;
        padding: 0 2px;
        cursor: pointer;
        opacity: 0.9;
      }

      /* Checkboxes */
      .nb-checkbox-row {
        display: flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        user-select: none;
      }
      .nb-mt-12 {
        margin-top: 14px;
      }
      .nb-mt-10 {
        margin-top: 10px;
      }
      .nb-checkbox {
        width: 16px;
        height: 16px;
        accent-color: var(--brand-green, #c9a23f);
        margin: 0;
        cursor: pointer;
      }
      .nb-checkbox-text {
        font-size: 12.5px;
        font-weight: 500;
        color: #333333;
      }
      .nb-offer-badge {
        background: #e11d48;
        color: #ffffff;
        font-size: 10px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        line-height: 1.2;
      }

      /* 2-Col and 3-Col Selection Grids */
      .nb-grid-2 {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
      }
      .nb-grid-3 {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 10px;
      }
      .nb-option-btn {
        height: 40px;
        padding: 0 8px;
        border: 1px solid #f4ede0;
        border-radius: 4px;
        background: #faf6ee;
        color: #333333;
        font-family: 'Montserrat', sans-serif;
        font-size: 12.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        text-align: center;
        cursor: pointer;
        transition: all 0.15s ease;
        box-sizing: border-box;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .nb-option-btn.nb-budget-btn {
        font-size: 11.5px;
        padding: 0 4px;
      }
      .nb-option-btn.selected {
        background: var(--brand-green, #c9a23f);
        border-color: var(--brand-green, #6e5546);
        color: #ffffff;
        font-weight: 500;
      }

      /* Sticky Bottom CTA Bar */
      .nb-bottom-bar {
        flex-shrink: 0;
        width: 100%;
        background: #ffffff;
        border-top: 1px solid #ddd6d0;
      }
      .nb-submit-search-btn {
        width: 100%;
        height: 52px;
        border: none;
        border-radius: 0;
        background: var(--brand-green, #c9a23f);
        color: #ffffff;
        font-family: 'Montserrat', sans-serif;
        font-size: 15px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .nb-submit-search-btn:active {
        background: var(--brand-green-hover, #b08a2e);
      }
    }

    @media (max-width: 380px) {
      .buy-sell-tab-btn {
        font-size: 12.5px;
        gap: 4px;
        height: 40px;
      }
      .buy-sell-tab-btn .tab-icon {
        font-size: 16px;
      }
      .btn-mobile-input-search {
        padding: 0 14px;
        font-size: 12px;
      }
      .nb-option-btn {
        font-size: 11.5px;
      }
      .nb-option-btn.nb-budget-btn {
        font-size: 10.5px;
      }
    }

    /* Trending Auto-Suggest Dropdown */
    .suggest-dropdown-panel {
      position: absolute;
      top: calc(100% + 8px);
      left: 0;
      width: 100%;
      min-width: min(440px, 90vw);
      max-width: 520px;
      max-height: 440px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
      z-index: 100;
      overflow-y: auto;
      animation: fadeInDown 0.15s ease-out;
      scrollbar-width: thin;
      scrollbar-color: #cbd5e1 #faf6ee;
    }
    @media (max-width: 640px) {
      .suggest-dropdown-panel {
        max-height: 340px;
      }
    }
    .suggest-dropdown-panel::-webkit-scrollbar {
      width: 6px;
    }
    .suggest-dropdown-panel::-webkit-scrollbar-thumb {
      background: #cbd5e1;
      border-radius: 4px;
    }
    .suggest-section {
      border-bottom: 1px solid #f4ede0;
    }
    .suggest-section:last-child {
      border-bottom: none;
    }
    .suggest-header {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0.625rem 1rem;
      background: #faf6ee;
      border-bottom: 1px solid #f4ede0;
      font-size: 11px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-slate-700);
      position: sticky;
      top: 0;
      z-index: 2;
    }
    .suggest-header.suggest-header-props {
      background: var(--brand-green-subtle, #f2ece6);
      color: var(--brand-green-dark, #7a5e1c);
      border-bottom: 1px solid rgba(61, 43, 31, 0.2);
    }
    .suggest-header span.material-symbols-outlined {
      font-size: 16px;
    }
    .suggest-list {
      max-height: 260px;
      overflow-y: auto;
    }
    .suggest-list-props {
      max-height: 320px;
    }
    .suggest-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.75rem 1rem;
      cursor: pointer;
      border-bottom: 1px solid #faf6ee;
      transition: background 0.15s;
    }
    .suggest-item:hover {
      background: #f8f6f1ff;
    }
    .suggest-item-left {
      display: flex;
      align-items: center;
      gap: 0.625rem;
    }
    .loc-pin {
      font-size: 18px;
      color: var(--brand-green, #c9a23f);
    }
    .suggest-item-texts {
      display: flex;
      flex-direction: column;
    }
    .suggest-name {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-slate-900);
    }
    .suggest-sub {
      font-size: 11px;
      color: var(--text-slate-500);
    }
    .suggest-tag {
      font-size: 10px;
      font-weight: 500;
      color: var(--brand-green, #c9a23f);
      background: var(--brand-green-subtle, #f2ece6);
      border: 1px solid rgba(61, 43, 31, 0.25);
      padding: 2px 6px;
      border-radius: 4px;
      white-space: nowrap;
    }

    .suggest-item-google:hover {
      background: #f0fdfa !important;
    }
    .google-pin {
      color: var(--brand-green, #c9a23f) !important;
    }
    .suggest-title-flex {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .google-badge-tag {
      font-size: 9.5px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      background: #eef3f5;
      color: var(--brand-teal, #3d2b1f);
      padding: 1px 5px;
      border-radius: 3px;
    }
    .suggest-tag-add {
      font-size: 11px;
      font-weight: 500;
      color: var(--brand-green, #c9a23f);
      background: var(--brand-green-subtle, #f2ece6);
      padding: 2px 7px;
      border-radius: 4px;
      white-space: nowrap;
    }

    /* Matched Property Suggest Item */
    .suggest-prop-item {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.625rem 1rem;
      cursor: pointer;
      border-bottom: 1px solid #f4ede0;
      transition: background 0.15s ease;
    }
    .suggest-prop-item:hover {
      background: var(--brand-green-subtle, #f2ece6);
    }
    .suggest-prop-item:last-child {
      border-bottom: none;
    }
    .prop-thumb-wrap {
      position: relative;
      width: 52px;
      height: 52px;
      border-radius: 6px;
      overflow: hidden;
      flex-shrink: 0;
      background: #ddd6d0;
    }
    .prop-thumb {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .prop-bhk-tag {
      position: absolute;
      bottom: 2px;
      left: 2px;
      background: rgba(15, 23, 42, 0.85);
      color: #ffffff;
      font-size: 9px;
      font-weight: 500;
      padding: 1px 4px;
      border-radius: 3px;
      line-height: 1.1;
      max-width: calc(100% - 4px);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .prop-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .prop-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .prop-title {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-slate-900);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .prop-price {
      font-size: 13px;
      font-weight: 500;
      color: var(--brand-green, #c9a23f);
      white-space: nowrap;
      font-family: ui-monospace, monospace;
    }
    .prop-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 11px;
    }
    .prop-loc {
      display: flex;
      align-items: center;
      gap: 2px;
      color: var(--text-slate-500);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .prop-loc .material-symbols-outlined {
      font-size: 13px;
      color: var(--text-slate-400);
    }
    .prop-type-pill {
      font-size: 10px;
      font-weight: 500;
      color: var(--text-slate-600);
      background: #f4ede0;
      padding: 1px 6px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .arrow-icon {
      font-size: 18px;
      color: #333333;
      flex-shrink: 0;
      transition: transform 0.15s;
    }
    .suggest-prop-item:hover .arrow-icon {
      transform: translateX(2px);
      color: var(--brand-green, #c9a23f);
    }

    /* Suggest Empty State */
    .suggest-empty-state {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 1.25rem 1rem;
      background: #faf6ee;
    }
    .suggest-empty-state .empty-icon {
      font-size: 28px;
      color: #333333;
      flex-shrink: 0;
    }
    .empty-texts {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .empty-title {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-slate-800);
      margin: 0;
    }
    .empty-sub {
      font-size: 11px;
      color: var(--text-slate-500);
      margin: 0;
      line-height: 1.4;
    }

    /* Popover Panels (Multi-Select & Budget) */
    .type-popover-panel, .budget-popover-panel {
      min-width: 320px;
      max-width: 100%;
      padding: 1rem;
    }
    @media (max-width: 640px) {
      .type-popover-panel, .budget-popover-panel {
        min-width: 0;
        width: 100%;
        left: 0;
        right: 0;
        padding: 0.75rem;
      }
    }
    .popover-panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 0.75rem;
      border-bottom: 1px solid #f4ede0;
      margin-bottom: 0.75rem;
    }
    .popover-title {
      font-size: 12px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-slate-800);
    }
    .popover-header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .btn-text-action {
      background: transparent;
      border: none;
      font-size: 11px;
      font-weight: 500;
      color: var(--brand-green, #c9a23f);
      cursor: pointer;
      padding: 2px 4px;
    }
    .btn-text-action:hover {
      text-decoration: underline;
    }
    .divider {
      color: #cbd5e1;
      font-size: 11px;
    }
    .popover-checklist {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-height: 240px;
      overflow-y: auto;
    }
    .popover-check-row {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      padding: 0.5rem 0.625rem;
      border-radius: 6px;
      cursor: pointer;
      transition: background 0.15s;
    }
    .custom-chkbox {
      width: 18px;
      height: 18px;
      border-radius: 4px;
      border: 1.5px solid #cbd5e1;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.15s;
    }
    .custom-chkbox.checked {
      background: var(--brand-green, #c9a23f);
      border-color: var(--brand-green, #6e5546);
      color: #ffffff;
    }
    .chkbox-mark {
      font-size: 11px;
      line-height: 1;
      font-weight: 500;
      color: #ffffff;
    }
    .check-texts {
      display: flex;
      flex-direction: column;
    }
    .check-label {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-slate-900);
    }
    .check-sub {
      font-size: 10px;
      color: var(--text-slate-500);
    }
    .type-count-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 1px 6px;
      border-radius: 6px;
      background: var(--brand-green-subtle, #f2ece6);
      color: var(--brand-green-dark, #7a5e1c);
      font-size: 10px;
      font-weight: 500;
      margin-left: auto;
      margin-right: 4px;
    }
    .popover-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 0.75rem;
      border-top: 1px solid #f4ede0;
      margin-top: 0.75rem;
    }
    .selection-summary {
      font-size: 11px;
      font-weight: 500;
      color: var(--text-slate-500);
    }
    .btn-apply-popover {
      padding: 0.375rem 1rem;
      border-radius: 6px;
      background: var(--brand-green, #c9a23f);
      color: #ffffff;
      font-size: 12px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      border: none;
      cursor: pointer;
      transition: background 0.15s;
    }
    .btn-apply-popover:hover {
      background: var(--brand-green-hover, #b08a2e);
    }

    /* Budget Tiers Grid */
    .budget-tiers-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.375rem;
      margin-bottom: 0.75rem;
    }
    .tier-pill {
      padding: 0.5rem 0.5rem;
      border-radius: 6px;
      border: 1px solid #ddd6d0;
      background: #ffffff;
      color: var(--text-slate-700);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      text-align: center;
    }

    .tier-pill.selected {
      background: var(--brand-green, #c9a23f);
      border-color: var(--brand-green, #6e5546);
      color: #ffffff;
      font-weight: 500;
    }

    /* Custom Range Slider inside Budget Popover & Mobile */
    .custom-slider-section,
    .mobile-slider-box {
      margin-top: 0.65rem;
      padding: 0.65rem 0.55rem 0.5rem;
      background: #faf6ee;
      border: 1px solid #ddd6d0;
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      transition: all 0.2s ease;
    }
    .custom-slider-section.is-active,
    .mobile-slider-box.is-active {
      background: var(--brand-green-subtle, #f2ece6);
      border-color: var(--brand-green, #6e5546);
    }
    .slider-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .slider-label {
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #333333;
    }
    .custom-slider-section.is-active .slider-label,
    .mobile-slider-box.is-active .slider-label {
      color: #7a5e1c;
    }
    .slider-range-val {
      font-size: 11.5px;
      font-weight: 700;
      color: #3d2b1f;
      letter-spacing: -0.01em;
    }
    .custom-slider-section.is-active .slider-range-val,
    .mobile-slider-box.is-active .slider-range-val {
      color: #7a5e1c;
    }
    .range-slider-wrapper {
      position: relative;
      height: 18px;
      display: flex;
      align-items: center;
      margin: 0.15rem 0;
    }
    .range-slider-track {
      position: absolute;
      width: 100%;
      height: 4px;
      background: #ddd6d0;
      border-radius: 4px;
    }
    .range-slider-fill {
      position: absolute;
      height: 4px;
      background: #c9a23f;
      border-radius: 4px;
      pointer-events: none;
    }
    .range-slider-input {
      position: absolute;
      width: 100%;
      height: 18px;
      top: 0;
      left: 0;
      margin: 0;
      padding: 0;
      background: none;
      pointer-events: none;
      -webkit-appearance: none;
      appearance: none;
    }
    .range-slider-input::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      pointer-events: auto;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: #ffffff;
      border: 2px solid #3d2b1f;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      cursor: pointer;
      transition: transform 0.1s ease, border-color 0.1s ease;
    }
    .range-slider-input::-webkit-slider-thumb:hover {
      transform: scale(1.18);
      border-color: #6e5546;
    }
    .range-slider-input::-webkit-slider-thumb:active {
      transform: scale(1.25);
      background: #c9a23f;
      border-color: #6e5546;
    }
    .range-slider-input::-moz-range-thumb {
      pointer-events: auto;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: #ffffff;
      border: 2px solid #3d2b1f;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      cursor: pointer;
    }
    .slider-ticks-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.5px;
      color: #333333;
      font-weight: 500;
      padding: 0 1px;
    }

    /* Field 4 CTA Button */
    .btn-hero-search {
      width: 100%;
      height: 56px;
      padding: 0.875rem 1.5rem;
      background-color: var(--brand-green, #c9a23f);
      color: #ffffff;
      font-weight: 500;
      font-size: 14px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      border: none;
      cursor: pointer;
      /* box-shadow: 0 2px 4px rgba(201, 162, 63, 0.25), 0 4px 10px rgba(201, 162, 63, 0.2); */
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .btn-hero-search:hover {
      background-color: var(--brand-green-hover, #b08a2e);
      box-shadow: 0 4px 14px rgba(201, 162, 63, 0.4), 0 8px 22px rgba(201, 162, 63, 0.25);
      transform: translateY(-1px);
    }
    .btn-hero-search:active {
      transform: scale(0.98);
      box-shadow: 0 1px 2px rgba(201, 162, 63, 0.3);
    }
    @media (max-width: 640px) {
      .btn-hero-search {
        height: 48px;
        font-size: 13px;
        border-radius: 6px;
      }
    }

    @keyframes fadeInDown {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `]
})
export class HeroSearchComponent implements OnInit {
  private readonly router = inject(Router);
  readonly propertyService = inject(PropertyService);
  readonly notificationService = inject(NotificationService);
  readonly locationService = inject(LocationService);

  readonly isHeroInputManuallyAdjusted = signal<boolean>(false);
  private lastHeroDistrictRev = -1;

  constructor() {
    effect(() => {
      const headerDist = this.locationService.selectedDistrict();
      const rev = this.locationService.districtChangeRevision();

      const isExplicitDistrictSwitch = this.lastHeroDistrictRev !== -1 && rev !== this.lastHeroDistrictRev;
      const isInitialSync = this.lastHeroDistrictRev === -1;

      if (isExplicitDistrictSwitch) {
        this.lastHeroDistrictRev = rev;
        this.isHeroInputManuallyAdjusted.set(false);
        this.googlePlacesList.set([]);
        this.propertyService.searchQuery.set(headerDist || '');
      } else if (isInitialSync) {
        this.lastHeroDistrictRev = rev;
        if (headerDist && !this.isHeroInputManuallyAdjusted() && !this.propertyService.searchQuery().trim()) {
          this.propertyService.searchQuery.set(headerDist);
        }
      }

      if (headerDist) {
        this.propertyService.fetchSuggestions('', headerDist).subscribe(res => {
          this.districtSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
        });
      } else {
        this.districtSuggestions.set([]);
        this.propertyService.fetchSuggestions('', '').subscribe(res => {
          this.popularSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
        });
      }
    });
  }

  // Hero Top Mode Tabs (New Plots | Resale Plots | Apartments | Commercial | Agriculture)
  readonly activeHeroTab = signal<'buy' | 'resale-plots' | 'apartments' | 'commercial' | 'agricultural'>('buy');

  // Dedicated Mobile Search Page State (NoBroker-Style Full-Screen View)
  readonly isMobileQuestionnaireOpen = signal<boolean>(false);
  readonly selectedMobileCategory = signal<'plots' | 'commercial' | 'agricultural'>('plots');
  readonly selectedMobileIntent = signal<'investment' | 'ready' | 'all'>('all');
  readonly mobileSearchType = signal<'locality' | 'developer'>('locality');
  readonly mobileSelectedLocalities = signal<string[]>([]);
  readonly mobileSearchInputText = signal<string>('');
  readonly isMobileSuggestDropdownOpen = signal<boolean>(false);
  readonly mobileVerifiedProjectsOnly = signal<boolean>(false);
  readonly mobileIncludeNearby = signal<boolean>(true);
  readonly mobileSelectedApprovals = signal<string[]>(['CMDA', 'DTCP']);
  readonly mobileSelectedPlotSubtypes = signal<string[]>(['Gated Community Plot']);

  readonly mobileApprovalOptions = [
    { value: 'CMDA', label: 'CMDA Approved' },
    { value: 'DTCP', label: 'DTCP Approved' },
    { value: 'RERA', label: 'TNRERA Registered' }
  ];

  readonly mobilePlotTypeOptions = [
    { value: 'Gated Community Plot', label: 'Gated Community Plot' },
    { value: 'Villa Plot', label: 'Residential Villa Plot' },
    { value: 'Commercial Plot', label: 'Commercial / SCO Plot' },
    { value: 'Direct Owner Land', label: 'Direct Owner Land' }
  ];

  setHeroTab(mode: 'buy' | 'resale-plots' | 'apartments' | 'commercial' | 'agricultural'): void {
    this.activeHeroTab.set(mode);
    if (mode === 'resale-plots') {
      this.selectedMobileCategory.set('plots');
      this.selectedTypes.set(['Resale Plots']);
      this.propertyService.selectedPropertyType.set('Resale Plots');
      this.propertyService.setCategoryFilter('resale_plots');
      this.activeRibbonTab.set('plots');
    } else if (mode === 'apartments') {
      this.selectedMobileCategory.set('plots');
      this.selectedTypes.set(['Apartments & Flats']);
      this.propertyService.selectedPropertyType.set('Apartments & Flats');
      this.propertyService.setCategoryFilter('apartments');
      this.activeRibbonTab.set('apartments');
    } else if (mode === 'commercial') {
      this.selectedMobileCategory.set('commercial');
      this.selectedTypes.set(['Commercial Spaces']);
      this.propertyService.selectedPropertyType.set('Commercial Spaces');
      this.propertyService.setCategoryFilter('commercial');
      this.activeRibbonTab.set('commercial');
    } else if (mode === 'agricultural') {
      this.selectedMobileCategory.set('agricultural');
      this.selectedTypes.set(['Agricultural Lands']);
      this.propertyService.selectedPropertyType.set('Agricultural Lands');
      this.propertyService.setCategoryFilter('agricultural');
      this.activeRibbonTab.set('farmland');
    } else {
      this.selectedMobileCategory.set('plots');
      this.selectedTypes.set([]);
      this.propertyService.selectedPropertyType.set('all');
      this.propertyService.setCategoryFilter('all');
      this.activeRibbonTab.set('all');
    }
  }

  // 1. Expanded Ribbon Tabs (100acress Style)
  readonly assetRibbonTabs = [
    { id: 'all', label: 'All Assets', icon: 'grid_view', badge: '' },
    { id: 'apartments', label: 'Apartments & Flats', icon: 'apartment', badge: 'Hot' },
    { id: 'plots', label: 'Plots & Land', icon: 'terrain', badge: 'CMDA' },
    { id: 'villas', label: 'Luxury Villas', icon: 'villa', badge: '' },
    { id: 'commercial', label: 'Commercial & SCO', icon: 'domain', badge: 'High Yield' },
    { id: 'farmland', label: 'Farmland Retreats', icon: 'yard', badge: '' },
    { id: 'new-launches', label: 'New Launches', icon: 'rocket_launch', badge: 'Exclusive' }
  ];
  readonly activeRibbonTab = signal<string>('all');

  // 2. Project Status / Possession
  readonly selectedStatus = signal<string>('all');

  // 3. Multi-Select Property Classes (100acress style)
  readonly basePropertyTypes: PropertyTypeOption[] = [
    { value: 'Gated CMDA Plots', label: 'New Plot Projects', icon: 'terrain', desc: 'Sanctioned residential layouts' },
    { value: 'Resale Plots', label: 'Resale Plots', icon: 'sell', desc: 'Verified owner & investor plots' },
    { value: 'Apartments & Flats', label: 'Apartments & Flats', icon: 'apartment', desc: 'New launches & ready-to-move flats' },
    { value: 'Commercial', label: 'Commercial Plots', icon: 'domain', desc: 'Grade-A retail & office parks' },
    { value: 'Agricultural Lands', label: 'Agricultural & Farm Land', icon: 'yard', desc: 'Agri land & managed farm plots' }
  ];

  get propertyTypes(): PropertyTypeOption[] {
    if (this.propertyService.hasAgriculturalProperties()) {
      return this.basePropertyTypes;
    }
    return this.basePropertyTypes.filter(t => t.value !== 'Agricultural Lands');
  }
  readonly selectedTypes = signal<string[]>([]);
  readonly isTypeDropdownOpen = signal<boolean>(false);

  // 4. Budget Selector & Custom Range Slider Configuration
  readonly MIN_BUDGET_LIMIT = 0;
  readonly MAX_BUDGET_LIMIT = 100000000; // ₹10 Crores
  readonly BUDGET_STEP = 500000; // ₹5 Lakhs step

  readonly customBudgetMin = signal<number>(0);
  readonly customBudgetMax = signal<number>(100000000);
  readonly isCustomBudgetActive = signal<boolean>(false);

  readonly sliderMinPercent = computed<number>(() => {
    const min = this.customBudgetMin();
    return Math.max(0, Math.min(100, (min / this.MAX_BUDGET_LIMIT) * 100));
  });

  readonly sliderWidthPercent = computed<number>(() => {
    const min = this.customBudgetMin();
    const max = this.customBudgetMax();
    const pct = ((max - min) / this.MAX_BUDGET_LIMIT) * 100;
    return Math.max(0, Math.min(100, pct));
  });

  readonly budgetRanges = [
    { value: 'Select Budget', label: 'Any Budget' },
    { value: '< ₹50 Lakh', label: '< ₹50 Lakh' },
    { value: '₹50L – 1.5 Cr', label: '₹50L – 1.5 Cr' },
    { value: '₹1.5 – 3.0 Cr', label: '₹1.5 – 3.0 Cr' },
    { value: '₹3.0 – 5.0 Cr', label: '₹3.0 – 5.0 Cr' },
    { value: '₹5.0 Cr+', label: '₹5.0 Cr+' }
  ];
  readonly isBudgetDropdownOpen = signal<boolean>(false);

  // 5. Trending & Auto-Suggest + User-Specific Search History
  readonly isLocationSuggestOpen = signal<boolean>(false);
  readonly googlePlacesList = signal<any[]>([]);
  readonly userSearchHistory = signal<any[]>([]);
  readonly districtSuggestions = signal<any[]>([]);
  readonly popularSuggestions = signal<any[]>([]);
  readonly buildersList = signal<any[]>([]);

  readonly isHeroAutoListingMode = computed<boolean>(() => {
    return !this.isHeroInputManuallyAdjusted() || !this.propertyService.searchQuery().trim();
  });

  readonly autoListedDevelopers = computed(() => {
    const builders = this.buildersList();
    if (!builders || builders.length === 0) return [];
    const dist = this.locationService.selectedDistrict().trim().toLowerCase();

    let ordered = builders;
    if (dist) {
      const matched = builders.filter((b: any) =>
        (b.districts && b.districts.some((d: string) => d.toLowerCase().includes(dist) || dist.includes(d.toLowerCase()))) ||
        (b.corporateOffice && b.corporateOffice.toLowerCase().includes(dist))
      );
      const others = builders.filter((b: any) => !matched.includes(b));
      ordered = [...matched, ...others];
    }

    return ordered.slice(0, 4).map((b: any) => {
      const count = b.projectCount ?? b.propertyCount ?? 0;
      return {
        name: b.name,
        sub: count > 0 ? `Developer • ${count} Projects` : 'Developer • View Profile'
      };
    });
  });

  readonly matchedDevelopers = computed(() => {
    if (this.isHeroAutoListingMode()) return [];
    const q = this.propertyService.searchQuery().trim().toLowerCase();
    if (!q) return [];
    return this.buildersList()
      .filter((b: any) => b.name && b.name.toLowerCase().includes(q))
      .slice(0, 5)
      .map((b: any) => {
        const count = b.projectCount ?? b.propertyCount ?? 0;
        return {
          name: b.name,
          sub: count > 0 ? `Developer • ${count} Projects` : 'Developer • View Profile'
        };
      });
  });

  refreshUserSearchHistory(): void {
    this.userSearchHistory.set(this.propertyService.getUserSearchHistory());
  }

  clearSearchHistory(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.propertyService.clearUserSearchHistory();
    this.userSearchHistory.set([]);
  }

  selectDeveloper(devName: string, sub?: string): void {
    if (!devName) return;
    this.propertyService.recordUserSearchHistory({
      label: devName,
      sub: sub || 'Developer',
      type: 'developer',
      query: devName
    });
    this.refreshUserSearchHistory();
    this.isLocationSuggestOpen.set(false);
    this.router.navigate(['/builder', devName]);
  }

  selectHistoryItem(item: any): void {
    const q = item.query || item.label;
    if (!q) return;
    if (item.type === 'developer') {
      this.selectDeveloper(q, item.sub);
      return;
    }
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.searchQuery.set(q);
    this.isLocationSuggestOpen.set(false);
    this.executeSearch();
  }

  selectSuggestionItem(item: any): void {
    const q = item.query || item.label;
    if (!q) return;
    if (item.type === 'developer') {
      this.selectDeveloper(q, item.sub);
      return;
    }
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.recordUserSearchHistory({
      label: item.label || q,
      sub: item.sub || '',
      type: item.type || 'locality',
      query: q
    });
    this.refreshUserSearchHistory();
    this.propertyService.searchQuery.set(q);
    this.isLocationSuggestOpen.set(false);
    this.executeSearch();
  }
  readonly trendingLocations = signal<LocationSuggestion[]>([
    { name: 'GST Road (NH45)', city: 'Chengalpattu', tag: '300+ Plots', sub: 'Vandalur, Tambaram & Madurantakam', query: 'GST Road', propertyCount: 302 },
    { name: 'Chennai–Bengaluru Highway (NH48)', city: 'Kancheepuram', tag: 'Industrial & Electronics Hub', sub: 'Sriperumbudur, Walajabad & Ranipet', query: 'NH48', propertyCount: 217 },
    { name: 'Salem–Kochi Highway (NH544)', city: 'Coimbatore', tag: 'High Capital Appreciation', sub: 'Avinashi Road, Sulur & Erode Belt', query: 'NH544', propertyCount: 200 },
    { name: 'Madurai–Kanyakumari Highway (NH44)', city: 'Madurai', tag: 'Southern Transit Corridor', sub: 'Madurai South, Virudhunagar & Tirunelveli', query: 'NH44', propertyCount: 159 },
    { name: 'Tiruvannamalai–Villupuram Road (NH77)', city: 'Tiruvannamalai', tag: 'High Demand Layouts', sub: 'Tindivanam, Gingee & Tiruvannamalai', query: 'NH77', propertyCount: 128 },
    { name: 'Salem–Chennai Highway (NH79)', city: 'Salem', tag: 'Rapid Infrastructure Belt', sub: 'Salem, Attur & Kallakurichi Hub', query: 'NH79', propertyCount: 110 },
    { name: 'Trichy–Chennai Highway (NH38)', city: 'Tiruchirappalli', tag: 'Central Transit Hub', sub: 'Tiruchirappalli East, Srirangam & Perambalur', query: 'NH38', propertyCount: 102 },
    { name: 'Salem–Karur Highway (NH44)', city: 'Namakkal', tag: 'High Rental Yield', sub: 'Namakkal, Rasipuram & Paramathi Velur', query: 'Salem Karur', propertyCount: 86 },
    { name: 'Thoothukudi–Madurai Highway (NH138)', city: 'Thoothukudi', tag: 'Port & Logistics Corridor', sub: 'Thoothukudi Port, Kovilpatti & Ottapidaram', query: 'Thoothukudi', propertyCount: 68 },
    { name: 'OMR IT Corridor', city: 'Chengalpattu', tag: 'IT & Gated Townships', sub: 'Thiruporur, Kelambakkam & Siruseri IT Belt', query: 'OMR', propertyCount: 54 },
    { name: 'East Coast Road (ECR)', city: 'Chengalpattu', tag: 'Coastal Villas & Plots', sub: 'Kovalam, Mahabalipuram & Cuddalore Coast', query: 'East Coast Road', propertyCount: 59 },
    { name: 'Avinashi Road Industrial Belt (NH381)', city: 'Tiruppur', tag: 'Textile & Commercial Hub', sub: 'Avinashi, Palladam & Tiruppur Hub', query: 'Avinashi Road', propertyCount: 57 },
    { name: 'Chennai–Kolkata Highway (NH16)', city: 'Tiruvallur', tag: 'Port & Smart City Belt', sub: 'Ponneri Smart City & Gummidipoondi', query: 'NH16', propertyCount: 35 }
  ]);

  readonly filteredTrendingLocations = computed(() => {
    const q = this.propertyService.searchQuery().toLowerCase().trim();
    const list = this.trendingLocations();
    if (!q) return list;
    return list.filter(loc =>
      loc.name.toLowerCase().includes(q) ||
      loc.city.toLowerCase().includes(q) ||
      loc.sub.toLowerCase().includes(q) ||
      (loc.query && loc.query.toLowerCase().includes(q))
    );
  });

  ngOnInit(): void {
    this.refreshUserSearchHistory();
    // Defer non-critical search dropdown metadata (corridors & builders) until after initial mobile LCP/TBT window
    setTimeout(() => {
      this.propertyService.fetchTrendingCorridors().subscribe(corridors => {
        if (corridors && corridors.length > 0) {
          this.trendingLocations.set(corridors);
        }
      });
      this.propertyService.fetchBuilders().subscribe(builders => {
        this.buildersList.set(builders || []);
      });
    }, 3000);
  }

  // Matched Properties Signal (real-time from MySQL/PropertyService)
  readonly matchedProperties = computed(() => {
    const rawQ = this.propertyService.searchQuery();
    if (!rawQ) return [];
    const q = rawQ.toLowerCase().trim();
    if (!q) return [];
    const words = q.split(/\s+/).filter(Boolean);
    const all = this.propertyService.allProperties();
    return all.filter(p => {
      const fullText = `${p.title || ''} ${p.locality || ''} ${p.city || ''} ${p.propertyType || ''} ${p.bhkBadge || ''} ${p.badges?.rera || ''}`.toLowerCase();
      return words.every(w => fullText.includes(w));
    });
  });

  selectProperty(prop: Property): void {
    this.propertyService.recordUserSearchHistory({
      label: prop.title,
      sub: `${prop.locality || ''}, ${prop.city || ''}`.replace(/^,\s*|,\s*$/g, ''),
      type: 'project',
      query: prop.locality || prop.title
    });
    this.refreshUserSearchHistory();
    this.isLocationSuggestOpen.set(false);
    this.router.navigate(['/property', prop.id]);
  }

  onThumbError(event: Event): void {
    (event.target as HTMLImageElement).src = 'hero-bg.jpg';
  }

  onInputEnter(event: Event): void {
    event.preventDefault();
    this.executeSearch();
  }

  // 6. Voice Search State
  readonly isListening = signal<boolean>(false);

  // Ribbon Tab Action
  onSelectRibbonTab(tabId: string): void {
    this.activeRibbonTab.set(tabId);
    if (tabId === 'commercial') {
      this.activeHeroTab.set('commercial');
    } else if (tabId === 'farmland') {
      this.activeHeroTab.set('agricultural');
    } else {
      this.activeHeroTab.set('buy');
    }
    if (tabId === 'plots') {
      this.selectedTypes.set(['Gated CMDA Plots']);
      this.propertyService.selectedPropertyType.set('Gated CMDA Plots');
      this.propertyService.setCategoryFilter('plots');
    } else if (tabId === 'commercial') {
      this.selectedTypes.set(['Commercial Spaces']);
      this.propertyService.selectedPropertyType.set('Commercial Spaces');
      this.propertyService.setCategoryFilter('commercial');
    } else if (tabId === 'farmland') {
      this.selectedTypes.set(['Agricultural Lands']);
      this.propertyService.selectedPropertyType.set('Agricultural Lands');
      this.propertyService.setCategoryFilter('agricultural');
    } else if (tabId === 'villas') {
      this.selectedTypes.set(['Independent Villas']);
      this.propertyService.selectedPropertyType.set('Independent Villas');
      this.propertyService.setCategoryFilter('villas');
    } else if (tabId === 'penthouses') {
      this.selectedTypes.set(['Luxury Penthouses']);
      this.propertyService.selectedPropertyType.set('Luxury Penthouses');
      this.propertyService.setCategoryFilter('villas');
    } else if (tabId === 'apartments') {
      this.selectedTypes.set(['Apartments & Flats']);
      this.propertyService.selectedPropertyType.set('Apartments & Flats');
      this.propertyService.setCategoryFilter('apartments');
    } else {
      this.selectedTypes.set(['Apartments & Flats', 'Independent Villas', 'Gated CMDA Plots']);
      this.propertyService.setCategoryFilter('all');
    }
  }

  // Status Action
  setStatus(status: string): void {
    this.selectedStatus.set(status);
  }

  // Location Autocomplete & Search Focus Routing Actions
  onSearchInputFocus(): void {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      this.openDedicatedMobileSearch();
    } else {
      this.openLocationSuggest();
    }
  }

  onSearchInputClick(event: MouseEvent): void {
    event.stopPropagation();
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      this.openDedicatedMobileSearch();
    } else {
      this.openLocationSuggest();
    }
  }

  openDedicatedMobileSearch(): void {
    this.isMobileQuestionnaireOpen.set(true);
    this.isLocationSuggestOpen.set(false);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
      const heroInput = document.getElementById('hero-locality-input') as HTMLInputElement | null;
      heroInput?.blur();
    }
    const dist = this.locationService.selectedDistrict();
    const currentQ = this.propertyService.searchQuery().trim();
    if (
      currentQ &&
      currentQ.toLowerCase() !== dist.toLowerCase() &&
      this.mobileSelectedLocalities().length === 0
    ) {
      this.mobileSelectedLocalities.set([currentQ]);
    }
    if (dist && this.districtSuggestions().length === 0) {
      this.propertyService.fetchSuggestions('', dist).subscribe(res => {
        this.districtSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
      });
    }
  }

  closeMobileQuestionnaire(): void {
    this.isMobileQuestionnaireOpen.set(false);
    this.isMobileSuggestDropdownOpen.set(false);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  onMobileDistrictChange(event: Event): void {
    const newDist = (event.target as HTMLSelectElement).value;
    if (!newDist) return;
    this.locationService.setDistrict(newDist, 'manual');
    this.mobileSelectedLocalities.set([]);
    this.mobileSearchInputText.set('');
    this.propertyService.fetchSuggestions('', newDist).subscribe(res => {
      this.districtSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
    });
  }

  setMobileSearchType(type: 'locality' | 'developer'): void {
    this.mobileSearchType.set(type);
    this.mobileSearchInputText.set('');
    this.isMobileSuggestDropdownOpen.set(false);
  }

  onMobileDedicatedInputFocus(): void {
    this.isMobileSuggestDropdownOpen.set(true);
    const dist = this.locationService.selectedDistrict();
    if (dist && this.districtSuggestions().length === 0) {
      this.propertyService.fetchSuggestions('', dist).subscribe(res => {
        this.districtSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
      });
    }
  }

  onMobileDedicatedSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.mobileSearchInputText.set(val);
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.searchQuery.set(val);
    this.isMobileSuggestDropdownOpen.set(true);

    if (this.heroDebounceTimer) {
      clearTimeout(this.heroDebounceTimer);
    }
    this.heroDebounceTimer = setTimeout(() => {
      const trimmed = val.trim();
      if (trimmed.length >= 2) {
        this.propertyService.fetchGooglePlaces(trimmed).subscribe(places => {
          this.googlePlacesList.set(places || []);
        });
        this.propertyService.loadPropertiesFromApi({
          q: trimmed,
          limit: 10,
          append: false
        });
      } else {
        this.googlePlacesList.set([]);
      }
    }, 260);
  }

  onMobileDedicatedInputEnter(event: Event): void {
    event.preventDefault();
    const val = this.mobileSearchInputText().trim();
    if (!val) return;
    if (this.mobileSearchType() === 'locality') {
      this.addMobileLocalityChip(val);
    } else {
      this.executeMobileGuidedSearch();
    }
  }

  clearMobileDedicatedInput(event: Event): void {
    event.stopPropagation();
    this.mobileSearchInputText.set('');
    this.googlePlacesList.set([]);
  }

  detectMobileGpsLocation(event: Event): void {
    event.stopPropagation();
    this.locationService.detectLocation({ autoPromptOnBlock: true, silentOnSuccess: false });
  }

  addMobileLocalityChip(loc: string): void {
    const cleaned = (loc || '').trim();
    if (!cleaned) return;
    this.mobileSelectedLocalities.update(curr => {
      if (curr.some(c => c.toLowerCase() === cleaned.toLowerCase())) {
        return curr;
      }
      if (curr.length >= 3) {
        this.notificationService.show({
          type: 'info',
          title: 'Maximum 3 Localities',
          message: 'You can select up to 3 localities at a time.',
          icon: 'location_on'
        }, 3000);
        return curr;
      }
      return [...curr, cleaned];
    });
    this.mobileSearchInputText.set('');
    this.isMobileSuggestDropdownOpen.set(false);
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.searchQuery.set(this.mobileSelectedLocalities().join(', '));
  }

  removeMobileLocalityChip(loc: string): void {
    this.mobileSelectedLocalities.update(curr => curr.filter(c => c !== loc));
    const remaining = this.mobileSelectedLocalities();
    if (remaining.length > 0) {
      this.propertyService.searchQuery.set(remaining.join(', '));
    } else {
      this.propertyService.searchQuery.set(this.locationService.selectedDistrict());
    }
  }

  getMobileDeveloperSuggestions(): { name: string; sub: string }[] {
    const q = this.mobileSearchInputText().trim().toLowerCase();
    const builders = this.buildersList() || [];
    if (q) {
      return builders
        .filter((b: any) => b.name && b.name.toLowerCase().includes(q))
        .slice(0, 6)
        .map((b: any) => {
          const count = b.projectCount ?? b.propertyCount ?? 0;
          return {
            name: b.name,
            sub: count > 0 ? `Developer • ${count} Projects` : 'Developer • View Profile'
          };
        });
    }
    return this.autoListedDevelopers();
  }

  selectMobileDeveloperItem(dev: { name: string; sub: string }): void {
    if (!dev?.name) return;
    this.closeMobileQuestionnaire();
    this.selectDeveloper(dev.name, dev.sub);
  }

  toggleMobileVerifiedProjects(): void {
    this.mobileVerifiedProjectsOnly.update(v => !v);
  }

  toggleMobileIncludeNearby(): void {
    this.mobileIncludeNearby.update(v => !v);
  }

  isMobileApprovalSelected(val: string): boolean {
    return this.mobileSelectedApprovals().includes(val);
  }

  toggleMobileApproval(val: string): void {
    this.mobileSelectedApprovals.update(curr =>
      curr.includes(val) ? curr.filter(item => item !== val) : [...curr, val]
    );
  }

  isMobilePlotSubtypeSelected(val: string): boolean {
    return this.mobileSelectedPlotSubtypes().includes(val);
  }

  toggleMobilePlotSubtype(val: string): void {
    this.mobileSelectedPlotSubtypes.update(curr => {
      if (curr.includes(val)) {
        return curr.length > 1 ? curr.filter(item => item !== val) : curr;
      }
      return [...curr, val];
    });
    if (val === 'Commercial Plot') {
      this.setMobileCategory('commercial');
    }
  }

  setMobileCategory(cat: 'plots' | 'commercial' | 'agricultural'): void {
    this.selectedMobileCategory.set(cat);
    if (cat === 'commercial') {
      this.selectedTypes.set(['Commercial Spaces']);
      this.propertyService.selectedPropertyType.set('Commercial Spaces');
      this.propertyService.setCategoryFilter('commercial');
      this.activeHeroTab.set('commercial');
    } else if (cat === 'agricultural') {
      this.selectedTypes.set(['Agricultural Lands']);
      this.propertyService.selectedPropertyType.set('Agricultural Lands');
      this.propertyService.setCategoryFilter('agricultural');
      this.activeHeroTab.set('agricultural');
    } else {
      this.selectedTypes.set(['Gated CMDA Plots']);
      this.propertyService.selectedPropertyType.set('Gated CMDA Plots');
      this.propertyService.setCategoryFilter('plots');
      this.activeHeroTab.set('buy');
    }
  }

  selectMobileBudget(budget: string): void {
    this.propertyService.selectedBudget.set(budget);
    this.isCustomBudgetActive.set(false);
    this.syncPresetToSlider(budget);
  }

  setMobileIntent(intent: 'investment' | 'ready'): void {
    if (this.selectedMobileIntent() === intent) {
      this.selectedMobileIntent.set('all');
      this.selectedStatus.set('all');
    } else {
      this.selectedMobileIntent.set(intent);
      this.selectedStatus.set(intent);
    }
  }

  executeMobileGuidedSearch(): void {
    const typed = this.mobileSearchInputText().trim();
    if (typed && this.mobileSelectedLocalities().length < 3) {
      this.addMobileLocalityChip(typed);
    }
    const chips = this.mobileSelectedLocalities();
    if (chips.length > 0) {
      this.isHeroInputManuallyAdjusted.set(true);
      this.propertyService.searchQuery.set(chips[0]);
    }
    this.closeMobileQuestionnaire();
    this.executeSearch();
  }

  openLocationSuggest(): void {
    this.refreshUserSearchHistory();
    const dist = this.locationService.selectedDistrict();
    if (this.isHeroAutoListingMode()) {
      this.googlePlacesList.set([]);
    }
    if (dist) {
      this.propertyService.fetchSuggestions('', dist).subscribe(res => {
        this.districtSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
      });
    } else if (this.userSearchHistory().length === 0) {
      this.propertyService.fetchSuggestions('', '').subscribe(res => {
        this.popularSuggestions.set((res || []).filter((r: any) => r.type !== 'developer'));
      });
    }
    this.isLocationSuggestOpen.set(true);
    this.isTypeDropdownOpen.set(false);
    this.isBudgetDropdownOpen.set(false);
  }

  selectLocation(loc: LocationSuggestion): void {
    const q = loc.query || loc.name;
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.recordUserSearchHistory({
      label: loc.name,
      sub: `${loc.sub} • ${loc.city}`,
      type: 'corridor',
      query: q
    });
    this.refreshUserSearchHistory();
    this.propertyService.searchQuery.set(q);
    this.isLocationSuggestOpen.set(false);
    this.executeSearch();
  }

  selectGooglePlace(place: any): void {
    const text = place.label || place.query || place.fullText;
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.recordUserSearchHistory({
      label: place.label || text,
      sub: place.sub || 'Google Place',
      type: 'google_place',
      query: text
    });
    this.refreshUserSearchHistory();
    this.propertyService.searchQuery.set(text);
    this.isLocationSuggestOpen.set(false);
    this.executeSearch();
  }

  clearSearchInput(): void {
    this.isHeroInputManuallyAdjusted.set(true);
    this.propertyService.searchQuery.set('');
    this.googlePlacesList.set([]);
  }

  private heroDebounceTimer: any = null;

  onSearchInput(event: Event): void {
    this.isHeroInputManuallyAdjusted.set(true);
    const val = (event.target as HTMLInputElement).value;
    this.propertyService.searchQuery.set(val);
    this.isLocationSuggestOpen.set(true);

    if (this.heroDebounceTimer) {
      clearTimeout(this.heroDebounceTimer);
    }
    this.heroDebounceTimer = setTimeout(() => {
      const trimmed = val.trim();
      if (trimmed.length >= 2) {
        this.propertyService.fetchGooglePlaces(trimmed).subscribe(places => {
          this.googlePlacesList.set(places || []);
        });
        this.propertyService.loadPropertiesFromApi({
          q: trimmed,
          limit: 10,
          append: false
        });
      } else {
        this.googlePlacesList.set([]);
      }
    }, 280);
  }

  // Voice Search (Speech Recognition)
  startVoiceSearch(): void {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      this.notificationService.show({
        type: 'info',
        title: 'Voice Search',
        message: 'Speech recognition is not supported in this browser. Please type your search.',
        icon: 'mic_off'
      });
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      this.isListening.set(true);

      recognition.onstart = () => {
        this.notificationService.show({
          type: 'info',
          title: 'Listening...',
          message: 'Speak now (e.g. "Beach plots in Chennai" or "Villas in Bengaluru")',
          icon: 'mic'
        });
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        this.propertyService.searchQuery.set(transcript);
        this.isListening.set(false);
        this.notificationService.show({
          type: 'success',
          title: 'Voice Captured',
          message: `Searching for: "${transcript}"`,
          icon: 'mic'
        });
        this.executeSearch();
      };

      recognition.onerror = () => {
        this.isListening.set(false);
      };

      recognition.onend = () => {
        this.isListening.set(false);
      };

      recognition.start();
    } catch {
      this.isListening.set(false);
    }
  }

  // Multi-Select Property Type Actions
  toggleTypeDropdown(): void {
    const next = !this.isTypeDropdownOpen();
    this.isTypeDropdownOpen.set(next);
    if (next) {
      this.isLocationSuggestOpen.set(false);
      this.isBudgetDropdownOpen.set(false);
    }
  }

  isTypeChecked(val: string): boolean {
    return this.selectedTypes().includes(val);
  }

  toggleTypeSelection(val: string): void {
    this.selectedTypes.update(current => {
      if (current.includes(val)) {
        if (current.length === 1) return current; // Keep at least one
        return current.filter(t => t !== val);
      } else {
        return [...current, val];
      }
    });
  }

  selectAllTypes(): void {
    this.selectedTypes.set(this.propertyTypes.map(t => t.value));
  }

  clearAllTypes(): void {
    this.selectedTypes.set(['Apartments & Flats']);
  }

  applyTypeDropdown(): void {
    this.isTypeDropdownOpen.set(false);
  }

  getSelectedTypeDisplay(): string {
    const types = this.selectedTypes();
    if (types.length === 0 || types.length === this.propertyTypes.length) {
      return 'All Property Types';
    }
    if (types.length === 1) {
      const found = this.propertyTypes.find(t => t.value === types[0]);
      return found ? found.label.split('/')[0].trim() : types[0];
    }
    const firstFound = this.propertyTypes.find(t => t.value === types[0]);
    const firstLabel = firstFound ? firstFound.label.split('/')[0].trim() : types[0];
    return `${firstLabel}`;
  }

  getSelectedTypeIcon(): string {
    const types = this.selectedTypes();
    if (types.length === 1) {
      const found = this.propertyTypes.find(t => t.value === types[0]);
      return found ? found.icon : 'apartment';
    }
    return 'category';
  }

  // Budget Actions
  toggleBudgetDropdown(): void {
    const next = !this.isBudgetDropdownOpen();
    this.isBudgetDropdownOpen.set(next);
    if (next) {
      this.isLocationSuggestOpen.set(false);
      this.isTypeDropdownOpen.set(false);
    }
  }

  formatBudgetInr(val: number): string {
    if (val <= 0) return '₹0';
    if (val >= 10000000) {
      const cr = val / 10000000;
      return Number.isInteger(cr) ? `₹${cr} Cr` : `₹${cr.toFixed(1)} Cr`;
    }
    const lk = val / 100000;
    return Number.isInteger(lk) ? `₹${lk}L` : `₹${lk.toFixed(1)}L`;
  }

  onMinSliderChange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    const max = this.customBudgetMax();
    const step = this.BUDGET_STEP;
    const newMin = Math.min(val, max - step);
    this.customBudgetMin.set(newMin);
    this.isCustomBudgetActive.set(true);
    this.syncCustomBudgetLabel();
  }

  onMaxSliderChange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    const min = this.customBudgetMin();
    const step = this.BUDGET_STEP;
    const newMax = Math.max(val, min + step);
    this.customBudgetMax.set(newMax);
    this.isCustomBudgetActive.set(true);
    this.syncCustomBudgetLabel();
  }

  private syncCustomBudgetLabel(): void {
    const minLabel = this.formatBudgetInr(this.customBudgetMin());
    const maxVal = this.customBudgetMax();
    const maxLabel = maxVal >= this.MAX_BUDGET_LIMIT ? this.formatBudgetInr(maxVal) + '+' : this.formatBudgetInr(maxVal);
    this.propertyService.selectedBudget.set(`${minLabel} – ${maxLabel}`);
  }

  selectBudget(val: string): void {
    this.propertyService.selectedBudget.set(val);
    this.isCustomBudgetActive.set(false);
    this.syncPresetToSlider(val);
    this.isBudgetDropdownOpen.set(false);
  }

  syncPresetToSlider(val: string): void {
    if (val === 'Select Budget' || val === 'Any Budget') {
      this.customBudgetMin.set(0);
      this.customBudgetMax.set(this.MAX_BUDGET_LIMIT);
    } else if (val.includes('< ₹50') || val === 'under-50l') {
      this.customBudgetMin.set(0);
      this.customBudgetMax.set(5000000);
    } else if (val.includes('50L – 1.5') || val.includes('50L – 1 Cr')) {
      this.customBudgetMin.set(5000000);
      this.customBudgetMax.set(15000000);
    } else if (val.includes('1.5 – 3.0') || val.includes('1 Cr – 2 Cr')) {
      this.customBudgetMin.set(15000000);
      this.customBudgetMax.set(30000000);
    } else if (val.includes('3.0 – 5.0') || val.includes('2 Cr – 5 Cr')) {
      this.customBudgetMin.set(30000000);
      this.customBudgetMax.set(50000000);
    } else if (val.includes('5.0 Cr+') || val.includes('5 Cr+')) {
      this.customBudgetMin.set(50000000);
      this.customBudgetMax.set(this.MAX_BUDGET_LIMIT);
    }
  }

  applyCustomBudget(): void {
    this.syncCustomBudgetLabel();
    this.isBudgetDropdownOpen.set(false);
  }

  resetBudget(): void {
    this.propertyService.selectedBudget.set('Select Budget');
    this.isCustomBudgetActive.set(false);
    this.customBudgetMin.set(0);
    this.customBudgetMax.set(this.MAX_BUDGET_LIMIT);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event?: MouseEvent): void {
    const target = event?.target as HTMLElement;
    if (target?.closest('.nb-mobile-search-page') || target?.closest('.segment-locality')) {
      return;
    }
    this.closeMobileQuestionnaire();
    this.isLocationSuggestOpen.set(false);
    this.isTypeDropdownOpen.set(false);
    this.isBudgetDropdownOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeMobileQuestionnaire();
    this.isLocationSuggestOpen.set(false);
    this.isTypeDropdownOpen.set(false);
    this.isBudgetDropdownOpen.set(false);
  }

  // Execute Search -> Navigates to /search with rich query parameters
  executeSearch(): void {
    this.closeMobileQuestionnaire();
    const activeQ = this.propertyService.searchQuery().trim();
    const headerDist = this.locationService.selectedDistrict();
    const mobileChips = this.mobileSelectedLocalities();
    const isSyncedDistrictOnly = mobileChips.length === 0 && !this.isHeroInputManuallyAdjusted() && !!activeQ && activeQ.toLowerCase() === headerDist.toLowerCase();

    if (activeQ && !isSyncedDistrictOnly) {
      this.propertyService.recordUserSearchHistory({
        label: activeQ,
        sub: 'Home Search Keyword',
        type: 'locality',
        query: activeQ
      });
      this.refreshUserSearchHistory();
    }
    const rawBudget = this.propertyService.selectedBudget();
    let budgetParam: string | null = null;
    let minBudgetParam: number | null = null;
    let maxBudgetParam: number | null = null;

    if (this.isCustomBudgetActive()) {
      minBudgetParam = this.customBudgetMin();
      maxBudgetParam = this.customBudgetMax();
    } else {
      if (rawBudget.includes('< ₹50') || rawBudget.includes('25L')) budgetParam = 'under-50l';
      else if (rawBudget.includes('50L – 1.5') || rawBudget.includes('50L')) budgetParam = '50l-1cr';
      else if (rawBudget.includes('1.5 – 3.0')) budgetParam = '1.5cr-3cr';
      else if (rawBudget.includes('3.0 – 5.0')) budgetParam = '2cr-5cr';
      else if (rawBudget.includes('5.0 Cr+') || rawBudget.includes('10CR')) budgetParam = 'above-5cr';
    }

    const typesParam = this.selectedTypes().length > 0 ? this.selectedTypes().join(',') : null;

    const hubValue = mobileChips.length > 0
      ? mobileChips.join(', ')
      : (isSyncedDistrictOnly
        ? headerDist
        : (activeQ || (this.isHeroInputManuallyAdjusted() ? '' : headerDist)));
    const budgetLabel = (rawBudget && rawBudget !== 'Select Budget' && rawBudget !== 'Any Budget')
      ? rawBudget
      : (this.isCustomBudgetActive()
        ? `${this.formatBudgetInr(this.customBudgetMin())} – ${this.formatBudgetInr(this.customBudgetMax())}`
        : '');
    const assetLabel = this.selectedTypes().length > 0 ? this.selectedTypes().join(', ') : '';
    const titleLabel = this.selectedStatus() === 'ready'
      ? 'Ready to Register / Clear Patta'
      : 'Clear Title / Patta';

    this.propertyService.updateUserAcquisitionPreferences({
      targetHubCorridor: hubValue,
      targetBudget: budgetLabel,
      assetClassification: assetLabel,
      titleRequirement: titleLabel,
      reraVerification: 'TNRERA & DTCP Approved'
    });

    const localitiesParam = mobileChips.length > 0
      ? mobileChips.join(',')
      : (isSyncedDistrictOnly ? headerDist : null);

    this.router.navigate(['/search'], {
      queryParams: {
        q: mobileChips.length > 0 ? mobileChips[0] : (isSyncedDistrictOnly ? null : (activeQ || null)),
        district: headerDist || null,
        localities: localitiesParam,
        type: typesParam,
        budget: budgetParam,
        minBudget: minBudgetParam,
        maxBudget: maxBudgetParam,
        status: this.selectedStatus() !== 'all' ? this.selectedStatus() : null,
        ready: this.selectedStatus() === 'ready' ? 'true' : null
      }
    });
  }
}
