<div align="center">
  <h1>🛡️ CloakPing</h1>
  <p><strong>A Privacy-First, Real-Time Contact Widget for Portfolios & Personal Sites</strong></p>
</div>

---

## 🌟 What is CloakPing?

**CloakPing** is a modern, decentralized contact solution designed for developers, freelancers, and creators. Instead of putting your raw email address or phone on your portfolio (and risking endless spam) or relying on bulky third-party SaaS widgets, CloakPing gives you a sleek, embeddable widget that routes messages **instantly to your phone** via push notifications.

It uses [ntfy.sh](https://ntfy.sh/) for decentralized push delivery and Firebase Firestore for a reliable, real-time inbox backup.

---

## 💡 Why Use This in Your Portfolio?

If you are a developer or creator, adding CloakPing to your site offers massive benefits:

1. 🔒 **Absolute Privacy:** Never expose your phone number or raw email address to scrapers.
2. ⚡ **Instant Response:** Visitors' messages ping your phone instantly, allowing you to reply while they are still browsing your site.
3. 🎨 **Professional Aesthetics:** The customizable floating widget looks incredibly sleek and modern compared to a boring `mailto:` link.
4. 🆓 **Zero Cost:** Leverages the free, open-source `ntfy` infrastructure instead of paid SMS or email APIs.

### How to Embed
Once you set up a channel in the dashboard, simply drop this one-liner into your portfolio's HTML:
```html
<script src="https://your-deployed-app.com/widget.js" data-channel="ch_your_channel_id" async></script>
```
That's it! A beautiful, responsive contact badge will appear on your site.

---

## ⚙️ How It Works (The Mechanics)

### 1. How Messaging works with `ntfy.sh`
When a visitor submits a message on your website:
* The widget sends a standard HTTP POST request to the CloakPing Express Backend (`/api/dispatch`).
* The backend constructs a high-priority JSON payload (including emojis, sender details, and the message).
* It securely pushes this payload directly to **ntfy.sh** using a server-side HTTP request (`src/lib/ntfyHelper.ts`). 
* The `ntfy` servers route this instantly to the native ntfy app installed on your phone.
* Simultaneously, the backend saves a backup of the message to **Firestore**.

### 2. How Device Pairing is Done
To receive messages, you must pair your phone with the dashboard:
1. **Topic Generation:** The dashboard creates a cryptographically secure, randomized "topic" string (e.g., `cp_abc123_xyz`).
2. **QR Code / Deep Link:** The dashboard displays a QR code. 
3. **Scan & Subscribe:** You scan the QR code using the native `ntfy` iOS/Android app, which subscribes your phone to that exact secret topic.
4. **Verification:** You click "Send Test Ping" on the dashboard. The backend shoots a test push to that topic. If your phone buzzes, pairing is complete!

---

## 🗂️ Dashboard Tabs Explained

The CloakPing dashboard is divided into specialized sections to manage your widget:

* 📲 **Device Pairing Tab:** This is where you connect your mobile device to your unique channel using QR codes. You can also revoke connections here if a device is lost.
* 🎨 **Widget Setup Tab:** Customize how the widget looks on your site. Change the theme color, position (bottom-right vs bottom-left), welcome message, and badge text to match your portfolio's branding.
* 📥 **All Messages Tab:** A real-time, centralized inbox. 
  * **What is it for?** If you dismiss a push notification on your phone or your phone is off, you don't lose the message! The `All Messages` tab pulls directly from Firestore in real-time. It allows you to search through past inquiries, reply to clients via email directly from the UI, and clear out spam.

---

## 🛠️ Technology Stack & Specifications

CloakPing is engineered using a modern TypeScript full-stack architecture with decoupled real-time push and cloud persistence services:

### 🌐 Core Languages & Runtimes
* **TypeScript** (`~5.8.2`): End-to-end static type safety spanning the React frontend, Express backend, and Firestore schemas.
* **JavaScript (ES Modules & Vanilla JS)**: Powers the standalone, dependency-free, zero-overhead `/widget.js` embed script.
* **Node.js** (`v22`): Server runtime for background processing, rate limiting, and HTTP push dispatching.
* **HTML5 & Modern CSS3**: Semantics, responsive layouts, backdrop blur effects, and animations.

### ⚛️ Frontend Framework & UI Libraries
* **React 19** (`react`, `react-dom`): Powers the interactive client dashboard and state orchestration.
* **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/vite`): Utility-first CSS engine for responsive styling, typography, and dark-mode themes.
* **Motion** (`motion` / Framer Motion `v12`): Hardware-accelerated transitions, tab animations, and modal viewports.
* **Lucide React** (`lucide-react`): Consistent, lightweight SVG icon system.
* **node-qrcode** (`qrcode`): Real-time client-side generation of QR pairing codes.

### ⚙️ Backend & Networking
* **Express.js** (`express` `v4.21`): Lightweight HTTP server handling:
  * Dynamic `/widget.js` bundle compilation and delivery
  * Public `/p/:channelId` hosted ping landing page
  * Secured `/api/dispatch` notification routing and rate-limiting
* **CORS** (`cors`): Cross-Origin Resource Sharing handling for global cross-domain widget submissions.
* **Native Node.js HTTPS Engine**: Direct socket-level TLS dispatch in `src/lib/ntfyHelper.ts` ensuring robust HTTP push transmission without undici/DNS latency anomalies.

### 🗄️ Cloud Database & Authentication
* **Firebase Firestore** (`firebase/firestore`): Cloud NoSQL database with real-time reactive snapshots (`onSnapshot`) for channels, messages, and settings.
* **Firebase Auth** (`firebase/auth`): Secure authentication and session token management for dashboard owners.
* **Firestore Security Rules** (`firestore.rules`): Row-level security rules enforcing owner data isolation.

### 📲 Push Notification Infrastructure
* **ntfy.sh (Decentralized HTTP Push Protocol)**: Open-source, decentralized pub-sub push notification engine routing alerts to iOS/Android lock screens with urgent priority headers and interactive reply actions.

### 🔨 Build Tools & Developer Experience
* **Vite 6** (`vite`, `@vitejs/plugin-react`): Next-gen frontend development server and bundler.
* **esbuild** (`esbuild`): Bundles and compiles `server.ts` into a standalone CommonJS bundle (`dist/server.cjs`).
* **tsx** (`tsx`): TypeScript execution engine for rapid server startup in development.

---

## 🧑‍💻 Developer Guide: Architecture & Flow

### 🌊 Control Flow
1. **Client/Widget (`/widget.js`)** ➡️ Injects CSS & HTML into the host website. Captures user input.
2. **API Layer (`server.ts`)** ➡️ Express server receives the request, enforces rate limiting, and formats the push payload.
3. **Push Layer (`ntfyHelper.ts`)** ➡️ Uses native Node.js `https` module to bypass strict cloud DNS issues, dispatching the payload to `ntfy.sh`.
4. **Database Layer (`firestoreService.ts`)** ➡️ Saves a permanent copy of the message to Firestore.
5. **Dashboard Layer (`App.tsx` & `AllMessagesTab.tsx`)** ➡️ Subscribes to Firestore snapshots and updates the inbox UI instantly without requiring a page refresh.

### 📂 File Structure Mapping

Here is where to look if you want to contribute:

```text
📦 cloakping-workspace
 ┣ 📂 src
 ┃ ┣ 📂 components
 ┃ ┃ ┣ 📜 AllMessagesTab.tsx   <-- 📥 The real-time Inbox UI & message management
 ┃ ┃ ┣ 📜 AuthLanding.tsx      <-- 🔐 Firebase Auth login screen
 ┃ ┃ ┗ ... (other UI pieces for Pairing and Settings)
 ┃ ┣ 📂 lib
 ┃ ┃ ┣ 📜 firebase.ts          <-- 🔥 Firebase initialization & config
 ┃ ┃ ┣ 📜 firestoreService.ts  <-- 🗃️ All database CRUD operations and real-time listeners
 ┃ ┃ ┗ 📜 ntfyHelper.ts        <-- 🚀 Native HTTPS dispatcher for ntfy.sh (bypasses fetch bugs)
 ┃ ┣ 📜 App.tsx                <-- 🧭 Main React application routing & state hub
 ┃ ┣ 📜 main.tsx               <-- ⚛️ React DOM entry point
 ┃ ┗ 📜 types.ts               <-- 📘 TypeScript interfaces for Channels and Messages
 ┣ 📜 server.ts                <-- ⚙️ Express Backend: Serves /widget.js, API routes, and Vite SSR
 ┣ 📜 firebase-blueprint.json  <-- 📐 Firebase schema layout definition
 ┗ 📜 firestore.rules          <-- 🛡️ Security rules enforcing user privacy in the DB
```

---

## 🚀 Getting Started for Contributors

1. **Install Dependencies:**
   ```bash
   npm install
   ```
2. **Start the Development Server:**
   ```bash
   npm run dev
   ```
   *(Note: The `server.ts` handles both backend API routes and Vite frontend middleware simultaneously on port 3000).*
3. **Build for Production:**
   ```bash
   npm run build
   npm run start
   ```

> **Happy Coding!** Feel free to fork, customize the widget UI, or add new notification providers (like Telegram or Slack) by extending the `server.ts` dispatch logic.
