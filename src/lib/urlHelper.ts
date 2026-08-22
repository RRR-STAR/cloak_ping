/**
 * Helper to determine the publicly reachable origin of the application
 * for external mobile devices scanning QR codes or embedding widgets.
 */
export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}
