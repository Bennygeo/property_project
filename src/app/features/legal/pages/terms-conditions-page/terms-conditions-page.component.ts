import { CommonModule } from '@angular/common';
import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../../home/components/footer/footer.component';
import { HeaderComponent } from '../../../home/components/header/header.component';

export interface TermsSectionMeta {
  id: string;
  num: string;
  title: string;
}

@Component({
  selector: 'app-terms-conditions-page',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent, FooterComponent],
  templateUrl: './terms-conditions-page.component.html',
  styleUrl: './terms-conditions-page.component.scss'
})
export class TermsConditionsPageComponent implements OnInit {
  readonly sections: TermsSectionMeta[] = [
    { id: 'definitions-and-scope', num: '01', title: 'Definitions & Platform Scope' },
    { id: 'eligibility-and-accounts', num: '02', title: 'User Eligibility & Accounts' },
    { id: 'listings-and-verification', num: '03', title: 'Property Listings & Verification' },
    { id: 'subscriptions-and-payments', num: '04', title: 'Subscriptions, Billing & Refunds' },
    { id: 'prohibited-conduct', num: '05', title: 'Prohibited Conduct & Restrictions' },
    { id: 'intellectual-property', num: '06', title: 'Intellectual Property Rights' },
    { id: 'disclaimers-and-liability', num: '07', title: 'Intermediary Status & Disclaimers' },
    { id: 'termination-and-indemnity', num: '08', title: 'Termination & Indemnification' },
    { id: 'governing-law-and-contact', num: '09', title: 'Governing Law & Legal Contact' }
  ];

  readonly activeSection = signal<string>('definitions-and-scope');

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
