import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Smartphone, 
  Code2, 
  Inbox, 
  RefreshCw, 
  CheckCircle2, 
  LogOut
} from 'lucide-react';
import { ChannelRecord, WidgetSettings } from './types';
import { QrPairingModal } from './components/QrPairingModal';
import { SnippetGenerator } from './components/SnippetGenerator';
import { AllMessagesTab } from './components/AllMessagesTab';
import { AuthLanding } from './components/AuthLanding';
import { 
  signOutUser, 
  subscribeToAuth, 
  saveChannelToFirestore,
  getUserChannelsFromFirestore 
} from './lib/firestoreService';
import { User } from 'firebase/auth';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToAuth((currentUser) => {
      setUser(currentUser);
      setAuthChecked(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      document.title = 'Cloak Ping | Sign In';
    }
  }, [user]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 gap-3">
        <RefreshCw className="w-8 h-8 text-emerald-400 animate-spin" />
        <span className="text-xs font-mono">Initializing CloakPing Secure Client...</span>
      </div>
    );
  }

  // If user is not logged in, display the dynamic login and signup page
  if (!user) {
    return <AuthLanding onSuccess={() => {}} />;
  }

  // Once authenticated, load the user dashboard
  return <DashboardView user={user} />;
}

interface DashboardViewProps {
  user: User;
}

