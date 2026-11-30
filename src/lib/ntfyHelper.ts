/**
 * @file ntfyHelper.ts
 * @description Helper functions for ntfy.sh decentralized push topic integration.
 */

import * as https from 'https';
import * as http from 'http';
import { HOSTED_PLATFORM_URL, getStoredBridgeUrl } from './urlHelper.ts';

/**
 * Generates a high-entropy cryptographically random topic ID
 */
export function generateNtfyTopic(channelId: string): string {
  const cleanId = channelId.replace(/[^a-zA-Z0-9]/g, '').substring(0, 8);
  const randomBytes = Array.from(crypto.getRandomValues(new Uint8Array(10)))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  return `cp_${cleanId}_${randomBytes}`;
}

/**
 * Returns the public subscription URL for standard mobile browsers and ntfy apps
 */
export function getNtfySubscribeUrl(topic: string, serverUrl = 'https://ntfy.sh'): string {
  const base = serverUrl.replace(/\/+$/, '');
  return `${base}/${topic}`;
}

/**
 * Returns the deep-link protocol URL to open directly in the native ntfy mobile app
 */
export function getNtfyAppDeepLink(topic: string, serverUrl = 'https://ntfy.sh'): string {
  const host = serverUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return `ntfy://${host}/${topic}`;
}

/**
 * Returns a universal, camera-friendly HTTPS pairing URL.
 * Native iOS Camera (and standard QR readers) do not support raw custom schemes like `ntfy://`
 * and will ignore them or fail to display a clickable banner.
 * This universal link routes through our smart bridge page (e.g. GitHub Pages static bridge),
 * which iOS Camera recognizes as a standard web link, then automatically prompts the user to launch the native ntfy app.
 */
export function getNtfyUniversalPairUrl(topic: string, serverUrl = 'https://ntfy.sh', origin = '', customBridgeUrl?: string): string {
  const cleanServer = serverUrl && serverUrl !== 'https://ntfy.sh' ? `server=${encodeURIComponent(serverUrl)}` : '';
  
  // Check if a custom static bridge (e.g. GitHub Pages) is specified or stored
  const bridge = (customBridgeUrl !== undefined ? customBridgeUrl : getStoredBridgeUrl()).trim().replace(/\/+$/, '');
  if (bridge) {
    const separator = bridge.includes('?') ? '&' : '?';
    const serverQuery = cleanServer ? `&${cleanServer}` : '';
    return `${bridge}${separator}topic=${encodeURIComponent(topic)}${serverQuery}`;
  }

  const baseOrigin = origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const serverParam = cleanServer ? `?${cleanServer}` : '';
  return `${baseOrigin}/pair/${encodeURIComponent(topic)}${serverParam}`;
}

export interface TestPingResult {
  success: boolean;
  status?: number;
  quotaReached?: boolean;
  deliveredVia?: 'client' | 'server';
  topic: string;
  serverUrl: string;
  responsePayload?: any;
  error?: string;
}

/**
 * Formats upstream ntfy HTTP error responses into user-friendly diagnostics
 * and detects HTTP 429 (code 42908) daily IP quota exhaustion.
 */
export function formatNtfyError(status: number | undefined, parsed: any, rawBody: string): { error: string; quotaReached: boolean } {
  const isQuota = status === 429 || parsed?.code === 42908 || parsed?.http === 429;
  if (isQuota) {
    return {
      quotaReached: true,
      error: 'Daily free message quota reached on ntfy.sh for this IP (HTTP 429). Visitor messages still save to your dashboard inbox; quota resets automatically or can be lifted with an ntfy token / custom server.',
    };
  }

  const upstreamMsg = parsed?.error || rawBody || 'Unexpected upstream response';
  return {
    quotaReached: false,
    error: status ? `HTTP ${status}: ${upstreamMsg}` : String(upstreamMsg),
  };
}

/**
 * Sends a notification via ntfy using the native https module to bypass 
 * undici/fetch DNS bugs in some cloud environments.
 */
