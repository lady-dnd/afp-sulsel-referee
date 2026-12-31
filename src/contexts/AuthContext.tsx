import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { logAuthAudit, logAuthEvent } from "@/lib/authAudit";
import {
  type AppRole,
  type Profile,
  type ProfileResolution,
  type RoleResolution,
} from "@/repositories/auth/auth-types";
import { SupabaseAuthRepository } from "@/repositories/auth/supabase-auth-repository";
import { SupabaseUserProfileRepository } from "@/repositories/auth/user-profile-repository";
import { SupabaseUserRoleRepository } from "@/repositories/auth/user-role-repository";

export type { AppRole } from "@/repositories/auth/auth-types";
export type RegistrationStatus = "pending" | "approved" | "rejected" | null;

const rolePrecedence: readonly AppRole[] = ["super_admin", "admin_provinsi", "admin_kab_kota", "evaluator", "panitia", "manajer_klub", "official_sekolah", "wasit", "pelatih", "pemantau", "pemain"];
const authRepository = new SupabaseAuthRepository(supabase);
const profileRepository = new SupabaseUserProfileRepository(supabase);
const roleRepository = new SupabaseUserRoleRepository(supabase);

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
  profile: Profile | null;
  profileResolution: ProfileResolution;
  roleResolution: RoleResolution;
  roles: AppRole[];
  activeRole: AppRole | null;
  role: AppRole | null;
  isProfileComplete: boolean;
  kabupatenKotaId: string | null;
  registrationStatus: RegistrationStatus;
  requestedRole: string | null;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: (options?: { silent?: boolean }) => Promise<void>;
  hasRole: (requiredRole: AppRole) => boolean;
  hasAnyRole: (requiredRoles: readonly AppRole[]) => boolean;
  hasAllRoles: (requiredRoles: readonly AppRole[]) => boolean;
  switchRole: (targetRole: AppRole) => void;
  isAdmin: () => boolean;
  isAdminProvinsi: () => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const emptyProfile: ProfileResolution = { status: "idle" };
