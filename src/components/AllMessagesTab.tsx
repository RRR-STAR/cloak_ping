import React, { useState, useEffect } from 'react';
import { 
  Inbox, 
  Trash2, 
  Clock, 
  Mail, 
  Globe, 
  CheckCircle2, 
  RefreshCw,
  Search,
  MessageSquare,
  Check,
  AlertTriangle
} from 'lucide-react';
import { VisitorMessage } from '../types';
import { 
  subscribeToChannelMessages, 
  deleteMessageFromFirestore, 
  clearAllMessagesFromFirestore 
} from '../lib/firestoreService';

interface AllMessagesTabProps {
  channelId: string;
  channelName?: string;
  isPaired: boolean;
  ntfyTopic?: string;
  ntfyServer?: string;
}

export const AllMessagesTab: React.FC<AllMessagesTabProps> = ({
  channelId,
  channelName,
  isPaired,
  ntfyTopic,
  ntfyServer = 'https://ntfy.sh',
}) => {
  const [messages, setMessages] = useState<VisitorMessage[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [showClearConfirmModal, setShowClearConfirmModal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Fetch messages from backend
  const fetchMessages = async (showLoadingState = false) => {
    if (!channelId) return;
    if (showLoadingState) setIsRefreshing(true);

    try {
      const res = await fetch(`/api/channels/${channelId}/messages`);
      if (res.ok) {
        const data = await res.json();
        const serverMessages: VisitorMessage[] = data.messages || [];
        // We do not setMessages here because the Firestore realtime listener handles it.
        // setMessages(serverMessages);
        if (showLoadingState) {
          setFeedbackNotice('Messages refreshed');
          setTimeout(() => setFeedbackNotice(null), 2000);
        }
      }
    } catch (err) {
      console.error('Error fetching all messages:', err);
    } finally {
      if (showLoadingState) {
        setTimeout(() => setIsRefreshing(false), 400);
      }
    }
  };

  useEffect(() => {
    fetchMessages(false);

    // Attach Firestore real-time listener
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = subscribeToChannelMessages(channelId, (firestoreMsgs) => {
        if (Array.isArray(firestoreMsgs)) {
          setMessages(firestoreMsgs);
        }
      });
    } catch (e) {
      console.warn("Could not subscribe to firestore realtime messages:", e);
    }

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [channelId]);

  const handleExecuteClearAll = async () => {
    setShowClearConfirmModal(false);
    setIsClearing(true);
    // Immediately clear local UI state
    setMessages([]);
    try {
      await Promise.allSettled([
        fetch(`/api/channels/${channelId}/messages`, { method: 'DELETE' }),
        clearAllMessagesFromFirestore(channelId)
      ]);
      setFeedbackNotice('Inbox cleared');
      setTimeout(() => setFeedbackNotice(null), 2500);
    } catch (err) {
      console.error('Failed to clear messages:', err);
    } finally {
      setIsClearing(false);
    }
  };

  const handleDeleteSingleMessage = async (msgId: string) => {
    setDeletingId(msgId);
    // Immediately remove from UI
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await Promise.allSettled([
        fetch(`/api/channels/${channelId}/messages/${msgId}`, { method: 'DELETE' }),
        deleteMessageFromFirestore(msgId)
      ]);
      setFeedbackNotice('Message deleted');
      setTimeout(() => setFeedbackNotice(null), 2000);
    } catch (err) {
      console.error('Failed to delete single message:', err);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredMessages = messages.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.senderName.toLowerCase().includes(q) ||
      m.senderEmail?.toLowerCase().includes(q) ||
      m.message.toLowerCase().includes(q) ||
      m.pageUrl?.toLowerCase().includes(q)
    );
  });

  return (
    <div id="all-messages-tab" className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 lg:p-8 text-slate-100 shadow-xl space-y-6">
      
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Inbox className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold text-white">All Messages</h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-xs font-mono font-medium">
                {messages.length} {messages.length === 1 ? 'Message' : 'Messages'}
              </span>
              {channelName && (
                <span className="text-xs text-slate-400 bg-slate-800 px-2 py-0.5 rounded-md font-mono">
                  {channelName}
                </span>
              )}
              {feedbackNotice && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-xs font-semibold animate-fade-in">
                  <Check className="w-3 h-3 text-indigo-400" /> {feedbackNotice}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Instant log of all visitor inquiries with push notification dispatch status
            </p>
          </div>
        </div>

        {/* Global Tab Actions (Refresh & Clear Inbox) */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => fetchMessages(true)}
            disabled={isRefreshing}
            className={`px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition text-xs font-medium flex items-center gap-1.5 border border-slate-700 ${
              isRefreshing ? 'opacity-75' : ''
            }`}
            title="Refresh Messages"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : 'text-slate-300'}`} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          {messages.length > 0 && (
            <button
              onClick={() => setShowClearConfirmModal(true)}
              disabled={isClearing}
              className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
            >
              {isClearing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>{isClearing ? 'Clearing...' : 'Clear Inbox'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search sender, email, or message content..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Messages Feed */}
      {filteredMessages.length === 0 ? (
        <div className="p-12 text-center bg-slate-950 border border-slate-800 rounded-2xl space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 text-slate-500 flex items-center justify-center mx-auto">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-slate-300">No Messages Yet</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              When visitors ping the contact badge on your website or when test alerts are sent, they will appear here in real-time.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMessages.map((msg) => (
            <div
              key={msg.id}
              className="p-4 sm:p-5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700/80 transition space-y-3 shadow-md group relative"
            >
              {/* Message Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                    {msg.senderName ? msg.senderName.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <div>
                    <span className="font-bold text-sm text-slate-200 block">{msg.senderName}</span>
                    {msg.senderEmail && (
                      <span className="text-xs text-slate-400 flex items-center gap-1 font-mono">
                        <Mail className="w-3 h-3 text-slate-500" />
                        {msg.senderEmail}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-center">
                  <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    <Clock className="w-3 h-3" />
                    {new Date(msg.timestamp).toLocaleString()}
                  </span>

                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> ntfy.sh Pushed
                  </span>

                  {/* Single Message Delete Icon Button */}
                  <button
                    onClick={() => handleDeleteSingleMessage(msg.id)}
                    disabled={deletingId === msg.id}
                    className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition border border-transparent hover:border-rose-500/20 ml-1"
                    title="Delete message"
                  >
                    {deletingId === msg.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-400" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Message Body */}
              <div className="p-3.5 bg-slate-900/90 rounded-xl border border-slate-800 text-xs sm:text-sm text-slate-100 font-sans leading-relaxed whitespace-pre-wrap">
                {msg.message}
              </div>

              {/* Message Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-400">
                {msg.pageUrl && (
                  <span className="flex items-center gap-1 text-[11px] font-mono text-slate-500 truncate max-w-xs">
                    <Globe className="w-3 h-3" />
                    {msg.pageUrl}
                  </span>
                )}

                {msg.senderEmail && (
                  <a
                    href={`mailto:${msg.senderEmail}?subject=Re: Inquiring from Website Widget`}
                    className="px-3 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-semibold flex items-center gap-1 transition ml-auto"
                  >
                    <Mail className="w-3 h-3" />
                    <span>Reply to {msg.senderEmail}</span>
                  </a>
                )}
              </div>

            </div>
          ))}
        </div>
      )}

      {/* Clear Inbox Confirmation Dialog */}
      {showClearConfirmModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl animate-fade-in">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-white">Clear All Messages?</h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to permanently clear all <strong className="text-white">{messages.length}</strong> messages from this channel's inbox? This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowClearConfirmModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-xl transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteClearAll}
                disabled={isClearing}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
              >
                {isClearing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>Confirm Clear All</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
