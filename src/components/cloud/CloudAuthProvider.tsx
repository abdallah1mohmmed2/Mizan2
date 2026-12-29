"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";
import {
  ensureUserProfile,
  listMyWorkspaceRefs,
  type UserWorkspaceRefDoc,
} from "@/lib/cloud-sync";

const GLOBAL_ADMIN_EMAIL = "abdallah1mohmmed2@gmail.com";

interface CloudAuthContextValue {
  user: User | null;
  authReady: boolean;
  isGlobalAdmin: boolean;
  workspaces: UserWorkspaceRefDoc[];
  selectedWorkspaceId: string | null;
  setSelectedWorkspaceId: (id: string | null) => void;
  loadingWorkspaces: boolean;
  authError: string | null;
  refreshWorkspaces: () => Promise<void>;
  signInGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signOutCloud: () => Promise<void>;
  getIdTokenSafe: () => Promise<string | null>;
}

const CloudAuthContext = createContext<CloudAuthContextValue | null>(null);

export function useCloudAuth(): CloudAuthContextValue {
  const ctx = useContext(CloudAuthContext);
  if (!ctx) {
    throw new Error("useCloudAuth must be used inside CloudAuthProvider");
  }
  return ctx;
}

export function CloudAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaces, setWorkspaces] = useState<UserWorkspaceRefDoc[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem("mizan-cloud-workspace-id");
    } catch {
      return null;
    }
  });
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const setSelectedWorkspaceId = useCallback((id: string | null) => {
    setSelectedWorkspaceIdState(id);
    if (typeof window === "undefined") return;
    try {
      if (id) window.localStorage.setItem("mizan-cloud-workspace-id", id);
      else window.localStorage.removeItem("mizan-cloud-workspace-id");
    } catch {
      // Ignore storage quota errors.
    }
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    const activeUser = auth.currentUser;
    if (!activeUser) {
      setWorkspaces([]);
      return;
    }
    setLoadingWorkspaces(true);
    try {
      const refs = await listMyWorkspaceRefs(activeUser.uid);
      setWorkspaces(refs);
      setSelectedWorkspaceIdState((prev) => {
        if (prev && refs.some((r) => r.workspaceId === prev)) return prev;
        return refs[0]?.workspaceId ?? null;
      });
    } catch (err) {
      console.error("Failed loading cloud workspaces:", err);
      setAuthError("تعذر تحميل قائمة مساحات العمل السحابية.");
    } finally {
      setLoadingWorkspaces(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (nextUser) {
        try {
          if (nextUser.emailVerified) {
            await ensureUserProfile(nextUser);
          }
          const refs = await listMyWorkspaceRefs(nextUser.uid);
          setWorkspaces(refs);
          setSelectedWorkspaceIdState((prev) => {
            if (prev && refs.some((r) => r.workspaceId === prev)) return prev;
            return refs[0]?.workspaceId ?? null;
          });
        } catch (err) {
          console.error("Cloud auth bootstrap warning:", err);
        }
      } else {
        setWorkspaces([]);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      if (Capacitor.getPlatform() === "android") {
        // Android WebViews cannot reliably complete Firebase popup OAuth.
        // Use Google's native Credential Manager and exchange its ID token
        // for a credential in the same Firebase JS Auth instance used by Firestore.
        const result = await FirebaseAuthentication.signInWithGoogle();
        const idToken = result.credential?.idToken;
        if (!idToken) {
          throw new Error("لم تُرجع Google رمز تحقق صالحًا. تحقق من إعداد SHA-1 في Firebase.");
        }
        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
      } else {
        await signInWithPopup(auth, googleProvider);
      }
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "تعذر تسجيل الدخول بحساب Google.";
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  }, []);

  const signOutCloud = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const getIdTokenSafe = useCallback(async () => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const isGlobalAdmin = useMemo(
    () =>
      Boolean(
        user &&
          user.emailVerified &&
          user.email?.toLowerCase() === GLOBAL_ADMIN_EMAIL,
      ),
    [user],
  );

  const value = useMemo<CloudAuthContextValue>(
    () => ({
      user,
      authReady,
      isGlobalAdmin,
      workspaces,
      selectedWorkspaceId,
      setSelectedWorkspaceId,
      loadingWorkspaces,
      authError,
      refreshWorkspaces,
      signInGoogle,
      signOutCloud,
      getIdTokenSafe,
    }),
    [
      user,
      authReady,
      isGlobalAdmin,
      workspaces,
      selectedWorkspaceId,
      setSelectedWorkspaceId,
      loadingWorkspaces,
      authError,
      refreshWorkspaces,
      signInGoogle,
      signOutCloud,
      getIdTokenSafe,
    ],
  );

  return (
    <CloudAuthContext.Provider value={value}>
      {children}
    </CloudAuthContext.Provider>
  );
}
