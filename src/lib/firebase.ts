import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore, setLogLevel } from "firebase/firestore";
// @ts-ignore - TS sometimes struggles with JSON module resolution in this config
import firebaseConfig from "../../firebase-applet-config.json";

// Suppress benign gRPC idle stream cancellation logs ("1 CANCELLED: Disconnecting idle stream") in Node.js
if (typeof window === "undefined") {
  setLogLevel("silent");
}

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
const dbId = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)' ? firebaseConfig.firestoreDatabaseId : undefined;
export const db = dbId ? getFirestore(app, dbId) : getFirestore(app);

