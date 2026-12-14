import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PropertyService, DeveloperSummary } from '../../../../core/services/property.service';
import { HeaderComponent } from '../../../home/components/header/header.component';
import { FooterComponent } from '../../../home/components/footer/footer.component';
import { TopConciergeBarComponent } from '../../../home/components/top-concierge-bar/top-concierge-bar.component';

export interface DeveloperSection {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  developers: DeveloperSummary[];
}

@Component({
  selector: 'app-developers-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    TopConciergeBarComponent,
    HeaderComponent,
    FooterComponent
  ],
  templateUrl: './developers-page.component.html',
  styleUrls: ['./developers-page.component.css']
})
export class DevelopersPageComponent implements OnInit {
  private readonly propertyService = inject(PropertyService);

  readonly allDevelopers = signal<DeveloperSummary[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly searchQuery = signal<string>('');
  readonly selectedDistrict = signal<string>('all');
  readonly selectedSort = signal<'projects' | 'experience' | 'name'>('projects');
  readonly displayLimit = signal<number>(48);

  private readonly failedLogos = new Set<string>();

  // Curated internet dummy corporate/real-estate brand logo URLs for developers without a custom uploaded logo
  private readonly dummyLogos: string[] = [
    'https://placehold.co/240x160/ffffff/0f172a/png?text=TRIBE+GROUP&font=montserrat',
    'https://placehold.co/240x160/3d5a45/ffffff/png?text=ZENVIAN&font=playfair-display',
    'https://api.dicebear.com/9.x/shapes/svg?seed=TMCGroup&backgroundColor=ffffff',
    'https://placehold.co/240x160/ffffff/9a8446/png?text=ORIGEN+REALTY&font=lato',
    'https://placehold.co/240x160/ffffff/3b1d75/png?text=ASBL&font=raleway',
    'https://ui-avatars.com/api/?name=T&background=1d70e8&color=ffffff&size=200&bold=true&font-size=0.55',
    'https://placehold.co/240x160/ffffff/1e293b/png?text=TRISHALA&font=poppins',
    'https://placehold.co/240x160/f1f5f9/0f172a/png?text=ASSETZ&font=oswald',
    'https://placehold.co/240x160/ffffff/b45309/png?text=EMBASSY&font=montserrat',
    'https://placehold.co/240x160/ffffff/475569/png?text=VISHUDDH&font=playfair-display',
    'https://api.dicebear.com/9.x/icons/svg?seed=HorizonEstates&backgroundColor=eff6ff',
    'https://placehold.co/240x160/0f172a/f8fafc/png?text=CREST+HOMES&font=raleway',
    'https://api.dicebear.com/9.x/shapes/svg?seed=ApexPromoters&backgroundColor=f8fafc',
    'https://placehold.co/240x160/ffffff/047857/png?text=VERDANT&font=poppins',
    'https://ui-avatars.com/api/?name=SD&background=0f766e&color=ffffff&size=200&bold=true',
    'https://placehold.co/240x160/1e293b/fbbf24/png?text=CROWN+LAND&font=lato'
  ];

  // Available districts from current catalog
  readonly availableDistricts = computed<string[]>(() => {
    const set = new Set<string>();
    for (const d of this.allDevelopers()) {
      if (d.districts && Array.isArray(d.districts)) {
        d.districts.forEach(dist => {
          if (dist && dist !== 'Tamil Nadu') set.add(dist);
        });
      }
    }
    return Array.from(set).sort();
  });

  // Filtered developers based on search and district
  readonly filteredDevelopers = computed<DeveloperSummary[]>(() => {
    let list = this.allDevelopers();
    const q = this.searchQuery().trim().toLowerCase();
    const dist = this.selectedDistrict();

    if (dist !== 'all') {
      list = list.filter(d => d.districts?.some(item => item.toLowerCase() === dist.toLowerCase()));
    }

    if (q) {
      list = list.filter(d =>
        d.name.toLowerCase().includes(q) ||
        d.districts?.some(di => di.toLowerCase().includes(q)) ||
        (d.reraNumber || '').toLowerCase().includes(q)
      );
    }

    const sortBy = this.selectedSort();
    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'experience') {
        const yrA = this.parseEstablishedYear(a.establishedYear) ?? 9999;
        const yrB = this.parseEstablishedYear(b.establishedYear) ?? 9999;
        if (yrA !== yrB) return yrA - yrB;
      }
      if ((b.projectCount || 0) !== (a.projectCount || 0)) {
        return (b.projectCount || 0) - (a.projectCount || 0);
      }
      return a.name.localeCompare(b.name);
    });
  });

  // Paginated/windowed list for fast initial render
  readonly visibleDevelopers = computed<DeveloperSummary[]>(() => {
    return this.filteredDevelopers().slice(0, this.displayLimit());
  });

  readonly categorizedSections = computed<DeveloperSection[]>(() => {
    const list = this.visibleDevelopers();
    if (list.length === 0) return [];

    const flagship: DeveloperSummary[] = [];
    const established: DeveloperSummary[] = [];
    const regional: DeveloperSummary[] = [];

    for (const dev of list) {
      const yrs = this.getYearsExperience(dev) ?? 0;
      const projects = dev.projectCount || 0;
      if (projects >= 3 || yrs >= 15) {
        flagship.push(dev);
      } else if (projects >= 2 || yrs >= 8) {
        established.push(dev);
      } else {
        regional.push(dev);
      }
    }

    // Ensure Flagship has top entries if none met the strict threshold
    if (flagship.length === 0 && list.length > 0) {
      const promoted = list.slice(0, Math.min(6, list.length));
      const promotedSet = new Set(promoted.map(d => d.name));
      return [
        {
          id: 'flagship',
          eyebrow: '01 · FLAGSHIP DEVELOPERS',
          title: 'Leading Promoters',
          subtitle: 'Top RERA-registered developers with active plotted layouts and residential projects.',
          developers: promoted
        },
        ...(list.length > promoted.length
          ? [{
              id: 'regional',
              eyebrow: '02 · REGIONAL DEVELOPERS',
              title: 'Local & Boutique Builders',
              subtitle: 'Focused regional promoters serving emerging Tamil Nadu corridors.',
              developers: list.filter(d => !promotedSet.has(d.name))
            }]
          : [])
      ];
    }

    const sections: DeveloperSection[] = [];
    if (flagship.length > 0) {
      sections.push({
        id: 'flagship',
        eyebrow: '01 · FLAGSHIP DEVELOPERS',
        title: 'Flagship & Legacy Promoters',
        subtitle: 'Established RERA-registered developers with multi-project portfolios and proven delivery records.',
        developers: flagship
      });
    }
    if (established.length > 0) {
      sections.push({
        id: 'established',
        eyebrow: '02 · ESTABLISHED PROMOTERS',
        title: 'Growing Residential & Plot Builders',
        subtitle: 'Verified developers actively delivering gated layouts and apartments across Tamil Nadu.',
        developers: established
      });
    }
    if (regional.length > 0) {
      sections.push({
        id: 'regional',
        eyebrow: '03 · REGIONAL & BOUTIQUE',
        title: 'Corridor Specialists',
        subtitle: 'Focused local promoters crafting plotted developments and boutique homes.',
        developers: regional
      });
    }
    return sections;
  });

  readonly hasMore = computed<boolean>(() => {
    return this.visibleDevelopers().length < this.filteredDevelopers().length;
  });

  readonly totalProjectsCount = computed<number>(() => {
    return this.allDevelopers().reduce((acc, d) => acc + (d.projectCount || 1), 0);
  });

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' });
    this.loadDevelopers();
  }

  loadDevelopers(): void {
    this.isLoading.set(true);
    this.propertyService.fetchBuilders().subscribe({
      next: (builders) => {
        this.isLoading.set(false);
        this.allDevelopers.set(builders || []);
      },
      error: () => {
        this.isLoading.set(false);
        this.allDevelopers.set([]);
      }
    });
  }

  loadMore(): void {
    this.displayLimit.update(curr => curr + 48);
  }

  viewAllDevelopers(): void {
    this.clearFilters();
    this.displayLimit.set(Math.max(this.allDevelopers().length, 100));
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.selectedDistrict.set('all');
    this.selectedSort.set('projects');
  }

  getYearsExperience(dev: DeveloperSummary): number | null {
    const yr = this.parseEstablishedYear(dev.establishedYear);
    if (!yr) return null;
    return Math.max(1, new Date().getFullYear() - yr);
  }

  getCompletedDisplay(dev: DeveloperSummary): string {
    const raw = (dev.projectsCompleted || '').trim();
    return raw ? raw : String(Math.max(1, dev.projectCount || 0));
  }

  getDeliveredDisplay(dev: DeveloperSummary): string {
    const raw = (dev.deliveredSqFt || '').trim();
    return raw ? raw : 'RERA Verified';
  }

  getCompletedPercent(dev: DeveloperSummary): number {
    const completedNum = parseInt((dev.projectsCompleted || '').replace(/[^\d]/g, ''), 10);
    const completed = Number.isFinite(completedNum) && completedNum > 0 ? completedNum : Math.max(1, dev.projectCount || 1);
    const active = Math.max(0, dev.projectCount || 0);
    const upcoming = Math.max(0, dev.upcomingProjectsCount || 0);
    const total = completed + active + upcoming;
    if (total <= 0) return 65;
    return Math.min(92, Math.max(20, Math.round((completed / total) * 100)));
  }

  getAboutSnippet(dev: DeveloperSummary): string {
    const raw = (dev.about || '').trim();
    if (raw) {
      return raw.length > 135 ? raw.slice(0, 132).trimEnd() + '...' : raw;
    }
    const locs = (dev.districts && dev.districts.length > 0) ? dev.districts.slice(0, 2).join(' & ') : 'Tamil Nadu';
    const rera = dev.reraNumber || 'TNRERA Registered';
    return `${rera} promoter developing verified plots and residential projects across ${locs}.`;
  }

  getTagline(dev: DeveloperSummary): string {
    const raw = (dev.about || '').trim();
    if (raw) {
      const firstSentence = raw.split(/[.!?]/)[0]?.trim() || raw;
      return firstSentence.length > 56 ? firstSentence.slice(0, 53).trimEnd() + '...' : firstSentence;
    }
    const primaryDist = (dev.districts && dev.districts[0]) ? dev.districts[0] : 'Tamil Nadu';
    return `Verified RERA Promoter · ${primaryDist}`;
  }

  getDeliveredShort(dev: DeveloperSummary): string {
    const raw = (dev.projectsCompleted || '').trim();
    if (raw) return raw;
    return `${Math.max(1, dev.projectCount || 1)}+`;
  }

  scrollToCatalog(): void {
    if (typeof document === 'undefined') return;
    document.getElementById('developers-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private parseEstablishedYear(raw?: string): number | null {
    if (!raw) return null;
    const match = String(raw).match(/\b(19|20)\d{2}\b/);
    return match ? parseInt(match[0], 10) : null;
  }

  getDeveloperLogo(dev: DeveloperSummary): string {
    if (dev.logoUrl && !this.failedLogos.has(dev.name)) {
      return dev.logoUrl;
    }
    const idx = this.hashName(dev.name) % this.dummyLogos.length;
    return this.dummyLogos[idx];
  }

  onLogoError(event: Event, dev: DeveloperSummary): void {
    const img = event.target as HTMLImageElement | null;
    if (!img) return;
    if (dev.logoUrl && !this.failedLogos.has(dev.name)) {
      this.failedLogos.add(dev.name);
      const idx = this.hashName(dev.name) % this.dummyLogos.length;
      img.src = this.dummyLogos[idx];
      return;
    }
    const fallbackUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(dev.name)}&background=0066ff&color=fff&size=200&bold=true&rounded=false`;
    if (img.src !== fallbackUrl) {
      img.src = fallbackUrl;
    }
  }

  private hashName(name: string): number {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = (hash << 5) - hash + name.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }
}

