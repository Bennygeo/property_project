import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';

/**
 * Protects /developer and child routes by verifying a server-signed developer/admin JWT.
 * Redirects unauthorized or revoked sessions to /developer/login.
 */
export const developerAuthGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const token = authService.getDeveloperToken();
  if (!token || !authService.isDeveloper()) {
    return router.createUrlTree(['/developer/login'], {
      queryParams: { returnUrl: state.url }
    });
  }

  return authService.verifyDeveloperSession().pipe(
    map((res: any) => {
      if (res?.success && res?.data?.user) {
        if (res.data.token) {
          authService.setDeveloperSession(res.data.token, res.data.user);
        }
        return true;
      }
      authService.clearDeveloperSession();
      return router.createUrlTree(['/developer/login'], {
        queryParams: { returnUrl: state.url }
      });
    })
  );
};
