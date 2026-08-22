/**
 * @file types.ts
 * @description Shared TypeScript definitions for CloakPing (ntfy.sh Decentralized Push Architecture)
 */

export interface ChannelRecord {
  channelId: string;
  channelName: string;
  ownerEmail?: string;
  createdAt: number;
  lastActiveAt: number;
  status: 'active' | 'pending_pair';
  
  // High-entropy private ntfy topic (e.g. cp_9f82b184c77d4a92837f90112a)
  ntfyTopic: string;
  
  // ntfy server URL (default: https://ntfy.sh, or custom self-hosted)
  ntfyServer: string;

  // Customization for visitor widget
  widgetSettings: WidgetSettings;
}

export interface WidgetSettings {
  badgeTitle: string;
  welcomeMessage: string;
  themeColor: string; // e.g. '#10b981', '#6366f1', '#0f172a'
  themeMode: 'light' | 'dark' | 'auto';
  position: 'bottom-right' | 'bottom-left' | 'bottom-center';
  iconType: 'shield-lock' | 'message-square' | 'zap' | 'bell' | 'radar';
  customBadgeText: string;
  requireSenderEmail: boolean;
  rateLimitPerMinute: number;
}

export interface VisitorMessage {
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

export interface DispatchResponse {
  success: boolean;
  messageId: string;
  timestamp: number;
  deliveredToPush: boolean;
}
