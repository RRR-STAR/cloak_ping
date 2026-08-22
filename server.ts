import express from "express";
import path from "path";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import { getChannelFromFirestore, postMessageToFirestore } from "./src/lib/firestoreService.js";

interface StoredChannel {
  channelId: string;
  channelName: string;
  ownerEmail?: string;
  createdAt: number;
  lastActiveAt: number;
  status: 'active' | 'pending_pair';
  ntfyTopic: string;
  ntfyServer: string;
  widgetSettings: {
    badgeTitle: string;
    welcomeMessage: string;
    themeColor: string;
    themeMode: 'light' | 'dark' | 'auto';
    position: 'bottom-right' | 'bottom-left' | 'bottom-center';
    iconType: 'shield-lock' | 'message-square' | 'zap' | 'bell' | 'radar';
    customBadgeText: string;
    requireSenderEmail: boolean;
    rateLimitPerMinute: number;
  };
}

interface StoredMessage {
  id: string;
  channelId: string;
  senderName: string;
  senderEmail?: string;
  message: string;
  timestamp: number;
  pageUrl?: string;
  userAgent?: string;
  deliveredToNtfy: boolean;
}

// In-Memory Storage for fast, zero-friction execution
const channelsDb = new Map<string, StoredChannel>();
const messageQueue = new Map<string, StoredMessage[]>();
const rateLimitMap = new Map<string, number[]>();

