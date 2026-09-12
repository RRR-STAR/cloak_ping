/**
 * Hosted production domain for CloakPing.
 * In sandboxed Google environments (like Cloud Run / AI Studio dev containers: *.run.app, ais-dev-*),
 * external mobile devices (QR scanners, ntfy app link clicks) cannot access the sandbox URL
 * because Google checks for internal developer cookies, failing validation with an unknown error.
 * Routing through the hosted platform domain ensures cross-device and external notification links open seamlessly.
 */
export const HOSTED_PLATFORM_URL = 'https://cloakping.ai.studio';
export const BRIDGE_URL_STORAGE_KEY = 'cloakping_bridge_url';

/**
 * Default standalone GitHub Pages bridge deployment URL.
 * Bypasses cloud sandbox cookies completely for external phone cameras.
 */
export const DEFAULT_GITHUB_PAGES_BRIDGE_URL = 'https://rrr-star.github.io/cloakping-bridge';

/**
 * Retrieves the configured public static bridge URL (e.g. GitHub Pages: https://<username>.github.io/cloakping-bridge/)
 * Used by iOS camera scans to safely trigger ntfy:// deeplinking without sandbox cookie errors.
 */
export function getStoredBridgeUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(BRIDGE_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  }

  if (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_NTFY_BRIDGE_URL) {
    return ((import.meta as any).env.VITE_NTFY_BRIDGE_URL as string).trim().replace(/\/+$/, '');
  }

  // Fallback to the dedicated, live GitHub Pages bridge
  return DEFAULT_GITHUB_PAGES_BRIDGE_URL;
}

/**
 * Saves or clears the custom bridge URL in localStorage for cross-device pairing.
 */
export function setStoredBridgeUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const clean = url.trim().replace(/\/+$/, '');
  if (clean) {
    localStorage.setItem(BRIDGE_URL_STORAGE_KEY, clean);
  } else {
    localStorage.removeItem(BRIDGE_URL_STORAGE_KEY);
  }
}

/**
 * Helper to determine the publicly reachable origin of the application
 * for external mobile devices scanning QR codes, ntfy link clicks, or embedding widgets.
 */
export function getPublicAppOrigin(): string {
  // If an environment variable is explicitly provided, respect it
  if (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_PUBLIC_APP_URL) {
    return ((import.meta as any).env.VITE_PUBLIC_APP_URL as string).replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    // Check if the current origin is a Google Cloud Run sandbox or dev container
    const isSandboxEnv = 
      origin.includes('.run.app') || 
      origin.includes('googleusercontent.com') ||
      origin.includes('ais-dev-') ||
      origin.includes('ais-pre-');

    // In sandbox environments, always route external links to the hosted platform
    if (isSandboxEnv) {
      return HOSTED_PLATFORM_URL;
    }

    return origin;
  }

  return HOSTED_PLATFORM_URL;
}

export interface PairingRouteParams {
  isPairingRoute: boolean;
  topic: string;
  serverUrl: string;
  deepLink: string;
  webUrl: string;
}

/**
 * Parses the current window location to check if the user arrived via a device pairing link:
 * Supports /pair/:topic, /connect/:topic, ?pair=:topic, ?topic=:topic, #/pair/:topic
 */
export function getPairingParamsFromUrl(): PairingRouteParams {
  if (typeof window === 'undefined') {
    return {
      isPairingRoute: false,
      topic: '',
      serverUrl: 'https://ntfy.sh',
      deepLink: '',
      webUrl: '',
    };
  }

  const pathname = window.location.pathname || '';
  const searchParams = new URLSearchParams(window.location.search || '');
  const hash = window.location.hash || '';

  let topic = '';
  const rawServer = searchParams.get('server') || 'https://ntfy.sh';
  const serverUrl = rawServer.replace(/\/+$/, '');

  // 1. Check path matches: /pair/:topic or /connect/:topic
  const pathMatch = pathname.match(/^\/(?:pair|connect)(?:\/([^/?#]+))?/i);
  if (pathMatch) {
    if (pathMatch[1]) {
      topic = decodeURIComponent(pathMatch[1]);
    }
  }

  // 2. Check search parameters: ?pair=... or ?topic=... or ?t=...
  if (!topic) {
    const qTopic = searchParams.get('pair') || searchParams.get('topic') || searchParams.get('t');
    if (qTopic) {
      topic = decodeURIComponent(qTopic);
    }
  }

  // 3. Check hash matches: #/pair/:topic or #/connect/:topic
  if (!topic && hash) {
    const hashMatch = hash.match(/#\/(?:pair|connect)\/([^/?#]+)/i);
    if (hashMatch && hashMatch[1]) {
      topic = decodeURIComponent(hashMatch[1]);
    }
  }

  const isPairingRoute = Boolean(
    topic || 
    pathname.startsWith('/pair') || 
    pathname.startsWith('/connect')
  );

  const cleanTopic = topic.trim();
  const serverHost = serverUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const deepLink = cleanTopic ? `ntfy://${serverHost}/${cleanTopic}` : '';
  const webUrl = cleanTopic ? `${serverUrl}/${cleanTopic}` : '';

  return {
    isPairingRoute,
    topic: cleanTopic,
    serverUrl,
    deepLink,
    webUrl,
  };
}

