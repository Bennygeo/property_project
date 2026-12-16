import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';

@Component({
  selector: 'app-developer-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './developer-login.component.html',
  styleUrl: './developer-login.component.css'
})
export class DeveloperLoginComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly notificationService = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly authMethod = signal<'otp' | 'corporate'>('otp');
  readonly step = signal<'credentials' | 'verify_otp'>('credentials');
  readonly isSubmitting = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly infoMessage = signal<string>('');

  // Form fields
  phone = '';
  otp = '';
  email = '';
  password = '';
  readonly showPassword = signal<boolean>(false);

  // Context returned by step 1
  readonly pendingCompanyName = signal<string>('');
  readonly pendingMaskedPhone = signal<string>('');
  readonly pending2faUserId = signal<number>(0);

  private returnUrl = '/developer';

  ngOnInit(): void {
    const qReturn = this.route.snapshot.queryParamMap.get('returnUrl');
    if (qReturn && qReturn.startsWith('/developer')) {
      this.returnUrl = qReturn;
    }

    if (this.authService.getDeveloperToken() && this.authService.isDeveloper()) {
      this.router.navigateByUrl(this.returnUrl);
    }
  }

  switchMethod(method: 'otp' | 'corporate'): void {
    this.authMethod.set(method);
    this.step.set('credentials');
    this.otp = '';
    this.errorMessage.set('');
    this.infoMessage.set('');
    this.pending2faUserId.set(0);
  }

  resetToCredentials(): void {
    this.step.set('credentials');
    this.otp = '';
    this.errorMessage.set('');
    this.infoMessage.set('');
  }

  requestMobileOtp(): void {
    const digits = this.phone.replace(/[^\d]/g, '');
    if (digits.length < 10) {
      this.errorMessage.set('Please enter your 10-digit registered mobile number.');
      return;
    }

    this.errorMessage.set('');
    this.infoMessage.set('');
    this.isSubmitting.set(true);

    this.authService.sendDeveloperOtp(this.phone).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        if (res?.success && res?.data) {
          this.pendingCompanyName.set(res.data.companyName || 'Authorized Builder');
          this.pendingMaskedPhone.set(res.data.maskedPhone || this.phone);
          this.step.set('verify_otp');
          const devHint = res.data.dummyOtp ? ` (Dev OTP: ${res.data.dummyOtp})` : '';
          this.infoMessage.set(`OTP sent via SMS to ${res.data.maskedPhone || 'registered mobile'}${devHint}.`);
        } else {
          this.errorMessage.set(res?.error || res?.message || 'Unable to send OTP for this mobile number.');
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(err?.error?.error || err?.error?.message || 'Network error while contacting developer authentication service.');
      }
    });
  }

  submitCorporateStep1(): void {
    if (!this.email.trim() || !this.password.trim()) {
      this.errorMessage.set('Please enter both your official email and password.');
      return;
    }

    this.errorMessage.set('');
    this.infoMessage.set('');
    this.isSubmitting.set(true);

    this.authService.developerPasswordLoginStep1(this.email.trim(), this.password).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        if (res?.success && res?.data?.requiresOtp) {
          this.pending2faUserId.set(Number(res.data.userId || 0));
          this.pendingCompanyName.set(res.data.companyName || 'Authorized Builder');
          this.pendingMaskedPhone.set(res.data.maskedPhone || 'registered mobile');
          this.step.set('verify_otp');
          const devHint = res.data.dummyOtp ? ` (Dev OTP: ${res.data.dummyOtp})` : '';
          this.infoMessage.set(`2FA OTP sent via SMS to ${res.data.maskedPhone || 'registered mobile'}${devHint}.`);
        } else {
          this.errorMessage.set(res?.error || res?.message || 'Invalid corporate credentials.');
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(err?.error?.error || err?.error?.message || 'Network error during corporate sign-in.');
      }
    });
  }

  verifyOtpAndSignIn(): void {
    const cleanOtp = this.otp.trim();
    if (cleanOtp.length < 4) {
      this.errorMessage.set('Please enter the 6-digit OTP code.');
      return;
    }

    this.errorMessage.set('');
    this.isSubmitting.set(true);

    const obs$ = this.authMethod() === 'otp'
      ? this.authService.verifyDeveloperOtp(this.phone, cleanOtp)
      : this.authService.verifyDeveloper2faOtp(this.pending2faUserId(), cleanOtp);

    obs$.subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        if (res?.success && res?.data?.token) {
          this.notificationService.show({
            type: 'success',
            title: 'Developer Workspace Unlocked',
            message: `Signed in as ${res.data.user?.name || 'Partner'} (${res.data.user?.companyName || 'Authorized Builder'}).`,
            icon: 'verified_user'
          });
          this.router.navigateByUrl(this.returnUrl);
        } else {
          this.errorMessage.set(res?.error || res?.message || 'OTP verification failed.');
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(err?.error?.error || err?.error?.message || 'Network error while verifying OTP.');
      }
    });
  }
}