export function sendNtfyPush(serverUrl: string, payload: any, authToken?: string): Promise<TestPingResult> {
  return new Promise((resolve) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(serverUrl);
    } catch (e) {
      return resolve({ success: false, topic: payload.topic, serverUrl, error: "Invalid URL: " + serverUrl });
    }
    
    // We only support https for secure pushes (http allowed for local/self-hosted relays)
    const client = parsedUrl.protocol === 'http:' ? http : https;

    const data = JSON.stringify(payload);
    const resolvedToken = (authToken || (typeof process !== 'undefined' ? process.env?.NTFY_TOKEN : '') || '').trim();
    const headers: Record<string, string | number> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Content-Length': Buffer.byteLength(data),
      'User-Agent': 'CloakPing/1.0 (Node.js/Https)',
    };

    // Attach bearer token if configured to bypass shared cloud IP rate limits
    if (resolvedToken) {
      headers['Authorization'] = `Bearer ${resolvedToken}`;
    }
    
    const req = client.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers,
    }, (res: any) => {
      let body = '';
      res.on('data', (chunk: any) => body += chunk);
      res.on('end', () => {
        let parsed: any = null;
        try { parsed = JSON.parse(body); } catch(e) { parsed = { text: body }; }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({
            success: true,
            status: res.statusCode,
            deliveredVia: 'server',
            topic: payload.topic,
            serverUrl,
            responsePayload: parsed,
          });
        } else {
          const formatted = formatNtfyError(res.statusCode, parsed, body);
          resolve({
            success: false,
            status: res.statusCode,
            quotaReached: formatted.quotaReached,
            deliveredVia: 'server',
            topic: payload.topic,
            serverUrl,
            responsePayload: parsed,
            error: formatted.error,
          });
        }
      });
    });
    
    req.on('error', (err: any) => {
      resolve({ success: false, topic: payload.topic, serverUrl, error: err.message || 'Network connection failed' });
    });
    
    // Timeout handler to prevent hanging
    req.on('timeout', () => {
      req.destroy();
      resolve({ success: false, topic: payload.topic, serverUrl, error: 'Connection timed out' });
    });
    req.setTimeout(5000); // 5 second timeout

    req.write(data);
    req.end();
  });
}

/**
 * Sends a test ping notification directly from the user's browser to ntfy.
 * Running client-side uses the user's residential IP rather than shared cloud egress IPs,
 * avoiding shared datacenter HTTP 429 quota limits.
 */
export async function sendTestNtfyPing(topic: string, serverUrl = 'https://ntfy.sh'): Promise<TestPingResult> {
  const cleanServer = serverUrl.replace(/\/+$/, '');
  try {
    // Omit `click` so tapping the notification opens the installed ntfy app directly to the topic
    const payload: any = {
      topic,
      title: '🔔 CloakPing Device Connection Test',
      message: `🎉 Success! Your phone is subscribed to push topic "${topic}". Push notifications are active.`,
      priority: 5, // Priority 5 = Urgent/Max for loud sound and banner
      tags: ['bell', 'shield', 'tada'],
      actions: [
        {
          action: 'view',
          label: 'Open CloakPing',
          url: HOSTED_PLATFORM_URL,
          clear: false,
        }
      ]
    };

    const res = await fetch(cleanServer, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const resText = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(resText);
    } catch {
      parsed = { text: resText };
    }

    if (res.ok) {
      return {
        success: true,
        status: res.status,
        deliveredVia: 'client',
        topic,
        serverUrl: cleanServer,
        responsePayload: parsed,
      };
    } else {
      const formatted = formatNtfyError(res.status, parsed, resText);
      return {
        success: false,
        status: res.status,
        quotaReached: formatted.quotaReached,
        deliveredVia: 'client',
        topic,
        serverUrl: cleanServer,
        responsePayload: parsed,
        error: formatted.error,
      };
    }
  } catch (err: any) {
    console.warn('Direct browser test ntfy ping failed, falling back to relay:', err);
    return {
      success: false,
      deliveredVia: 'client',
      topic,
      serverUrl: cleanServer,
      error: err.message || 'Network error connecting to ntfy.sh',
    };
  }
}