function DashboardView({ user }: DashboardViewProps) {
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [activeChannel, setActiveChannel] = useState<ChannelRecord | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'messages' | 'snippet'>('overview');
  const [loading, setLoading] = useState(true);

  // Update dynamic page title according to tab
  useEffect(() => {
    switch (activeTab) {
      case 'overview':
        document.title = 'Cloak Ping | QR Device Pairing';
        break;
      case 'messages':
        document.title = 'Cloak Ping | Message Inbox';
        break;
      case 'snippet':
        document.title = 'Cloak Ping | Embed Integration';
        break;
      default:
        document.title = 'Cloak Ping | Dashboard';
    }
  }, [activeTab]);

  // Initialize and load default user channels from Firestore or backend
  // Ensures existing active push topics stored in database are never overwritten upon login/logout.
  const loadChannelData = async (targetId?: string) => {
    try {
      setLoading(true);
      // 1. Fetch all existing channels for this user from Firestore
      const userChannels = await getUserChannelsFromFirestore(user.uid);
      
      let currentTarget: ChannelRecord | undefined;
      if (targetId) {
        currentTarget = userChannels.find((c) => c.channelId === targetId);
      } else if (userChannels.length > 0) {
        currentTarget = userChannels[0];
      }

      const defaultChannelId = `ch_${user.uid.substring(0, 8)}`;
      const targetChannelId = currentTarget?.channelId || targetId || defaultChannelId;
      
      // Preserve the exact database push topic so re-logging in never changes it
      const savedTopic = currentTarget?.ntfyTopic;
      const topicQuery = savedTopic ? `?ntfyTopic=${encodeURIComponent(savedTopic)}` : '';

      // Sync with server memory so server retains exact Firestore topic
      const syncRes = await fetch(`/api/channels/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: targetChannelId,
          channelName: currentTarget?.channelName || 'Personal Contact Channel',
          ntfyTopic: savedTopic, // Keep saved topic intact if exists
          ntfyServer: currentTarget?.ntfyServer || 'https://ntfy.sh',
          widgetSettings: currentTarget?.widgetSettings,
          status: currentTarget?.status || 'pending_pair',
        }),
      });

      if (syncRes.ok) {
        const syncData = await syncRes.json();
        const activeRec: ChannelRecord = syncData.channel;
        
        // Safety guard: ensure the active record retains the stored topic
        if (savedTopic && activeRec.ntfyTopic !== savedTopic) {
          activeRec.ntfyTopic = savedTopic;
        }

        setActiveChannel(activeRec);
        setChannels((prev) => {
          const list = userChannels.length > 0 ? userChannels : prev;
          const exists = list.some((c) => c.channelId === activeRec.channelId);
          return exists ? list.map((c) => (c.channelId === activeRec.channelId ? activeRec : c)) : [activeRec, ...list];
        });
        
        // Save back to Firestore to ensure full persistence
        await saveChannelToFirestore(activeRec, user.uid);
      } else {
        const res = await fetch(`/api/channels/${targetChannelId}${topicQuery}`);
        if (res.ok) {
          const data: ChannelRecord = await res.json();
          if (savedTopic && data.ntfyTopic !== savedTopic) {
            data.ntfyTopic = savedTopic;
          }
          setActiveChannel(data);
          setChannels((prev) => {
            const exists = prev.some((c) => c.channelId === data.channelId);
            return exists ? prev.map((c) => (c.channelId === data.channelId ? data : c)) : [data, ...prev];
          });
          await saveChannelToFirestore(data, user.uid);
        }
      }
    } catch (err) {
      console.error('Error loading channel:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChannelData();
  }, [user.uid]);

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!activeChannel) return;

    try {
      const res = await fetch(`/api/channels/${activeChannel.channelId}/revoke`, { method: 'POST' });
      const data = await res.json();
      
      if (res.ok) {
        setActiveChannel(data.channel);
        setChannels((prev) =>
          prev.map((c) => (c.channelId === activeChannel.channelId ? data.channel : c))
        );
        await saveChannelToFirestore(data.channel, user.uid);
      }
    } catch (err) {
      console.error('Failed to revoke channel:', err);
    }
  };

  const handleUpdateTopic = async (newTopic: string) => {
    if (!activeChannel) return;
    try {
      const res = await fetch(`/api/channels/${activeChannel.channelId}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ntfyTopic: newTopic.trim() }),
      });
      if (res.ok) {
        const updated = {
          ...activeChannel,
          ntfyTopic: newTopic.trim(),
        };
        setActiveChannel(updated);
        setChannels((prev) => prev.map((c) => (c.channelId === updated.channelId ? updated : c)));
        await saveChannelToFirestore(updated, user.uid);
      }
    } catch (err) {
      console.error('Error updating topic:', err);
    }
  };

  const handleUpdateSettings = async (newSettings: Partial<WidgetSettings>) => {
    if (!activeChannel) return;
    try {
      const updated = {
        ...activeChannel.widgetSettings,
        ...newSettings,
      };
      const res = await fetch(`/api/channels/${activeChannel.channelId}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ widgetSettings: updated }),
      });
      if (res.ok) {
        const updatedChannel = {
          ...activeChannel,
          widgetSettings: updated,
        };
        setActiveChannel(updatedChannel);
        await saveChannelToFirestore(updatedChannel, user.uid);
      }
    } catch (err) {
      console.error('Error updating settings:', err);
    }
  };

  const isPaired = activeChannel?.status === 'active';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans flex flex-col selection:bg-emerald-500 selection:text-slate-950">
      
      {/* Top Navigation Bar */}
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          
          {/* Logo & Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 p-0.5 shadow-lg shadow-emerald-950 shrink-0">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-emerald-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-base text-white tracking-tight">CloakPing</h1>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  ntfy.sh Relay
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Decentralized Push Notification Relay</p>
            </div>
          </div>

          {/* User Profile & Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* User Avatar & Logout */}
            <div className="flex items-center gap-2">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-7 h-7 rounded-full border border-emerald-500/50 object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs text-slate-300 font-bold">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <span className="hidden sm:inline text-xs text-slate-300 font-medium max-w-[140px] truncate">
                {user.displayName || user.email}
              </span>
              <button
                onClick={handleSignOut}
                className="text-xs p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-900 transition ml-1"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-800/80">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 transition ${
              activeTab === 'overview'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>QR Device Pairing</span>
          </button>

          <button
            onClick={() => setActiveTab('messages')}
            className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 transition ${
              activeTab === 'messages'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Inbox className="w-4 h-4" />
            <span>All Messages</span>
          </button>

          <button
            onClick={() => setActiveTab('snippet')}
            className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 transition ${
              activeTab === 'snippet'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Code2 className="w-4 h-4" />
            <span>Embed Widget HTML</span>
          </button>
        </div>

        {/* Channel Info Bar */}
        {activeChannel && (
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg shrink-0 ${isPaired ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-slate-200 truncate">{activeChannel.channelName}</div>
                <div className="text-slate-400 text-[11px] font-mono mt-0.5">
                  ntfy topic: <span className="text-emerald-400">{activeChannel.ntfyTopic}</span>
                </div>
              </div>
            </div>

            {channels.length > 1 && (
              <select
                value={activeChannel.channelId}
                onChange={(e) => {
                  const selected = channels.find(c => c.channelId === e.target.value);
                  if (selected) setActiveChannel(selected);
                }}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
              >
                {channels.map((c) => (
                  <option key={c.channelId} value={c.channelId}>
                    {c.channelName}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Tab 1: QR Device Pairing Hub */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* The QrPairingModal component handles pairing state and deep links */}
            <QrPairingModal
              channel={activeChannel}
              onPairSuccess={() => loadChannelData(activeChannel?.channelId)}
              onRefreshPairing={handleConfirmRevoke}
              onUpdateTopic={handleUpdateTopic}
            />
          </div>
        )}

        {/* Tab 2: All Messages */}
        {activeTab === 'messages' && activeChannel && (
          <AllMessagesTab
            channelId={activeChannel.channelId}
            channelName={activeChannel.channelName}
            isPaired={isPaired}
            ntfyTopic={activeChannel.ntfyTopic}
            ntfyServer={activeChannel.ntfyServer}
          />
        )}

        {/* Tab 3: Embed Widget Snippet */}
        {activeTab === 'snippet' && activeChannel && (
          <SnippetGenerator
            channel={activeChannel}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/60 py-5 text-center text-xs text-slate-500 px-4">
        <p>CloakPing • Privacy-preserving, Zero-Exposure Replacement for Hardcoded WhatsApp & Personal Contact Numbers.</p>
      </footer>

    </div>
  );
}
