import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CompareService, SpecImpact, parseNumericPrice, parseNumericRate, formatPriceLakhsOrCrores } from '../../../../core/services/compare.service';
import { CompareReportPdfService } from '../../../../core/services/compare-report-pdf.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PropertyService } from '../../../../core/services/property.service';
import { Property } from '../../../../core/models/property.model';
import { formatPriceIndian } from '../../../../core/utils/price-helper';

interface FactRow {
  label: string;
  values: [string, string, string];
  impacts: [SpecImpact, SpecImpact, SpecImpact];
  impactLabels: [string, string, string];
  isDifferent: boolean;
}

interface TextCompareRow {
  label: string;
  values: [string, string, string];
}

@Component({
  selector: 'app-property-compare-modal',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    @if (compareService.isCompareModalOpen()) {
      <div class="compare-backdrop" (click)="onBackdropClick($event)">
        <div class="compare-modal-card" role="dialog" aria-modal="true" aria-labelledby="compare-modal-title">

          <!-- 1. STICKY TOP HEADER -->
          <header class="cmp-header">
            <div class="cmp-header-left">
              <div class="cmp-title-row">
                <h2 id="compare-modal-title" class="cmp-title">{{ dynamicHeaderTitle() }}</h2>
                @if (!compareService.isAdminContext()) {
                  <span class="cmp-quota-chip">
                    {{ compareService.activePlanName() }} &bull; {{ compareService.comparisonsUsed() }}/{{ compareService.comparisonLimit() }} Used
                  </span>
                }
              </div>
            </div>

            <div class="cmp-header-controls">
              <label class="cmp-diff-toggle" title="Show only differing rows">
                <input
                  type="checkbox"
                  [checked]="compareService.showOnlyDifferences()"
                  (change)="compareService.toggleShowOnlyDifferences()" />
                <span class="cmp-toggle-track"></span>
                <span class="cmp-toggle-text">Differences Only</span>
              </label>

              <button type="button" class="cmp-btn-close" (click)="compareService.closeCompare()" aria-label="Close comparison">
                <span class="material-symbols-outlined">close</span>
              </button>
            </div>
          </header>

          <!-- SCROLLABLE EDITORIAL BODY -->
          <div class="cmp-scroll-body">

            <!-- 2. 3-COLUMN PROJECT HERO STRIP -->
            <section class="cmp-section cmp-hero-section">
              <div class="cmp-projects-grid">
                @for (slot of compareService.propertySlots(); track $index) {
                  @if (slot; as prop) {
                    <article class="cmp-proj-col">
                      <div class="cmp-proj-top">
                        <span class="cmp-slot-label">PROJECT 0{{ $index + 1 }}</span>
                        <button type="button" class="cmp-remove-link" (click)="compareService.removeProperty(prop.id)">
                          <span class="material-symbols-outlined">close</span>
                          <span>Remove</span>
                        </button>
                      </div>

                      <div class="cmp-proj-photo-wrap" [routerLink]="['/property', prop.id]" (click)="compareService.closeCompare()">
                        <img [src]="prop.imageUrl" [alt]="prop.projectName || prop.title" (error)="onImgError($event)" class="cmp-proj-photo" loading="lazy" />
                      </div>

                      <h3 class="cmp-proj-title">
                        <a [routerLink]="['/property', prop.id]" (click)="compareService.closeCompare()">
                          {{ prop.projectName || prop.title }}
                        </a>
                      </h3>

                      <p class="cmp-proj-loc">{{ prop.locality }}, {{ prop.city }}</p>

                      <!-- Split Price Range | Sq.ft Bar -->
                      <div class="cmp-split-price-bar">
                        <div class="cmp-sp-left">
                          <span class="cmp-sp-lbl">PRICE RANGE</span>
                          <span class="cmp-sp-val">{{ formatPriceIndian(prop.price) }}</span>
                        </div>
                        <div class="cmp-sp-right">
                          <span class="cmp-sp-lbl">SQ.FT</span>
                          <span class="cmp-sp-val">{{ prop.pricePerSqFt || '—' }}</span>
                        </div>
                      </div>

                      <p class="cmp-proj-status">
                        <span class="cmp-status-lbl">Status:</span>
                        <span>{{ prop.projectStatus || prop.project_status || prop.status || 'Ready to Move' }}</span>
                      </p>

                      <div class="cmp-proj-actions">
                        <a [routerLink]="['/property', prop.id]" (click)="compareService.closeCompare()" class="cmp-btn-primary">
                          <span>View Project</span>
                          <span class="material-symbols-outlined">arrow_forward</span>
                        </a>
                      </div>
                    </article>
                  } @else {
                    <div class="cmp-proj-col cmp-proj-empty">
                      @if (activePickerSlot() === $index) {
                        <div class="cmp-picker-panel" (click)="$event.stopPropagation()">
                          <div class="cmp-picker-head">
                            <span class="cmp-slot-label">ADD TO SLOT 0{{ $index + 1 }}</span>
                            <button type="button" class="cmp-remove-link" (click)="closeSlotPicker()">Cancel</button>
                          </div>

                          <div class="cmp-picker-search-wrap">
                            <span class="material-symbols-outlined">search</span>
                            <input
                              type="text"
                              class="cmp-picker-input"
                              placeholder="Search project, locality..."
                              [value]="pickerQuery()"
                              (input)="pickerQuery.set($any($event.target).value)" />
                          </div>

                          <div class="cmp-picker-list">
                            @for (cand of availableProjects(); track cand.id) {
                              <button type="button" class="cmp-picker-item" (click)="pickProjectForSlot(cand)">
                                <img [src]="cand.imageUrl" [alt]="cand.title" (error)="onImgError($event)" class="cmp-picker-thumb" />
                                <div class="cmp-picker-info">
                                  <span class="cmp-picker-name">{{ cand.projectName || cand.title }}</span>
                                  <span class="cmp-picker-sub">{{ cand.locality }} &bull; {{ formatPriceIndian(cand.price) }}</span>
                                </div>
                                <span class="material-symbols-outlined cmp-picker-add-ic">add_circle</span>
                              </button>
                            } @empty {
                              <p class="cmp-picker-empty">No matching projects loaded.</p>
                            }
                          </div>

                          <button type="button" class="cmp-btn-outline cmp-picker-browse" (click)="compareService.closeCompare()">
                            <span>Browse All Projects</span>
                          </button>
                        </div>
                      } @else {
                        <button type="button" class="cmp-empty-trigger" (click)="openSlotPicker($index)">
                          <span class="cmp-empty-plus">
                            <span class="material-symbols-outlined">add</span>
                          </span>
                          <span class="cmp-empty-title">Add a Project</span>
                          <span class="cmp-empty-sub">Click to pick a project for Slot 0{{ $index + 1 }}</span>
                        </button>
                      }
                    </div>
                  }
                }
              </div>
            </section>

            <!-- 3. FACTS IN ONE PLACE -->
            <section class="cmp-section">
              <div class="cmp-section-head">
                <div>
                  <span class="cmp-eyebrow">OVERVIEW MATRIX</span>
                  <h3 class="cmp-heading">Facts In One Place</h3>
                </div>
                <div class="cmp-legend-row">
                  <span class="cmp-legend-item"><span class="cmp-dot is-best"></span>Better Value</span>
                  <span class="cmp-legend-item"><span class="cmp-dot is-warn"></span>Higher Cost / Trade-off</span>
                  <span class="cmp-legend-item"><span class="cmp-dot is-diff"></span>Differs</span>
                </div>
              </div>

              <div class="cmp-table-wrap">
                <table class="cmp-table">
                  <thead>
                    <tr>
                      <th class="cmp-th-spec">Fact</th>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <th class="cmp-th-proj">
                          @if (slot; as p) {
                            <span>{{ p.projectName || p.title }}</span>
                          } @else {
                            <button type="button" class="cmp-th-add-btn" (click)="openSlotPicker($index)">+ Add Project</button>
                          }
                        </th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of filteredFactRows(); track row.label) {
                      <tr [class.is-diff]="row.isDifferent" [class.is-same]="!row.isDifferent">
                        <td class="cmp-td-label">
                          <div class="cmp-label-wrap">
                            <span class="cmp-spec-name">{{ row.label }}</span>
                            @if (row.isDifferent) {
                              <span class="cmp-diff-pill">Diff</span>
                            }
                          </div>
                        </td>
                        @for (val of row.values; track $index) {
                          <td
                            class="cmp-td-val"
                            [class.impact-best]="row.impacts[$index] === 'best'"
                            [class.impact-warn]="row.impacts[$index] === 'warn'"
                            [class.impact-diff]="row.impacts[$index] === 'diff'">
                            <div class="cmp-val-text">{{ val }}</div>
                            @if (row.impactLabels[$index]) {
                              <span
                                class="cmp-impact-tag"
                                [class.is-best]="row.impacts[$index] === 'best'"
                                [class.is-warn]="row.impacts[$index] === 'warn'">
                                {{ row.impactLabels[$index] }}
                              </span>
                            }
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 4. DOWNLOAD REPORT BANNER (WATERMARKED PDF) -->
            <section class="cmp-section cmp-banner-section">
              <div class="cmp-report-strip">
                <button type="button" class="cmp-report-btn-box" (click)="downloadComparisonReport()" [disabled]="isDownloadingReport()">
                  <span class="material-symbols-outlined">download</span>
                  <div>
                    <div class="cmp-report-btn-title">{{ isDownloadingReport() ? 'Generating PDF...' : 'Download Report' }}</div>
                  </div>
                </button>
                <p class="cmp-report-desc">
                  Comparison report covering <strong>Price, Amenities &amp; Developer</strong> — perfect for sharing with family, friends and relatives.
                </p>
              </div>
            </section>

            <!-- 5. UNIT DETAILS (FACING FILTER + FLOOR PLAN DROPDOWN + DYNAMIC AREA & PRICE) -->
            <section class="cmp-section">
              <div class="cmp-section-head">
                <div>
                  <span class="cmp-eyebrow">PLOT CONFIGURATIONS</span>
                  <h3 class="cmp-heading">Unit Details</h3>
                </div>
                <div class="cmp-facing-tabs" role="tablist" aria-label="Filter by plot facing">
                  @for (tab of facingTabs; track tab) {
                    <button
                      type="button"
                      class="cmp-facing-tab"
                      [class.active]="selectedFacingFilter() === tab"
                      (click)="selectedFacingFilter.set(tab)">
                      {{ tab }}
                    </button>
                  }
                </div>
              </div>

              <div class="cmp-table-wrap">
                <table class="cmp-table">
                  <thead>
                    <tr>
                      <th class="cmp-th-spec">Unit Spec</th>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <th class="cmp-th-proj">{{ slot ? (slot.projectName || slot.title) : ('Project 0' + ($index + 1)) }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    <!-- Floor Plan Selector -->
                    <tr>
                      <td class="cmp-td-label"><span class="cmp-spec-name">Floor Plan</span></td>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <td class="cmp-td-val">
                          @if (slot; as p) {
                            <select
                              class="cmp-size-select"
                              [attr.aria-label]="'Select plot size for ' + (p.projectName || p.title)"
                              [value]="getSelectedPlotSize($index)"
                              (change)="setSelectedPlotSize($index, $any($event.target).value)">
                              @for (sz of getPlotSizeOptions(p); track sz) {
                                <option [value]="sz">{{ sz | number:'1.0-0' }} sq.ft</option>
                              }
                            </select>
                          } @else {
                            <span class="cmp-muted">—</span>
                          }
                        </td>
                      }
                    </tr>

                    <!-- Area -->
                    <tr>
                      <td class="cmp-td-label"><span class="cmp-spec-name">Area</span></td>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <td class="cmp-td-val">
                          @if (slot; as p) {
                            <div class="cmp-val-text">{{ getSelectedPlotSize($index) | number:'1.0-0' }} sq.ft</div>
                            <div class="cmp-sub-note">
                              {{ getCentsText(getSelectedPlotSize($index)) }}
                              @if (selectedFacingFilter() !== 'All') {
                                &bull; {{ getFacingNote(p) }}
                              }
                            </div>
                          } @else {
                            <span class="cmp-muted">—</span>
                          }
                        </td>
                      }
                    </tr>

                    <!-- Price (Acc. to sq.ft selected) -->
                    <tr>
                      <td class="cmp-td-label">
                        <span class="cmp-spec-name">Price</span>
                        <div class="cmp-sub-note">Acc. to sq.ft selected</div>
                      </td>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <td
                          class="cmp-td-val"
                          [class.impact-best]="unitPriceImpacts()[$index] === 'best'"
                          [class.impact-warn]="unitPriceImpacts()[$index] === 'warn'">
                          @if (slot) {
                            <div class="cmp-val-text">{{ getComputedUnitPriceText($index) }}</div>
                            @if (unitPriceImpacts()[$index] === 'best') {
                              <span class="cmp-impact-tag is-best">Lowest for selected size</span>
                            } @else if (unitPriceImpacts()[$index] === 'warn') {
                              <span class="cmp-impact-tag is-warn">Highest for selected size</span>
                            }
                          } @else {
                            <span class="cmp-muted">—</span>
                          }
                        </td>
                      }
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 6. AMENITIES -->
            <section class="cmp-section">
              <div class="cmp-section-head">
                <div>
                  <span class="cmp-eyebrow">INFRASTRUCTURE &amp; LIFESTYLE</span>
                  <h3 class="cmp-heading">Amenities</h3>
                </div>
              </div>

              <div class="cmp-table-wrap">
                <table class="cmp-table">
                  <thead>
                    <tr>
                      <th class="cmp-th-spec">Feature</th>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <th class="cmp-th-proj">{{ slot ? (slot.projectName || slot.title) : ('Project 0' + ($index + 1)) }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td class="cmp-td-label"><span class="cmp-spec-name">Total</span></td>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <td
                          class="cmp-td-val"
                          [class.impact-best]="amenityTotalImpacts()[$index] === 'best'"
                          [class.impact-warn]="amenityTotalImpacts()[$index] === 'warn'">
                          @if (slot; as p) {
                            <div class="cmp-val-text">{{ getAmenitiesList(p).length }} Amenities</div>
                          } @else {
                            <span class="cmp-muted">—</span>
                          }
                        </td>
                      }
                    </tr>

                    <tr>
                      <td class="cmp-td-label"><span class="cmp-spec-name">Open Space</span></td>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <td class="cmp-td-val">
                          @if (slot; as p) {
                            <div class="cmp-val-text">{{ p.parks || '35% – 50% OSR / Open Space' }}</div>
                          } @else {
                            <span class="cmp-muted">—</span>
                          }
                        </td>
                      }
                    </tr>

                    <tr>
                      <td class="cmp-td-label"><span class="cmp-spec-name">Amenities</span></td>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <td class="cmp-td-val">
                          @if (slot; as p) {
                            <ul class="cmp-amenities-list">
                              @for (am of getAmenitiesList(p); track am) {
                                <li class="cmp-amenity-item">{{ am }}</li>
                              }
                            </ul>
                          } @else {
                            <span class="cmp-muted">—</span>
                          }
                        </td>
                      }
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 7. SEE IT IN PERSON — COORDINATED SITE VISIT BANNER -->
            <section class="cmp-section cmp-sv-banner-section">
              <div class="cmp-sv-banner-card">
                <div class="cmp-sv-person-wrap" aria-hidden="true">
                  <img src="assets/site-visit-coordinator.png" alt="" class="cmp-sv-person-img" loading="lazy" />
                </div>

                <div class="cmp-sv-content">
                  <span class="cmp-sv-eyebrow">SEE IT IN PERSON</span>
                  <h3 class="cmp-sv-title">Schedule Site Visit in One Go for Comparing Projects</h3>
                  <p class="cmp-sv-sub">Our team coordinates Transport, Timing &amp; Developer Site Person</p>
                  <div class="cmp-sv-chips">
                    <span class="cmp-sv-chip">
                      <span class="material-symbols-outlined">directions_car</span>
                      <span>Pickup &amp; Drop</span>
                    </span>
                    <span class="cmp-sv-chip">
                      <span class="material-symbols-outlined">schedule</span>
                      <span>Flexible Timing</span>
                    </span>
                    <span class="cmp-sv-chip">
                      <span class="material-symbols-outlined">engineering</span>
                      <span>Direct Site Engineer</span>
                    </span>
                  </div>
                </div>

                <div class="cmp-sv-cta-col">
                  <a [href]="siteVisitWhatsAppUrl" target="_blank" rel="noopener" class="cmp-sv-wa-btn">
                    <svg class="cmp-wa-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.453 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-.984-.328-1.688-.641-2.969-1.281-4.906-4.266-5.047-4.453-.141-.188-1.203-1.609-1.203-3.063s.766-2.172 1.031-2.469c.266-.297.578-.375.781-.375h.563c.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.422-.469.563-.156.156-.328.328-.141.656.188.328.844 1.391 1.813 2.25 1.25 1.109 2.297 1.453 2.625 1.609.328.156.516.125.703-.094.188-.219.813-.953 1.031-1.281.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.359.078.125.078.734-.172 1.438z"/>
                    </svg>
                    <span>Schedule Site Visit</span>
                  </a>
                  <span class="cmp-sv-wa-note">
                    <span class="cmp-green-dot" aria-hidden="true"></span>
                    <span>via WhatsApp</span>
                  </span>
                </div>
              </div>
            </section>

            <!-- 8. LOCATION, CONNECTIVITY & NEIGHBOURHOOD -->
            <section class="cmp-section">
              <div class="cmp-section-head">
                <div>
                  <span class="cmp-eyebrow">SURROUNDINGS &amp; ACCESS</span>
                  <h3 class="cmp-heading">Location, Connectivity &amp; Neighbourhood</h3>
                </div>
              </div>

              <div class="cmp-table-wrap">
                <table class="cmp-table">
                  <thead>
                    <tr>
                      <th class="cmp-th-spec">Landmark / Access</th>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <th class="cmp-th-proj">{{ slot ? (slot.projectName || slot.title) : ('Project 0' + ($index + 1)) }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of connectivityRows(); track row.label) {
                      <tr>
                        <td class="cmp-td-label"><span class="cmp-spec-name">{{ row.label }}</span></td>
                        @for (val of row.values; track $index) {
                          <td class="cmp-td-val">
                            <div class="cmp-val-text">{{ val }}</div>
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 9. TALK TO FIND A PLOT EXPERT — INTERACTIVE WHATSAPP WIDGET -->
            <section class="cmp-section cmp-expert-banner-section">
              <div class="cmp-expert-split">
                <div class="cmp-expert-copy">
                  <span class="cmp-expert-eyebrow">TALK TO FIND A PLOT EXPERT</span>
                  <h3 class="cmp-expert-title">Not Sure Which One Fits You Best?</h3>
                  <p class="cmp-expert-sub">Valuable free 15 mins call with Find a Plot Expert to walk through the projects</p>
                  <div class="cmp-expert-trust-row">
                    <span class="cmp-expert-trust-pill">Free 15-Min Call</span>
                    <span class="cmp-expert-trust-pill">Unbiased Guidance</span>
                    <span class="cmp-expert-trust-pill">No Spam</span>
                  </div>
                </div>

                <div class="cmp-wa-stage">
                  <div class="cmp-wa-widget">
                    <div class="cmp-wa-header">
                      <div class="cmp-wa-avatar-wrap">
                        <img src="assets/site-visit-coordinator.png" alt="Find a Plot Expert" class="cmp-wa-avatar" loading="lazy" />
                        <span class="cmp-wa-online-dot" aria-hidden="true"></span>
                      </div>
                      <div class="cmp-wa-header-info">
                        <div class="cmp-wa-name">Find a Plot Expert</div>
                        <div class="cmp-wa-status">Typically replies within minutes</div>
                      </div>
                      <svg class="cmp-wa-brand-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.453 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-.984-.328-1.688-.641-2.969-1.281-4.906-4.266-5.047-4.453-.141-.188-1.203-1.609-1.203-3.063s.766-2.172 1.031-2.469c.266-.297.578-.375.781-.375h.563c.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.422-.469.563-.156.156-.328.328-.141.656.188.328.844 1.391 1.813 2.25 1.25 1.109 2.297 1.453 2.625 1.609.328.156.516.125.703-.094.188-.219.813-.953 1.031-1.281.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.359.078.125.078.734-.172 1.438z"/>
                      </svg>
                    </div>

                    <div class="cmp-wa-body">
                      <div class="cmp-wa-bubble">
                        <p class="cmp-wa-bubble-hi">Hi there! 👋</p>
                        <p class="cmp-wa-bubble-text">Not sure which plot fits you best? Pick a quick option below or type your message for a free 15-min walkthrough of your compared projects.</p>
                        <span class="cmp-wa-bubble-time">Just now</span>
                      </div>

                      <div class="cmp-wa-quick-list">
                        @for (qr of expertQuickReplies; track qr) {
                          <button
                            type="button"
                            class="cmp-wa-quick-pill"
                            [class.active]="expertWaMessage() === qr"
                            (click)="selectExpertQuickReply(qr)">
                            {{ qr }}
                          </button>
                        }
                      </div>
                    </div>

                    <div class="cmp-wa-composer">
                      <svg class="cmp-wa-composer-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                        <circle cx="12" cy="12" r="9.5"/>
                        <path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2" stroke-linecap="round"/>
                        <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/>
                        <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>
                      </svg>
                      <input
                        type="text"
                        class="cmp-wa-input"
                        aria-label="WhatsApp message to Find a Plot Expert"
                        placeholder="Type your message..."
                        [value]="expertWaMessage()"
                        (input)="expertWaMessage.set($any($event.target).value)"
                        (keydown.enter)="sendExpertWhatsAppMessage()" />
                      <button
                        type="button"
                        class="cmp-wa-send-btn"
                        (click)="sendExpertWhatsAppMessage()"
                        aria-label="Send message on WhatsApp">
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M3.4 20.4l17.45-7.48a1 1 0 000-1.84L3.4 3.6a.993.993 0 00-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z"/>
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- 10. ABOUT DEVELOPER -->
            <section class="cmp-section">
              <div class="cmp-section-head">
                <div>
                  <span class="cmp-eyebrow">PROMOTER TRACK RECORD</span>
                  <h3 class="cmp-heading">About Developer</h3>
                </div>
              </div>

              <div class="cmp-table-wrap">
                <table class="cmp-table">
                  <thead>
                    <tr>
                      <th class="cmp-th-spec">Credential</th>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <th class="cmp-th-proj">{{ slot ? (slot.projectName || slot.title) : ('Project 0' + ($index + 1)) }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of developerRows(); track row.label) {
                      <tr>
                        <td class="cmp-td-label"><span class="cmp-spec-name">{{ row.label }}</span></td>
                        @for (val of row.values; track $index) {
                          <td class="cmp-td-val"><div class="cmp-val-text">{{ val }}</div></td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 11. ONE ENQUIRY, ALL COMPARED PROJECTS -->
            <section class="cmp-section cmp-one-enquiry-section">
              <div class="cmp-one-enquiry-strip">
                <div class="cmp-oe-icon-wrap" aria-hidden="true">
                  <svg class="cmp-oe-q-svg" viewBox="0 0 120 124" fill="none">
                    <defs>
                      <linearGradient id="oeBubbleGrad" x1="60" y1="16" x2="60" y2="108" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#4a3527"/>
                        <stop offset="100%" stop-color="#2b1e15"/>
                      </linearGradient>
                    </defs>
                    <!-- Gold Sparkles -->
                    <path d="M18 28L20.5 34L26.5 36.5L20.5 39L18 45L15.5 39L9.5 36.5L15.5 34L18 28Z" fill="#c9a23f"/>
                    <path d="M102 18L104 23L109 25L104 27L102 32L100 27L95 25L100 23L102 18Z" fill="#e3c363"/>
                    <!-- Espresso Rounded Speech Bubble with Tail -->
                    <path d="M60 16C34.6 16 14 33.9 14 56C14 68.5 20.6 79.7 31 87L26 106L46.5 94.2C50.8 95.4 55.3 96 60 96C85.4 96 106 78.1 106 56C106 33.9 85.4 16 60 16Z" fill="url(#oeBubbleGrad)"/>
                    <!-- Brushed Gold Inner Ring -->
                    <path d="M60 22C38 22 20 37.2 20 56C20 66.8 25.9 76.4 35.1 82.6L32.2 95.2L45.8 87.6C50.3 89.2 55.1 90 60 90C82 90 100 74.8 100 56C100 37.2 82 22 60 22Z" stroke="#c9a23f" stroke-width="3" fill="none"/>
                    <!-- Crisp Bold White Question Mark -->
                    <path d="M51 46.5C51 40.7 55.2 36.8 61.1 36.8C67.1 36.8 71.2 40.5 71.2 45.7C71.2 49.8 68.8 52.3 64.9 54.9C62.1 56.8 61.2 58.3 61.2 61.5V63.2H55.6V61.1C55.6 56.3 57.3 53.7 61 51.2C64 49.2 65.4 47.8 65.4 45.7C65.4 43.3 63.6 41.7 61 41.7C58.2 41.7 56.4 43.6 56.4 46.5H51ZM58.4 74.8C56.4 74.8 54.9 73.3 54.9 71.3C54.9 69.3 56.4 67.8 58.4 67.8C60.4 67.8 61.9 69.3 61.9 71.3C61.9 73.3 60.4 74.8 58.4 74.8Z" fill="#ffffff"/>
                  </svg>
                </div>
                <div>
                  <span class="cmp-eyebrow">ONE ENQUIRY, ALL COMPARED PROJECTS</span>
                  <h3 class="cmp-heading">Got Questions?</h3>
                  <p class="cmp-oe-sub">Get pricing, availability and offers from all compared projects — no repeated form fillings.</p>
                  <div class="cmp-sv-chips">
                    <span class="cmp-sv-chip">
                      <span class="material-symbols-outlined">sell</span>
                      <span>Pricing &amp; Offers</span>
                    </span>
                    <span class="cmp-sv-chip">
                      <span class="material-symbols-outlined">event_available</span>
                      <span>Live Availability</span>
                    </span>
                    <span class="cmp-sv-chip">
                      <span class="material-symbols-outlined">verified_user</span>
                      <span>No Repeated Forms</span>
                    </span>
                  </div>
                </div>
                <div class="cmp-sv-cta-col">
                  <a [href]="oneEnquiryWhatsAppUrl" target="_blank" rel="noopener" class="cmp-sv-wa-btn">
                    <svg class="cmp-wa-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.453 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-.984-.328-1.688-.641-2.969-1.281-4.906-4.266-5.047-4.453-.141-.188-1.203-1.609-1.203-3.063s.766-2.172 1.031-2.469c.266-.297.578-.375.781-.375h.563c.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.422-.469.563-.156.156-.328.328-.141.656.188.328.844 1.391 1.813 2.25 1.25 1.109 2.297 1.453 2.625 1.609.328.156.516.125.703-.094.188-.219.813-.953 1.031-1.281.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.359.078.125.078.734-.172 1.438z"/>
                    </svg>
                    <span>Enquire Now</span>
                  </a>
                  <span class="cmp-sv-wa-note">
                    <span class="cmp-green-dot" aria-hidden="true"></span>
                    <span>via WhatsApp</span>
                  </span>
                </div>
              </div>
            </section>

            <!-- 12. FULL REPORT BOTTOM ACTION BAR -->
            <section class="cmp-section cmp-full-report-section">
              <div class="cmp-full-report-bar">
                <div>
                  <span class="cmp-eyebrow">FULL REPORT</span>
                  <div class="cmp-fr-title">Download Detailed Comparison</div>
                </div>
                <div class="cmp-fr-actions">
                  <button type="button" class="cmp-btn-outline" (click)="downloadComparisonReport()" [disabled]="isDownloadingReport()">
                    <span class="material-symbols-outlined">download</span>
                    <span>{{ isDownloadingReport() ? 'Generating...' : 'Download Report' }}</span>
                  </button>
                  <a [href]="oneEnquiryWhatsAppUrl" target="_blank" rel="noopener" class="cmp-btn-outline">
                    <span>Enquire Now</span>
                  </a>
                  <a [href]="siteVisitWhatsAppUrl" target="_blank" rel="noopener" class="cmp-btn-primary">
                    <span>Schedule Site Visit</span>
                  </a>
                </div>
              </div>
            </section>

          </div>
        </div>
      </div>
    }

    <!-- UPGRADE PLAN MODAL -->
    @if (compareService.isUpgradeModalOpen() && compareService.upgradePrompt(); as prompt) {
      <div class="compare-backdrop upgrade-backdrop" (click)="onUpgradeBackdropClick($event)">
        <div class="upgrade-modal-card" role="dialog" aria-modal="true" aria-labelledby="compare-upgrade-title">
          <div class="upgrade-modal-header">
            <div class="upgrade-badge-pill">
              <span class="material-symbols-outlined">workspace_premium</span>
              <span>{{ prompt.reason === 'explorer' ? 'Membership Required' : 'Comparison Quota Exhausted' }}</span>
            </div>
            <button type="button" class="cmp-btn-close" (click)="compareService.closeUpgradeModal()" title="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="upgrade-modal-body">
            <div class="upgrade-hero-icon-wrap">
              <span class="material-symbols-outlined">compare_arrows</span>
            </div>

            <h2 id="compare-upgrade-title" class="upgrade-modal-title">
              {{ prompt.reason === 'explorer'
                ? 'Side-by-Side Comparison Requires a Paid Plan'
                : 'You Have Reached Your Comparison Limit (' + prompt.used + '/' + prompt.limit + ')' }}
            </h2>

            <p class="upgrade-modal-desc">
              @if (prompt.reason === 'explorer') {
                The <strong>{{ prompt.currentPlanName }}</strong> tier includes <strong>0 comparisons</strong>. Upgrade your plan to unlock side-by-side comparisons.
              } @else {
                You have used all <strong>{{ prompt.limit }}</strong> property comparisons included in your <strong>{{ prompt.currentPlanName }}</strong> plan. Upgrade to <strong>{{ prompt.recommendedPlanName }}</strong> to continue.
              }
            </p>

            <div class="upgrade-tiers-list">
              <div class="tier-row" [class.is-recommended]="prompt.recommendedPlanId === 'smart_buyer'">
                <div class="tier-row-left">
                  <span class="tier-name">Smart Buyer</span>
                  <span class="tier-sub">5 Project Views &bull; Corridor Growth Report</span>
                </div>
                <div class="tier-row-right">
                  <span class="tier-cmp-badge">2 Comparisons</span>
                  <span class="tier-price">₹750</span>
                </div>
              </div>

              <div class="tier-row" [class.is-recommended]="prompt.recommendedPlanId === 'priority_buyer'">
                <div class="tier-row-left">
                  <span class="tier-name">Priority Buyer</span>
                  <span class="tier-sub">25 Project Views &bull; 1 Site Visit &bull; Advisor</span>
                </div>
                <div class="tier-row-right">
                  <span class="tier-cmp-badge">5 Comparisons</span>
                  <span class="tier-price">₹7,500</span>
                </div>
              </div>

              <div class="tier-row" [class.is-recommended]="prompt.recommendedPlanId === 'vip_concierge'">
                <div class="tier-row-left">
                  <span class="tier-name">VIP Concierge</span>
                  <span class="tier-sub">50 Project Views &bull; 3 Site Visits &bull; Legal Escort</span>
                </div>
                <div class="tier-row-right">
                  <span class="tier-cmp-badge">20 Comparisons</span>
                  <span class="tier-price">₹20,000</span>
                </div>
              </div>
            </div>
          </div>

          <div class="upgrade-modal-footer">
            @if (prompt.currentPlanId !== 'vip_concierge') {
              <button type="button" class="cmp-btn-primary" (click)="compareService.navigateToUpgrade(prompt.recommendedPlanId)">
                <span class="material-symbols-outlined">bolt</span>
                <span>Upgrade to {{ prompt.recommendedPlanName }}</span>
              </button>
            }
            <button type="button" class="cmp-btn-outline" (click)="compareService.navigateToUpgrade()">
              <span class="material-symbols-outlined">workspace_premium</span>
              <span>View All Plans</span>
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: contents;
      font-family: inherit;
    }

    .compare-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(18, 12, 8, 0.72);
      backdrop-filter: blur(6px);
      z-index: 1060;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .compare-modal-card {
      background: #ffffff;
      color: #000000;
      border-radius: 12px;
      border: 1px solid #ddd6d0;
      width: 100%;
      max-width: 1260px;
      max-height: 94vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25);
    }

    /* TOP BAR */
    .cmp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 18px 40px;
      background: #ffffff;
      border-bottom: 1px solid #ece6df;
      flex-shrink: 0;
    }

    .cmp-header-left {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .cmp-eyebrow {
      display: block;
      font-size: 0.7rem;
      font-weight: 500;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #8a6314;
    }

    .cmp-title-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .cmp-title {
      margin: 0;
      font-size: 1.1rem;
      font-size: 1.2rem;
      font-weight: 500;
      color: #000000;
      letter-spacing: -0.015em;
    }

    .cmp-quota-chip {
      font-size: 0.72rem;
      font-weight: 500;
      color: #3d2b1f;
      background: #faf6ee;
      border: 1px solid #e6ddd2;
      padding: 2px 10px;
      border-radius: 9999px;
    }

    .cmp-header-controls {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    .cmp-diff-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border: 1px solid #ddd6d0;
      border-radius: 8px;
      background: #ffffff;
      cursor: pointer;
      user-select: none;

      input { display: none; }
      input:checked + .cmp-toggle-track { background: #3d2b1f; }
      input:checked + .cmp-toggle-track::after { transform: translateX(14px); }
    }

    .cmp-toggle-track {
      width: 30px;
      height: 16px;
      border-radius: 9999px;
      background: #d5cbc0;
      position: relative;
      transition: background 0.18s ease;

      &::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: #ffffff;
        transition: transform 0.18s ease;
      }
    }

    .cmp-toggle-text {
      font-size: 0.78rem;
      font-weight: 500;
      color: #000000;
    }

    .cmp-btn-outline {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      color: #000000;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 0.8rem;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      white-space: nowrap;

      .material-symbols-outlined { font-size: 16px; }
      &:hover { border-color: #3d2b1f; background: #faf6ee; }
    }

    .cmp-btn-close {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      border: 1px solid #ddd6d0;
      background: #ffffff;
      color: #000000;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      &:hover { background: #faf6ee; border-color: #3d2b1f; }
    }

    .cmp-btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      background: #3d2b1f;
      color: #ffffff;
      border: none;
      padding: 6px 16px;
      border-radius: 8px;
      font-size: 0.82rem;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease;

      .material-symbols-outlined { font-size: 16px; }
      &:hover { background: #2b1e15; }
    }

    /* SCROLL BODY & AIRY SECTION DIVIDERS */
    .cmp-scroll-body {
      overflow-y: auto;
      flex: 1;
      background: #ffffff;
      padding: 0 40px 40px;
    }

    .cmp-section {
      position: relative;
      padding: 2.75rem 0;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 1px;
        background: linear-gradient(90deg, rgba(221,214,208,0) 0%, rgba(180,165,152,0.55) 18%, rgba(138,99,20,0.35) 50%, rgba(180,165,152,0.55) 82%, rgba(221,214,208,0) 100%);
        pointer-events: none;
      }

      &::after {
        content: '';
        position: absolute;
        left: 6%;
        right: 6%;
        bottom: -12px;
        height: 12px;
        background: radial-gradient(ellipse 70% 100% at 50% 0%, rgba(61,43,31,0.1) 0%, rgba(61,43,31,0.04) 48%, rgba(61,43,31,0) 80%);
        pointer-events: none;
      }

      &:last-child::before,
      &:last-child::after {
        display: none;
      }
    }

    .cmp-section-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 1.5rem;
      flex-wrap: wrap;
    }

    .cmp-heading {
      margin: 0.25rem 0 0;
      font-size: 1.35rem;
      font-size: 1.2rem;
      font-weight: 500;
      color: #000000;
      letter-spacing: -0.015em;
    }

    /* 2. 3-COLUMN PROJECT HERO STRIP */
    .cmp-projects-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0;
    }

    .cmp-proj-col {
      padding: 0 28px;
      border-right: 1px solid #ece6df;
      display: flex;
      flex-direction: column;
      min-width: 0;

      &:first-child { padding-left: 0; }
      &:last-child { padding-right: 0; border-right: none; }
    }

    .cmp-proj-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }

    .cmp-slot-label {
      font-size: 0.68rem;
      font-weight: 500;
      letter-spacing: 0.09em;
      color: #8a6314;
      text-transform: uppercase;
    }

    .cmp-remove-link {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      background: transparent;
      border: none;
      color: #555555;
      font-size: 0.74rem;
      font-weight: 500;
      cursor: pointer;

      .material-symbols-outlined { font-size: 14px; }
      &:hover { color: #dc2626; }
    }

    .cmp-proj-photo-wrap {
      width: 100%;
      aspect-ratio: 16 / 10;
      border-radius: 8px;
      overflow: hidden;
      background: #f4ede0;
      cursor: pointer;
      margin-bottom: 14px;
    }

    .cmp-proj-photo {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .cmp-proj-title {
      margin: 0 0 4px;
      font-size: 1rem;
      font-weight: 500;
      line-height: 1.3;

      a {
        color: #000000;
        text-decoration: none;
        &:hover { text-decoration: underline; }
      }
    }

    .cmp-proj-loc {
      margin: 0 0 12px;
      font-size: 0.82rem;
      color: #333333;
    }

    .cmp-split-price-bar {
      display: grid;
      grid-template-columns: 1fr auto;
      border: 1px solid #ddd6d0;
      border-radius: 8px;
      background: #faf6ee66;
      margin-bottom: 10px;
      overflow: hidden;
    }

    .cmp-sp-left,
    .cmp-sp-right {
      padding: 8px 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .cmp-sp-right {
      border-left: 1px solid #ddd6d0;
      text-align: right;
    }

    .cmp-sp-lbl {
      font-size: 0.62rem;
      font-weight: 500;
      letter-spacing: 0.06em;
      color: #8a6314;
    }

    .cmp-sp-val {
      font-size: 0.88rem;
      font-weight: 500;
      color: #000000;
    }

    .cmp-proj-status {
      margin: 0 0 14px;
      font-size: 0.8rem;
      color: #222222;
    }

    .cmp-status-lbl {
      font-weight: 500;
      color: #000000;
      margin-right: 4px;
    }

    .cmp-proj-actions {
      margin-top: auto;
    }

    /* CLICKABLE EMPTY SLOT + PICKER */
    .cmp-proj-empty { min-height: 290px; }

    .cmp-empty-trigger {
      flex: 1;
      width: 100%;
      border: 1.5px dashed #d5cbc0;
      border-radius: 10px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px 18px;
      cursor: pointer;

      &:hover { border-color: #3d2b1f; background: #faf6ee66; }
    }

    .cmp-empty-plus {
      width: 46px;
      height: 46px;
      border-radius: 50%;
      background: #3d2b1f;
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
    }

    .cmp-empty-title {
      font-size: 0.95rem;
      font-weight: 500;
      color: #000000;
      margin-bottom: 4px;
    }

    .cmp-empty-sub {
      font-size: 0.78rem;
      color: #444444;
      line-height: 1.45;
      max-width: 24ch;
    }

    .cmp-picker-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      height: 100%;
    }

    .cmp-picker-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .cmp-picker-search-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      border: 1px solid #ddd6d0;
      border-radius: 8px;
      padding: 6px 10px;
      .material-symbols-outlined { font-size: 17px; color: #555555; }
    }

    .cmp-picker-input {
      border: none;
      outline: none;
      flex: 1;
      min-width: 0;
      font-size: 0.8rem;
      color: #000000;
      background: transparent;
    }

    .cmp-picker-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 210px;
      overflow-y: auto;
    }

    .cmp-picker-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      text-align: left;
      padding: 6px 8px;
      border: none;
      border-bottom: 1px solid #f0ebe4;
      background: #ffffff;
      cursor: pointer;
      &:hover { background: #faf6ee; }
    }

    .cmp-picker-thumb {
      width: 36px;
      height: 36px;
      border-radius: 6px;
      object-fit: cover;
      flex-shrink: 0;
    }

    .cmp-picker-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .cmp-picker-name {
      font-size: 0.78rem;
      font-weight: 500;
      color: #000000;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cmp-picker-sub {
      font-size: 0.7rem;
      color: #444444;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cmp-picker-add-ic { font-size: 18px; color: #3d2b1f; flex-shrink: 0; }
    .cmp-picker-empty { margin: 12px 0; font-size: 0.78rem; color: #444444; text-align: center; }
    .cmp-picker-browse { width: 100%; margin-top: auto; }

    /* LEGEND & TABLES */
    .cmp-legend-row {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }

    .cmp-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.76rem;
      font-weight: 500;
      color: #222222;
    }

    .cmp-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      &.is-best { background: #22c55e; }
      &.is-warn { background: #ef4444; }
      &.is-diff { background: #f59e0b; }
    }

    .cmp-table-wrap {
      width: 100%;
      overflow-x: auto;
    }

    .cmp-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      min-width: 740px;
    }

    .cmp-table th,
    .cmp-table td {
      padding: 18px 20px;
      text-align: left;
      border-bottom: 1px solid #ece6df;
      vertical-align: middle;
    }

    .cmp-table thead th {
      background: #faf6ee;
      color: #000000;
      font-size: 0.84rem;
      font-weight: 500;
      border-top: 1px solid #e6ddd2;
      border-bottom: 1px solid #ddd6d0;
    }

    .cmp-th-spec { width: 22%; }
    .cmp-th-proj { width: 26%; }

    .cmp-th-add-btn {
      background: transparent;
      border: 1px dashed #8a6314;
      color: #3d2b1f;
      font-size: 0.74rem;
      font-weight: 500;
      padding: 4px 10px;
      border-radius: 6px;
      cursor: pointer;
      &:hover { background: #3d2b1f; color: #ffffff; border-style: solid; }
    }

    .cmp-label-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .cmp-spec-name {
      font-size: 0.84rem;
      font-weight: 400;
      color: #000000;
    }

    .cmp-diff-pill {
      font-size: 0.64rem;
      font-weight: 400;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #92400e;
      background: #fef3c7;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .cmp-td-val {
      font-size: 0.84rem;
      font-weight: 400;
      color: #000000;
      line-height: 1.5;
      border-left: 3px solid transparent;

      &.impact-best { background: #f0fdf4; border-left-color: #22c55e; }
      &.impact-warn { background: #fef2f2; border-left-color: #ef4444; }
      &.impact-diff { background: #fffbeb70; }
    }

    tr.is-same .cmp-val-text {
      color: #444444;
      font-weight: 400;
    }

    .cmp-val-text {
      font-weight: 400;
      color: #000000;
    }

    .cmp-impact-tag {
      display: inline-block;
      margin-top: 4px;
      font-size: 0.72rem;
      font-weight: 400;
      color: #6b7280;
      &.is-best { color: #15803d; }
      &.is-warn { color: #b91c1c; }
    }

    .cmp-sub-note {
      font-size: 0.72rem;
      font-weight: 400;
      color: #444444;
      margin-top: 3px;
    }

    .cmp-muted { color: #888888; }

    /* DOWNLOAD REPORT STRIP */
    .cmp-banner-section { padding: 2.25rem 0; }

    .cmp-report-strip {
      display: flex;
      align-items: center;
      gap: 1.75rem;
      background: #faf6ee;
      border: 1px solid #e6ddd2;
      border-radius: 12px;
      padding: 1.4rem 1.75rem;
      flex-wrap: wrap;
    }

    .cmp-report-btn-box {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      background: #3d2b1f;
      color: #ffffff;
      border: none;
      padding: 0.5rem 1.35rem;
      border-radius: 10px;
      text-decoration: none;
      text-align: left;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(61, 43, 31, 0.18);

      .material-symbols-outlined { font-size: 22px; color: #eedb72; }
      &:hover { background: #2b1e15; }
      &:disabled { opacity: 0.7; cursor: wait; }
    }

    .cmp-report-btn-title { font-size: 0.9rem; font-weight: 500; }
    .cmp-report-btn-sub { font-size: 0.72rem; color: #e6ddd2; }

    .cmp-report-desc {
      margin: 0;
      font-size: 0.86rem;
      line-height: 1.5;
      color: #000000;
      flex: 1;
      min-width: 240px;
      strong { font-weight: 500; }
    }

    /* UNIT DETAILS: FACING TABS + FLOOR PLAN SELECT */
    .cmp-facing-tabs {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .cmp-facing-tab {
      background: #ffffff;
      border: 1px solid #ddd6d0;
      color: #000000;
      font-size: 0.76rem;
      font-weight: 500;
      padding: 6px 12px;
      border-radius: 9999px;
      cursor: pointer;

      &:hover { border-color: #3d2b1f; background: #faf6ee; }
      &.active { background: #3d2b1f; border-color: #3d2b1f; color: #ffffff; }
    }

    .cmp-size-select {
      width: 100%;
      max-width: 210px;
      padding: 8px 12px;
      border: 1px solid #d5cbc0;
      border-radius: 8px;
      background: #ffffff;
      color: #000000;
      font-size: 0.8rem;
      font-weight: 400;
      cursor: pointer;
    }

    /* AMENITIES LIST (BORDERLESS) */
    .cmp-amenities-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .cmp-amenity-item {
      position: relative;
      padding-left: 14px;
      font-size: 0.84rem;
      font-weight: 400;
      line-height: 1.48;
      color: #000000;
      background: transparent;
      border: none;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0.56em;
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #8a6314;
      }
    }

    /* SEE IT IN PERSON BANNER */
    .cmp-sv-banner-section { padding-top: 4.5rem; padding-bottom: 2.5rem; }

    .cmp-sv-banner-card {
      position: relative;
      display: grid;
      grid-template-columns: 200px minmax(0, 1fr) auto;
      align-items: center;
      gap: 1.5rem;
      background: #faf6eeaa;
      border-radius: 12px;
      padding: 1.5rem 2rem;
      overflow: visible;
    }

    .cmp-sv-person-wrap { position: relative; align-self: stretch; min-height: 160px; pointer-events: none; }

    .cmp-sv-person-img {
      position: absolute;
      bottom: -1.5rem;
      left: 50%;
      transform: translateX(-50%);
      height: 240px;
      width: auto;
      max-width: none;
      object-fit: contain;
      filter: drop-shadow(0 6px 14px rgba(61, 43, 31, 0.12));
    }

    .cmp-sv-eyebrow { display: block; font-size: 0.7rem; font-weight: 500; letter-spacing: 0.1em; color: #8a6314; text-transform: uppercase; }
    .cmp-sv-title { margin: 0.25rem 0 0.4rem; font-size: 1.35rem; font-weight: 500; line-height: 1.25; color: #000000; }
    .cmp-sv-title { margin: 0.25rem 0 0.4rem; font-size: 1.2rem; font-weight: 500; line-height: 1.25; color: #000000; }
    .cmp-sv-sub { margin: 0 0 0.85rem; font-size: 0.88rem; color: #222222; }
    .cmp-sv-chips { display: flex; flex-wrap: wrap; gap: 0.5rem; }

    .cmp-sv-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.76rem;
      font-weight: 500;
      color: #000000;
      background: #ffffff;
      border: 1px solid #e6ddd2;
      border-radius: 9999px;
      padding: 4px 10px;
      .material-symbols-outlined { font-size: 15px; color: #8a6314; }
    }

    .cmp-sv-cta-col { display: flex; flex-direction: column; align-items: center; gap: 0.45rem; }

    .cmp-sv-wa-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0.6rem 1.4rem;
      border-radius: 8px;
      background: #3d2b1f;
      color: #ffffff;
      font-size: 0.88rem;
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
    }

    .cmp-wa-svg { width: 18px; height: 18px; color: #25d366; }
    .cmp-sv-wa-note { display: inline-flex; align-items: center; gap: 5px; font-size: 0.74rem; color: #333333; font-weight: 500; }
    .cmp-green-dot { width: 7px; height: 7px; border-radius: 50%; background: #25d366; }

    /* TALK TO FIND A PLOT EXPERT — FLOATING WHATSAPP WIDGET */
    .cmp-expert-banner-section { padding-top: 10.5rem; padding-bottom: 2.5rem; margin-top: 36px; }

    .cmp-expert-split {
      position: relative;
      display: block;
      background: rgb(247 236 175 / 22%);
      border: 1px solid #ddd6d0aa;
      border-radius: 12px;
      padding: 3rem 2.25rem;
      padding-right: calc(390px + 4.25rem);
      overflow: visible;
    }

    .cmp-expert-eyebrow { display: block; font-size: 0.72rem; font-weight: 500; letter-spacing: 0.1em; color: #8a6314; text-transform: uppercase; }
    .cmp-expert-title { margin: 0.35rem 0 0.5rem; font-size: 1.4rem; font-weight: 500; line-height: 1.25; color: #000000; }
    .cmp-expert-title { margin: 0.35rem 0 0.5rem; font-size: 1.2rem; font-weight: 500; line-height: 1.25; color: #000000; }
    .cmp-expert-sub { margin: 0; font-size: 0.92rem; line-height: 1.5; color: #222222; max-width: 46ch; }
    .cmp-expert-trust-row { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1rem; }

    .cmp-expert-trust-pill {
      font-size: 0.74rem;
      font-weight: 500;
      color: #000000;
      background: #ffffff;
      border: 1px solid #e6ddd2;
      border-radius: 9999px;
      padding: 0.32rem 0.75rem;
    }

    .cmp-wa-stage {
      position: absolute;
      right: 2.25rem;
      bottom: -1.5rem;
      width: 390px;
      z-index: 2;

      &::before {
        content: '';
        position: absolute;
        left: 6%;
        right: 6%;
        bottom: -18px;
        height: 26px;
        border-radius: 50%;
        background: radial-gradient(ellipse at center, rgba(42, 28, 18, 0.34) 0%, rgba(42, 28, 18, 0.14) 48%, rgba(42, 28, 18, 0) 76%);
        filter: blur(7px);
        transform: scaleY(0.62);
        z-index: 1;
        pointer-events: none;
      }

      &::after {
        content: '';
        position: absolute;
        left: 3%;
        right: 3%;
        bottom: -6px;
        height: 14px;
        border-radius: 50% / 100% 100% 0 0;
        background: radial-gradient(ellipse 70% 58% at 50% 42%, rgba(28, 18, 12, 0.42) 0%, rgba(28, 18, 12, 0.14) 54%, transparent 78%);
        filter: blur(3px);
        z-index: 1;
        pointer-events: none;
      }

      &:hover .cmp-wa-widget { transform: translateY(-4px); }
    }

    .cmp-wa-widget { position: relative; z-index: 2; width: 100%; border-radius: 14px; overflow: hidden; background: #ffffff; border: 1px solid rgba(61, 43, 31, 0.12); transition: transform 0.25s ease; }
    .cmp-wa-header { background: #25d366; color: #ffffff; padding: 0.85rem 1rem; display: flex; align-items: center; gap: 0.75rem; }
    .cmp-wa-avatar-wrap { position: relative; width: 42px; height: 42px; flex-shrink: 0; }
    .cmp-wa-avatar { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; object-position: top center; background: #faf6ee; border: 2px solid rgba(255, 255, 255, 0.85); }
    .cmp-wa-online-dot { position: absolute; right: 0; bottom: 0; width: 11px; height: 11px; border-radius: 50%; background: #4ade80; border: 2px solid #25d366; }
    .cmp-wa-header-info { flex: 1; min-width: 0; }
    .cmp-wa-name { font-size: 0.92rem; font-weight: 500; }
    .cmp-wa-status { font-size: 0.72rem; color: rgba(255, 255, 255, 0.92); }
    .cmp-wa-brand-icon { width: 20px; height: 20px; flex-shrink: 0; }
    .cmp-wa-body { background-color: #efeae2; background-image: radial-gradient(rgba(61, 43, 31, 0.06) 1px, transparent 1px); background-size: 16px 16px; padding: 1rem; display: flex; flex-direction: column; gap: 0.65rem; }
    .cmp-wa-bubble { background: #ffffff; border-radius: 0 12px 12px 12px; padding: 0.8rem 0.9rem 0.6rem; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08); font-size: 0.84rem; line-height: 1.45; color: #000000; }
    .cmp-wa-bubble-hi { margin: 0 0 0.35rem; font-weight: 500; }
    .cmp-wa-bubble-text { margin: 0 0 0.3rem; color: #222222; }
    .cmp-wa-bubble-time { display: block; text-align: right; font-size: 0.68rem; color: #555555; }
    .cmp-wa-quick-list { display: flex; flex-direction: column; gap: 0.45rem; }
    .cmp-wa-quick-pill { width: 100%; text-align: left; background: #ffffff; border: 1px solid #e2ddd5; border-radius: 9999px; padding: 0.55rem 0.9rem; font-size: 0.8rem; font-weight: 500; color: #000000; cursor: pointer; &:hover, &.active { border-color: #25d366; background: #f0fdf4; font-weight: 500; } }
    .cmp-wa-composer { display: flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.75rem; background: #ffffff; border-top: 1px solid #ece8e1; }
    .cmp-wa-composer-icon { width: 20px; height: 20px; color: #555555; flex-shrink: 0; }
    .cmp-wa-input { flex: 1; min-width: 0; border: 1px solid #e5e7eb; background: #f0f2f5; border-radius: 9999px; padding: 0.5rem 0.85rem; font-size: 0.8rem; color: #000000; outline: none; &:focus { border-color: #25d366; background: #ffffff; } }
    .cmp-wa-send-btn { width: 38px; height: 38px; border-radius: 50%; border: none; background: #25d366; color: #ffffff; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; cursor: pointer; svg { width: 17px; height: 17px; } &:hover { background: #1ebe57; } }

    /* ONE ENQUIRY & FULL REPORT BARS */
    .cmp-one-enquiry-section { padding-top: 4.5rem; padding-bottom: 2.5rem; }

    .cmp-one-enquiry-strip {
      position: relative;
      display: grid;
      grid-template-columns: 200px minmax(0, 1fr) auto;
      align-items: center;
      gap: 1.5rem;
      background: #faf6eeaa;
      border-radius: 12px;
      padding: 1.5rem 2rem;
      overflow: visible;
    }

    .cmp-oe-icon-wrap {
      position: relative;
      align-self: stretch;
      min-height: 145px;
      pointer-events: none;
    }

    .cmp-oe-q-svg {
      position: absolute;
      bottom: -1.1rem;
      left: 50%;
      transform: translateX(-50%);
      width: 164px;
      height: 170px;
      filter: drop-shadow(0 8px 16px rgba(61, 43, 31, 0.14));
    }

    .cmp-oe-sub {
      margin: 0.35rem 0 0.85rem;
      font-size: 0.88rem;
      color: #222222;
    }

    .cmp-full-report-section { padding-bottom: 1rem; }

    .cmp-full-report-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1.25rem;
      flex-wrap: wrap;
    }

    .cmp-fr-title {
      font-size: 1.2rem;
      font-weight: 500;
      color: #000000;
      margin-top: 2px;
    }

    .cmp-fr-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    /* UPGRADE MODAL */
    .upgrade-modal-card { background: #ffffff; color: #000000; border-radius: 14px; border: 1px solid #ddd6d0; width: 100%; max-width: 520px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25); }
    .upgrade-modal-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid #ece6df; }
    .upgrade-badge-pill { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; color: #8a6314; background: #faf6ee; border: 1px solid #e6ddd2; padding: 4px 10px; border-radius: 9999px; }
    .upgrade-modal-body { padding: 20px 24px; text-align: center; }
    .upgrade-hero-icon-wrap { width: 48px; height: 48px; margin: 0 auto 12px; border-radius: 50%; background: #faf6ee; color: #3d2b1f; display: flex; align-items: center; justify-content: center; }
    .upgrade-modal-title { margin: 0 0 8px; font-size: 1.2rem; font-weight: 500; color: #000000; }
    .upgrade-modal-desc { margin: 0 0 16px; font-size: 0.88rem; color: #222222; line-height: 1.5; }
    .upgrade-tiers-list { display: flex; flex-direction: column; gap: 8px; text-align: left; }
    .tier-row { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border: 1px solid #e6ddd2; border-radius: 10px; &.is-recommended { border-color: #3d2b1f; background: #faf6ee; } }
    .tier-row-left { display: flex; flex-direction: column; }
    .tier-name { font-size: 0.88rem; font-weight: 500; color: #000000; }
    .tier-sub { font-size: 0.74rem; color: #444444; }
    .tier-row-right { display: flex; align-items: center; gap: 8px; }
    .tier-cmp-badge { font-size: 0.72rem; font-weight: 500; padding: 3px 8px; border-radius: 9999px; background: #f4ede0; color: #3d2b1f; }
    .tier-price { font-size: 0.9rem; font-weight: 500; color: #000000; }
    .upgrade-modal-footer { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 24px 20px; border-top: 1px solid #ece6df; }

    /* MOBILE / TABLET */
    @media (max-width: 1023px) {
      .cmp-header { padding: 14px 16px; }
      .cmp-scroll-body { padding: 0 16px 24px; }
      .cmp-projects-grid { grid-template-columns: 1fr; gap: 20px; }
      .cmp-proj-col { padding: 0 0 20px; border-right: none; border-bottom: 1px solid #ece6df; }
      .cmp-sv-banner-card { grid-template-columns: 1fr; text-align: center; padding: 7.25rem 1.25rem 1.5rem; }
      .cmp-sv-person-wrap { position: static; min-height: 0; }
      .cmp-sv-person-img { top: -50px; bottom: auto; height: 150px; }
      .cmp-sv-chips { justify-content: center; }
      .cmp-expert-banner-section { padding-top: 2rem; }
      .cmp-expert-split { padding: 1.5rem 1.25rem; text-align: center; }
      .cmp-expert-trust-row { justify-content: center; }
      .cmp-wa-stage { position: relative; right: auto; bottom: auto; width: 100%; max-width: 390px; margin: 1.5rem auto 0; text-align: left; }
      .cmp-one-enquiry-strip { grid-template-columns: 1fr; text-align: center; padding: 6.5rem 1.25rem 1.5rem; }
      .cmp-oe-icon-wrap { position: static; min-height: 0; }
      .cmp-oe-q-svg { top: -46px; bottom: auto; width: 120px; height: 124px; }
    }
  `]
})
export class PropertyCompareModalComponent {
  readonly formatPriceIndian = formatPriceIndian;
  readonly compareService = inject(CompareService);
  private readonly propertyService = inject(PropertyService);
  private readonly reportPdfService = inject(CompareReportPdfService);
  private readonly notificationService = inject(NotificationService);

  readonly activePickerSlot = signal<number | null>(null);
  readonly pickerQuery = signal<string>('');
  readonly isDownloadingReport = signal<boolean>(false);
  readonly facingTabs = ['All', 'North', 'East', 'South', 'West', 'Corner'] as const;
  readonly selectedFacingFilter = signal<string>('All');
  readonly selectedPlotSizes = signal<Record<number, number>>({});

  readonly expertQuickReplies: string[] = [
    '📞 Book free 15-min comparison call',
    '📍 Which project has better appreciation?',
    '📄 Compare layout & legal approvals'
  ];
  readonly expertWaMessage = signal<string>('📞 Book free 15-min comparison call');

  readonly dynamicHeaderTitle = computed<string>(() => {
    const selected = this.compareService.selectedProperties();
    if (selected.length === 0) return 'Compare Projects';
    const names = selected.map(p => p.projectName || p.title);
    return `Compare Projects: ${names.join(' vs ')}`;
  });

  readonly availableProjects = computed<Property[]>(() => {
    const selectedIds = new Set(this.compareService.selectedProperties().map(p => p.id));
    const q = this.pickerQuery().trim().toLowerCase();
    return this.propertyService.allProperties()
      .filter(p => !selectedIds.has(p.id))
      .filter(p => !q ||
        (p.projectName || '').toLowerCase().includes(q) ||
        (p.title || '').toLowerCase().includes(q) ||
        (p.locality || '').toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  });

  readonly factRows = computed<FactRow[]>(() => {
    const slots = this.compareService.propertySlots();
    const count = this.compareService.selectedProperties().length;
    const clean = (v: any) => (v !== undefined && v !== null && String(v).trim() !== '' ? String(v).trim() : '—');

    const numericImpacts = (nums: number[], prefer: 'min' | 'max', bestLbl: string, warnLbl: string) => {
      const impacts: [SpecImpact, SpecImpact, SpecImpact] = ['neutral', 'neutral', 'neutral'];
      const labels: [string, string, string] = ['', '', ''];
      const valid = nums.map((v, i) => ({ v, i })).filter(x => x.i < count && x.v > 0);
      if (valid.length < 2) return { impacts, labels };
      const minV = Math.min(...valid.map(x => x.v));
      const maxV = Math.max(...valid.map(x => x.v));
      if (minV === maxV) return { impacts, labels };
      const bestV = prefer === 'min' ? minV : maxV;
      const warnV = prefer === 'min' ? maxV : minV;
      for (const x of valid) {
        if (x.v === bestV) { impacts[x.i] = 'best'; labels[x.i] = bestLbl; }
        else if (x.v === warnV) { impacts[x.i] = 'warn'; labels[x.i] = warnLbl; }
        else { impacts[x.i] = 'diff'; labels[x.i] = 'Mid Range'; }
      }
      return { impacts, labels };
    };

    const makeRow = (
      label: string,
      extractor: (p: Property) => any,
      custom?: { impacts: [SpecImpact, SpecImpact, SpecImpact]; labels: [string, string, string] }
    ): FactRow => {
      const vals = slots.map(p => (p ? clean(extractor(p)) : '—')) as [string, string, string];
      const active = vals.slice(0, count).map(v => v.toLowerCase());
      const isDiff = count > 1 && new Set(active).size > 1;
      const impacts: [SpecImpact, SpecImpact, SpecImpact] = custom
        ? custom.impacts
        : (isDiff ? (vals.map((_, i) => (i < count ? 'diff' : 'neutral')) as [SpecImpact, SpecImpact, SpecImpact]) : ['neutral', 'neutral', 'neutral']);
      const impactLabels: [string, string, string] = custom ? custom.labels : ['', '', ''];
      return { label, values: vals, impacts, impactLabels, isDifferent: isDiff };
    };

    const priceImp = numericImpacts(slots.map(p => parseNumericPrice(p?.price)), 'min', 'Lowest Price', 'Higher Price');
    const rateImp = numericImpacts(slots.map(p => parseNumericRate(p?.pricePerSqFt)), 'min', 'Best Value', 'Higher Rate');

    return [
      makeRow('Status', p => p.projectStatus || p.project_status || p.status || 'Ready to Move'),
      makeRow('RERA', p => {
        const reg = p.rera_no || p.badges?.rera || p.plotDetails?.reraLayoutNo || p.reraDetails || p.rera_details;
        return reg ? `Registered (${reg})` : 'Ongoing';
      }),
      makeRow('Possession', p => p.possessionDate || p.possession_date || 'Ready to Register'),
      makeRow('Developer', p => p.developerName || p.developer?.name || p.masterDetails?.developer || 'Registered Promoter'),
      makeRow('Location', p => `${p.locality || ''}${p.city ? ', ' + p.city : ''}`),
      makeRow('Land Area', p => p.totalLayoutArea || p.total_layout_area || (p.plotSizeCents ? `${p.plotSizeCents} Cents` : p.sqft)),
      makeRow('Price Range', p => formatPriceIndian(p.price), priceImp),
      makeRow('Sq.ft Price', p => p.pricePerSqFt, rateImp),
      makeRow('No. of Units', p => p.totalUnits || p.total_units || p.totalPlots || p.total_plots),
      makeRow('Corner Plots', p => (p.cornerPlot || p.corner_plot ? 'Available' : 'On Request')),
      makeRow('Inventory Status', p => (p.unitsSold || p.units_sold ? `${p.unitsSold || p.units_sold} Sold` : 'Plots Available')),
      makeRow('Open Space', p => p.parks || 'OSR / Open Park')
    ];
  });

  readonly filteredFactRows = computed<FactRow[]>(() => {
    const all = this.factRows();
    return this.compareService.showOnlyDifferences() ? all.filter(r => r.isDifferent) : all;
  });

  readonly unitPriceImpacts = computed<[SpecImpact, SpecImpact, SpecImpact]>(() => {
    const slots = this.compareService.propertySlots();
    const count = this.compareService.selectedProperties().length;
    const impacts: [SpecImpact, SpecImpact, SpecImpact] = ['neutral', 'neutral', 'neutral'];
    const prices = slots.map((p, i) => (p && i < count ? this.getComputedUnitPriceNum(i) : 0));
    const valid = prices.map((v, i) => ({ v, i })).filter(x => x.v > 0);
    if (valid.length < 2) return impacts;
    const minV = Math.min(...valid.map(x => x.v));
    const maxV = Math.max(...valid.map(x => x.v));
    if (minV === maxV) return impacts;
    for (const x of valid) {
      if (x.v === minV) impacts[x.i] = 'best';
      else if (x.v === maxV) impacts[x.i] = 'warn';
    }
    return impacts;
  });

  readonly amenityTotalImpacts = computed<[SpecImpact, SpecImpact, SpecImpact]>(() => {
    const slots = this.compareService.propertySlots();
    const count = this.compareService.selectedProperties().length;
    const impacts: [SpecImpact, SpecImpact, SpecImpact] = ['neutral', 'neutral', 'neutral'];
    const totals = slots.map((p, i) => (p && i < count ? this.getAmenitiesList(p).length : 0));
    const valid = totals.map((v, i) => ({ v, i })).filter(x => x.v > 0);
    if (valid.length < 2) return impacts;
    const minV = Math.min(...valid.map(x => x.v));
    const maxV = Math.max(...valid.map(x => x.v));
    if (minV === maxV) return impacts;
    for (const x of valid) {
      if (x.v === maxV) impacts[x.i] = 'best';
      else if (x.v === minV) impacts[x.i] = 'warn';
    }
    return impacts;
  });

  readonly connectivityRows = computed<TextCompareRow[]>(() => {
    const slots = this.compareService.propertySlots();
    const pickConn = (p: Property | null, keywords: string[], fallbackField?: string): string => {
      if (!p) return '—';
      if (fallbackField && fallbackField.trim()) return fallbackField.trim();
      const matches = (p.connectivity || [])
        .filter(c => keywords.some(k => `${c.category} ${c.title}`.toLowerCase().includes(k)))
        .map(c => `${c.title}${c.distance ? ' (' + c.distance + ')' : ''}`);
      return matches.length > 0 ? matches.slice(0, 3).join(', ') : '—';
    };
    const row = (label: string, keywords: string[], fieldFn?: (p: Property) => string | undefined): TextCompareRow => ({
      label,
      values: slots.map(p => pickConn(p, keywords, p && fieldFn ? fieldFn(p) : undefined)) as [string, string, string]
    });

    return [
      row('Hospital', ['hospital', 'clinic', 'medical', 'health'], p => p.hospitals),
      row('Hotel', ['hotel', 'resort']),
      row('Bank', ['bank', 'atm', 'hdfc', 'icici', 'axis', 'sbi']),
      row('School', ['school', 'college', 'university', 'academy'], p => p.schools),
      row('Shopping Mall', ['mall', 'shopping', 'market', 'retail']),
      row('Bus Stop / Post Office', ['bus', 'post office', 'transit']),
      row('Railway Station', ['rail', 'station', 'metro'], p => p.railwayStation || p.railway_station),
      row('Connecting Road', ['road', 'highway', 'omr', 'ecr', 'gst'], p => p.nearbyRoads || p.nearby_roads)
    ];
  });

  readonly developerRows = computed<TextCompareRow[]>(() => {
    const slots = this.compareService.propertySlots();
    const yearNow = new Date().getFullYear();
    const yearsOf = (p: Property | null): string => {
      if (!p) return '—';
      const est = p.developer?.establishedYear;
      if (!est) return 'Verified Promoter';
      const num = parseInt(est, 10);
      if (!isNaN(num) && num > 1900 && num <= yearNow) {
        return `${yearNow - num}+ Years (Est. ${num})`;
      }
      return est;
    };
    const deliveredOf = (p: Property | null): string => {
      if (!p) return '—';
      if (p.developer?.projectsCompleted) return p.developer.projectsCompleted;
      if (p.developerProjectsCount) return `${p.developerProjectsCount} Projects`;
      return '—';
    };

    return [
      {
        label: 'Developer',
        values: slots.map(p => (p ? (p.developerName || p.developer?.name || p.masterDetails?.developer || 'Registered Promoter') : '—')) as [string, string, string]
      },
      {
        label: 'Years in Business',
        values: slots.map(p => yearsOf(p)) as [string, string, string]
      },
      {
        label: 'Projects Delivered',
        values: slots.map(p => deliveredOf(p)) as [string, string, string]
      }
    ];
  });

  getPlotSizeOptions(p: Property): number[] {
    const raw = `${p.availablePlotSizes || p.available_plot_sizes || ''} ${p.sqft || ''} ${p.plotSizeSqft || ''}`;
    const matches = (raw.match(/\d{3,5}/g) || []).map(Number).filter(n => n >= 400 && n <= 20000);
    const base = Array.from(new Set(matches)).sort((a, b) => a - b);
    if (base.length >= 2) return base.slice(0, 6);
    if (base.length === 1) {
      const v = base[0];
      return Array.from(new Set([v, Math.max(600, v - 200), v + 300])).sort((a, b) => a - b);
    }
    return [800, 1200, 1500];
  }

  getSelectedPlotSize(slotIdx: number): number {
    const custom = this.selectedPlotSizes()[slotIdx];
    if (custom) return custom;
    const p = this.compareService.propertySlots()[slotIdx];
    return p ? this.getPlotSizeOptions(p)[0] : 1200;
  }

  setSelectedPlotSize(slotIdx: number, val: string): void {
    const num = parseInt(val, 10);
    if (!isNaN(num)) {
      this.selectedPlotSizes.update(prev => ({ ...prev, [slotIdx]: num }));
    }
  }

  getCentsText(sqft: number): string {
    return `${(sqft / 435.6).toFixed(2)} Cents`;
  }

  getFacingNote(p: Property): string {
    const tab = this.selectedFacingFilter();
    if (tab === 'Corner') return p.cornerPlot || p.corner_plot ? 'Corner Plot Available' : 'On Request';
    const f = (p.facing || p.facingOrView || '').toLowerCase();
    return f.includes(tab.toLowerCase()) ? `${tab} Facing Match` : `Project: ${p.facing || p.facingOrView || 'All Facings'}`;
  }

  getComputedUnitPriceNum(slotIdx: number): number {
    const p = this.compareService.propertySlots()[slotIdx];
    if (!p) return 0;
    const rate = parseNumericRate(p.pricePerSqFt);
    const sqft = this.getSelectedPlotSize(slotIdx);
    if (rate > 0 && sqft > 0) return rate * sqft;
    return parseNumericPrice(p.price);
  }

  getComputedUnitPriceText(slotIdx: number): string {
    const val = this.getComputedUnitPriceNum(slotIdx);
    return val > 0 ? formatPriceLakhsOrCrores(val) : 'Price on Request';
  }

  getAmenitiesList(p: Property): string[] {
    const items = new Set<string>();
    for (const a of p.amenities || []) {
      if (a && a.trim()) items.add(a.trim());
    }
    for (const a of p.amenitiesList || []) {
      if (a?.name) items.add(a.name.trim());
    }
    const infra = [
      p.internalRoads || p.internal_roads,
      p.electricity,
      p.water,
      p.parks,
      p.security,
      p.streetLights || p.street_lights,
      p.drainage
    ];
    for (const f of infra) {
      if (f && String(f).trim() && !String(f).toLowerCase().includes('no')) {
        items.add(String(f).trim());
      }
    }
    return items.size > 0 ? Array.from(items) : ['Blacktop Roads', 'EB Power Supply', 'Street Lights'];
  }

  openSlotPicker(slotIndex: number): void {
    this.pickerQuery.set('');
    this.activePickerSlot.set(slotIndex);
  }

  closeSlotPicker(): void {
    this.activePickerSlot.set(null);
  }

  pickProjectForSlot(prop: Property): void {
    this.compareService.addProperty(prop);
    this.activePickerSlot.set(null);
  }

  selectExpertQuickReply(msg: string): void {
    this.expertWaMessage.set(msg);
  }

  sendExpertWhatsAppMessage(): void {
    const selected = this.compareService.selectedProperties();
    const draft = this.expertWaMessage().trim() || 'Hi, I need help comparing these projects.';
    const listText = selected.length > 0
      ? '\n\nComparing: ' + selected.map((p, i) => `${i + 1}) ${p.projectName || p.title} (${p.locality || p.city}, REF: ${p.id})`).join(' | ')
      : '';
    window.open(`https://wa.me/919486140936?text=${encodeURIComponent(draft + listText)}`, '_blank', 'noopener');
  }

  private get comparedProjectsSummary(): string {
    const selected = this.compareService.selectedProperties();
    return selected.length > 0
      ? selected.map((p, i) => `${i + 1}) ${p.projectName || p.title} (REF: ${p.id})`).join(', ')
      : 'my shortlisted projects';
  }

  async downloadComparisonReport(): Promise<void> {
    if (this.isDownloadingReport()) return;
    const projects = this.compareService.selectedProperties();
    if (projects.length === 0) return;

    this.isDownloadingReport.set(true);
    try {
      const count = projects.length;
      const sizes = Array.from({ length: count }, (_, i) => this.getSelectedPlotSize(i));
      const areas = sizes.map(s => `${s.toLocaleString('en-IN')} sq.ft (${this.getCentsText(s)})`);
      const prices = Array.from({ length: count }, (_, i) => this.getComputedUnitPriceText(i));
      const impacts = this.unitPriceImpacts().slice(0, count);

      await this.reportPdfService.downloadComparisonPdf({
        projects,
        factRows: this.filteredFactRows().map(r => ({
          label: r.label,
          values: r.values.slice(0, count),
          impacts: r.impacts.slice(0, count),
          impactLabels: r.impactLabels.slice(0, count)
        })),
        unitDetails: {
          facingFilter: this.selectedFacingFilter(),
          sizes,
          areas,
          prices,
          impacts
        },
        amenities: {
          totals: projects.map(p => `${this.getAmenitiesList(p).length} Amenities`),
          openSpaces: projects.map(p => p.parks || '35% - 50% OSR / Open Space'),
          lists: projects.map(p => this.getAmenitiesList(p).join(', '))
        },
        connectivityRows: this.connectivityRows().map(r => ({
          label: r.label,
          values: r.values.slice(0, count)
        })),
        developerRows: this.developerRows().map(r => ({
          label: r.label,
          values: r.values.slice(0, count)
        }))
      });

      this.notificationService.show({
        type: 'success',
        title: 'Comparison Report Downloaded',
        message: 'Your watermarked Find a Plot PDF comparison report has been saved.',
        icon: 'download_done'
      });
    } catch (err) {
      console.error('Failed to generate comparison PDF:', err);
      this.notificationService.show({
        type: 'warning',
        title: 'Download Failed',
        message: 'Could not generate the comparison PDF. Please try again.',
        icon: 'error_outline'
      });
    } finally {
      this.isDownloadingReport.set(false);
    }
  }

  get siteVisitWhatsAppUrl(): string {
    const msg = `Hi Find a Plot Concierge, I am comparing ${this.comparedProjectsSummary} and would like to schedule a coordinated site visit in one go. Please share available slots.`;
    return `https://wa.me/919486140936?text=${encodeURIComponent(msg)}`;
  }

  get reportWhatsAppUrl(): string {
    const msg = `Hi Find a Plot, please share the detailed PDF comparison report for: ${this.comparedProjectsSummary}.`;
    return `https://wa.me/919486140936?text=${encodeURIComponent(msg)}`;
  }

  get oneEnquiryWhatsAppUrl(): string {
    const msg = `Hi Find a Plot, I have questions regarding pricing, availability, and offers for all compared projects: ${this.comparedProjectsSummary}.`;
    return `https://wa.me/919486140936?text=${encodeURIComponent(msg)}`;
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('compare-backdrop')) {
      this.compareService.closeCompare();
    }
  }

  onUpgradeBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('upgrade-backdrop')) {
      this.compareService.closeUpgradeModal();
    }
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    img.src = 'assets/images/property-placeholder.jpg';
  }
}
