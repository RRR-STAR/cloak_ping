import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Smartphone, 
  Code2, 
  Inbox, 
  RefreshCw, 
  CheckCircle2, 
  LogOut,
  User as UserIcon,
  Trash2,
  AlertTriangle,
  ChevronDown,
  Mail,
  Loader2
} from 'lucide-react';
import { ChannelRecord } from './types';
import { QrPairingModal } from './components/QrPairingModal';
import { SnippetGenerator } from './components/SnippetGenerator';
import { AllMessagesTab } from './components/AllMessagesTab';
import { AuthLanding } from './components/AuthLanding';
import { 
  signOutUser, 
  subscribeToAuth, 
  saveChannelToFirestore,
  getUserChannelsFromFirestore,
  deleteUserAccountAndData
} from './lib/firestoreService';
import type { User } from 'firebase/auth';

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
  
  // User profile popup and account deletion modal state
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const userMenuRef = React.useRef<HTMLDivElement>(null);

  // Close the user dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setShowUserDropdown(false);
      }
    }
    if (showUserDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showUserDropdown]);

  // Permanently delete user account, wipe Firestore data, and perform logout
  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteUserAccountAndData(user);
    } catch (err: any) {
      console.error('Failed to delete user account:', err);
      setDeleteError(err.message || 'Error occurred while deleting account and data.');
      setIsDeleting(false);
    }
  };
  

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


  const isPaired = activeChannel?.status === "active";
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

          {/* User Profile & Actions (Clickable user icon triggers pop-up box) */}
          <div className="relative flex items-center gap-2" ref={userMenuRef}>
            {/* User Icon Button */}
            <button
              id="user-profile-menu-button"
              type="button"
              onClick={() => setShowUserDropdown(!showUserDropdown)}
              className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 transition cursor-pointer text-left"
              aria-expanded={showUserDropdown}
              aria-haspopup="true"
              title="Click user icon for Profile and Delete Account options"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-7 h-7 rounded-full border border-emerald-500/50 object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs text-emerald-400 font-bold">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <span className="hidden sm:inline text-xs text-slate-200 font-medium max-w-[130px] truncate">
                {user.displayName || user.email?.split('@')[0] || 'My Account'}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${showUserDropdown ? 'rotate-180 text-emerald-400' : ''}`} />
            </button>

            {/* Pop-up Box with 2 Options: 1. Profile, 2. Delete Account */}
            {showUserDropdown && (
              <div 
                id="user-profile-popup"
                className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl shadow-black/80 z-50 p-3 space-y-2.5"
              >
                {/* 1. Profile Option */}
                <div className="p-3 bg-slate-950/90 rounded-xl border border-slate-800/90 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400 pb-1.5 border-b border-slate-800/80">
                    <UserIcon className="w-3.5 h-3.5" />
                    <span>Profile</span>
                  </div>

                  {/* Username */}
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Username</span>
                    <p className="text-xs font-semibold text-slate-100 truncate">
                      {user.displayName || user.email?.split('@')[0] || 'Anonymous'}
                    </p>
                  </div>

                  {/* User Email */}
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">User Email</span>
                    <p className="text-xs font-mono text-slate-300 truncate flex items-center gap-1.5">
                      <Mail className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">{user.email || 'No email associated'}</span>
                    </p>
                  </div>
                </div>

                {/* 2. Delete Account Option */}
                <div>
                  <button
                    id="delete-account-option-btn"
                    type="button"
                    onClick={() => {
                      setShowUserDropdown(false);
                      setShowDeleteModal(true);
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-500/5 hover:bg-rose-500/15 border border-rose-500/20 hover:border-rose-500/40 transition group cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Trash2 className="w-4 h-4 text-rose-400 group-hover:scale-110 transition-transform" />
                      <span>Delete Account</span>
                    </div>
                    <span className="text-[10px] text-rose-400/80 font-mono bg-rose-500/10 px-1.5 py-0.5 rounded">Action</span>
                  </button>
                </div>

                {/* Optional Sign Out */}
                <div className="pt-1 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserDropdown(false);
                      handleSignOut();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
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
            />
          </div>
        )}

        {/* Tab 2: All Messages */}
        {activeTab === 'messages' && activeChannel && (
          <AllMessagesTab
            channelId={activeChannel.channelId}
            channelName={activeChannel.channelName}
          />
        )}

        {/* Tab 3: Embed Widget Snippet */}
        {activeTab === 'snippet' && activeChannel && (
          <SnippetGenerator
            channel={activeChannel}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/60 py-5 text-center text-xs text-slate-500 px-4">
        <p>CloakPing • Privacy-preserving, Zero-Exposure Replacement for Hardcoded WhatsApp & Personal Contact Numbers.</p>
      </footer>

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && (
        <div 
          id="delete-account-confirm-modal"
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            
            {/* Header / Warning Icon */}
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 id="delete-account-title" className="text-base font-bold text-white">
                  Confirm Account & Data Deletion
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Are you sure you want to delete your account? This will permanently wipe your profile, all channels, push topics, and message logs from the database, followed by an immediate logout.
                </p>
              </div>
            </div>

            {/* Account Details Being Deleted */}
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 text-xs space-y-1.5 font-mono">
              <div className="text-slate-500 text-[11px] uppercase tracking-wider">Account to be wiped:</div>
              <div className="text-rose-300 font-semibold truncate">
                {user.email || user.displayName || user.uid}
              </div>
              <div className="text-[10px] text-slate-400">
                ⚠️ This action cannot be undone.
              </div>
            </div>

            {/* Error Message if any */}
            {deleteError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                {deleteError}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                id="cancel-delete-account-btn"
                disabled={isDeleting}
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 transition disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                id="confirm-delete-account-btn"
                disabled={isDeleting}
                onClick={handleDeleteAccount}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 transition shadow-lg shadow-rose-950 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting Account & Data...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Yes, Delete Account & All Data</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
