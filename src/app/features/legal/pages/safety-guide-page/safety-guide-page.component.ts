import { CommonModule } from '@angular/common';
import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../../home/components/footer/footer.component';
import { HeaderComponent } from '../../../home/components/header/header.component';

export interface SafetySectionMeta {
  id: string;
  num: string;
  title: string;
}

@Component({
  selector: 'app-safety-guide-page',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent, FooterComponent],
  templateUrl: './safety-guide-page.component.html',
  styleUrl: './safety-guide-page.component.scss'
})
export class SafetyGuidePageComponent implements OnInit {
  readonly sections: SafetySectionMeta[] = [
    { id: 'golden-rules', num: '01', title: 'Golden Rules for Safe Transactions' },
    { id: 'common-scams', num: '02', title: 'Common Real Estate Scams to Avoid' },
    { id: 'buyer-checklist', num: '03', title: 'Plot & Property Verification Checklist' },
    { id: 'seller-safety', num: '04', title: 'Safety Tips for Owners & Developers' },
    { id: 'online-security', num: '05', title: 'Account, OTP & Payment Security' },
    { id: 'report-fraud', num: '06', title: 'How to Report Suspicious Activity' }
  ];

  readonly activeSection = signal<string>('golden-rules');

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  scrollToSection(id: string): void {
    this.activeSection.set(id);
    if (typeof document === 'undefined') return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
