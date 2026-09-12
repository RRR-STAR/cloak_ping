import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { 
  signInWithPopup, 
  signOut as fbSignOut, 
  onAuthStateChanged, 
  deleteUser,
  User 
} from "firebase/auth";
import { db, auth, googleProvider } from "./firebase";
import { ChannelRecord, VisitorMessage } from "../types";

export interface FirebaseUserAccount {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  channelId?: string;
  createdAt: number;
}

// Standard Firestore Operation Types for Structured Error Reporting
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Standard error handler for Firestore operations.
 * Captures user context and operation details to aid in debugging security and query issues.
 */
export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Authentication Helpers
export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  
  // Check and create initial user document in Firestore if not already present
  const userDocRef = doc(db, "users", user.uid);
  
  try {
    const userSnapshot = await getDoc(userDocRef);
    if (!userSnapshot.exists()) {
      await setDoc(userDocRef, {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        createdAt: Date.now(),
        channelId: `ch_${user.uid.substring(0, 8)}`,
      });
    }
  } catch (err) {
    console.warn("Google sign-in profile sync warning:", err);
  }
  
  return user;
}

export async function signOutUser(): Promise<void> {
  await fbSignOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

// Channel Cloud Operations
/**
 * Persists a channel record to Firestore.
 * Saves the document in `channels/{channelId}` and updates the associated `users/{userId}` document
 * to guarantee that the push topic and channel configuration are never lost across logins.
 */
export async function saveChannelToFirestore(channel: ChannelRecord, userId?: string): Promise<void> {
  const currentUserId = userId || auth.currentUser?.uid || "anonymous";
  const pathForDoc = `channels/${channel.channelId}`;
  
  try {
    const channelRef = doc(db, "channels", channel.channelId);
    await setDoc(channelRef, {
      ...channel,
      userId: currentUserId,
      updatedAt: Date.now()
    }, { merge: true });

    // Also update the user's profile document with the active channel and topic for fast recovery
    if (currentUserId && currentUserId !== "anonymous") {
      const userRef = doc(db, "users", currentUserId);
      await setDoc(userRef, {
        channelId: channel.channelId,
        ntfyTopic: channel.ntfyTopic,
        updatedAt: Date.now(),
      }, { merge: true });
    }
  } catch (error) {
    console.warn(`Firestore saveChannelToFirestore error on path ${pathForDoc}:`, error);
  }
}

/**
 * Retrieves a single channel record by channelId from Firestore.
 */
export async function getChannelFromFirestore(channelId: string): Promise<ChannelRecord | null> {
  const pathForDoc = `channels/${channelId}`;
  try {
    const channelRef = doc(db, "channels", channelId);
    const snap = await getDoc(channelRef);
    if (snap.exists()) {
      return snap.data() as ChannelRecord;
    }
    return null;
  } catch (error) {
    console.warn(`Firestore getChannelFromFirestore error on path ${pathForDoc}:`, error);
    return null;
  }
}

/**
 * Retrieves all channels for a given user from Firestore with fallback lookups.
 * Guarantees that the saved push topic is retrieved consistently after login/logout.
 */
export async function getUserChannelsFromFirestore(userId: string): Promise<ChannelRecord[]> {
  const pathForQuery = `channels (query userId == ${userId})`;
  try {
    const q = query(collection(db, "channels"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const channels: ChannelRecord[] = [];
    snap.forEach((docSnap) => {
      channels.push(docSnap.data() as ChannelRecord);
    });

    if (channels.length > 0) {
      return channels;
    }

    // Fallback 1: Check default channel ID format
    const defaultChannelId = `ch_${userId.substring(0, 8)}`;
    const defaultDoc = await getChannelFromFirestore(defaultChannelId);
    if (defaultDoc) {
      return [defaultDoc];
    }

    // Fallback 2: Check user's profile document for saved channelId
    const userDocRef = doc(db, "users", userId);
    const userSnap = await getDoc(userDocRef);
    if (userSnap.exists()) {
      const userData = userSnap.data();
      if (userData?.channelId) {
        const linkedChannel = await getChannelFromFirestore(userData.channelId);
        if (linkedChannel) {
          return [linkedChannel];
        }
      }
    }

    return [];
  } catch (error) {
    console.warn(`Firestore getUserChannelsFromFirestore error on path ${pathForQuery}:`, error);
    return [];
  }
}

// Real-time listener for messages for a channel
export function subscribeToChannelMessages(
  channelId: string, 
  callback: (messages: VisitorMessage[]) => void
) {
  const pathForQuery = `messages (channelId == ${channelId})`;
  const q = query(
    collection(db, "messages"),
    where("channelId", "==", channelId)
  );

  return onSnapshot(q, (snapshot) => {
    const list: VisitorMessage[] = [];
    snapshot.forEach((d) => {
      list.push({ id: d.id, ...(d.data() as Omit<VisitorMessage, 'id'>) });
    });
    // Sort client-side by timestamp descending
    list.sort((a, b) => b.timestamp - a.timestamp);
    // Limit to 50 client-side
    callback(list.slice(0, 50));
  }, (err) => {
    console.warn(`Firestore messages realtime subscription fallback for ${pathForQuery}:`, err);
  });
}

// Post a message to Firestore
export async function postMessageToFirestore(messageData: Omit<VisitorMessage, 'id'>): Promise<string> {
  const pathForDoc = "messages";
  try {
    const msgDocRef = doc(collection(db, "messages"));
    await setDoc(msgDocRef, messageData);
    return msgDocRef.id;
  } catch (error) {
    console.warn(`Firestore postMessageToFirestore error on ${pathForDoc}:`, error);
    return "";
  }
}

// Delete a single message from Firestore
export async function deleteMessageFromFirestore(messageId: string): Promise<void> {
  const pathForDoc = `messages/${messageId}`;
  try {
    const msgRef = doc(db, "messages", messageId);
    await deleteDoc(msgRef);
  } catch (err) {
    console.warn(`Firestore single message deletion error on ${pathForDoc}:`, err);
  }
}

// Clear all messages for a channel from Firestore
export async function clearAllMessagesFromFirestore(channelId: string): Promise<void> {
  const pathForQuery = `messages (channelId == ${channelId})`;
  try {
    const q = query(collection(db, "messages"), where("channelId", "==", channelId));
    const snapshot = await getDocs(q);
    const deletePromises = snapshot.docs.map((d) => deleteDoc(d.ref));
    await Promise.all(deletePromises);
  } catch (err) {
    console.warn(`Firestore clear messages error on ${pathForQuery}:`, err);
  }
}

/**
 * Permanently deletes a user's account and all associated data from the database:
 * 1. Queries and deletes all messages belonging to the user's channels.
 * 2. Deletes all channel documents associated with the user in Firestore.
 * 3. Deletes the user profile document from the `users` collection.
 * 4. Deletes the Firebase Auth user record.
 * 5. Performs a full sign out / logout.
 */
export async function deleteUserAccountAndData(user: User): Promise<void> {
  const userId = user.uid;

  try {
    // 1. Fetch all channels associated with this user
    const userChannels = await getUserChannelsFromFirestore(userId);

    // 2. Delete messages for each user channel
    for (const channel of userChannels) {
      if (channel.channelId) {
        await clearAllMessagesFromFirestore(channel.channelId);
      }
    }

    // Also clear default channel format in case it exists separately
    const defaultChannelId = `ch_${userId.substring(0, 8)}`;
    await clearAllMessagesFromFirestore(defaultChannelId);

    // 3. Delete each channel document from the 'channels' collection
    for (const channel of userChannels) {
      if (channel.channelId) {
        try {
          await deleteDoc(doc(db, "channels", channel.channelId));
        } catch (err) {
          console.warn(`Failed to delete channel doc ${channel.channelId}:`, err);
        }
      }
    }
    try {
      await deleteDoc(doc(db, "channels", defaultChannelId));
    } catch (_) {}

    // 4. Delete the user profile document in the 'users' collection
    try {
      await deleteDoc(doc(db, "users", userId));
    } catch (err) {
      console.warn(`Failed to delete user document for ${userId}:`, err);
    }

    // 5. Delete the Firebase Authentication account
    try {
      await deleteUser(user);
    } catch (authErr) {
      // If token expired, auth delete may fail requiring reauth; we still log out cleanly
      console.warn("Firebase Auth deleteUser note (user data was wiped, proceeding to logout):", authErr);
    }

    // 6. Sign out the user and clear session state
    await signOutUser();
  } catch (error) {
    console.error("Critical error during account deletion:", error);
    // Guarantee sign-out occurs regardless of partial failures
    await signOutUser();
    throw error;
  }
}


