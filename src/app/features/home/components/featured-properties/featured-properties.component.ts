import { Component, inject, signal, computed, HostListener, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { PropertyService } from '../../../../core/services/property.service';
import { LocationService } from '../../../../core/services/location.service';
import { PropertyCardComponent } from '../property-card/property-card.component';

@Component({
  selector: 'app-featured-properties',
  standalone: true,
  imports: [CommonModule, RouterModule, PropertyCardComponent],
  template: `
    <section class="max-w-content featured-section" id="featured-section">
      <!-- Section Header -->
      <div class="section-header-row">
        <div class="header-left">
          <h2 class="section-title">Featured Properties</h2>
          <div class="header-spectrum-rule" aria-hidden="true"></div>
          <p class="section-subtitle">
            Audited legal titles, genuine owner contacts, and verified site dimensions {{ locationService.selectedDistrict() ? ('in ' + locationService.selectedDistrict()) : 'across All Districts & Regions' }}.
          </p>
        </div>
        <div class="header-right">
          <span class="meta-count">Showing {{ displayedProperties().length }} of {{ propertyService.totalApiProperties() || displayedProperties().length }}</span>
          <a class="meta-link" routerLink="/search" [queryParams]="getSearchQueryParams()">
            <span>Search all properties</span>
            <span class="material-symbols-outlined link-arrow">arrow_forward</span>
          </a>
        </div>
      </div>

      <!-- Minimalist Filter Pills Bar -->
      <div class="filter-pills-bar">
        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'all'"
          (click)="setCategory('all')">
          <span>All Properties</span>
        </button>

        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'plots'"
          (click)="setCategory('plots')">
          <span>New Plot Projects</span>
        </button>

        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'resale_plots'"
          (click)="setCategory('resale_plots')">
          <span>Resale Plots</span>
        </button>

        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'apartments'"
          (click)="setCategory('apartments')">
          <span>Apartments</span>
        </button>

        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'resale_flats'"
          (click)="setCategory('resale_flats')">
          <span>Resale Flats</span>
        </button>

        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'villas'"
          (click)="setCategory('villas')">
          <span>Villas &amp; Penthouses</span>
        </button>

        <button 
          type="button" 
          class="filter-chip"
          [class.active]="propertyService.activeCategoryFilter() === 'commercial'"
          (click)="setCategory('commercial')">
          <span>Commercial</span>
        </button>

        @if (propertyService.hasAgriculturalProperties()) {
          <button 
            type="button" 
            class="filter-chip"
            [class.active]="propertyService.activeCategoryFilter() === 'agricultural'"
            (click)="setCategory('agricultural')">
            <span>Agriculture</span>
          </button>
        }
      </div>

      <!-- Properties Grid (Capped to 20 on Home Page) -->
      @if (displayedProperties().length > 0) {
        <div class="cards-grid">
          @for (prop of displayedProperties(); track prop.id) {
            <app-property-card [property]="prop" />
          }
        </div>

        <!-- Prominent Insist Banner Directing to Full Search Page -->
        <div class="search-insist-banner">
          <div class="insist-left">
            <div class="insist-badge">
              <span>Top 8 Highlights {{ locationService.selectedDistrict() ? ('in ' + locationService.selectedDistrict()) : 'Across All Districts & Regions' }}</span>
            </div>
            <h3 class="insist-title">Looking for specific localities, budgets, or plot directions?</h3>
            <p class="insist-desc">
              The Home page displays a curated sample of 8 featured properties {{ locationService.selectedDistrict() ? ('in ' + locationService.selectedDistrict()) : 'across All Districts & Regions' }}. Head to our comprehensive Search Engine to filter by price/sq.ft, DTCP/RERA sanctions, direction, and live satellite coordinates.
            </p>
          </div>
          <div class="insist-right">
            <a class="btn-insist-search" routerLink="/search" [queryParams]="getSearchQueryParams()">
              <span>Go to Advanced Search Page</span>
              <span class="material-symbols-outlined btn-arrow">arrow_forward</span>
            </a>
          </div>
        </div>
      } @else if (propertyService.isFetchingApi()) {
        <!-- Shimmer Skeleton Loading State (Prevents layout shift / jerk when querying API) -->
        <div class="cards-grid skeleton-cards-grid" aria-busy="true" aria-label="Loading featured properties">
          @for (sk of [1, 2, 3, 4, 5, 6, 7, 8]; track sk) {
            <div class="property-skeleton-card">
              <div class="skeleton-thumb shimmer-effect"></div>
              <div class="skeleton-body">
                <div class="skeleton-badge-line shimmer-effect"></div>
                <div class="skeleton-title-line shimmer-effect"></div>
                <div class="skeleton-sub-line shimmer-effect"></div>
                <div class="skeleton-price-line shimmer-effect"></div>
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="empty-results-box">
          <div class="empty-icon-wrap">
            <span class="material-symbols-outlined empty-icon">domain_disabled</span>
          </div>
          <h3 class="empty-title">No properties match your filter {{ locationService.selectedDistrict() ? ('in ' + locationService.selectedDistrict()) : 'across All Districts & Regions' }}</h3>
          <p class="empty-desc">
            Try adjusting your asset class filter or explore all verified plots across Tamil Nadu.
          </p>
          <div class="empty-actions-row">
            <button type="button" class="btn-reset-search" (click)="resetSearch()">
              <span class="material-symbols-outlined">restart_alt</span>
              <span>Reset Filters</span>
            </button>
            <button type="button" class="btn-action-all" (click)="loadAllTamilNadu()">
              <span class="material-symbols-outlined">explore</span>
              <span>View All Tamil Nadu Plots</span>
            </button>
          </div>
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .featured-section {
      width: 100%;
      padding-top: 1rem;
      padding-bottom: 2.5rem;
      background: #ffffff;
      box-sizing: border-box;
    }

    /* Section Header */
    .section-header-row {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding-bottom: 1.5rem;
      border-bottom: 1px solid #f4ede0;
    }
    @media (min-width: 768px) {
      .section-header-row {
        flex-direction: row;
        align-items: flex-end;
        justify-content: space-between;
      }
    }

    .header-left {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }

    .section-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #333333;
    }

    .badge-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #9a7118;
    }

    .section-title {
      font-size: 1rem;
      font-weight: 500;
      color: black;
      letter-spacing: -0.025em;
      margin: 0;
    }

    .header-spectrum-rule {
      height: 3.5px;
      width: 140px;
      border-radius: 2px;
      margin: 0;
      background: linear-gradient(
        90deg,
        #dc3522 0%, #dc3522 16.66%,
        #f59e0b 16.66%, #f59e0b 33.33%,
        #84cc16 33.33%, #84cc16 50%,
        #0ea5e9 50%, #0ea5e9 66.66%,
        #94a3b8 66.66%, #94a3b8 83.33%,
        #334155 83.33%, #334155 100%
      );
    }
    @media (min-width: 640px) {
      .section-title {
        font-size: 1rem;
      }
    }

    .section-subtitle {
      color: #333;
      font-size: 14px;
      margin: 0;
      line-height: 1.5;
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 1rem;
    }

    .meta-count {
      font-size: 13px;
      color: #333333;
      font-weight: 500;
      padding: 0.3rem 0.75rem;
      background: #faf6ee;
      border: 1px solid #ddd6d0;
      border-radius: 9999px;
    }

    .meta-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 13px;
      font-weight: 500;
      color: black;
      text-decoration: none;
      transition: color 0.15s ease;
      cursor: pointer;
    }

    .meta-link:hover {
      color: var(--brand-green, #c9a23f);
    }

    .link-arrow {
      font-size: 16px;
      transition: transform 0.15s ease;
    }

    .meta-link:hover .link-arrow {
      transform: translateX(3px);
    }

    /* Minimalist Filter Pills Bar */
    .filter-pills-bar {
      display: flex;
      align-items: center;
      overflow-x: auto;
      padding-top: 1.5rem;
      padding-bottom: 0.5rem;
      scrollbar-width: none;
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
    }
    .filter-pills-bar :last-child {
      border: none;
    }
    .filter-pills-bar::-webkit-scrollbar {
      display: none;
    }

    .filter-chip {
      display: inline-flex;
      align-items: center;
      padding: 0.45rem 1rem;
      font-size: 13px;
      font-weight: 500;
      color: #333333;
      background: #ffffff;
      border: none;
      border-right: 1px solid #ccc;
      border-radius: none !important;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: none;
      transition: all 0.15s ease;
    }

    .filter-chip:hover {
      background: var(--brand-teal);
      color: #ffffffff;
      border-color: #cbd5e1;
    }

    .filter-chip.active {
      background: var(--brand-teal);
      color: #ffffff;
      border-color: var(--brand-teal);
      font-weight: 600;
    }

    /* Properties Grid - 4 Columns */
    .cards-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: stretch;
      gap: 1.25rem;
      padding-top: 1.5rem;
      width: 100%;
      box-sizing: border-box;
    }
    @media (min-width: 600px) {
      .cards-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (min-width: 900px) {
      .cards-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
    @media (min-width: 1180px) {
      .cards-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 1.25rem;
      }
    }

    /* Shimmer Skeleton Cards */
    .property-skeleton-card {
      background: #ffffff;
      border: 1px solid #eee7dd !important;
      border-radius: 6px 20px 20px 20px !important;
      overflow: hidden !important;
      display: flex;
      flex-direction: column;
      pointer-events: none;
      user-select: none;
    }
    .skeleton-thumb {
      width: 100%;
      height: 180px;
      border-radius: 6px 20px 0 0 !important;
      overflow: hidden !important;
    }
    .shimmer-effect {
      position: relative !important;
      overflow: hidden !important;
      background: #f4eee6 !important;
    }
    .shimmer-effect::after {
      content: '' !important;
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      bottom: 0 !important;
      background: linear-gradient(
        90deg,
        rgba(255, 255, 255, 0) 0%,
        rgba(255, 255, 255, 0.9) 50%,
        rgba(255, 255, 255, 0) 100%
      ) !important;
      transform: translateX(-100%) !important;
      animation: homeShimmerSweep 1.5s cubic-bezier(0.4, 0, 0.2, 1) infinite !important;
      pointer-events: none !important;
    }
    @keyframes homeShimmerSweep {
      0% {
        transform: translateX(-100%);
      }
      100% {
        transform: translateX(100%);
      }
    }
    .skeleton-body {
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }
    .skeleton-badge-line {
      width: 35%;
      height: 14px;
      border-radius: 4px;
    }
    .skeleton-title-line {
      width: 80%;
      height: 18px;
      border-radius: 4px;
    }
    .skeleton-sub-line {
      width: 60%;
      height: 13px;
      border-radius: 4px;
    }
    .skeleton-price-line {
      width: 45%;
      height: 18px;
      border-radius: 4px;
      margin-top: 0.5rem;
    }

    /* Empty State */
    .empty-results-box {
      margin-top: 2rem;
      background: #fafafa;
      border: 1px dashed #ddd6d0;
      border-radius: 12px;
      padding: 3rem 1.5rem;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
    }

    .empty-icon-wrap {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: #f4ede0;
      color: #333333;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .empty-icon {
      font-size: 24px;
    }

    .empty-title {
      font-size: 1.1rem;
      font-weight: 600;
      color: #000000;
      margin: 0;
    }

    .empty-desc {
      font-size: 0.875rem;
      color: #333333;
      max-width: 26rem;
      margin: 0;
      line-height: 1.5;
    }

    .btn-reset-search {
      margin-top: 0.5rem;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.5rem 1rem;
      background: #0f172a;
      color: #ffffff;
      border: 1px solid #0f172a;
      border-radius: 8px;
      font-size: 0.85rem;
      font-weight: 500;
      cursor: pointer;
      box-shadow: none;
      transition: background 0.15s ease;
    }

    .btn-reset-search:hover {
      background: #1e293b;
    }

    .btn-reset-search .material-symbols-outlined {
      font-size: 16px;
    }

    /* Search Insist Banner (Directs user to Search page after 20 properties) */
    .search-insist-banner {
      margin-top: 2.25rem;
      background: var(--brand-teal);
      border-radius: 6px 20px 20px 20px !important;
      border: none;
      padding: 1.75rem 2rem;
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
      position: relative;
      overflow: hidden;
    }
    @media (min-width: 860px) {
      .search-insist-banner {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        padding: 2rem 2.5rem;
      }
    }

    .search-insist-banner::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: linear-gradient(
        90deg,
        #dc3522 0%, #dc3522 16.66%,
        #f59e0b 16.66%, #f59e0b 33.33%,
        #84cc16 33.33%, #84cc16 50%,
        #0ea5e9 50%, #0ea5e9 66.66%,
        #94a3b8 66.66%, #94a3b8 83.33%,
        #334155 83.33%, #334155 100%
      );
    }

    .insist-left {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-width: 44rem;
    }

    .insist-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      color: var(--brand-booked);
      width: fit-content;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      
    }

    .insist-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #9a7118;
      box-shadow: 0 0 8px rgba(61, 43, 31, 0.7);
    }

    .insist-title {
      font-size: 1rem;
      font-weight: 500;
      color: #ffffff;
      margin: 0;
      letter-spacing: -0.015em;
      line-height: 1.35;
    }
    @media (min-width: 640px) {
      .insist-title {
        font-size: 1rem;
      }
    }

    .insist-desc {
      font-size: 12px;
      color: #cbd5e1;
      margin: 0;
      line-height: 1.7;
    }

    .insist-right {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      flex-shrink: 0;
    }
    @media (min-width: 860px) {
      .insist-right {
        align-items: flex-end;
      }
    }

    .btn-insist-search {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      background: #ffffff;
      color: #3d2b1f;
      font-size: 14px;
      font-weight: 600;
      padding: 0.55rem 1.2rem;
      border-radius: 6px 14px 14px 14px;
      text-decoration: none;
      white-space: nowrap;
    }
    .btn-insist-search .btn-arrow {
      font-size: 18px;
      transition: transform 0.2s ease;
    }
    .btn-insist-search:hover .btn-arrow {
      transform: translateX(3px);
    }

    .insist-subtext {
      font-size: 11px;
      color: #94a3b8;
    }

    .empty-actions-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      margin-top: 1.25rem;
      flex-wrap: wrap;
    }

    .btn-action-all {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 16px;
      background: #faf6ee;
      color: #333333;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;

      &:hover {
        background: #f4ede0;
        color: #000000;
      }

      .material-symbols-outlined {
        font-size: 17px;
      }
    }
  `]
})
export class FeaturedPropertiesComponent {
  readonly propertyService = inject(PropertyService);
  readonly locationService = inject(LocationService);

