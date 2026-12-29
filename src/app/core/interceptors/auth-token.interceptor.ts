import { HttpInterceptorFn } from '@angular/common/http';

const ADMIN_TOKEN_KEY = 'findaplot_admin_token';
const DEVELOPER_TOKEN_KEY = 'findaplot_developer_token';
const USER_TOKEN_KEYS = ['findaplot_auth_token', 'findaplot_token', 'auth_token'];

function readToken(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function getUserToken(): string {
  for (const k of USER_TOKEN_KEYS) {
    const t = readToken(k);
    if (t) return t;
  }
  return '';
}

export const authTokenInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has('Authorization')) {
    return next(req);
  }

  const url = req.url;
  let token = '';

  if (
    url.includes('/api/admin/') ||
    url.includes('/api/workspace/admin-manage') ||
    url.includes('/api/analytics/clear')
  ) {
    token = readToken(ADMIN_TOKEN_KEY);
  } else if (url.includes('/api/developers/')) {
    token = readToken(DEVELOPER_TOKEN_KEY) || readToken(ADMIN_TOKEN_KEY);
  } else if (
    url.includes('/api/auth/') ||
    url.includes('/api/wallet/') ||
    url.includes('/api/subscriptions/') ||
    url.includes('/api/properties/upload.php')
  ) {
    token = getUserToken() || readToken(ADMIN_TOKEN_KEY) || readToken(DEVELOPER_TOKEN_KEY);
  }

  if (!token) {
    return next(req);
  }

  return next(
    req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`
      }
    })
  );
};
