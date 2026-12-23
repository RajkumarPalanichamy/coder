import { NextResponse } from 'next/server';

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// Reachable without signing in. Each entry covers that exact address and anything below it;
// the landing page '/' is matched on its own, because every address starts with '/'.
const PUBLIC_ROUTES = [
  '/login', '/register', '/unauthorized', '/img', '/logos',
  '/api/auth/login', '/api/auth/logout', '/api/auth/register',
  '/api/check-env', '/api/test-auth', '/api/debug-dashboard', '/test-auth'
];
const ADMIN_ROUTES = ['/admin', '/api/admin'];
// Images and icons sitting directly in /public, such as /logo1.jpg
const PUBLIC_FILE = /^\/[^/]+\.(?:svg|png|jpe?g|gif|webp|ico|txt|xml)$/i;
const IDENTITY_HEADERS = ['user-id', 'user-role', 'user-email'];

const isUnder = (pathname, route) => pathname === route || pathname.startsWith(`${route}/`);

const decodePart = (part) =>
  Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
const decodeJson = (part) => JSON.parse(new TextDecoder().decode(decodePart(part)));

/**
 * Checks the login token and returns what it says, or null when it is invalid or expired.
 * Uses Web Crypto because middleware runs on the Edge runtime, where jsonwebtoken cannot.
 */
async function readToken(token) {
  try {
    const [header, payload, signature] = token.split('.');
    if (decodeJson(header).alg !== 'HS256') return null;

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw', encoder.encode(JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC', key, decodePart(signature), encoder.encode(`${header}.${payload}`)
    );
    if (!valid) return null;

    const claims = decodeJson(payload);
    return claims.exp && claims.exp * 1000 <= Date.now() ? null : claims;
  } catch {
    return null;
  }
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;
  const isApi = isUnder(pathname, '/api');

  // Only this file may say who the user is - never the caller
  const headers = new Headers(request.headers);
  IDENTITY_HEADERS.forEach((name) => headers.delete(name));

  const isPublic =
    pathname === '/' ||
    PUBLIC_FILE.test(pathname) ||
    PUBLIC_ROUTES.some((route) => isUnder(pathname, route));
  if (isPublic) {
    return NextResponse.next({ request: { headers } });
  }

  const token = request.cookies.get('token')?.value;
  const user = token ? await readToken(token) : null;

  if (!user) {
    // API callers need a real 401: a redirect would hand them the login page as a success
    const response = isApi
      ? NextResponse.json({ error: 'Authentication required' }, { status: 401 })
      : NextResponse.redirect(new URL('/login', request.url));
    if (token) response.cookies.delete('token');
    return response;
  }

  // The student practice page reads its questions from this one admin address
  const isSharedRead = pathname === '/api/admin/mcqs' && request.method === 'GET';
  const isAdminRoute = ADMIN_ROUTES.some((route) => isUnder(pathname, route));
  if (isAdminRoute && !isSharedRead && user.role !== 'admin') {
    return isApi
      ? NextResponse.json({ error: 'Admin access required' }, { status: 403 })
      : NextResponse.redirect(new URL('/unauthorized', request.url));
  }

  // Admins have their own dashboard
  if (isUnder(pathname, '/dashboard') && user.role === 'admin') {
    return NextResponse.redirect(new URL('/admin/dashboard', request.url));
  }

  headers.set('user-id', user.userId);
  headers.set('user-role', user.role);
  headers.set('user-email', encodeURI(user.email || ''));
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