  readonly isAllTamilNaduView = signal<boolean>(false);
  private lastDistrictRev = -1;

  // Strictly capped to at most 12 properties on the Home page
  readonly displayedProperties = computed(() => {
    return this.propertyService.properties().slice(0, 12);
  });

  constructor() {
    // Automatically query and refresh properties whenever the selected district or category filter changes
    effect(() => {
      const district = this.locationService.selectedDistrict();
      const rev = this.locationService.districtChangeRevision();
      const cat = this.propertyService.activeCategoryFilter();

      // If district changed via GPS or manual switch, reset "All Tamil Nadu" view so the detected district loads
      if (this.lastDistrictRev !== -1 && rev !== this.lastDistrictRev) {
        this.isAllTamilNaduView.set(false);
      }
      this.lastDistrictRev = rev;

      const isAll = this.isAllTamilNaduView();

      this.propertyService.loadPropertiesFromApi({
        offset: 0,
        limit: 12,
        append: false,
        district: isAll ? undefined : (district && district !== 'all' ? district : undefined),
        propertyType: cat !== 'all' ? cat : undefined
      });
    });
  }

  getSearchQueryParams(): Record<string, string> {
    const params: Record<string, string> = {};
    const district = this.locationService.selectedDistrict();
    if (!this.isAllTamilNaduView() && district && district !== 'all') {
      params['district'] = district;
    }
    const cat = this.propertyService.activeCategoryFilter();
    if (cat && cat !== 'all') {
      const typeMap: Record<string, string> = {
        plots: 'Gated CMDA Plots',
        resale_plots: 'Resale Plots',
        apartments: 'Apartments & Flats',
        resale_flats: 'Resale Flats',
        commercial: 'Commercial Spaces',
        agricultural: 'Agricultural Lands'
      };
      params['type'] = typeMap[cat] || cat;
    }
    return params;
  }

  setCategory(cat: string): void {
    this.propertyService.setCategoryFilter(cat);
  }

  loadAllTamilNadu(): void {
    this.isAllTamilNaduView.set(true);
    this.propertyService.loadPropertiesFromApi({
      offset: 0,
      limit: 8,
      append: false,
      propertyType: this.propertyService.activeCategoryFilter() !== 'all' ? this.propertyService.activeCategoryFilter() : undefined
    });
  }

  resetSearch(): void {
    this.isAllTamilNaduView.set(false);
    this.propertyService.searchQuery.set('');
    this.setCategory('all');
  }
}
