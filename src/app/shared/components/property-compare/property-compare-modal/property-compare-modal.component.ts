import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CompareService, CompareSpecRow } from '../../../../core/services/compare.service';
import { PropertyService } from '../../../../core/services/property.service';
import { Property } from '../../../../core/models/property.model';
import { formatPriceIndian } from '../../../../core/utils/price-helper';

@Component({
  selector: 'app-property-compare-modal',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    @if (compareService.isCompareModalOpen()) {
      <div class="compare-backdrop" (click)="onBackdropClick($event)">
        <div class="compare-modal-card" role="dialog" aria-modal="true" aria-labelledby="compare-modal-title">

          <!-- STICKY TOP BAR -->
          <header class="cmp-header">
            <div class="cmp-header-left">
              <span class="cmp-eyebrow">PROJECT COMPARISON</span>
              <div class="cmp-title-row">
                <h2 id="compare-modal-title" class="cmp-title">Compare Projects</h2>
                @if (!compareService.isAdminContext()) {
                  <span class="cmp-quota-chip">
                    {{ compareService.activePlanName() }} &bull; {{ compareService.comparisonsUsed() }}/{{ compareService.comparisonLimit() }} Used
                  </span>
                }
              </div>
            </div>

            <div class="cmp-header-controls">
              <label class="cmp-diff-toggle" title="Show only specifications that differ">
                <input
                  type="checkbox"
                  [checked]="compareService.showOnlyDifferences()"
                  (change)="compareService.toggleShowOnlyDifferences()" />
                <span class="cmp-toggle-track"></span>
                <span class="cmp-toggle-text">Differences Only</span>
              </label>

              @if (compareService.selectedProperties().length >= 2) {
                <button type="button" class="cmp-btn-outline" (click)="compareService.swapProperties()" title="Rotate project columns">
                  <span class="material-symbols-outlined">swap_horiz</span>
                  <span class="cmp-btn-label">Swap</span>
                </button>
              }

              <button type="button" class="cmp-btn-close" (click)="compareService.closeCompare()" aria-label="Close comparison">
                <span class="material-symbols-outlined">close</span>
              </button>
            </div>
          </header>

          <!-- SCROLLABLE EDITORIAL BODY (PURE WHITE, NO NESTED BOXES) -->
          <div class="cmp-scroll-body">

            <!-- 1. THREE-COLUMN PROJECT HEADER GRID -->
            <section class="cmp-section">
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
                        <span class="cmp-proj-type-tag">{{ prop.propertyType }}</span>
                      </div>

                      <h3 class="cmp-proj-title">
                        <a [routerLink]="['/property', prop.id]" (click)="compareService.closeCompare()">
                          {{ prop.projectName || prop.title }}
                        </a>
                      </h3>

                      <div class="cmp-proj-price-row">
                        <span class="cmp-proj-price">{{ formatPriceIndian(prop.price) }}</span>
                        @if (prop.pricePerSqFt) {
                          <span class="cmp-proj-rate">{{ prop.pricePerSqFt }}</span>
                        }
                      </div>

                      <p class="cmp-proj-meta">
                        <span class="material-symbols-outlined">location_on</span>
                        <span>{{ prop.locality }}, {{ prop.city }}</span>
                        @if (isValidDistance(prop.distanceKm)) {
                          <span class="cmp-dist-tag">{{ prop.distanceKm }} km</span>
                        }
                      </p>

                      @if (prop.developerName || prop.masterDetails?.developer || prop.developer?.name) {
                        <p class="cmp-proj-meta">
                          <span class="material-symbols-outlined">corporate_fare</span>
                          <span>{{ prop.developerName || prop.masterDetails?.developer || prop.developer?.name }}</span>
                        </p>
                      }

                      <div class="cmp-proj-actions">
                        <a [routerLink]="['/property', prop.id]" (click)="compareService.closeCompare()" class="cmp-btn-primary">
                          <span>View Project</span>
                          <span class="material-symbols-outlined">arrow_forward</span>
                        </a>
                      </div>
                    </article>
                  } @else {
                    <div class="cmp-proj-col cmp-proj-empty" [class.is-picking]="activePickerSlot() === $index">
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
                              placeholder="Search project, locality or builder..."
                              [value]="pickerQuery()"
                              (input)="pickerQuery.set($any($event.target).value)" />
                          </div>

                          <div class="cmp-picker-list">
                            @for (cand of availableProjects(); track cand.id) {
                              <button type="button" class="cmp-picker-item" (click)="pickProjectForSlot(cand)">
                                <img [src]="cand.imageUrl" [alt]="cand.title" (error)="onImgError($event)" class="cmp-picker-thumb" />
                                <div class="cmp-picker-info">
                                  <span class="cmp-picker-name">{{ cand.projectName || cand.title }}</span>
                                  <span class="cmp-picker-sub">{{ cand.locality }}, {{ cand.city }} &bull; {{ formatPriceIndian(cand.price) }}</span>
                                </div>
                                <span class="material-symbols-outlined cmp-picker-add-ic">add_circle</span>
                              </button>
                            } @empty {
                              <p class="cmp-picker-empty">No matching projects loaded. Browse search to add any project.</p>
                            }
                          </div>

                          <button type="button" class="cmp-btn-outline cmp-picker-browse" (click)="compareService.closeCompare()">
                            <span class="material-symbols-outlined">travel_explore</span>
                            <span>Browse All Projects</span>
                          </button>
                        </div>
                      } @else {
                        <button type="button" class="cmp-empty-trigger" (click)="openSlotPicker($index)">
                          <span class="cmp-empty-plus">
                            <span class="material-symbols-outlined">add</span>
                          </span>
                          <span class="cmp-empty-title">Add Project {{ $index + 1 }}</span>
                          <span class="cmp-empty-sub">Click here to select a project and compare side-by-side</span>
                        </button>
                      }
                    </div>
                  }
                }
              </div>
            </section>

            <!-- 2. CORE DIFFERENCES (EDITORIAL FLAT LEDGER) -->
            @if (compareService.selectedProperties().length >= 2) {
              <section class="cmp-section">
                <div class="cmp-section-head">
                  <div>
                    <span class="cmp-eyebrow">KEY TAKEAWAYS</span>
                    <h3 class="cmp-heading">Core Differences</h3>
                  </div>
                  <span class="cmp-count-label">{{ compareService.coreDifferences().length }} Differences Detected</span>
                </div>

                @if (compareService.coreDifferences().length > 0) {
                  <div class="cmp-diff-list">
                    @for (diff of compareService.coreDifferences(); track diff.title) {
                      <div class="cmp-diff-row" [class.has-winner]="diff.winnerIndex !== null" [class.is-neutral]="diff.winnerIndex === null">
                        <div class="cmp-diff-row-top">
                          <span class="cmp-diff-title">{{ diff.title }}</span>
                          <span class="cmp-diff-tag" [class.is-neutral]="diff.winnerIndex === null">
                            @if (diff.winnerName) {
                              {{ diff.winnerName }} &bull; {{ diff.badgeText }}
                            } @else {
                              {{ diff.badgeText }}
                            }
                          </span>
                        </div>
                        <p class="cmp-diff-summary">{{ diff.summary }}</p>
                      </div>
                    }
                  </div>
                } @else {
                  <p class="cmp-identical-note">Selected projects share very similar pricing, plot dimensions, and statutory approvals.</p>
                }
              </section>
            }

            <!-- 3. FIRST ATTACHED REF: SEE IT IN PERSON — COORDINATED SITE VISIT BANNER (AFTER CORE DIFFERENCES) -->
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

            <!-- 4. DETAILED SPECIFICATIONS MATRIX (HIGH-READABILITY FLAT LEDGER) -->
            <section class="cmp-section">
              <div class="cmp-section-head">
                <div>
                  <span class="cmp-eyebrow">SPECIFICATION LEDGER</span>
                  <h3 class="cmp-heading">Detailed Comparison</h3>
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
                      <th class="cmp-th-spec">Specification</th>
                      @for (slot of compareService.propertySlots(); track $index) {
                        <th class="cmp-th-proj">
                          @if (slot; as p) {
                            <span class="cmp-th-slot">0{{ $index + 1 }}</span>
                            <span>{{ p.projectName || p.title }}</span>
                          } @else {
                            <button type="button" class="cmp-th-add-btn" (click)="openSlotPicker($index)">
                              + Add Project {{ $index + 1 }}
                            </button>
                          }
                        </th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (group of groupedComparisonSpecs(); track group.category) {
                      <tr class="cmp-cat-row">
                        <td colspan="4" class="cmp-cat-cell">{{ group.category }}</td>
                      </tr>
                      @for (row of group.rows; track row.label) {
                        <tr [class.is-diff]="row.isDifferent" [class.is-same]="!row.isDifferent">
                          <td class="cmp-td-label">
                            <div class="cmp-label-wrap">
                              <span class="material-symbols-outlined cmp-spec-ic">{{ row.icon }}</span>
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
                    }
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 5. SECOND ATTACHED REF: TALK TO FIND A PLOT EXPERT — INTERACTIVE WHATSAPP WIDGET (AT THE END) -->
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

          </div>
        </div>
      </div>
    }

    <!-- UPGRADE PLAN MODAL (WHEN EXPLORER CLICKS COMPARE OR QUOTA LIMIT REACHED) -->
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
                The <strong>{{ prompt.currentPlanName }}</strong> tier includes <strong>0 comparisons</strong>. Upgrade your plan to unlock side-by-side cadastral, pricing, road width, and DTCP/RERA comparisons.
              } @else {
                You have used all <strong>{{ prompt.limit }}</strong> property comparisons included in your <strong>{{ prompt.currentPlanName }}</strong> plan. Upgrade to <strong>{{ prompt.recommendedPlanName }}</strong> to continue comparing plots side-by-side.
              }
            </p>

            <div class="upgrade-tiers-list">
              <div class="tier-row" [class.is-recommended]="prompt.recommendedPlanId === 'smart_buyer'" [class.is-current]="prompt.currentPlanId === 'smart_buyer'">
                <div class="tier-row-left">
                  <span class="tier-name">Smart Buyer</span>
                  <span class="tier-sub">5 Project Views &bull; Corridor Growth Report</span>
                </div>
                <div class="tier-row-right">
                  <span class="tier-cmp-badge">2 Comparisons</span>
                  <span class="tier-price">₹750</span>
                </div>
              </div>

              <div class="tier-row" [class.is-recommended]="prompt.recommendedPlanId === 'priority_buyer'" [class.is-current]="prompt.currentPlanId === 'priority_buyer'">
                <div class="tier-row-left">
                  <span class="tier-name">Priority Buyer</span>
                  <span class="tier-sub">25 Project Views &bull; 1 Site Visit &bull; Advisor</span>
                </div>
                <div class="tier-row-right">
                  <span class="tier-cmp-badge">5 Comparisons</span>
                  <span class="tier-price">₹7,500</span>
                </div>
              </div>

              <div class="tier-row" [class.is-recommended]="prompt.recommendedPlanId === 'vip_concierge'" [class.is-current]="prompt.currentPlanId === 'vip_concierge'">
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
      max-width: 1240px;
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
      padding: 16px 28px;
      background: #ffffff;
      border-bottom: 1px solid #ece6df;
      flex-shrink: 0;
    }

    .cmp-header-left {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .cmp-eyebrow {
      display: block;
      font-size: 0.7rem;
      font-weight: 700;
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
      font-size: 1.35rem;
      font-weight: 700;
      color: #000000;
      letter-spacing: -0.015em;
    }

    .cmp-quota-chip {
      font-size: 0.72rem;
      font-weight: 600;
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

      input {
        display: none;
      }

      input:checked + .cmp-toggle-track {
        background: #3d2b1f;
      }

      input:checked + .cmp-toggle-track::after {
        transform: translateX(14px);
      }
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
      font-weight: 600;
      color: #000000;
    }

    .cmp-btn-outline {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      color: #000000;
      padding: 7px 12px;
      border-radius: 8px;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;

      .material-symbols-outlined {
        font-size: 16px;
      }

      &:hover {
        border-color: #3d2b1f;
        background: #faf6ee;
      }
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

      &:hover {
        background: #faf6ee;
        border-color: #3d2b1f;
      }
    }

    .cmp-btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      background: #3d2b1f;
      color: #ffffff;
      border: none;
      padding: 9px 16px;
      border-radius: 8px;
      font-size: 0.82rem;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      transition: background 0.15s ease;

      .material-symbols-outlined {
        font-size: 16px;
      }

      &:hover {
        background: #2b1e15;
      }
    }

    /* SCROLL BODY & FADED SECTION DIVIDERS */
    .cmp-scroll-body {
      overflow-y: auto;
      flex: 1;
      background: #ffffff;
      padding: 0 40px 36px;
    }

    .cmp-section {
      position: relative;
      padding: 2.5rem 0;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 1px;
        background: linear-gradient(
          90deg,
          rgba(221, 214, 208, 0) 0%,
          rgba(180, 165, 152, 0.55) 18%,
          rgba(138, 99, 20, 0.35) 50%,
          rgba(180, 165, 152, 0.55) 82%,
          rgba(221, 214, 208, 0) 100%
        );
        pointer-events: none;
      }

      &::after {
        content: '';
        position: absolute;
        left: 6%;
        right: 6%;
        bottom: -12px;
        height: 12px;
        background: radial-gradient(
          ellipse 70% 100% at 50% 0%,
          rgba(61, 43, 31, 0.1) 0%,
          rgba(61, 43, 31, 0.04) 48%,
          rgba(61, 43, 31, 0) 80%
        );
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
      gap: 12px;
      margin-bottom: 1.25rem;
    }

    .cmp-heading {
      margin: 0.25rem 0 0;
      font-size: 1.3rem;
      font-weight: 700;
      color: #000000;
      letter-spacing: -0.015em;
    }

    .cmp-count-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: #8a6314;
    }

    /* 1. 3-COLUMN PROJECTS HEADER GRID (NO NESTED BOXES) */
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

      &:first-child {
        padding-left: 0;
      }

      &:last-child {
        padding-right: 0;
        border-right: none;
      }
    }

    .cmp-proj-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }

    .cmp-slot-label {
      font-size: 0.68rem;
      font-weight: 700;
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
      font-weight: 600;
      cursor: pointer;
      padding: 2px 4px;

      .material-symbols-outlined {
        font-size: 14px;
      }

      &:hover {
        color: #dc2626;
      }
    }

    .cmp-proj-photo-wrap {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 10;
      border-radius: 8px;
      overflow: hidden;
      background: #f4ede0;
      cursor: pointer;
      margin-bottom: 12px;
    }

    .cmp-proj-photo {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .cmp-proj-type-tag {
      position: absolute;
      bottom: 8px;
      left: 8px;
      background: rgba(61, 43, 31, 0.88);
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 4px;
    }

    .cmp-proj-title {
      margin: 0 0 6px;
      font-size: 1.05rem;
      font-weight: 700;
      line-height: 1.3;

      a {
        color: #000000;
        text-decoration: none;

        &:hover {
          text-decoration: underline;
        }
      }
    }

    .cmp-proj-price-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }

    .cmp-proj-price {
      font-size: 1.15rem;
      font-weight: 700;
      color: #000000;
    }

    .cmp-proj-rate {
      font-size: 0.8rem;
      font-weight: 500;
      color: #333333;
    }

    .cmp-proj-meta {
      margin: 0 0 5px;
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 0.8rem;
      color: #222222;
      line-height: 1.35;

      .material-symbols-outlined {
        font-size: 15px;
        color: #8a6314;
        flex-shrink: 0;
      }
    }

    .cmp-dist-tag {
      font-size: 0.7rem;
      font-weight: 600;
      color: #3d2b1f;
      background: #faf6ee;
      padding: 1px 6px;
      border-radius: 4px;
    }

    .cmp-proj-actions {
      margin-top: auto;
      padding-top: 12px;
    }

    /* CLICKABLE EMPTY SLOT + INLINE PICKER */
    .cmp-proj-empty {
      min-height: 290px;
    }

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
      transition: border-color 0.15s ease, background 0.15s ease;

      &:hover {
        border-color: #3d2b1f;
        background: #faf6ee66;
      }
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
      font-weight: 700;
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
      background: #ffffff;

      .material-symbols-outlined {
        font-size: 17px;
        color: #555555;
      }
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

      &:hover {
        background: #faf6ee;
      }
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
      font-weight: 600;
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

    .cmp-picker-add-ic {
      font-size: 18px;
      color: #3d2b1f;
      flex-shrink: 0;
    }

    .cmp-picker-empty {
      margin: 12px 0;
      font-size: 0.78rem;
      color: #444444;
      text-align: center;
    }

    .cmp-picker-browse {
      width: 100%;
      margin-top: auto;
    }

    /* 2. CORE DIFFERENCES (FLAT EDITORIAL ROWS) */
    .cmp-diff-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.5rem 3rem;
    }

    .cmp-diff-row {
      padding: 1rem 0 1rem 14px;
      border-bottom: 1px solid #ece6df;
      border-left: 3px solid transparent;

      &.has-winner {
        border-left-color: #16a34a;
      }

      &.is-neutral {
        border-left-color: #d97706;
      }
    }

    .cmp-diff-row-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 5px;
    }

    .cmp-diff-title {
      font-size: 0.94rem;
      font-weight: 700;
      color: #000000;
    }

    .cmp-diff-tag {
      font-size: 0.72rem;
      font-weight: 700;
      color: #15803d;
      background: #ecfdf5;
      padding: 2px 8px;
      border-radius: 9999px;
      white-space: nowrap;

      &.is-neutral {
        color: #92400e;
        background: #fffbeb;
      }
    }

    .cmp-diff-summary {
      margin: 0;
      font-size: 0.84rem;
      line-height: 1.45;
      color: #222222;
    }

    .cmp-identical-note {
      margin: 0;
      font-size: 0.9rem;
      color: #222222;
    }

    /* 3. SEE IT IN PERSON — COORDINATED SITE VISIT BANNER */
    .cmp-sv-banner-section {
      padding-top: 4rem;
      padding-bottom: 2.25rem;
    }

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

    .cmp-sv-person-wrap {
      position: relative;
      align-self: stretch;
      min-height: 160px;
      pointer-events: none;
    }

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

    .cmp-sv-eyebrow {
      display: block;
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.1em;
      color: #8a6314;
      text-transform: uppercase;
    }

    .cmp-sv-title {
      margin: 0.25rem 0 0.4rem;
      font-size: 1.35rem;
      font-weight: 700;
      line-height: 1.25;
      color: #000000;
    }

    .cmp-sv-sub {
      margin: 0 0 0.85rem;
      font-size: 0.88rem;
      color: #222222;
    }

    .cmp-sv-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .cmp-sv-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.76rem;
      font-weight: 600;
      color: #000000;
      background: #ffffff;
      border: 1px solid #e6ddd2;
      border-radius: 9999px;
      padding: 4px 10px;

      .material-symbols-outlined {
        font-size: 15px;
        color: #8a6314;
      }
    }

    .cmp-sv-cta-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.45rem;
    }

    .cmp-sv-wa-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0.8rem 1.4rem;
      border-radius: 8px;
      background: #3d2b1f;
      color: #ffffff;
      font-size: 0.88rem;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      box-shadow: 0 4px 12px rgba(61, 43, 31, 0.18);

      &:hover {
        background: #2b1e15;
      }
    }

    .cmp-wa-svg {
      width: 18px;
      height: 18px;
      color: #25d366;
    }

    .cmp-sv-wa-note {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.74rem;
      color: #333333;
      font-weight: 500;
    }

    .cmp-green-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #25d366;
    }

    /* 4. DETAILED SPECIFICATIONS LEDGER */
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
      font-weight: 600;
      color: #222222;
    }

    .cmp-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;

      &.is-best {
        background: #22c55e;
      }

      &.is-warn {
        background: #ef4444;
      }

      &.is-diff {
        background: #f59e0b;
      }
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
      padding: 16px 18px;
      text-align: left;
      border-bottom: 1px solid #ece6df;
      vertical-align: middle;
    }

    .cmp-table thead th {
      background: #faf6ee;
      color: #000000;
      font-size: 0.84rem;
      font-weight: 700;
      border-top: 1px solid #e6ddd2;
      border-bottom: 1px solid #ddd6d0;
    }

    .cmp-cat-row td {
      padding: 18px 18px 8px;
      background: #ffffff;
      border-bottom: 1px solid #e6ddd2;
    }

    .cmp-cat-cell {
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: #8a6314;
    }

    .cmp-th-spec {
      width: 24%;
    }

    .cmp-th-proj {
      width: 25.33%;
    }

    .cmp-th-slot {
      display: inline-block;
      font-size: 0.68rem;
      font-weight: 700;
      color: #8a6314;
      margin-right: 6px;
    }

    .cmp-th-add-btn {
      background: transparent;
      border: 1px dashed #8a6314;
      color: #3d2b1f;
      font-size: 0.74rem;
      font-weight: 600;
      padding: 3px 10px;
      border-radius: 6px;
      cursor: pointer;

      &:hover {
        background: #3d2b1f;
        color: #ffffff;
        border-style: solid;
      }
    }

    .cmp-label-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .cmp-spec-ic {
      font-size: 17px;
      color: #8a6314;
      flex-shrink: 0;
    }

    .cmp-spec-name {
      font-size: 0.88rem;
      font-weight: 600;
      color: #000000;
    }

    .cmp-diff-pill {
      font-size: 0.64rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #92400e;
      background: #fef3c7;
      padding: 2px 6px;
      border-radius: 4px;
      flex-shrink: 0;
    }

    .cmp-td-val {
      font-size: 0.88rem;
      color: #000000;
      line-height: 1.45;
      border-left: 3px solid transparent;

      &.impact-best {
        background: #f0fdf4;
        border-left-color: #22c55e;
      }

      &.impact-warn {
        background: #fef2f2;
        border-left-color: #ef4444;
      }

      &.impact-diff {
        background: #fffbeb70;
      }
    }

    tr.is-same .cmp-val-text {
      color: #444444;
      font-weight: 400;
    }

    .cmp-val-text {
      font-weight: 600;
      color: #000000;
    }

    .cmp-impact-tag {
      display: inline-block;
      margin-top: 4px;
      font-size: 0.68rem;
      font-weight: 700;
      color: #6b7280;

      &.is-best {
        color: #15803d;
      }

      &.is-warn {
        color: #b91c1c;
      }
    }

    /* 5. TALK TO FIND A PLOT EXPERT — FLOATING WHATSAPP WIDGET */
    .cmp-expert-banner-section {
      padding-top: 10.5rem;
      padding-bottom: 2.5rem;
    }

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

    .cmp-expert-eyebrow {
      display: block;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.1em;
      color: #8a6314;
      text-transform: uppercase;
    }

    .cmp-expert-title {
      margin: 0.35rem 0 0.5rem;
      font-size: 1.55rem;
      font-weight: 700;
      line-height: 1.25;
      color: #000000;
    }

    .cmp-expert-sub {
      margin: 0;
      font-size: 0.92rem;
      line-height: 1.5;
      color: #222222;
      max-width: 46ch;
    }

    .cmp-expert-trust-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 1rem;
    }

    .cmp-expert-trust-pill {
      font-size: 0.74rem;
      font-weight: 600;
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

      &:hover .cmp-wa-widget {
        transform: translateY(-4px);
      }
    }

    .cmp-wa-widget {
      position: relative;
      z-index: 2;
      width: 100%;
      border-radius: 14px;
      overflow: hidden;
      background: #ffffff;
      border: 1px solid rgba(61, 43, 31, 0.12);
      transition: transform 0.25s ease;
    }

    .cmp-wa-header {
      background: #25d366;
      color: #ffffff;
      padding: 0.85rem 1rem;
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .cmp-wa-avatar-wrap {
      position: relative;
      width: 42px;
      height: 42px;
      flex-shrink: 0;
    }

    .cmp-wa-avatar {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      object-fit: cover;
      object-position: top center;
      background: #faf6ee;
      border: 2px solid rgba(255, 255, 255, 0.85);
    }

    .cmp-wa-online-dot {
      position: absolute;
      right: 0;
      bottom: 0;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: #4ade80;
      border: 2px solid #25d366;
    }

    .cmp-wa-header-info {
      flex: 1;
      min-width: 0;
    }

    .cmp-wa-name {
      font-size: 0.92rem;
      font-weight: 700;
    }

    .cmp-wa-status {
      font-size: 0.72rem;
      color: rgba(255, 255, 255, 0.92);
    }

    .cmp-wa-brand-icon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
    }

    .cmp-wa-body {
      background-color: #efeae2;
      background-image: radial-gradient(rgba(61, 43, 31, 0.06) 1px, transparent 1px);
      background-size: 16px 16px;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }

    .cmp-wa-bubble {
      background: #ffffff;
      border-radius: 0 12px 12px 12px;
      padding: 0.8rem 0.9rem 0.6rem;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
      font-size: 0.84rem;
      line-height: 1.45;
      color: #000000;
    }

    .cmp-wa-bubble-hi {
      margin: 0 0 0.35rem;
      font-weight: 600;
    }

    .cmp-wa-bubble-text {
      margin: 0 0 0.3rem;
      color: #222222;
    }

    .cmp-wa-bubble-time {
      display: block;
      text-align: right;
      font-size: 0.68rem;
      color: #555555;
    }

    .cmp-wa-quick-list {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }

    .cmp-wa-quick-pill {
      width: 100%;
      text-align: left;
      background: #ffffff;
      border: 1px solid #e2ddd5;
      border-radius: 9999px;
      padding: 0.55rem 0.9rem;
      font-size: 0.8rem;
      font-weight: 500;
      color: #000000;
      cursor: pointer;

      &:hover,
      &.active {
        border-color: #25d366;
        background: #f0fdf4;
        font-weight: 600;
      }
    }

    .cmp-wa-composer {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.65rem 0.75rem;
      background: #ffffff;
      border-top: 1px solid #ece8e1;
    }

    .cmp-wa-composer-icon {
      width: 20px;
      height: 20px;
      color: #555555;
      flex-shrink: 0;
    }

    .cmp-wa-input {
      flex: 1;
      min-width: 0;
      border: 1px solid #e5e7eb;
      background: #f0f2f5;
      border-radius: 9999px;
      padding: 0.5rem 0.85rem;
      font-size: 0.8rem;
      color: #000000;
      outline: none;

      &:focus {
        border-color: #25d366;
        background: #ffffff;
      }
    }

    .cmp-wa-send-btn {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: #25d366;
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      cursor: pointer;

      svg {
        width: 17px;
        height: 17px;
      }

      &:hover {
        background: #1ebe57;
      }
    }

    /* UPGRADE MODAL */
    .upgrade-modal-card {
      background: #ffffff;
      color: #000000;
      border-radius: 14px;
      border: 1px solid #ddd6d0;
      width: 100%;
      max-width: 520px;
      overflow: hidden;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25);
    }

    .upgrade-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid #ece6df;
    }

    .upgrade-badge-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 700;
      color: #8a6314;
      background: #faf6ee;
      border: 1px solid #e6ddd2;
      padding: 4px 10px;
      border-radius: 9999px;
    }

    .upgrade-modal-body {
      padding: 20px 24px;
      text-align: center;
    }

    .upgrade-hero-icon-wrap {
      width: 48px;
      height: 48px;
      margin: 0 auto 12px;
      border-radius: 50%;
      background: #faf6ee;
      color: #3d2b1f;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .upgrade-modal-title {
      margin: 0 0 8px;
      font-size: 1.2rem;
      font-weight: 700;
      color: #000000;
    }

    .upgrade-modal-desc {
      margin: 0 0 16px;
      font-size: 0.88rem;
      color: #222222;
      line-height: 1.5;
    }

    .upgrade-tiers-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-align: left;
    }

    .tier-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border: 1px solid #e6ddd2;
      border-radius: 10px;

      &.is-recommended {
        border-color: #3d2b1f;
        background: #faf6ee;
      }
    }

    .tier-row-left {
      display: flex;
      flex-direction: column;
    }

    .tier-name {
      font-size: 0.88rem;
      font-weight: 700;
      color: #000000;
    }

    .tier-sub {
      font-size: 0.74rem;
      color: #444444;
    }

    .tier-row-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .tier-cmp-badge {
      font-size: 0.72rem;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 9999px;
      background: #f4ede0;
      color: #3d2b1f;
    }

    .tier-price {
      font-size: 0.9rem;
      font-weight: 700;
      color: #000000;
    }

    .upgrade-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 14px 24px 20px;
      border-top: 1px solid #ece6df;
    }

    /* MOBILE / TABLET */
    @media (max-width: 1023px) {
      .cmp-header {
        padding: 14px 16px;
      }

      .cmp-scroll-body {
        padding: 0 16px 24px;
      }

      .cmp-projects-grid {
        grid-template-columns: 1fr;
        gap: 20px;
      }

      .cmp-proj-col {
        padding: 0 0 20px;
        border-right: none;
        border-bottom: 1px solid #ece6df;
      }

      .cmp-diff-list {
        grid-template-columns: 1fr;
      }

      .cmp-sv-banner-card {
        grid-template-columns: 1fr;
        text-align: center;
        padding: 7.25rem 1.25rem 1.5rem;
      }

      .cmp-sv-person-wrap {
        position: static;
        min-height: 0;
      }

      .cmp-sv-person-img {
        top: -50px;
        bottom: auto;
        height: 150px;
      }

      .cmp-sv-chips {
        justify-content: center;
      }

      .cmp-expert-banner-section {
        padding-top: 2rem;
      }

      .cmp-expert-split {
        padding: 1.5rem 1.25rem;
        text-align: center;
      }

      .cmp-expert-trust-row {
        justify-content: center;
      }

      .cmp-wa-stage {
        position: relative;
        right: auto;
        bottom: auto;
        width: 100%;
        max-width: 390px;
        margin: 1.5rem auto 0;
        text-align: left;
      }
    }
  `]
})
export class PropertyCompareModalComponent {
  readonly formatPriceIndian = formatPriceIndian;
  readonly compareService = inject(CompareService);
  private readonly propertyService = inject(PropertyService);

  readonly activePickerSlot = signal<number | null>(null);
  readonly pickerQuery = signal<string>('');

  readonly availableProjects = computed<Property[]>(() => {
    const selectedIds = new Set(this.compareService.selectedProperties().map(p => p.id));
    const q = this.pickerQuery().trim().toLowerCase();
    return this.propertyService.allProperties()
      .filter(p => !selectedIds.has(p.id))
      .filter(p => {
        if (!q) return true;
        return (
          (p.projectName || '').toLowerCase().includes(q) ||
          (p.title || '').toLowerCase().includes(q) ||
          (p.locality || '').toLowerCase().includes(q) ||
          (p.city || '').toLowerCase().includes(q) ||
          (p.developerName || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  });

  readonly expertQuickReplies: string[] = [
    '📞 Book free 15-min comparison call',
    '📍 Which project has better appreciation?',
    '📄 Compare layout & legal approvals'
  ];

  readonly expertWaMessage = signal<string>('📞 Book free 15-min comparison call');

  readonly groupedComparisonSpecs = computed<{ category: string; rows: CompareSpecRow[] }[]>(() => {
    const groups: { category: string; rows: CompareSpecRow[] }[] = [];
    const byCat = new Map<string, CompareSpecRow[]>();
    for (const row of this.compareService.filteredComparisonSpecs()) {
      let list = byCat.get(row.category);
      if (!list) {
        list = [];
        byCat.set(row.category, list);
        groups.push({ category: row.category, rows: list });
      }
      list.push(row);
    }
    return groups;
  });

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

  get siteVisitWhatsAppUrl(): string {
    const selected = this.compareService.selectedProperties();
    const listText = selected.length > 0
      ? selected.map((p, i) => `${i + 1}) ${p.projectName || p.title} (REF: ${p.id})`).join(', ')
      : 'my shortlisted projects';
    const msg = `Hi Find a Plot Concierge, I am comparing ${listText} and would like to schedule a coordinated site visit in one go. Please share available slots.`;
    return `https://wa.me/919486140936?text=${encodeURIComponent(msg)}`;
  }

  isValidDistance(val: any): boolean {
    return typeof val === 'number' && !isNaN(val) && isFinite(val) && val > 0;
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
