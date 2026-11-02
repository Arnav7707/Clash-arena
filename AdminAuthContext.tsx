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

    if (Capacitor.isNativePlatform()) {
      App.addListener("appUrlOpen", async ({ url }) => {
        if (url.includes("auth/callback")) {
          const supabase = getSupabase();
          await supabase.auth.getSession();
        }
      });
    }

    return () => {
      subscription.unsubscribe();
      if (Capacitor.isNativePlatform()) {
        App.removeAllListeners();
      }
    };
  }, []);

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
