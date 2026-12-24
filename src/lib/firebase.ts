"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { doc, getDocFromServer, getFirestore } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Always bind explicitly to the provisioned Firestore database ID.
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested || typeof window === "undefined") return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("يرجى التحقق من إعدادات الاتصال بـ Firebase.");
      return false;
    }
    // Permission denied on unmatched test/connection is expected under default-deny rules.
    return true;
  }
}

if (typeof window !== "undefined") {
  void testConnection();
}
