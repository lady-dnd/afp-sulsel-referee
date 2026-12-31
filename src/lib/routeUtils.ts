import type { AppRole, RegistrationStatus } from "@/contexts/AuthContext";
 
 /**
  * Get the default route for a given role
  * @param role - The user's role
  * @param isAdmin - Whether the user has admin privileges
  * @returns The default route path for the role
  */
 export function getDefaultRouteByRole(
   role: AppRole | null,
   isAdmin: boolean
 ): string {
   if (isAdmin) {
     return "/dashboard";
   }
   
   switch (role) {
     case "wasit":
       return "/referee";
     case "evaluator":
       return "/evaluations";
     case "panitia":
       return "/organizer-dashboard";
     case "manajer_klub":
      return "/club-dashboard";
     case "official_sekolah":
      return "/school-dashboard";
    case "pelatih":
      return "/coach-dashboard";
    case "pemantau":
      return "/observer-dashboard";
    case "pemain":
      return "/player-dashboard";
     case "admin_provinsi":
     case "admin_kab_kota":
       return "/dashboard";
     default:
       return "/";
   }
 }
 
 /**
  * Get the forbidden redirect route for a given role
  * Used when user tries to access a route they don't have permission for
  * @param role - The user's role
  * @param isAdmin - Whether the user has admin privileges
  * @returns The redirect path for forbidden access
  */
 export function getForbiddenRedirect(
   role: AppRole | null,
   isAdmin: boolean
 ): string {
   return getDefaultRouteByRole(role, isAdmin);
 }

export function isPendingApprovalAccount(
  registrationStatus: RegistrationStatus,
  role: AppRole | null
): boolean {
  if (registrationStatus === "pending") {
    return true;
  }
  return !role && registrationStatus !== "approved";
}

export function resolveAuthenticatedRedirect(params: {
  role: AppRole | null;
  isAdmin: boolean;
  registrationStatus: RegistrationStatus;
  from?: string | null;
}): string {
  const { role, isAdmin, registrationStatus, from } = params;

  if (isPendingApprovalAccount(registrationStatus, role) || !role) {
    return "/pending-approval";
  }

  if (from && from !== "/login" && from !== "/pending-approval") {
    return from;
  }

  return getDefaultRouteByRole(role, isAdmin);
}

export function getRequestedRoleLabel(requestedRole: string | null | undefined): string {
  switch (requestedRole) {
    case "wasit":
      return "Wasit Futsal";
    case "panitia":
      return "Panitia Pelaksana";
    case "evaluator":
      return "Evaluator / Pengawas";
    case "manajer_klub":
      return "Manajer Klub Futsal";
    case "official_sekolah":
      return "Official / Pembina Tim Sekolah";
    case "pelatih":
      return "Pelatih Futsal";
    case "pemantau":
      return "Pemantau & Pengawas Pertandingan";
    case "pemain":
      return "Pemain Futsal";
    case "admin_kab_kota":
      return "Admin Kabupaten/Kota";
    case "admin_provinsi":
      return "Admin Provinsi";
    default:
      return "-";
  }
}