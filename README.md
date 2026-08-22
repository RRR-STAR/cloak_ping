# CloakPing - Private Contact Badge & E2EE Web Push Relay

> **Secure, Zero-Exposure Replacement for Hardcoded WhatsApp Numbers and Contact Data in Personal Websites and Portfolios.**

---

## 1. Overview of the Problem

In modern personal websites and developer portfolios, authors commonly embed raw contact links like:
- `https://wa.me/14155552671`
- `mailto:personal.name@gmail.com`
- `tel:+14155552671`

### Why This is Insecure:
1. **Automated Web Scraping:** Scraping bots crawl billions of web pages 24/7, extracting raw phone numbers and emails to build telemarketing lists, scam targets, and spam dumps.
2. **Identity Correlation & Doxxing:** A single exposed phone number allows bad actors to correlate your private identities across messaging platforms, social media, and data breach databases.
3. **SIM-Swapping & Phishing Risks:** Exposing private numbers increases targeted spear-phishing and social-engineering attacks.

---

## 2. The CloakPing Solution

CloakPing completely eliminates raw personal data from website source code. 

Instead of hardcoding a phone number, the website owner embeds a single lightweight script tag:
```html
<script 
  src="https://yourdomain.com/widget.js" 
  data-channel="ch_9a8f2d1e" 
  async>
</script>
```

### Key Architectural Pillars:
1. **Zero Personal Data in DOM:** The website HTML contains zero phone numbers, emails, or personal identifiers.
2. **Client-Side Cryptography (Web Crypto API):** Messages are encrypted directly inside the visitor's browser using **ECDH (Elliptic Curve Diffie-Hellman P-256) + AES-256-GCM** with the owner's public key.
3. **Web Push Protocol (RFC 8030 / RFC 8291 / VAPID):** The relay server triggers native OS push notifications via Google FCM (Android/Chrome), Apple APNs (iOS Safari), or Mozilla Autopush.
4. **On-Device Decryption:** The owner's private key resides strictly on their paired phone in `IndexedDB`/`localStorage`. Messages decrypt locally on the phone upon arrival.

---

## 3. Pairing Handshake (WhatsApp Web Style)

```
[ Setup Dashboard ]                                  [ Phone Camera / Google Lens ]
        │                                                           │
        │ 1. Generates Pairing Token & QR                           │
        │                                                           │
        │ ◄──────────────── 2. Scans QR Code ───────────────────────┤
        │                                                           │
        │                                              3. Opens Mobile Handshake View
        │                                                 - Generates ECDH P-256 Keypair
        │                                                 - Private Key saved in device storage
        │                                                 - Subscribes to Web Push (VAPID)
        │                                                           │
        │ ◄──────────────── 4. Posts Public Key + Push Sub ─────────┤
        │                                                           │
 5. Server marks Channel Active & paired                            │
    - Dashboard unlocks 1-Line Embed Snippet                        ▼
    - Ready to receive encrypted visitor messages!       Phone is now the linked receiver!
```

---

## 4. Visitor Dispatch & Delivery Flow

```
[ Visitor on Portfolio ]                     [ CloakPing Relay Server ]             [ Owner's Mobile Phone ]
           │                                             │                                      │
 1. Clicks floating badge                                │                                      │
    - Fetches Channel Public Key                         │                                      │
    - Types message                                      │                                      │
    - Generates Ephemeral Keypair                        │                                      │
    - Encrypts via AES-256-GCM                           │                                      │
           │                                             │                                      │
 2. POST /api/dispatch (Encrypted Payload) ─────────────>│                                      │
                                                         │ 3. Verifies rate limits              │
                                                         │    Dispatches VAPID Web Push ───────>│ 4. Google FCM delivers
                                                         │                                      │    OS Notification!
                                                         │                                      │
                                                         │                                      │ 5. Owner opens inbox
                                                         │                                      │    Device Private Key
                                                         │                                      │    decrypts message!
```

---

## 5. File Structure & Component Roles

| File Path | Description |
| :--- | :--- |
| `/server.ts` | Express backend managing VAPID keys, channel metadata, pairing handshake, rate-limiting, and serving `/widget.js`. |
| `/src/lib/crypto.ts` | Native Web Crypto API routines for ECDH P-256 keypair generation, shared secret derivation, and AES-GCM-256 encryption/decryption. |
| `/src/lib/push.ts` | Web Push client helper routines (VAPID ArrayBuffer formatting and Service Worker registration). |
| `/public/sw.js` | Service Worker listening for background push events and triggering native OS notification banners. |
| `/src/components/QrPairingModal.tsx` | QR code generation, live handshake polling, and instant pairing test simulation. |
| `/src/components/SnippetGenerator.tsx` | 1-line HTML and React embed snippet generator with appearance customizations. |
| `/src/components/MessageInbox.tsx` | Live stream of incoming visitor messages with automatic on-device decryption. |
| `/src/components/InteractiveSandbox.tsx` | Real-time visitor simulation and Web Crypto pipeline inspector. |
| `/src/components/MobilePairingView.tsx` | Mobile receiver pairing view opened when scanning the QR code via Google Lens. |
| `/src/components/TechnicalDocs.tsx` | In-app technical reference guide. |

---

## 6. How to Run and Test

1. **Start Dev Server:**
   ```bash
   npm run dev
   ```
2. **Pairing:**
   - Scan the QR code using Google Lens / phone camera to link your phone, OR
   - Click **"Pair This Browser (Quick Dev Test)"** to instantly test on your current machine.
3. **Simulating a Visitor:**
   - Go to the **Visitor Simulator & Inspector** tab.
   - Enter a sample name and message and hit **"Simulate Visitor Sending Message"**.
   - Watch the live encryption pipeline in real time and see the decrypted message appear in your **Decrypted Message Stream**!
