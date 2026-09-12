/**
 * @file ntfyHelper.ts
 * @description Helper functions for ntfy.sh decentralized push topic integration.
 */

import * as https from 'https';
import * as http from 'http';
import { HOSTED_PLATFORM_URL, getStoredBridgeUrl } from './urlHelper';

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
  topic: string;
  serverUrl: string;
  responsePayload?: any;
  error?: string;
}

/**
 * Sends a notification via ntfy using the native https module to bypass 
 * undici/fetch DNS bugs in some cloud environments.
 */
export function sendNtfyPush(serverUrl: string, payload: any): Promise<TestPingResult> {
  return new Promise((resolve) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(serverUrl);
    } catch (e) {
      return resolve({ success: false, topic: payload.topic, serverUrl, error: "Invalid URL: " + serverUrl });
    }
    
    // We only support https for secure pushes
    const client = parsedUrl.protocol === 'http:' ? http : https;

    const data = JSON.stringify(payload);
    
    const req = client.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        'User-Agent': 'CloakPing/1.0 (Node.js/Https)'
      }
    }, (res: any) => {
      let body = '';
      res.on('data', (chunk: any) => body += chunk);
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch(e) { parsed = { text: body }; }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ success: true, status: res.statusCode, topic: payload.topic, serverUrl, responsePayload: parsed });
        } else {
          resolve({ success: false, status: res.statusCode, topic: payload.topic, serverUrl, error: `HTTP ${res.statusCode}: ${body}` });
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
 * Sends a test ping notification to the user's phone via ntfy
 */
export async function sendTestNtfyPing(topic: string, serverUrl = 'https://ntfy.sh'): Promise<TestPingResult> {
  const cleanServer = serverUrl.replace(/\/+$/, '');
  try {
    const payload: any = {
      topic,
      title: '🔔 CloakPing Device Connection Test',
      message: `🎉 Success! Your phone is subscribed to push topic "${topic}". Push notifications are active.`,
      priority: 5, // Priority 5 = Urgent/Max for loud sound and banner
      tags: ['bell', 'shield', 'tada'],
      click: HOSTED_PLATFORM_URL, // Opens the hosted platform without sandbox cookie issues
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
        topic,
        serverUrl: cleanServer,
        responsePayload: parsed,
      };
    } else {
      return {
        success: false,
        status: res.status,
        topic,
        serverUrl: cleanServer,
        error: `Server responded with ${res.status}: ${resText}`,
      };
    }
  } catch (err: any) {
    console.error('Failed to send direct test ntfy ping:', err);
    return {
      success: false,
      topic,
      serverUrl: cleanServer,
      error: err.message || 'Network error connecting to ntfy.sh',
    };
  }
}