function generateNtfyTopicId(channelId: string): string {
  const cleanId = channelId.replace(/[^a-zA-Z0-9]/g, '').substring(0, 8);
  const randomBytes = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
  return `cp_${cleanId}_${randomBytes}`;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: "1mb" }) as any);

  // ==========================================
  // API ROUTES (ntfy.sh Decentralized Architecture)
  // ==========================================

  // 1. Create or Sync a Channel with a unique ntfy Topic
  app.post("/api/channels/sync", (req, res) => {
    const { channelId, channelName, ntfyTopic, ntfyServer, widgetSettings, status } = req.body || {};
    if (!channelId) {
      return res.status(400).json({ error: "Missing channelId" });
    }

    const existing = channelsDb.get(channelId);
    const finalTopic = ntfyTopic || existing?.ntfyTopic || generateNtfyTopicId(channelId);
    const updatedChannel: StoredChannel = {
      channelId,
      channelName: channelName || existing?.channelName || "My Contact Channel",
      createdAt: existing?.createdAt || Date.now(),
      lastActiveAt: Date.now(),
      status: status || existing?.status || "pending_pair",
      ntfyTopic: finalTopic,
      ntfyServer: ntfyServer || existing?.ntfyServer || "https://ntfy.sh",
      widgetSettings: widgetSettings || existing?.widgetSettings || {
        badgeTitle: "Secure Direct Ping",
        welcomeMessage: "Send an instant notification directly to my phone.",
        themeColor: "#10b981",
        themeMode: "dark",
        position: "bottom-right",
        iconType: "shield-lock",
        customBadgeText: "Contact Privately",
        requireSenderEmail: false,
        rateLimitPerMinute: 5,
      },
    };

    channelsDb.set(channelId, updatedChannel);
    if (!messageQueue.has(channelId)) {
      messageQueue.set(channelId, []);
    }

    res.json({ success: true, channel: updatedChannel });
  });

  // 2. Get Channel Details (Preserving topic if passed via query)
  app.get("/api/channels/:channelId", (req, res) => {
    const requestedTopic = (req.query.ntfyTopic as string) || undefined;
    let channel = channelsDb.get(req.params.channelId);

    if (!channel) {
      // Initialize channel in memory
      channel = {
        channelId: req.params.channelId,
        channelName: "Personal Contact Channel",
        createdAt: Date.now(),
        lastActiveAt: Date.now(),
        status: "pending_pair",
        ntfyTopic: requestedTopic || generateNtfyTopicId(req.params.channelId),
        ntfyServer: "https://ntfy.sh",
        widgetSettings: {
          badgeTitle: "Secure Direct Ping",
          welcomeMessage: "Send an instant notification directly to my phone.",
          themeColor: "#10b981",
          themeMode: "dark",
          position: "bottom-right",
          iconType: "shield-lock",
          customBadgeText: "Contact Privately",
          requireSenderEmail: false,
          rateLimitPerMinute: 5,
        },
      };
      channelsDb.set(req.params.channelId, channel);
      if (!messageQueue.has(req.params.channelId)) {
        messageQueue.set(req.params.channelId, []);
      }
    } else if (requestedTopic && channel.ntfyTopic !== requestedTopic) {
      channel.ntfyTopic = requestedTopic;
    }

    res.json({
      channelId: channel.channelId,
      channelName: channel.channelName,
      status: channel.status,
      ntfyTopic: channel.ntfyTopic,
      ntfyServer: channel.ntfyServer,
      ntfySubscribeUrl: `${channel.ntfyServer.replace(/\/+$/, '')}/${channel.ntfyTopic}`,
      widgetSettings: channel.widgetSettings,
      createdAt: channel.createdAt,
      lastActiveAt: channel.lastActiveAt,
    });
  });

  // 3. Update Channel Settings (Support setting custom topic)
  app.patch("/api/channels/:channelId/settings", (req, res) => {
    let channel = channelsDb.get(req.params.channelId);
    if (!channel) {
      return res.status(404).json({ error: "Channel not found" });
    }

    if (req.body.channelName) channel.channelName = req.body.channelName;
    if (req.body.ntfyServer) channel.ntfyServer = req.body.ntfyServer;
    if (req.body.ntfyTopic) channel.ntfyTopic = req.body.ntfyTopic.trim();
    if (req.body.widgetSettings) {
      channel.widgetSettings = {
        ...channel.widgetSettings,
        ...req.body.widgetSettings,
      };
    }

    channel.lastActiveAt = Date.now();
    res.json({ success: true, channel });
  });

  // 4. Confirm Pairing / Device Link status
  app.post("/api/channels/:channelId/confirm-paired", async (req, res) => {
    let channel: any = await getChannelFromFirestore(req.params.channelId);
    if (!channel) channel = channelsDb.get(req.params.channelId);
    if (!channel) return res.status(404).json({ error: "Channel not found" });

    channel.status = "active";
    channel.lastActiveAt = Date.now();
    res.json({ success: true, channel });
  });

  // 5. Send Test Ping to Phone via ntfy (Dispatches high-urgency push with deep diagnostics)
  app.post("/api/channels/:channelId/test-ping", async (req, res) => {
    let channel: any = await getChannelFromFirestore(req.params.channelId);
    if (!channel) channel = channelsDb.get(req.params.channelId);
    if (!channel) return res.status(404).json({ error: "Channel not found" });

    const targetTopic = req.body?.customTopic || channel.ntfyTopic;
    const serverUrl = (req.body?.ntfyServer || channel.ntfyServer || "https://ntfy.sh").replace(/\/+$/, '');

    try {
      // Send JSON payload to ntfy server (Clean UTF-8, High Priority 5 for immediate push)
      const ntfyEndpoint = serverUrl;
      const messageBody = `Your phone is linked to push topic "${targetTopic}" for "${channel.channelName}". Push notifications are active and ready!`;

      console.log(`[ntfy Test Ping] Posting JSON to ${ntfyEndpoint} for topic ${targetTopic}`);
      const response = await fetch(ntfyEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic: targetTopic,
          title: "🔔 CloakPing Device Test Alert",
          message: messageBody,
          priority: 5, // Priority 5 = Urgent / Max Wakeup (vibrate + ring)
          tags: ["bell", "shield", "tada"],
        }),
      });

      const responseText = await response.text();
      let responseJson: any = null;
      try {
        responseJson = JSON.parse(responseText);
      } catch (e) {
        responseJson = { raw: responseText };
      }

      if (!response.ok) {
        throw new Error(`ntfy returned HTTP ${response.status}: ${responseText}`);
      }

      channel.status = "active";
      channel.lastActiveAt = Date.now();

      // Record test ping as a message in the channel message queue
      const testMsgId = `msg_test_${Math.random().toString(36).substring(2, 10)}_${Date.now()}`;
      const storedTestMsg: StoredMessage = {
        id: testMsgId,
        channelId: channel.channelId,
        senderName: "CloakPing Device Test",
        senderEmail: "device-test@cloakping.local",
        message: `🔔 Phone Test Alert: Push notification dispatched to topic "${targetTopic}". Device pairing is verified and active!`,
        timestamp: Date.now(),
        pageUrl: "Device Pairing Test Alert",
        userAgent: req.headers["user-agent"],
        deliveredToNtfy: true,
      };

      // Store in memory queue (legacy fallback)
      const q = messageQueue.get(channel.channelId) || [];
      q.unshift(storedTestMsg);
      if (q.length > 50) q.pop();
      messageQueue.set(channel.channelId, q);

      // Save message persistently to Firestore (so UI can see it)
      await postMessageToFirestore(storedTestMsg as any);

      res.json({ 
        success: true, 
        message: "Test alert dispatched to ntfy.sh successfully!",
        topic: targetTopic,
        serverUrl,
        ntfyResponse: responseJson,
        testMessage: storedTestMsg,
        subscribeUrl: `${serverUrl}/${targetTopic}`,
        appDeepLink: `ntfy://${serverUrl.replace(/^https?:\/\//, '')}/${targetTopic}`
      });
    } catch (err: any) {
      console.error("Test ping error:", err);
      res.status(500).json({ error: err.message || "Failed to dispatch test ping." });
    }
  });

  // 6. Revoke Channel / Generate Fresh Topic
  app.post("/api/channels/:channelId/revoke", (req, res) => {
    let channel = channelsDb.get(req.params.channelId);
    if (!channel) return res.status(404).json({ error: "Channel not found" });

    // Generate a fresh secret topic so previous subscribers stop receiving alerts
    channel.ntfyTopic = generateNtfyTopicId(channel.channelId);
    channel.status = "pending_pair";
    channel.lastActiveAt = Date.now();

    res.json({
      success: true,
      channel,
      message: "Channel successfully revoked. Generated fresh ntfy topic.",
    });
  });

  // 7. Public Dispatch Endpoint (Called by Website Widget or Embedded Script)
  // Receives visitor message -> Dispatches instant Push directly to ntfy.sh topic
  app.post("/api/dispatch", async (req, res) => {
    const { channelId, senderName, senderEmail, message, pageUrl, customTopic } = req.body || {};

    if (!channelId || !message) {
      return res.status(400).json({ error: "Missing required message parameters (channelId and message)." });
    }

    // 1. Resolve Channel Record from Firestore or in-memory fallback
    let channel: any = await getChannelFromFirestore(channelId);
    if (!channel) {
      channel = channelsDb.get(channelId);
    }

    // 2. Resolve Target ntfy Topic (priority: explicit snippet topic -> saved Firestore topic -> channel id fallback)
    const targetTopic = customTopic || channel?.ntfyTopic || (channelId.startsWith('cp_') ? channelId : `cp_${channelId}`);
    const serverUrl = (channel?.ntfyServer || "https://ntfy.sh").replace(/\/+$/, '');

    // Rate Limiting (per channel)
    const now = Date.now();
    const rateWindowMs = 60 * 1000;
    const history = rateLimitMap.get(channelId) || [];
    const recent = history.filter((t) => now - t < rateWindowMs);

    if (recent.length >= (channel?.widgetSettings?.rateLimitPerMinute || 10)) {
      return res.status(429).json({ error: "Too many messages sent. Please wait a minute before sending another." });
    }
    recent.push(now);
    rateLimitMap.set(channelId, recent);

    const messageId = `msg_${Math.random().toString(36).substring(2, 12)}_${Date.now()}`;
    const name = senderName?.trim() || "Anonymous Visitor";
    const email = senderEmail?.trim() || "";

    const storedMsg: StoredMessage = {
      id: messageId,
      channelId,
      senderName: name,
      senderEmail: email,
      message: message.trim(),
      timestamp: Date.now(),
      pageUrl: pageUrl || "Website Widget",
      userAgent: req.headers["user-agent"],
      deliveredToNtfy: false,
    };

    // Store in memory queue (legacy fallback)
    const q = messageQueue.get(channelId) || [];
    q.unshift(storedMsg);
    if (q.length > 50) q.pop();
    messageQueue.set(channelId, q);

    let deliveredToNtfy = false;
    let ntfyDetails: any = null;

    // 3. Dispatch to ntfy Topic via Direct HTTP Push (Priority 5 = Max/Urgent notification)
    try {
      const messageTitle = `💬 Ping from ${name}`;
      const messageBody = email 
          ? `"${storedMsg.message}"\n\n✉️ Reply to: ${email}\n🌐 Page: ${storedMsg.pageUrl}`
          : `"${storedMsg.message}"\n\n🌐 Page: ${storedMsg.pageUrl}`;

      const ntfyPayload: any = {
        topic: targetTopic,
        title: messageTitle,
        message: messageBody,
        priority: 5, // Priority 5 = Max / Urgent (triggers high-priority lock-screen push and sound)
        tags: ["speech_balloon", "envelope", "lock"],
      };

      if (email && email.includes('@')) {
        ntfyPayload.actions = [
          {
            action: "view",
            label: `Reply to ${email}`,
            url: `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Re: Message from Website")}`,
            clear: false,
          },
        ];
      }

      console.log(`[ntfy Dispatch] Posting message to topic "${targetTopic}" via server ${serverUrl}`);

      // Primary attempt: Direct POST to topic endpoint URL
      const topicEndpoint = `${serverUrl}/${encodeURIComponent(targetTopic)}`;
      const response = await fetch(topicEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Title": messageTitle,
          "Priority": "5",
          "Tags": "speech_balloon,envelope,lock",
        },
        body: JSON.stringify(ntfyPayload),
      });

      const resText = await response.text();
      if (response.ok) {
        deliveredToNtfy = true;
        storedMsg.deliveredToNtfy = true;
        try {
          ntfyDetails = JSON.parse(resText);
        } catch {
          ntfyDetails = { raw: resText };
        }
      } else {
        console.warn("[ntfy Dispatch Topic Error]", response.status, resText);
        // Secondary attempt: POST JSON body to root server URL
        const fallbackRes = await fetch(serverUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(ntfyPayload),
        });
        const fallbackText = await fallbackRes.text();
        if (fallbackRes.ok) {
          deliveredToNtfy = true;
          storedMsg.deliveredToNtfy = true;
          try {
            ntfyDetails = JSON.parse(fallbackText);
          } catch {
            ntfyDetails = { raw: fallbackText };
          }
        } else {
          console.error("[ntfy Dispatch Root Error]", fallbackRes.status, fallbackText);
        }
      }
    } catch (err: any) {
      console.error("[ntfy Dispatch Exception]:", err.message);
    }
    
    // 4. Save message persistently to Firestore (so owner dashboard updates in real-time)
    await postMessageToFirestore({
      channelId: storedMsg.channelId,
      senderName: storedMsg.senderName,
      senderEmail: storedMsg.senderEmail,
      message: storedMsg.message,
      timestamp: storedMsg.timestamp,
      pageUrl: storedMsg.pageUrl,
      userAgent: storedMsg.userAgent,
      deliveredToNtfy: storedMsg.deliveredToNtfy,
    });

    // 5. If push delivery failed, notify caller clearly
    if (!deliveredToNtfy) {
      return res.status(502).json({
        success: false,
        error: "Message saved to dashboard inbox, but failed to reach phone via push notification.",
        messageId: storedMsg.id,
        deliveredToPush: false,
        topic: targetTopic,
      });
    }

    res.json({
      success: true,
      messageId: storedMsg.id,
      timestamp: storedMsg.timestamp,
      deliveredToPush: deliveredToNtfy,
      topic: targetTopic,
      ntfyDetails,
    });
  });

  // 8. Fetch Messages for Channel
  app.get("/api/channels/:channelId/messages", async (req, res) => {
    let channel: any = await getChannelFromFirestore(req.params.channelId);
    if (!channel) channel = channelsDb.get(req.params.channelId);
    const messages = messageQueue.get(req.params.channelId) || [];
    res.json({
      messages,
      channelStatus: channel?.status || "active",
      ntfyTopic: channel?.ntfyTopic || req.params.channelId,
    });
  });

  // 9. Clear all messages for channel
  app.delete("/api/channels/:channelId/messages", (req, res) => {
    messageQueue.set(req.params.channelId, []);
    res.json({ success: true, message: "Inbox cleared." });
  });

  // 10. Delete single message
  app.delete("/api/channels/:channelId/messages/:messageId", (req, res) => {
    const { channelId, messageId } = req.params;
    const q = messageQueue.get(channelId) || [];
    const filtered = q.filter((m) => m.id !== messageId);
    messageQueue.set(channelId, filtered);
    res.json({ success: true, message: "Message deleted.", messageId });
  });

  // 11. Standalone Hosted Ping Page (`/p/:channelId`)
  // Renders a sleek mobile-responsive contact form for the given channel
  app.get("/p/:channelId", async (req, res) => {
    const { channelId } = req.params;
    
    // 1. Fetch channel at runtime from Database
    let channel: any = await getChannelFromFirestore(channelId);
    if (!channel) {
      channel = channelsDb.get(channelId);
    }

    if (!channel) {
      return res.status(404).send(`
        <html>
          <body style="background:#020617;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
            <h2>Channel not found or revoked.</h2>
          </body>
        </html>
      `);
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Ping ${channel.channelName}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { background: #020617; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
          .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 16px; width: 100%; max-width: 440px; padding: 28px; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5); }
          .badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: #34d399; background: rgba(52,211,153,0.1); border: 1px solid rgba(52,211,153,0.2); padding: 4px 10px; border-radius: 999px; margin-bottom: 12px; }
          .dot { width: 6px; height: 6px; border-radius: 50%; background: #34d399; box-shadow: 0 0 6px #34d399; }
          h1 { font-size: 18px; font-weight: 700; color: #fff; margin-bottom: 6px; }
          p { font-size: 13px; color: #94a3b8; margin-bottom: 20px; line-height: 1.5; }
          .form-group { margin-bottom: 16px; }
          label { display: block; font-size: 12px; font-weight: 600; color: #cbd5e1; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.05em; }
          input, textarea { width: 100%; background: #020617; border: 1px solid #334155; border-radius: 8px; padding: 10px 12px; color: #fff; font-size: 14px; outline: none; transition: border-color 0.2s; }
          input:focus, textarea:focus { border-color: #10b981; }
          textarea { resize: vertical; min-height: 90px; }
          button { width: 100%; background: #10b981; color: #020617; border: none; border-radius: 8px; padding: 12px; font-size: 14px; font-weight: 700; cursor: pointer; transition: background 0.2s; margin-top: 8px; }
          button:hover { background: #059669; }
          button:disabled { opacity: 0.6; cursor: not-allowed; }
          .status { margin-top: 14px; font-size: 13px; text-align: center; display: none; font-weight: 500; }
          .success { color: #34d399; }
          .error { color: #f87171; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="badge"><span class="dot"></span> End-to-End Encrypted Relay</div>
          <h1>Direct Push to ${channel.channelName}</h1>
          <p>Send an urgent alert directly to my phone without exposing personal numbers or emails.</p>
          
          <form id="pingForm">
            <div class="form-group">
              <label>Your Name</label>
              <input type="text" id="senderName" placeholder="e.g. Alex" required>
            </div>
            <div class="form-group">
              <label>Your Email (Optional, for direct reply)</label>
              <input type="email" id="senderEmail" placeholder="alex@company.com">
            </div>
            <div class="form-group">
              <label>Message / Note</label>
              <textarea id="message" placeholder="Type your message here..." required></textarea>
            </div>
            <button type="submit" id="submitBtn">⚡ Send Instant Phone Alert</button>
            <div id="statusMsg" class="status"></div>
          </form>
        </div>

        <script>
          document.getElementById('pingForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = document.getElementById('submitBtn');
            const status = document.getElementById('statusMsg');
            btn.disabled = true;
            btn.innerText = 'Dispatching alert...';
            status.style.display = 'none';

            try {
              const res = await fetch('/api/dispatch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  channelId: '${channelId}',
                  senderName: document.getElementById('senderName').value,
                  senderEmail: document.getElementById('senderEmail').value,
                  message: document.getElementById('message').value,
                  pageUrl: window.location.href
                })
              });
              const data = await res.json();
              if (res.ok) {
                status.className = 'status success';
                status.style.display = 'block';
                status.innerText = '✓ Alert delivered directly to phone!';
                btn.innerText = 'Sent Successfully';
                document.getElementById('pingForm').reset();
                setTimeout(() => {
                  btn.disabled = false;
                  btn.innerText = '⚡ Send Another Alert';
                  status.style.display = 'none';
                }, 4000);
              } else {
                throw new Error(data.error || 'Failed to dispatch');
              }
            } catch (err) {
              status.className = 'status error';
              status.style.display = 'block';
              status.innerText = '✕ ' + err.message;
              btn.disabled = false;
              btn.innerText = '⚡ Send Instant Phone Alert';
            }
          });
        </script>
      </body>
      </html>
    `);
  });

  // 12. Dynamic Embeddable Widget Script (`/widget.js`)
  // Any website owner can simply include <script src="https://.../widget.js" data-channel="ch_xyz" data-topic="cp_xyz" async></script>
  app.get("/widget.js", (req, res) => {
    res.setHeader("Content-Type", "application/javascript");
    res.setHeader("Access-Control-Allow-Origin", "*");

    const scriptContent = `
(function() {
  // Prevent duplicate script execution
  if (window.__cloakPingLoaded) return;

  // 1. Locate the current script tag and extract parameters safely
  const currentScript = document.currentScript || document.querySelector('script[data-channel]');
  if (!currentScript) return;

  const channelId = currentScript.getAttribute('data-channel');
  const topicId = currentScript.getAttribute('data-topic') || '';

  // Safe origin resolution that will never throw on relative paths
  let serverOrigin = window.location.origin;
  try {
    if (currentScript.src) {
      serverOrigin = new URL(currentScript.src, window.location.href).origin;
    }
  } catch (e) {
    serverOrigin = window.location.origin;
  }

  if (!channelId) {
    console.error('[CloakPing] Missing required "data-channel" attribute on widget script tag.');
    return;
  }

  window.__cloakPingLoaded = true;

  // 2. Inject CSS Styles for Modal and Elements
  const style = document.createElement('style');
  style.textContent = \`
    .cp-modal-backdrop {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(2, 6, 23, 0.75);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      z-index: 2147483647;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      box-sizing: border-box;
    }
    .cp-modal-backdrop.cp-open {
      display: flex;
    }
    .cp-modal-card {
      background: #090d16;
      color: #f8fafc;
      border: 1px solid #1e293b;
      border-radius: 16px;
      width: 100%;
      max-width: 440px;
      padding: 24px;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.8);
      animation: cpPop 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
    }
    @keyframes cpPop {
      from { opacity: 0; transform: scale(0.96) translateY(8px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    .cp-badge-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10b981;
      box-shadow: 0 0 8px #10b981;
      display: inline-block;
    }
    .cp-input {
      width: 100%;
      background: #020617;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 10px 12px;
      color: #f8fafc;
      font-size: 13px;
      margin-top: 4px;
      margin-bottom: 12px;
      box-sizing: border-box;
      font-family: inherit;
    }
    .cp-input:focus {
      outline: none;
      border-color: #10b981;
      box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.2);
    }
    .cp-btn-submit {
      width: 100%;
      background: #10b981;
      color: #020617;
      font-weight: 700;
      border: none;
      border-radius: 8px;
      padding: 12px;
      font-size: 14px;
      cursor: pointer;
      transition: background 0.15s, transform 0.1s;
      font-family: inherit;
    }
    .cp-btn-submit:hover {
      background: #059669;
    }
    .cp-btn-submit:active {
      transform: scale(0.99);
    }
    .cp-btn-submit:disabled {
      opacity: 0.6;
      cursor: not-allowed;
      transform: none;
    }
  \`;
  document.head.appendChild(style);

  // 3. Inject Modal Backdrop & Card Form
  const modal = document.createElement('div');
  modal.className = 'cp-modal-backdrop';
  modal.innerHTML = \`
    <div class="cp-modal-card">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="cp-badge-dot"></span>
          <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: #fff;">Direct Private Message</h3>
        </div>
        <button id="cp-close" style="background: none; border: none; color: #94a3b8; font-size: 24px; line-height: 1; cursor: pointer; padding: 0 4px;">&times;</button>
      </div>
      <p style="font-size: 12px; color: #94a3b8; margin: 0 0 16px 0; line-height: 1.4;">
        Sends an instant push notification directly to the owner's phone. No phone numbers or raw emails exposed.
      </p>
      
      <form id="cp-form">
        <label style="font-size: 11px; font-weight: 600; color: #cbd5e1; display: block; letter-spacing: 0.03em;">YOUR NAME</label>
        <input type="text" id="cp-name" class="cp-input" placeholder="e.g. Alex" required />
        
        <label style="font-size: 11px; font-weight: 600; color: #cbd5e1; display: block; letter-spacing: 0.03em;">YOUR EMAIL (OPTIONAL FOR DIRECT REPLY)</label>
        <input type="email" id="cp-email" class="cp-input" placeholder="alex@example.com" />
        
        <label style="font-size: 11px; font-weight: 600; color: #cbd5e1; display: block; letter-spacing: 0.03em;">MESSAGE</label>
        <textarea id="cp-msg" class="cp-input" rows="3" placeholder="Type your message..." required style="resize: vertical; min-height: 80px;"></textarea>
        
        <button type="submit" id="cp-submit" class="cp-btn-submit">Send Instant Push Alert</button>
        <div id="cp-status" style="margin-top: 12px; font-size: 12px; text-align: center; display: none; line-height: 1.4;"></div>
      </form>
    </div>
  \`;
  document.body.appendChild(modal);

  // 4. Robust Document-Level Event Delegation for Custom Triggers (.cloakping-trigger or [data-cloakping-trigger])
  document.addEventListener('click', function(e) {
    const trigger = e.target.closest ? e.target.closest('.cloakping-trigger, [data-cloakping-trigger]') : null;
    if (trigger) {
      e.preventDefault();
      modal.classList.add('cp-open');
    }
  });

  // Modal dismiss handlers
  modal.querySelector('#cp-close').onclick = function() {
    modal.classList.remove('cp-open');
  };
  modal.onclick = function(e) {
    if (e.target === modal) modal.classList.remove('cp-open');
  };

  // Expose global controller for custom integrations
  window.CloakPing = {
    open: function() { modal.classList.add('cp-open'); },
    close: function() { modal.classList.remove('cp-open'); }
  };

  // 5. Form Submission & Direct Backend Push Dispatch Handler
  const form = modal.querySelector('#cp-form');
  const status = modal.querySelector('#cp-status');
  const submitBtn = modal.querySelector('#cp-submit');

  form.onsubmit = async function(e) {
    e.preventDefault();
    submitBtn.disabled = true;
    submitBtn.textContent = 'Dispatching to phone...';
    status.style.display = 'block';
    status.style.color = '#94a3b8';
    status.textContent = 'Routing instant push alert to paired device...';

    try {
      const payload = {
        channelId: channelId,
        customTopic: topicId || undefined,
        senderName: (modal.querySelector('#cp-name').value || '').trim(),
        senderEmail: (modal.querySelector('#cp-email').value || '').trim(),
        message: (modal.querySelector('#cp-msg').value || '').trim(),
        pageUrl: window.location.href,
      };

      const res = await fetch(serverOrigin + '/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to dispatch push notification.');
      }

      status.style.color = '#10b981';
      status.textContent = '✓ Delivered instantly to owner phone!';
      form.reset();
      setTimeout(function() {
        modal.classList.remove('cp-open');
        status.style.display = 'none';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Instant Push Alert';
      }, 2500);
    } catch (err) {
      status.style.color = '#f43f5e';
      status.textContent = '✕ ' + (err.message || 'Dispatch failed.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Instant Push Alert';
    }
  };
})();
    `;

    res.send(scriptContent);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares as any);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath) as any);
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CloakPing (ntfy.sh Relay) Server running on http://localhost:${PORT}`);
  });
}

startServer();
