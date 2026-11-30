import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { 
  ShieldCheck, 
  Scan,
  Copy, 
  Check, 
  RefreshCw, 
  Radio,
  ExternalLink,
  Send,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Trash2,
  AlertTriangle,
  Terminal,
  Share2,
  Zap
} from 'lucide-react';
import { ChannelRecord } from '../types';
import { 
  getNtfySubscribeUrl, 
  getNtfyAppDeepLink, 
  getNtfyUniversalPairUrl, 
  sendTestNtfyPing, 
  TestPingResult 
} from '../lib/ntfyHelper';
import { getPublicAppOrigin } from '../lib/urlHelper';

export interface QrPairingModalProps {
  channel: ChannelRecord | null;
  onPairSuccess: () => void;
  onRefreshPairing: () => void;
}

export const QrPairingModal: React.FC<QrPairingModalProps> = ({
  channel,
  onPairSuccess,
  onRefreshPairing,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  // Default to 'deeplink' so scanning the QR code triggers the auto-redirect to the ntfy app
  const [qrMode, setQrMode] = useState<'universal' | 'deeplink'>('deeplink');
  const [copiedTopic, setCopiedTopic] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  // Testing & Diagnostics state
  const [sendingTestPing, setSendingTestPing] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState<TestPingResult | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  // Troubleshooting Accordion
  const [showTroubleshooting, setShowTroubleshooting] = useState(false);

  // Revoke Dialog State
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);

  // Sharing QR State
  const [isSharing, setIsSharing] = useState(false);
  const [shareSuccess, setShareSuccess] = useState(false);

  const topic = channel?.ntfyTopic || (channel?.channelId ? `cp_${channel.channelId}` : '');
  const serverUrl = channel?.ntfyServer || 'https://ntfy.sh';
  const origin = getPublicAppOrigin();
  const subscribeUrl = getNtfySubscribeUrl(topic, serverUrl);
  const appDeepLink = getNtfyAppDeepLink(topic, serverUrl);

  // Universal Pairing Bridge URL:
  // Routes through smart bridge page to launch the native ntfy app
  const universalAppPairUrl = getNtfyUniversalPairUrl(topic, serverUrl, origin);

  // When 'deeplink' (ntfy App) is selected, use universalAppPairUrl to guarantee cross-device compatibility
  const activeQrPayload = qrMode === 'universal' ? subscribeUrl : universalAppPairUrl;

  // Generate QR Code based on selected mode
  useEffect(() => {
    if (activeQrPayload) {
      QRCode.toDataURL(activeQrPayload, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#020617',
          light: '#ffffff',
        },
      })
        .then((url) => {
          setQrDataUrl(url);
          setQrError(null);
        })
        .catch((err) => {
          console.error('QR Generation failed:', err);
          setQrError('Failed to generate QR Code preview');
        });
    }
  }, [activeQrPayload]);

  const copyTopicId = () => {
    if (topic) {
      navigator.clipboard.writeText(topic);
      setCopiedTopic(true);
      setTimeout(() => setCopiedTopic(false), 2000);
    }
  };

  /**
   * Generates a high-resolution canvas combining the QR code, branding, and topic metadata
   * to share as an image via Web Share API or download fallback.
   */
  const handleShareQrCode = async () => {
    if (!qrDataUrl || !topic) return;
    setIsSharing(true);

    try {
      // Create an offscreen canvas to render a clean, branded QR card
      const canvas = document.createElement('canvas');
      const width = 640;
      const height = 760;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        throw new Error('Canvas context unavailable');
      }

      // Background
      ctx.fillStyle = '#020617'; // slate-950
      ctx.fillRect(0, 0, width, height);

      // Border outline
      ctx.strokeStyle = '#1e293b'; // slate-800
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, width - 36, height - 36);

      // Title & Header Branding
      ctx.fillStyle = '#10b981'; // emerald-500
      ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CloakPing • Private Device Pairing', width / 2, 65);

      ctx.fillStyle = '#94a3b8'; // slate-400
      ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('Scan with iPhone Camera, Android, or Google Lens', width / 2, 98);

      // Draw QR Image onto Canvas
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = qrDataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = (e) => reject(e);
      });

      // White container card behind QR code
      const qrSize = 420;
      const qrX = (width - qrSize) / 2;
      const qrY = 125;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qrX - 16, qrY - 16, qrSize + 32, qrSize + 32);

      // Draw QR Code
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // Topic and Server Details
      ctx.fillStyle = '#10b981'; // emerald-400
      ctx.font = 'bold 16px monospace';
      ctx.fillText(`Topic: ${topic}`, width / 2, 600);

      ctx.fillStyle = '#64748b'; // slate-500
      ctx.font = '13px monospace';
      ctx.fillText(`Server: ${serverUrl}`, width / 2, 630);

      ctx.fillStyle = '#38bdf8'; // sky-400
      ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('Decentralized End-to-End Encrypted Push Channel', width / 2, 675);

      // Convert Canvas to Blob for Image Sharing
      canvas.toBlob(async (blob) => {
        if (!blob) {
          setIsSharing(false);
          return;
        }

        const fileName = `cloakping-qr-${topic.substring(0, 10)}.png`;
        const file = new File([blob], fileName, { type: 'image/png' });

        const fallbackDownload = () => {
          const downloadUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = downloadUrl;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(downloadUrl);
          setShareSuccess(true);
          setTimeout(() => setShareSuccess(false), 2500);
        };

        // Check if Web Share API supports file sharing
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              title: 'CloakPing Device Pairing QR',
              text: `Scan this QR code or subscribe to topic: ${topic}`,
              files: [file],
            });
            setShareSuccess(true);
            setTimeout(() => setShareSuccess(false), 2500);
          } catch (shareErr: any) {
            if (shareErr.name !== 'AbortError') {
              fallbackDownload();
            }
          }
        } else if (navigator.share) {
          // Native share without file support
          const targetUrl = qrMode === 'deeplink' ? universalAppPairUrl : subscribeUrl;
          try {
            await navigator.share({
              title: 'CloakPing Device Pairing QR',
              text: `CloakPing topic: ${topic} - ${targetUrl}`,
              url: targetUrl,
            });
            setShareSuccess(true);
            setTimeout(() => setShareSuccess(false), 2500);
          } catch (shareErr: any) {
            if (shareErr.name !== 'AbortError') {
              fallbackDownload();
            }
          }
        } else {
          // Fallback direct download
          fallbackDownload();
        }

        setIsSharing(false);
      }, 'image/png');
    } catch (err) {
      console.error('Error generating and sharing QR canvas image:', err);
      setIsSharing(false);
    }
  };

  const handleSendLiveTestAlert = async () => {
    if (!channel || !topic) return;
    setSendingTestPing(true);
    setShowDiagnostics(true);

    try {
      // 1. Dispatch directly from the user's browser first so ntfy.sh evaluates the user's
      // personal IP quota rather than the shared Cloud Run outbound NAT IP quota (HTTP 429).
      const clientRes = await sendTestNtfyPing(topic, serverUrl);

      if (clientRes.success) {
        // Sync verified status & record the test message in Firestore without triggering another ntfy push
        await fetch(`/api/channels/${channel.channelId}/test-ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customTopic: topic,
            ntfyServer: serverUrl,
            clientDispatched: true,
            ntfyResponse: clientRes.responsePayload,
          }),
        }).catch(() => null);

        setDiagnosticResult(clientRes);
        onPairSuccess();
        return;
      }

      // 2. If direct browser request was blocked (e.g. strict firewall/extension) or failed,
      // fall back to the backend relay (which also uses NTFY_TOKEN if configured).
      const res = await fetch(`/api/channels/${channel.channelId}/test-ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customTopic: topic, ntfyServer: serverUrl }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setDiagnosticResult({
          success: true,
          status: 200,
          deliveredVia: 'server',
          topic,
          serverUrl,
          responsePayload: data.ntfyResponse || data,
        });
        onPairSuccess();
      } else {
        setDiagnosticResult({
          success: false,
          status: data?.status || clientRes.status,
          quotaReached: Boolean(clientRes.quotaReached || data?.quotaReached),
          deliveredVia: data?.status ? 'server' : 'client',
          topic,
          serverUrl,
          error: data?.error || clientRes.error || 'Unable to deliver test alert.',
        });
      }
    } catch (_err: any) {
      const fallbackRes = await sendTestNtfyPing(topic, serverUrl);
      setDiagnosticResult(fallbackRes);
      if (fallbackRes.success) {
        onPairSuccess();
      }
    } finally {
      setSendingTestPing(false);
    }
  };

  return (
    <div id="qr-pairing-card" className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-7 text-slate-100 shadow-xl space-y-6">
      
      {/* Top Banner / Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
            <Radio className="w-3.5 h-3.5 animate-pulse" /> ntfy.sh Decentralized Push Topic
          </div>
          <h2 className="text-xl font-bold text-white tracking-tight">QR Device Pairing & Notification Setup</h2>
          <p className="text-xs text-slate-400">
            Subscribe your phone to this private topic. When visitors ping your widget, your phone receives instant push alerts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowRevokeConfirm(true)}
            className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
            title="Revoke and generate a brand new secret topic"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Revoke Device</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="flex flex-col lg:flex-row items-center lg:items-start gap-8">
        
        {/* Left Column: QR Code & Mode Selector */}
        <div className="flex flex-col items-center justify-center p-5 bg-slate-950 border border-slate-800 rounded-2xl shadow-inner w-full sm:w-80 shrink-0 space-y-4">
          
          {/* Mode Tabs (2 toggles: ntfy App & Web Link) */}
          <div className="grid grid-cols-2 gap-1 w-full bg-slate-900 p-1 rounded-xl text-[11px] font-medium text-slate-400">
            <button
              onClick={() => setQrMode('universal')}
              className={`py-1.5 rounded-lg transition text-center ${qrMode === 'universal' ? 'bg-emerald-600 text-white font-bold' : 'hover:text-slate-200'}`}
              title="Standard Web Link (Browser / ntfy.sh)"
            >
              Web Link
            </button>
            <button
              onClick={() => setQrMode('deeplink')}
              className={`py-1.5 rounded-lg transition text-center ${qrMode === 'deeplink' ? 'bg-emerald-600 text-white font-bold' : 'hover:text-slate-200'}`}
              title="Universal Smart Link (Auto-redirects to ntfy App on iPhone Camera & Android)"
            >
              ntfy App
            </button>
          </div>

          {/* QR Container */}
          <div className="relative p-3 bg-white rounded-2xl shadow-xl">
            {qrDataUrl ? (
              <img 
                src={qrDataUrl} 
                alt="ntfy Subscription QR Code" 
                className="w-56 h-56 object-contain rounded-xl"
              />
            ) : qrError ? (
              <div className="w-56 h-56 flex flex-col items-center justify-center text-rose-400 p-4 text-center text-xs">
                <span>{qrError}</span>
                <button
                  onClick={onRefreshPairing}
                  className="mt-3 px-3 py-1.5 bg-slate-800 text-slate-200 rounded-lg text-xs"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="w-56 h-56 flex flex-col items-center justify-center text-slate-400 gap-2">
                <RefreshCw className="w-8 h-8 animate-spin text-emerald-400" />
                <span className="text-[11px] font-mono">Generating QR...</span>
              </div>
            )}

            <div className="absolute -top-2.5 -right-2.5 bg-emerald-500 text-slate-950 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-md">
              <ShieldCheck className="w-3 h-3" /> Private Topic
            </div>
          </div>

          <div className="text-center space-y-1">
            <p className="text-[11px] text-slate-300 font-medium flex items-center justify-center gap-1.5">
              <Scan className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Scan with iPhone Camera or Google Lens</span>
            </p>
          </div>

          {/* Share QR Code Image Button */}
          <button
            id="btn-share-qr-code"
            type="button"
            onClick={handleShareQrCode}
            disabled={isSharing || !qrDataUrl}
            className="w-full py-2.5 px-3 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:border-emerald-500/50 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50 shadow-sm"
            title="Share QR Code as image with other apps"
          >
            {isSharing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Preparing Image...</span>
              </>
            ) : shareSuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>QR Image Shared / Saved!</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span>Share QR Code Image</span>
              </>
            )}
          </button>

          {/* Open in ntfy App Button */}
          <a
            href={appDeepLink}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 px-3 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:border-emerald-500/50 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition shadow-sm"
            title="Open directly in the ntfy app (requires app installed)"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in ntfy App</span>
          </a>
        </div>

        {/* Right Column: Step-by-Step Instructions & Setup */}
        <div className="flex-1 w-full space-y-5">
          
          {/* Topic Display Box */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-emerald-400" /> Active Push Topic Name
            </span>

            <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <code className="text-xs font-mono text-emerald-400 font-bold select-all break-all">{topic}</code>
              <button
                onClick={copyTopicId}
                className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-md transition shrink-0 ml-2"
                title="Copy Topic ID"
              >
                {copiedTopic ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* 3 Step Pairing Flow */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">How to Connect in 30 Seconds:</h3>
            
            <div className="space-y-2">
              <div className="flex items-start gap-3 bg-slate-950/60 border border-slate-800/80 p-3 rounded-xl">
                <div className="w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                  1
                </div>
                <div className="text-xs text-slate-300 space-y-0.5">
                  <p className="font-semibold text-slate-100">Install the free ntfy app (iOS or Android)</p>
                  <p className="text-slate-400">Search <strong>"ntfy"</strong> on Apple App Store or Google Play Store (or open the topic directly in mobile browser).</p>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-slate-950/60 border border-slate-800/80 p-3 rounded-xl">
                <div className="w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                  2
                </div>
                <div className="text-xs text-slate-300 space-y-0.5">
                  <p className="font-semibold text-slate-100">Scan QR Code or Enter Topic</p>
                  <p className="text-slate-400">Scan this QR code with your iPhone Camera, Android Camera, or Google Lens to instantly open ntfy (or tap <strong>+</strong> in the ntfy app and enter topic <code className="text-emerald-400 font-mono">{topic}</code>).</p>
                </div>
              </div>

              {/* Crucial Instant Push Setting Highlight */}
              <div className="flex items-start gap-3 bg-indigo-950/40 border border-indigo-500/40 p-3 rounded-xl">
                <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                  <Zap className="w-3.5 h-3.5 text-indigo-400" />
                </div>
                <div className="text-xs text-slate-200 space-y-1">
                  <p className="font-bold text-indigo-300 flex items-center gap-1.5">
                    ⚡ Enable 0-Delay Instant Push on Android:
                  </p>
                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    By default, Android delays FCM push messages when locked to save power. In the <strong>ntfy app</strong>: tap your topic &rarr; tap <strong>⚙️ Settings</strong> &rarr; turn ON <strong>"Instant delivery (Foreground service)"</strong>. This opens a direct permanent WebSocket delivering alerts in <strong>&lt;0.1s</strong> instantly!
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-slate-950/60 border border-slate-800/80 p-3 rounded-xl">
                <div className="w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                  3
                </div>
                <div className="text-xs text-slate-300 space-y-0.5">
                  <p className="font-semibold text-slate-100">Send a Live Test Alert to verify</p>
                  <p className="text-slate-400">Click the button below to dispatch a high-urgency priority-5 test notification right now.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Test & Diagnosis Button Row */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={handleSendLiveTestAlert}
              disabled={sendingTestPing}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition disabled:opacity-50 shadow-md shadow-indigo-950"
            >
              {sendingTestPing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Send Live Test Alert to Phone</span>
            </button>

            <button
              onClick={() => setShowTroubleshooting(!showTroubleshooting)}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium flex items-center gap-1.5 transition border border-slate-700/60"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
              <span>Notification Troubleshooting</span>
              {showTroubleshooting ? <ChevronUp className="w-3.5 h-3.5 ml-1" /> : <ChevronDown className="w-3.5 h-3.5 ml-1" />}
            </button>
          </div>

          {/* Live Diagnostics Console */}
          {diagnosticResult && showDiagnostics && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5 font-mono text-xs shadow-inner">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1.5 font-bold">
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" /> Live Dispatch Diagnostics
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  diagnosticResult.success 
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                    : diagnosticResult.quotaReached
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                }`}>
                  {diagnosticResult.success
                    ? 'HTTP 200 - DISPATCHED'
                    : diagnosticResult.quotaReached
                      ? 'HTTP 429 - QUOTA REACHED'
                      : 'FAILED'}
                </span>
              </div>

              <div className="space-y-1 text-[11px] text-slate-300">
                <p>• Endpoint: <span className="text-slate-400">{diagnosticResult.serverUrl}</span></p>
                <p>• Push Topic: <span className="text-emerald-400">{diagnosticResult.topic}</span></p>
                <p>• Priority: <span className="text-amber-400">5 (Urgent / Max Wakeup)</span></p>
                {diagnosticResult.deliveredVia && diagnosticResult.success && (
                  <p>• Route: <span className="text-emerald-400">{diagnosticResult.deliveredVia === 'client' ? 'Direct Client Relay (Dedicated IP)' : 'Cloud Server Relay'}</span></p>
                )}
                {diagnosticResult.responsePayload?.id && (
                  <p>• ntfy Message ID: <span className="text-blue-400">{diagnosticResult.responsePayload.id}</span></p>
                )}
                {diagnosticResult.error && (
                  <p className={diagnosticResult.quotaReached ? 'text-amber-300 leading-relaxed pt-1' : 'text-rose-400'}>
                    • Notice: {diagnosticResult.error}
                  </p>
                )}
              </div>

              <div className="pt-2 flex items-center gap-3">
                <a
                  href={subscribeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" /> View live feed on ntfy.sh/{topic}
                </a>
              </div>
            </div>
          )}

          {/* Troubleshooting Guidelines (iOS & Android) */}
          {showTroubleshooting && (
            <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-amber-400 font-bold">
                <AlertCircle className="w-4 h-4" /> Phone Not Receiving Notifications? Check These:
              </div>

              <div className="space-y-3 text-slate-300">
                <div className="space-y-1 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <strong className="text-white block">🍎 For Apple iOS (iPhone / iPad):</strong>
                  <ul className="list-disc list-inside space-y-1 text-slate-400 pl-1 text-[11px]">
                    <li>Open <strong>Settings &rarr; ntfy</strong> and ensure <strong>Notifications</strong> are set to <strong>"Allow Notifications"</strong> (Lock Screen, Notification Center, Banners, and Sounds all enabled).</li>
                    <li>Ensure <strong>Background App Refresh</strong> is turned ON for ntfy.</li>
                    <li>Make sure you didn't leave your phone in strict "Do Not Disturb" focus mode without allowing ntfy alerts.</li>
                  </ul>
                </div>

                <div className="space-y-1 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <strong className="text-white block">🤖 For Android (Instant 0-Delay Fix):</strong>
                  <ul className="list-disc list-inside space-y-1 text-slate-400 pl-1 text-[11px]">
                    <li><strong>Turn on Instant Delivery</strong>: In the ntfy app, tap your topic &rarr; <strong>⚙️ Settings</strong> &rarr; enable <strong>"Instant delivery (Foreground service)"</strong>. (This bypasses FCM batching and keeps a live persistent WebSocket connection).</li>
                    <li><strong>Battery Optimization</strong>: Set the ntfy app to <strong>"Unrestricted"</strong> in phone settings so Android does not kill the background listener.</li>
                    <li><strong>Autostart (MIUI/HyperOS/Samsung/OnePlus/Realme/Vivo)</strong>: Enable <strong>"Autostart"</strong> and <strong>"Allow Background Activity"</strong> in App Info for ntfy.</li>
                  </ul>
                </div>

                <div className="space-y-1 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                  <strong className="text-white block">🌐 Instant Browser Live Stream Test:</strong>
                  <p className="text-slate-400 text-[11px]">
                    Open <a href={subscribeUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline">{subscribeUrl}</a> directly in any browser on your phone. You will see every message pop up in &lt;50ms via Server-Sent Events / WebSockets without any app delay!
                  </p>
                </div>
              </div>
            </div>
          )}

        </div>

      </div>

      {/* Revoke Confirmation Dialog */}
      {showRevokeConfirm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-white">Revoke Device Connection</h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Revoking this channel will immediately invalidate the current topic <code className="text-rose-400 font-mono bg-slate-950 px-1 py-0.5 rounded">{topic}</code> and generate a fresh secret topic. Subscribed phones will no longer receive any notifications until they scan the new QR code.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowRevokeConfirm(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-xl transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRevokeConfirm(false);
                  onRefreshPairing();
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Revoke & New QR</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
