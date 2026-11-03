import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "../lib/supabase";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { App } from "@capacitor/app";

interface AdminAuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isSuperAdmin: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithGithub: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const supabase = getSupabase();
    
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        checkSuperAdmin(session.user.id);
      } else {
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        checkSuperAdmin(session.user.id);
      } else {
        setIsSuperAdmin(false);
        setLoading(false);
      }
    });

    let removeUrlListener: (() => void) | undefined;

    if (Capacitor.isNativePlatform()) {
      App.addListener("appUrlOpen", ({ url }) => {
        void handleDeepLink(url);
      }).then((listener) => {
        removeUrlListener = () => void listener.remove();
      });
    }

    return () => {
      subscription.unsubscribe();
      removeUrlListener?.();
    };
  }, []);

  /**
   * Handles the OAuth return into the Android app.
   * Supabase can answer with either a PKCE `?code=` query parameter or an
   * implicit `#access_token=...` fragment, so both are supported.
   */
  async function handleDeepLink(url: string) {
    if (!url.startsWith("clashadmin://")) return;

    try {
      const supabase = getSupabase();
      const parsed = new URL(url);
      const code = parsed.searchParams.get("code");
      const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ""));
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
      } else if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) throw error;
      } else {
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        setSession(data.session);
        setUser(data.session.user);
        await checkSuperAdmin(data.session.user.id);
      }
    } catch (error) {
      console.error("Failed to complete sign-in from deep link", error);
    } finally {
      if (Capacitor.isNativePlatform()) {
        await Browser.close().catch(() => undefined);
      }
    }
  }

  async function checkSuperAdmin(userId?: string) {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.rpc("is_super_admin");
      if (error) {
        const id = userId || user?.id;
        if (!id) {
          setIsSuperAdmin(false);
          return;
        }
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("user_id", id)
          .maybeSingle() as any;
        setIsSuperAdmin(profile?.role === "super_admin");
      } else {
        setIsSuperAdmin(data === true);
      }
    } catch {
      setIsSuperAdmin(false);
    } finally {
      setLoading(false);
    }
  }

  async function signInWithEmail(email: string, password: string) {
    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function signInWithGoogle() {
    const supabase = getSupabase();
    const redirectTo = Capacitor.isNativePlatform()
      ? "clashadmin://auth/callback"
      : `${window.location.origin}/auth/callback`;
    
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
        skipBrowserRedirect: Capacitor.isNativePlatform(),
      },
    });
    
    if (error) throw error;
    
    if (Capacitor.isNativePlatform() && data?.url) {
      await Browser.open({ url: data.url });
    }
  }

  async function signInWithGithub() {
    const supabase = getSupabase();
    const redirectTo = Capacitor.isNativePlatform()
      ? "clashadmin://auth/callback"
      : `${window.location.origin}/auth/callback`;
    
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "github",
      options: {
        redirectTo,
        skipBrowserRedirect: Capacitor.isNativePlatform(),
      },
    });
    
    if (error) throw error;
    
    if (Capacitor.isNativePlatform() && data?.url) {
      await Browser.open({ url: data.url });
    }
  }

  async function signOut() {
    const supabase = getSupabase();
    await supabase.auth.signOut();
    setIsSuperAdmin(false);
  }

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        session,
        loading,
        isSuperAdmin,
        signInWithEmail,
        signInWithGoogle,
        signInWithGithub,
        signOut,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (context === undefined) {
    throw new Error("useAdminAuth must be used within AdminAuthProvider");
  }
  return context;
}
