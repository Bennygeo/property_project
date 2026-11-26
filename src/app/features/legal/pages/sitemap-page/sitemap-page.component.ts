import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../../home/components/footer/footer.component';
import { HeaderComponent } from '../../../home/components/header/header.component';

export interface SitemapLinkItem {
  label: string;
  route: string;
  desc?: string;
  queryParams?: Record<string, string>;
}

@Component({
  selector: 'app-sitemap-page',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent, FooterComponent],
  templateUrl: './sitemap-page.component.html',
  styleUrl: './sitemap-page.component.scss'
})
export class SitemapPageComponent implements OnInit {
  readonly exploreLinks: SitemapLinkItem[] = [
    { label: 'Home', route: '/', desc: 'Discover verified plots, gated layouts, and corridors' },
    { label: 'Search Properties & Plots', route: '/search', desc: 'Filter by district, budget, area, and approvals' },
    { label: 'Verified Developers & Builders', route: '/developers', desc: 'Explore RERA-registered promoters and track records' },
    { label: 'Find a Plot AI Concierge', route: '/ai', desc: 'Conversational property discovery and guidance' }
  ];

  readonly portalLinks: SitemapLinkItem[] = [
    { label: 'Post Property — Direct Registry', route: '/post-property', desc: 'Submit plots and layouts for compliance verification' },
    { label: 'Developer Workspace & Portal', route: '/developer', desc: 'Manage projects, inventory, and leads' },
    { label: 'Membership & Advisory Plans', route: '/subscriptions', desc: 'Compare buyer and developer subscription tiers' },
    { label: 'Investor Dashboard & Profile', route: '/profile', desc: 'View saved plots, shortlists, and recent visits' }
  ];

  readonly trustLinks: SitemapLinkItem[] = [
    { label: 'Privacy Policy', route: '/privacy-policy', desc: 'How we collect, protect, and govern personal data' },
    { label: 'Terms & Conditions', route: '/terms-and-conditions', desc: 'Platform rules, intermediary status, and legal terms' },
    { label: 'Safety Guide', route: '/safety-guide', desc: 'Fraud prevention tips and Tamil Nadu verification checklist' },
    { label: 'Share Feedback & Report Listing', route: '/feedback', desc: 'Submit suggestions or flag suspicious advertisements' }
  ];

  readonly propertyTypeLinks: SitemapLinkItem[] = [
    { label: 'Residential Plots', route: '/search', queryParams: { category: 'Residential Plots' } },
    { label: 'Gated Layouts', route: '/search', queryParams: { category: 'Gated Layouts' } },
    { label: 'Villas', route: '/search', queryParams: { category: 'Villas' } },
    { label: 'Apartments', route: '/search', queryParams: { category: 'Apartments' } },
    { label: 'Commercial Land', route: '/search', queryParams: { category: 'Commercial Land' } }
  ];

  readonly districts: string[] = [
    'Chennai',
    'Chengalpattu',
    'Kancheepuram',
    'Tiruvallur',
    'Coimbatore',
    'Madurai',
    'Tiruchirappalli',
    'Salem',
    'Krishnagiri',
    'Vellore',
    'Erode',
    'Tiruppur'
  ];

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }
}
