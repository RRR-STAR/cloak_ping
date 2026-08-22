/**
 * @file ntfyHelper.ts
 * @description Helper functions for ntfy.sh decentralized push topic integration.
 */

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

export interface TestPingResult {
  success: boolean;
  status?: number;
  topic: string;
  serverUrl: string;
  responsePayload?: any;
  error?: string;
}

/**
 * Sends a test ping notification to the user's phone via ntfy
 */
export async function sendTestNtfyPing(topic: string, serverUrl = 'https://ntfy.sh'): Promise<TestPingResult> {
  const cleanServer = serverUrl.replace(/\/+$/, '');
  try {
    const payload = {
      topic,
      title: '🔔 CloakPing Device Connection Test',
      message: `🎉 Success! Your phone is subscribed to push topic "${topic}". Push notifications are active.`,
      priority: 5, // Priority 5 = Urgent/Max for loud sound and banner
      tags: ['bell', 'shield', 'tada'],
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
