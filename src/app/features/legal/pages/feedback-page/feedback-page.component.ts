import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { FooterComponent } from '../../../home/components/footer/footer.component';
import { HeaderComponent } from '../../../home/components/header/header.component';

export interface FeedbackCategory {
  label: string;
  icon: string;
}

@Component({
  selector: 'app-feedback-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HeaderComponent, FooterComponent],
  templateUrl: './feedback-page.component.html',
  styleUrl: './feedback-page.component.scss'
})
export class FeedbackPageComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly userRoles = [
    'Buyer / Investor',
    'Property Owner',
    'Developer / Builder',
    'General Visitor'
  ];

  readonly categories: FeedbackCategory[] = [
    { label: 'Website Experience', icon: 'web' },
    { label: 'Property Listing Issue', icon: 'home_work' },
    { label: 'Report Broker / Misleading Ad', icon: 'flag' },
    { label: 'Feature Suggestion', icon: 'lightbulb' },
    { label: 'Site Visit / Advisory', icon: 'tour' },
    { label: 'Billing & Subscription', icon: 'payments' }
  ];

  readonly ratingLabels = ['', 'Very Poor', 'Needs Improvement', 'Okay', 'Good', 'Excellent'];

  readonly userRole = signal<string>('Buyer / Investor');
  readonly category = signal<string>('Website Experience');
  readonly rating = signal<number>(5);
  readonly hoverRating = signal<number>(0);

  name = '';
  email = '';
  phone = '';
  propertyRef = '';
  message = '';

  readonly submitting = signal<boolean>(false);
  readonly submittedRef = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  setRating(val: number): void {
    this.rating.set(val);
  }

  submitFeedback(): void {
    this.errorMsg.set(null);

    if (this.rating() < 1 || this.rating() > 5) {
      this.errorMsg.set('Please select an overall experience rating.');
      return;
    }
    if (!this.name.trim() || this.name.trim().length < 2) {
      this.errorMsg.set('Please enter your full name.');
      return;
    }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(this.email.trim())) {
      this.errorMsg.set('Please enter a valid email address.');
      return;
    }
    if (this.message.trim().length < 10) {
      this.errorMsg.set('Please share at least 10 characters in your feedback.');
      return;
    }

    this.submitting.set(true);

    const payload = {
      userRole: this.userRole(),
      category: this.category(),
      rating: this.rating(),
      name: this.name.trim(),
      email: this.email.trim(),
      phone: this.phone.trim(),
      propertyRef: this.propertyRef.trim(),
      message: this.message.trim()
    };

    this.http.post<{ success?: boolean; data?: { referenceCode?: string }; message?: string }>(
      `${environment.apiUrl}/feedback/submit.php`,
      payload
    ).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const ref = res?.data?.referenceCode || 'FAP-FB-RECEIVED';
        this.submittedRef.set(ref);
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(err?.error?.message || 'Unable to submit feedback right now. Please try again.');
      }
    });
  }

  resetForm(): void {
    this.submittedRef.set(null);
    this.errorMsg.set(null);
    this.name = '';
    this.email = '';
    this.phone = '';
    this.propertyRef = '';
    this.message = '';
    this.rating.set(5);
    this.category.set('Website Experience');
    this.userRole.set('Buyer / Investor');
  }
}
