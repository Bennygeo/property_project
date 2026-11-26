import { CommonModule } from '@angular/common';
import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../../home/components/footer/footer.component';
import { HeaderComponent } from '../../../home/components/header/header.component';

export interface PrivacySectionMeta {
  id: string;
  num: string;
  title: string;
}

@Component({
  selector: 'app-privacy-policy-page',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent, FooterComponent],
  templateUrl: './privacy-policy-page.component.html',
  styleUrl: './privacy-policy-page.component.scss'
})
export class PrivacyPolicyPageComponent implements OnInit {
  readonly sections: PrivacySectionMeta[] = [
    { id: 'personal-data-we-collect', num: '01', title: 'Personal Data We Collect' },
    { id: 'how-we-use-data', num: '02', title: 'How We Use Your Personal Data' },
    { id: 'who-we-share-with', num: '03', title: 'Who We Share Your Personal Data With' },
    { id: 'storage-and-retention', num: '04', title: 'Data Storage and Retention' },
    { id: 'your-rights', num: '05', title: 'Your Rights' },
    { id: 'data-protection', num: '06', title: 'Data Protection Practices' },
    { id: 'third-party-services', num: '07', title: 'Third-Party Websites, Apps and Services' },
    { id: 'children-privacy', num: '08', title: "Children's Privacy" },
    { id: 'policy-changes', num: '09', title: 'Changes to This Privacy Policy' },
    { id: 'grievance-office', num: '10', title: 'How to Contact Us – Grievance Office' }
  ];

  readonly activeSection = signal<string>('personal-data-we-collect');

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
