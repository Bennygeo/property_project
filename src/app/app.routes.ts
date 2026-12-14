import { Routes } from '@angular/router';
import { postPropertyLeaveGuard } from './core/guards/post-property-leave.guard';
import { developerAuthGuard } from './core/guards/developer-auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [() => typeof window !== 'undefined' && /^\/plotter(\/|$)/i.test(window.location.pathname)],
    loadComponent: () => import('./features/site-explorer/pages/site-explorer-page/site-explorer-page.component').then(m => m.SiteExplorerPageComponent),
    title: 'Aranya Meadows — Interactive 3D Site Explorer'
  },
  {
    path: '',
    loadComponent: () => import('./features/home/pages/home-page/home-page.component').then(m => m.HomePageComponent),
    title: 'Find a Plot — See Every Detail. Choose with Confidence.'
  },
  {
    path: 'search',
    loadComponent: () => import('./features/search/pages/search-page/search-page.component').then(m => m.SearchPageComponent),
    data: { preload: true },
    title: 'Search Properties, Plots & Apartments — Find a Plot Registry'
  },
  {
    path: 'ask-ai',
    loadComponent: () => import('./features/ai-search/pages/ai-search-page/ai-search-page.component').then(m => m.AiSearchPageComponent),
    title: 'Ask AI — Conversational Property Search | Find a Plot'
  },
  {
    path: 'ai-search',
    redirectTo: 'ask-ai',
    pathMatch: 'full'
  },
  {
    path: 'property/:id',
    loadComponent: () => import('./features/property-details/pages/property-details-page/property-details-page.component').then(m => m.PropertyDetailsPageComponent),
    data: { preload: true },
    title: 'Property Details — Find a Plot Registry'
  },
  {
    path: 'builder/:name',
    loadComponent: () => import('./features/builder/pages/builder-showcase-page/builder-showcase-page.component').then(m => m.BuilderShowcasePageComponent),
    title: 'Developer Profile & Projects — Find a Plot'
  },
  {
    path: 'developers',
    loadComponent: () => import('./features/builder/pages/developers-page/developers-page.component').then(m => m.DevelopersPageComponent),
    title: 'Developers & Builders — Find a Plot'
  },
  {
    path: 'developer/login',
    loadComponent: () => import('./features/developer/pages/developer-login/developer-login.component').then(m => m.DeveloperLoginComponent),
    title: 'Developer Sign-In — Find a Plot'
  },
  {
    path: 'developer',
    canActivate: [developerAuthGuard],
    loadComponent: () => import('./features/developer/pages/developer-portal/developer-portal.component').then(m => m.DeveloperPortalComponent),
    title: 'Developer Workspace & Project Portal — Find a Plot'
  },
  {
    path: 'developer/portal',
    redirectTo: 'developer',
    pathMatch: 'full'
  },
  {
    path: 'developer/post-project',
    redirectTo: 'developer',
    pathMatch: 'full'
  },
  {
    path: 'builders',
    redirectTo: 'developers',
    pathMatch: 'full'
  },
  {
    path: 'profile',
    loadComponent: () => import('./features/profile/pages/user-profile-page/user-profile-page.component').then(m => m.UserProfilePageComponent),
    title: 'Investor Dashboard & Profile — Find a Plot Registry'
  },
  {
    path: 'subscriptions',
    loadComponent: () => import('./features/subscriptions/pages/subscription-page/subscription-page.component').then(m => m.SubscriptionPageComponent),
    title: 'Membership & Advisory Subscriptions — Find a Plot'
  },
  {
    path: 'membership',
    redirectTo: 'subscriptions',
    pathMatch: 'full'
  },
  {
    path: 'plans',
    redirectTo: 'subscriptions',
    pathMatch: 'full'
  },
  {
    path: 'admin/login',
    loadComponent: () => import('./features/admin/pages/admin-login/admin-login.component').then(m => m.AdminLoginComponent),
    title: 'Administrative Sign In — Find a Plot Compliance Portal'
  },
  {
    path: 'admin/profile',
    loadComponent: () => import('./features/admin/pages/admin-profile/admin-profile.component').then(m => m.AdminProfileComponent),
    title: 'Admin Officer Profile & Audit Logs — Find a Plot Portal'
  },
  {
    path: 'portal/sales',
    loadComponent: () => import('./features/admin/pages/role-portal/role-portal.component').then(m => m.RolePortalComponent),
    data: { role: 'sales_executive' },
    title: 'Sales Executive Workspace — Find a Plot'
  },
  {
    path: 'portal/advisor',
    loadComponent: () => import('./features/admin/pages/role-portal/role-portal.component').then(m => m.RolePortalComponent),
    data: { role: 'property_advisor' },
    title: 'Property Advisor Desk — Find a Plot'
  },
  {
    path: 'portal/operations',
    loadComponent: () => import('./features/admin/pages/role-portal/role-portal.component').then(m => m.RolePortalComponent),
    data: { role: 'operations_executive' },
    title: 'Operations & Site Visits — Find a Plot'
  },
  {
    path: 'portal/finance',
    loadComponent: () => import('./features/admin/pages/role-portal/role-portal.component').then(m => m.RolePortalComponent),
    data: { role: 'finance_admin' },
    title: 'Finance & Revenue Controller — Find a Plot'
  },
  {
    path: 'portal/gis',
    loadComponent: () => import('./features/admin/pages/role-portal/role-portal.component').then(m => m.RolePortalComponent),
    data: { role: 'content_gis_admin' },
    title: 'Content & Spatial GIS Studio — Find a Plot'
  },
  {
    path: 'portal',
    loadComponent: () => import('./features/admin/pages/role-portal/role-portal.component').then(m => m.RolePortalComponent),
    title: 'Operational Workspace Portal — Find a Plot'
  },
  {
    path: 'admin/roles',
    loadComponent: () => import('./features/admin/pages/admin-roles/admin-roles.component').then(m => m.AdminRolesComponent),
    title: 'Role & Staff Access Governance — Find a Plot Super Admin'
  },
  {
    path: 'admin/site-visits',
    loadComponent: () => import('./features/admin/pages/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
    title: 'Site Visit Requests — Find a Plot Admin'
  },
  {
    path: 'admin/compare',
    loadComponent: () => import('./features/admin/pages/admin-search-compare/admin-search-compare.component').then(m => m.AdminSearchCompareComponent),
    title: 'Admin Property Search & Comparison Matrix — Find a Plot'
  },
  {
    path: 'admin/search',
    redirectTo: 'admin/compare',
    pathMatch: 'full'
  },
  {
    path: 'admin',
    loadComponent: () => import('./features/admin/pages/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
    title: 'Four-Eyes Review & Admin Compliance Portal — Find a Plot'
  },
  {
    path: 'post-property',
    loadComponent: () => import('./features/properties/pages/post-property-page/post-property-page.component').then(m => m.PostPropertyPageComponent),
    canDeactivate: [postPropertyLeaveGuard],
    title: 'Post Property — Direct Registry — Find a Plot'
  },
  {
    path: 'ai',
    loadComponent: () => import('./features/home/components/ai-chat-modal/ai-chat-modal.component').then(m => m.AiChatModalComponent),
    title: 'Find a Plot AI Concierge — Conversational Property Intelligence'
  },
  {
    path: 'privacy-policy',
    loadComponent: () => import('./features/legal/pages/privacy-policy-page/privacy-policy-page.component').then(m => m.PrivacyPolicyPageComponent),
    title: 'Privacy Policy — Find a Plot Registry'
  },
  {
    path: 'privacy',
    redirectTo: 'privacy-policy',
    pathMatch: 'full'
  },
  {
    path: 'feedback',
    loadComponent: () => import('./features/legal/pages/feedback-page/feedback-page.component').then(m => m.FeedbackPageComponent),
    title: 'Feedback — Find a Plot Registry'
  },
  {
    path: 'safety-guide',
    loadComponent: () => import('./features/legal/pages/safety-guide-page/safety-guide-page.component').then(m => m.SafetyGuidePageComponent),
    title: 'Safety Guide — Find a Plot Registry'
  },
  {
    path: 'safety',
    redirectTo: 'safety-guide',
    pathMatch: 'full'
  },
  {
    path: 'terms-and-conditions',
    loadComponent: () => import('./features/legal/pages/terms-conditions-page/terms-conditions-page.component').then(m => m.TermsConditionsPageComponent),
    title: 'Terms & Conditions — Find a Plot Registry'
  },
  {
    path: 'terms',
    redirectTo: 'terms-and-conditions',
    pathMatch: 'full'
  },
  {
    path: 'sitemap',
    loadComponent: () => import('./features/legal/pages/sitemap-page/sitemap-page.component').then(m => m.SitemapPageComponent),
    title: 'Sitemap — Find a Plot Registry'
  },
  {
    path: 'site-explorer',
    loadComponent: () => import('./features/site-explorer/pages/site-explorer-page/site-explorer-page.component').then(m => m.SiteExplorerPageComponent),
    title: 'Aranya Meadows — Interactive 3D Site Explorer'
  },
  {
    path: 'sp-demo',
    redirectTo: 'site-explorer',
    pathMatch: 'full'
  },
  {
    path: '**',
    redirectTo: ''
  }
];
