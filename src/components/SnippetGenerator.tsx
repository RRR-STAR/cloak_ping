import React, { useState } from 'react';
import { 
  Copy, 
  Check, 
  ShieldCheck,
  Link as LinkIcon
} from 'lucide-react';
import { ChannelRecord, WidgetSettings } from '../types';
import { getPublicAppOrigin } from '../lib/urlHelper';

interface SnippetGeneratorProps {
  channel: ChannelRecord;
  onUpdateSettings: (newSettings: Partial<WidgetSettings>) => void;
}

export const SnippetGenerator: React.FC<SnippetGeneratorProps> = ({
  channel,
  onUpdateSettings,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const origin = getPublicAppOrigin();
  const scriptUrl = `${origin}/widget.js`;

  // Generate the public embed script tag with channel ID and active push topic for guaranteed delivery
  const scriptSnippet = `<script src="${scriptUrl}" data-channel="${channel.channelId}" data-topic="${channel.ntfyTopic || ''}" async></script>`;

  const htmlExamples = `<!-- 1. Text Link -->
<a href="#" class="cloakping-trigger">
  💬 Ping Me Privately
</a>

<!-- 2. FontAwesome Icon Link (e.g. WhatsApp alternative) -->
<a href="#" class="cloakping-trigger social-link" aria-label="Direct Message">
  <i class="fab fa-whatsapp"></i>
</a>

<!-- 3. Inline SVG Icon Link -->
<a href="#" class="cloakping-trigger" title="Send Direct Push">
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
  </svg>
</a>`;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 text-slate-100 shadow-xl space-y-6">
      
      {/* Header & Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold mb-2">
            <Check className="w-3 h-3" /> Seamless Popup Integration
          </div>
          <h3 className="text-xl font-bold text-white">Embed In Your Portfolio</h3>
          <p className="text-sm text-slate-400 mt-1">
            Allow visitors to contact you without leaving your website. The popup form will seamlessly appear over your portfolio.
          </p>
        </div>
      </div>

      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">1. Paste This Script In Your &lt;head&gt; Or Footer</label>
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 flex items-center gap-2 text-emerald-400 font-mono text-sm break-all select-all bg-emerald-500/10 p-3 rounded-lg border border-emerald-500/20 overflow-x-auto whitespace-pre">
                {scriptSnippet}
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(scriptSnippet);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 2000);
              }}
              className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium flex items-center gap-2 transition shadow-md border border-slate-700 shrink-0"
            >
              {copiedLink ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{copiedLink ? 'Copied!' : 'Copy Script'}</span>
            </button>
          </div>
      </div>

      {/* Snippet Code Box */}
      <div className="relative group mt-4">
        <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">2. Add "cloakping-trigger" Class To Any Button Or Icon</label>
        <p className="text-xs text-slate-400 mb-3">When any of these elements are clicked, they will automatically trigger the popup form.</p>
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 sm:p-5 font-mono text-xs sm:text-sm text-emerald-300 overflow-x-auto shadow-inner leading-relaxed whitespace-pre">
          {htmlExamples}
        </div>
      </div>

    </div>
  );
};