const emptyRoles: RoleResolution = { status: "idle" };

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileResolution, setProfileResolution] = useState<ProfileResolution>(emptyProfile);
  const [roleResolution, setRoleResolution] = useState<RoleResolution>(emptyRoles);
  const requestId = useRef(0);
  const activeRoleUserId = useRef<string | null>(null);
  const [activeRoleOverride, setActiveRoleOverride] = useState<AppRole | null>(null);

  const clearResolvedState = useCallback(() => {
    setProfileResolution(emptyProfile);
    setRoleResolution(emptyRoles);
  }, []);

  const resolveUser = useCallback(async (nextUser: User, request: number, options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setProfileResolution({ status: "loading" });
      setRoleResolution({ status: "loading" });
    }
    const [profileResult, roleResult] = await Promise.all([
      profileRepository.findByUserId(nextUser.id),
      roleRepository.findRolesByUserId(nextUser.id),
    ]);
    if (request !== requestId.current) return;
    let storedActiveRole: AppRole | null = null;
    try {
      const savedRole = window.localStorage.getItem(`afp_active_role_${nextUser.id}`);
      const resolvedRoles: AppRole[] = roleResult.roles;
      if (savedRole && resolvedRoles.includes(savedRole as AppRole)) {
        storedActiveRole = savedRole as AppRole;
      }
    } catch (error) {
      console.warn("Gagal membaca activeRole dari localStorage:", error);
    }
    setActiveRoleOverride(storedActiveRole);
    setProfileResolution(profileResult.error ? { status: "error", message: profileResult.error.message } : profileResult.profile ? { status: "ready", profile: profileResult.profile } : { status: "missing" });
    setRoleResolution(roleResult.error ? { status: "error", message: roleResult.error.message } : { status: "ready", roles: roleResult.roles });
    setIsLoading(false);
  }, []);

  const establishSession = useCallback(async (nextSession: Session | null, options?: { silent?: boolean }) => {
    const request = ++requestId.current;
    const nextUserId = nextSession?.user?.id ?? null;
    const isSameUser = nextUserId !== null && nextUserId === activeRoleUserId.current;
    const silent = options?.silent === true || (isSameUser && profileResolution.status === "ready" && roleResolution.status === "ready");
    if (!isSameUser) {
      queryClient.clear();
      activeRoleUserId.current = nextUserId;
      setActiveRoleOverride(null);
    }
    setSession(nextSession);
    setUser(nextSession?.user ?? null);
    setAuthError(null);
    if (!nextSession?.user) {
      clearResolvedState();
      setIsLoading(false);
      return;
    }
    if (!silent) setIsLoading(true);
    try {
      await resolveUser(nextSession.user, request, { silent });
    } catch {
      if (request !== requestId.current) return;
      setAuthError("Tidak dapat memulihkan konteks autentikasi.");
      if (!silent) {
        setProfileResolution({ status: "error", message: "Profile tidak dapat dimuat." });
        setRoleResolution({ status: "error", message: "Role tidak dapat dimuat." });
      }
      setIsLoading(false);
    }
  }, [clearResolvedState, profileResolution.status, queryClient, roleResolution.status, resolveUser]);

  useEffect(() => {
    let active = true;
    const subscription = authRepository.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "SIGNED_IN" && nextSession?.user) {
        void logAuthEvent({ event: "AUTH_LOGIN", success: true, userId: nextSession.user.id });
        void logAuthAudit({ action: "AUTH_LOGIN", userId: nextSession.user.id });
      }
      window.setTimeout(() => {
        if (!active) return;
        const nextUserId = nextSession?.user?.id ?? null;
        const isSameUser = nextUserId !== null && nextUserId === activeRoleUserId.current;
        void establishSession(nextSession, {
          silent: event === "TOKEN_REFRESHED" || (event === "SIGNED_IN" && isSameUser),
        });
      }, 0);
    });
    void authRepository.getSession().then(({ session: restoredSession, error }) => {
      if (!active) return;
      if (error) {
        setAuthError(error.message);
        setIsLoading(false);
        return;
      }
      void establishSession(restoredSession);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [establishSession]);

  const roles = useMemo(
    () => (roleResolution.status === "ready" ? roleResolution.roles : []),
    [roleResolution],
  );
  const activeRole = activeRoleOverride && roles.includes(activeRoleOverride)
    ? activeRoleOverride
    : rolePrecedence.find((candidate) => roles.includes(candidate)) ?? null;
  const profile = profileResolution.status === "ready" ? profileResolution.profile : null;
  const isProfileComplete = profile?.is_profile_complete === true;
  const kabupatenKotaId = profile?.kabupaten_kota_id ?? null;
  const registrationStatus = (profile?.registration_status ?? null) as RegistrationStatus;
  const requestedRole = profile?.requested_role ?? null;

  const switchRole = useCallback((targetRole: AppRole) => {
    if (!roles.includes(targetRole)) {
      console.warn(`Role ${targetRole} tidak dimiliki oleh pengguna.`);
      return;
    }
    setActiveRoleOverride(targetRole);
    if (user?.id) {
      try {
        window.localStorage.setItem(`afp_active_role_${user.id}`, targetRole);
      } catch (error) {
        console.warn("Gagal menyimpan activeRole ke localStorage:", error);
      }
    }
  }, [roles, user?.id]);

  const value = useMemo<AuthContextType>(() => {
    const hasRole = (requiredRole: AppRole) => activeRole === requiredRole;
    const hasAnyRole = (requiredRoles: readonly AppRole[]) => requiredRoles.some(hasRole);
    const hasAllRoles = (requiredRoles: readonly AppRole[]) => requiredRoles.every(hasRole);
    return {
      user, session, isAuthenticated: Boolean(user && session), isLoading, authError, profile, profileResolution, roleResolution, roles,
      activeRole, role: activeRole,
      isProfileComplete, kabupatenKotaId, registrationStatus, requestedRole,
      switchRole,
      async signIn(email, password) {
        const result = await authRepository.signInWithPassword(email, password);
        return { error: result.error };
      },
      async signOut() {
        if (user?.id) {
          void logAuthEvent({ event: "AUTH_LOGOUT", success: true, userId: user.id });
          void logAuthAudit({ action: "AUTH_LOGOUT", userId: user.id });
        }
        const error = await authRepository.signOut();
        if (error) throw error;
        await establishSession(null);
      },
      async refreshProfile(options?: { silent?: boolean }) {
        if (user) await establishSession(session, options);
      },
      hasRole, hasAnyRole, hasAllRoles,
      isAdmin: () => activeRole === "super_admin" || activeRole === "admin_provinsi" || activeRole === "admin_kab_kota",
      isAdminProvinsi: () => activeRole === "admin_provinsi",
    };
  }, [activeRole, authError, establishSession, isLoading, isProfileComplete, kabupatenKotaId, profile, profileResolution, registrationStatus, requestedRole, roleResolution, roles, session, switchRole, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
