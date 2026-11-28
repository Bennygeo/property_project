import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CompareService } from '../../../../core/services/compare.service';
import { formatPriceIndian } from '../../../../core/utils/price-helper';

@Component({
  selector: 'app-property-compare-dock',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    @if (compareService.selectedProperties().length > 0) {
      <div class="compare-dock-container" role="region" aria-label="Property comparison dock">
        <div class="dock-inner">
          <div class="dock-slots-group">
            <div class="dock-badge-indicator">
              <span class="material-symbols-outlined dock-icon">compare_arrows</span>
              <div class="dock-badge-meta">
                <span class="dock-title-text">Compare ({{ compareService.selectedProperties().length }}/3)</span>
                @if (!compareService.isAdminContext()) {
                  <span class="dock-quota-pill">
                    {{ compareService.activePlanName() }} &bull; {{ compareService.comparisonsRemaining() }}/{{ compareService.comparisonLimit() }} Left
                  </span>
                }
              </div>
            </div>

            <div class="slots-container">
              @for (slot of compareService.propertySlots(); track $index) {
                @if (slot; as p) {
                  <div class="slot-item filled" [title]="p.projectName || p.title">
                    <div class="slot-thumb-wrap">
                      <img [src]="p.imageUrl" [alt]="p.title" (error)="onImgError($event)" class="slot-thumb" />
                      <span class="slot-pos-tag">0{{ $index + 1 }}</span>
                    </div>
                    <div class="slot-info">
                      <span class="slot-title">{{ p.projectName || p.title }}</span>
                      <span class="slot-price">{{ formatPriceIndian(p.price) }}</span>
                    </div>
                    <button type="button" class="btn-slot-remove" (click)="compareService.removeProperty(p.id)" title="Remove project">
                      <span class="material-symbols-outlined">close</span>
                    </button>
                  </div>
                } @else {
                  <div class="slot-item empty">
                    <span class="material-symbols-outlined empty-icon">add_circle_outline</span>
                    <div class="empty-info">
                      <span class="empty-title">Project 0{{ $index + 1 }}</span>
                      <span class="empty-sub">Optional slot</span>
                    </div>
                  </div>
                }
              }
            </div>
          </div>

          <div class="dock-actions-group">
            <button
              type="button"
              class="btn-dock-compare"
              [class.is-waiting]="compareService.selectedProperties().length < 2 && !compareService.isAdminContext()"
              [disabled]="(compareService.selectedProperties().length < 2 && !compareService.isAdminContext()) || compareService.isConsumingComparison()"
              (click)="compareService.openCompare()">
              <span class="material-symbols-outlined">compare</span>
              <span>{{ compareService.isConsumingComparison() ? 'Unlocking...' : (compareService.selectedProperties().length < 2 && !compareService.isAdminContext() ? 'Select 2nd Project' : 'Compare Projects') }}</span>
              <span class="dock-count-chip">{{ compareService.selectedProperties().length }}/3</span>
            </button>

            <button
              type="button"
              class="btn-dock-clear"
              (click)="compareService.clearAll()"
              title="Clear comparison">
              <span class="material-symbols-outlined">delete_sweep</span>
              <span class="clear-text">Clear</span>
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: contents;
    }

    .compare-dock-container {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 1040;
      width: calc(100% - 28px);
      max-width: 1080px;
      animation: slideUp 0.26s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes slideUp {
      from { opacity: 0; transform: translate(-50%, 24px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }

    .dock-inner {
      background: #ffffff;
      border: 1px solid #ddd6d0;
      box-shadow: 0 16px 38px rgba(61, 43, 31, 0.16), 0 2px 8px rgba(0, 0, 0, 0.06);
      border-radius: 12px;
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      color: #000000;
    }

    .dock-slots-group {
      display: flex;
      align-items: center;
      gap: 12px;
      flex: 1;
      min-width: 0;
    }

    .dock-badge-indicator {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 700;
      color: #3d2b1f;
      white-space: nowrap;
      padding-right: 12px;
      border-right: 1px solid #ece6df;
    }

    .dock-badge-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .dock-title-text {
      color: #000000;
      font-weight: 700;
    }

    .dock-quota-pill {
      font-size: 10px;
      font-weight: 600;
      color: #8a6314;
      background: #faf6ee;
      border: 1px solid #e6ddd2;
      padding: 1px 7px;
      border-radius: 999px;
      line-height: 1.35;
    }

    .dock-icon {
      font-size: 20px;
      color: #8a6314;
    }

    .slots-container {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      flex: 1;
      min-width: 0;
    }

    .slot-item {
      display: flex;
      align-items: center;
      gap: 8px;
      background: #faf6ee66;
      border: 1px solid #e6ddd2;
      border-radius: 9px;
      padding: 5px 8px 5px 5px;
      min-width: 0;
    }

    .slot-item.empty {
      border: 1px dashed #d5cbc0;
      background: #ffffff;
      padding: 7px 10px;
    }

    .slot-thumb-wrap {
      position: relative;
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      border-radius: 6px;
      overflow: hidden;
      background: #f4ede0;
    }

    .slot-thumb {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .slot-pos-tag {
      position: absolute;
      bottom: 2px;
      left: 2px;
      font-size: 9px;
      font-weight: 700;
      padding: 1px 4px;
      border-radius: 4px;
      background: #3d2b1f;
      color: #ffffff;
      line-height: 1.1;
    }

    .slot-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }

    .slot-title {
      font-size: 12px;
      font-weight: 600;
      color: #000000;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .slot-price {
      font-size: 11.5px;
      font-weight: 700;
      color: #8a6314;
    }

    .btn-slot-remove {
      background: transparent;
      border: 1px solid #e6ddd2;
      color: #555555;
      border-radius: 50%;
      width: 20px;
      height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
      transition: all 0.15s ease;
    }

    .btn-slot-remove:hover {
      background: #fef2f2;
      border-color: #fca5a5;
      color: #dc2626;
    }

    .btn-slot-remove .material-symbols-outlined {
      font-size: 13px;
    }

    .empty-icon {
      font-size: 20px;
      color: #8a6314;
      flex-shrink: 0;
    }

    .empty-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .empty-title {
      font-size: 11.5px;
      font-weight: 600;
      color: #000000;
      white-space: nowrap;
    }

    .empty-sub {
      font-size: 10.5px;
      color: #555555;
      white-space: nowrap;
    }

    .dock-actions-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .btn-dock-compare {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      background: #3d2b1f;
      color: #ffffff;
      border: none;
      padding: 10px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(61, 43, 31, 0.22);
      transition: background 0.15s ease, transform 0.15s ease;
      white-space: nowrap;
    }

    .btn-dock-compare:hover {
      background: #2b1e15;
      transform: translateY(-1px);
    }

    .btn-dock-compare.is-waiting,
    .btn-dock-compare:disabled {
      background: #e6ddd2;
      color: #555555;
      box-shadow: none;
      cursor: not-allowed;
      transform: none;
    }

    .btn-dock-compare .material-symbols-outlined {
      font-size: 18px;
    }

    .dock-count-chip {
      background: rgba(255, 255, 255, 0.2);
      padding: 2px 7px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
    }

    .btn-dock-clear {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #ffffff;
      border: 1px solid #ddd6d0;
      color: #333333;
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .btn-dock-clear:hover {
      background: #fef2f2;
      border-color: #fca5a5;
      color: #dc2626;
    }

    .btn-dock-clear .material-symbols-outlined {
      font-size: 16px;
    }

    @media (max-width: 900px) {
      .dock-badge-indicator {
        display: none;
      }
    }

    @media (max-width: 768px) {
      .compare-dock-container {
        bottom: 12px;
        width: calc(100% - 20px);
      }

      .dock-inner {
        flex-direction: column;
        padding: 10px;
        gap: 10px;
      }

      .dock-slots-group {
        width: 100%;
      }

      .slots-container {
        grid-template-columns: 1fr;
      }

      .slot-item.empty {
        display: none;
      }

      .dock-actions-group {
        width: 100%;
      }

      .btn-dock-compare {
        flex: 1;
        justify-content: center;
      }
    }
  `]
})
export class PropertyCompareDockComponent {
  readonly compareService = inject(CompareService);
  readonly formatPriceIndian = formatPriceIndian;

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    img.src = 'assets/images/property-placeholder.jpg';
  }
}
