import { useState } from "react";
import {
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Database,
  FileText,
  GraduationCap,
  Home,
  IdCard,
  LayoutDashboard,
  LogOut,
  Milestone,
  MessageSquare,
  Megaphone,
  PlusCircle,
  Send,
  Settings2,
  ShieldCheck,
  Ticket,
  TrendingUp,
  Trophy,
  User,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useNavigate } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { usePendingEventsCount } from "@/hooks/useEvents";
import { usePendingCount } from "@/hooks/useRegistrations";
import { usePendingHonorsCount } from "@/hooks/useHonors";
import { usePendingAssignments } from "@/hooks/useRefereeEvents";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { cn } from "@/lib/utils";

interface DesktopSidebarProps {
  collapsed: boolean;
}

interface SidebarNavItem {
  icon: LucideIcon;
  label: string;
  path: string;
  badge?: number;
  statusBadge?: string;
}

export const DesktopSidebar = ({ collapsed }: DesktopSidebarProps) => {
  const navigate = useNavigate();
  const [teamManagementOpen, setTeamManagementOpen] = useState(true);
  const [oneGateOpen, setOneGateOpen] = useState(true);
  const { profile, signOut, isAdmin, isAdminProvinsi, kabupatenKotaId, role } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const { data: pendingUserCount } = usePendingCount();
  const { data: pendingHonorCount } = usePendingHonorsCount();
  const { data: pendingEventCount } = usePendingEventsCount(
    isAdminProvinsi() ? undefined : kabupatenKotaId || undefined,
  );
  const { data: pendingAssignments } = usePendingAssignments();

  const isPanitia = role === "panitia" && !isAdmin();
  const isClubManager = role === "manajer_klub";
  const isSchoolOfficial = role === "official_sekolah";
  const isWasit = role === "wasit";
  const isEvaluator = role === "evaluator";
  const isPelatih = role === "pelatih";
  const isPemantau = role === "pemantau";
  const isPemain = role === "pemain";
  const isAssociationAdmin = role === "super_admin" || role === "admin_provinsi" || role === "admin_kab_kota";
  const pendingAssignmentsCount = pendingAssignments?.length ?? 0;
  const wasitNavItems: SidebarNavItem[] = [
    { icon: LayoutDashboard, label: "Dashboard Wasit", path: "/referee" },
    {
      icon: CalendarDays,
      label: "Event Saya",
      path: "/referee/events",
      badge: pendingAssignmentsCount,
    },
    { icon: Wallet, label: "Honor Saya", path: "/referee/honor" },
    { icon: IdCard, label: "ID Card Wasit", path: "/referee/id-card" },
    { icon: MessageSquare, label: "Forum Diskusi", path: "/referee/discussions" },
    { icon: BookOpen, label: "Materi Belajar", path: "/referee/learning" },
    { icon: ClipboardCheck, label: "Penugasan Kuis", path: "/referee/assessments" },
    { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
  ];
  const evaluatorNavItems: SidebarNavItem[] = [
    { icon: ClipboardCheck, label: "Evaluasi", path: "/evaluations" },
    { icon: PlusCircle, label: "Input Evaluasi Wasit", path: "/referee-assessments/new" },
    { icon: TrendingUp, label: "Peringkat Kinerja", path: "/admin/referee-performance" },
    { icon: CalendarDays, label: "Jadwal Event & Laga", path: "/events" },
    { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
  ];
  const mainItems: SidebarNavItem[] = isPelatih
    ? [
        { icon: LayoutDashboard, label: "Dashboard Pelatih", path: "/coach-dashboard" },
        { icon: Users, label: "Skuad Tim", path: "/coach-dashboard", statusBadge: "Segera Hadir" },
      ]
    : isPemantau
      ? [
          { icon: LayoutDashboard, label: "Dashboard Pemantau", path: "/observer-dashboard" },
          { icon: ClipboardCheck, label: "Laporan Pengawas", path: "/observer-dashboard", statusBadge: "Segera Hadir" },
        ]
      : isPemain
        ? [
            { icon: LayoutDashboard, label: "Dashboard Pemain", path: "/player-dashboard" },
            { icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" },
          ]
    : isClubManager
    ? [
        { icon: Building2, label: "Dashboard Klub", path: "/club-dashboard" },
        { icon: Users, label: "Pemain Futsal", path: "/players" },
        { icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" },
        { icon: Calendar, label: "Turnamen Futsal", path: "/events" },
        { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
      ]
    : isSchoolOfficial
      ? [
          { icon: GraduationCap, label: "Dashboard Sekolah", path: "/school-dashboard" },
          { icon: Users, label: "Siswa Binaan", path: "/players" },
          { icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" },
          { icon: Calendar, label: "Turnamen Futsal", path: "/events" },
          { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
        ]
      : isWasit
        ? wasitNavItems
        : isEvaluator
          ? evaluatorNavItems
          : isPanitia
            ? [
                { icon: LayoutDashboard, label: "Dashboard", path: "/organizer-dashboard" },
                {
                  icon: Trophy,
                  label: "Pusat Kendali Turnamen",
                  path: "/tournament-control-center",
                },
                { icon: CalendarDays, label: "Jadwal & Lembar Laga", path: "/tournament-schedule" },
                { icon: Ticket, label: "Tiketing", path: "/ticketing-preview", statusBadge: "Segera Hadir" },
                { icon: PlusCircle, label: "Ajukan Turnamen", path: "/events/submit" },
                { icon: CalendarDays, label: "Kalender Wilayah", path: "/events/calendar" },
                { icon: Calendar, label: "Semua Turnamen", path: "/events" },
              ]
            : [
                { icon: Home, label: "Beranda", path: "/dashboard" },
                { icon: Calendar, label: "Event", path: "/events", badge: isAssociationAdmin ? pendingEventCount : undefined },
                { icon: Users, label: "Wasit", path: "/referees" },
                { icon: ClipboardCheck, label: "Evaluasi", path: "/evaluations" },
              ];

  const moreItems: SidebarNavItem[] =
    isClubManager || isSchoolOfficial || isWasit || isEvaluator
      ? []
      : [
          ...((isAdminProvinsi() || role === "super_admin")
            ? [
                {
                  icon: ClipboardCheck,
                  label: "Event Assignment",
                  path: "/administration/event-assignments",
                },
                {
                  icon: UserCheck,
                  label: "Persetujuan Pendaftaran",
                  path: "/user-approvals",
                  badge: pendingUserCount,
                },
                {
                  icon: Wallet,
                  label: "Kelola Honor",
                  path: "/admin/honor",
                  badge: pendingHonorCount,
                },
                { icon: Building2, label: "Organisasi", path: "/organization" },
                { icon: Megaphone, label: "Banner & Pengumuman", path: "/admin/banners" },
                { icon: ClipboardCheck, label: "Bank Soal LOTG", path: "/admin/learning-quizzes" },
                { icon: ClipboardCheck, label: "Bank Video Test", path: "/admin/video-tests" },
                { icon: Settings2, label: "Susun Paket Kuis", path: "/admin/quiz-packages" },
                { icon: ClipboardCheck, label: "Penugasan Kuis", path: "/admin/quiz-assignments" },
                { icon: TrendingUp, label: "Hasil & Analisis", path: "/admin/quiz-results" },
                { icon: GraduationCap, label: "Kelola Kursus & CPD", path: "/admin/cpd" },
                { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
                { icon: Ticket, label: "Tiketing", path: "/ticketing-preview", statusBadge: "Segera Hadir" },
                { icon: UserCog, label: "Manajemen User", path: "/users" },
                { icon: BookOpen, label: "Kelola Materi", path: "/admin/learning" },
                { icon: MessageSquare, label: "Moderasi Diskusi", path: "/admin/discussions" },
                { icon: Database, label: "Export Database", path: "/export" },
                { icon: FileText, label: "Laporan Tahunan", path: "/reports/annual" },
                {
                  icon: TrendingUp,
                  label: "Peringkat Kinerja",
                  path: "/admin/referee-performance",
                },
              ]
            : role === "admin_kab_kota"
              ? [
                  {
                    icon: Wallet,
                    label: "Kelola Honor",
                    path: "/admin/honor",
                    badge: pendingHonorCount,
                  },
                  { icon: Building2, label: "Organisasi", path: "/organization" },
                  { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
                  { icon: Ticket, label: "Tiketing", path: "/ticketing-preview", statusBadge: "Segera Hadir" },
                ]
              : []),
          ...(isAdmin() ? [{ icon: IdCard, label: "ID Card Wasit", path: "/admin/id-cards" }] : []),
        ];

  const oneGateItems: SidebarNavItem[] = role === "super_admin"
    ? [
        { icon: MessageSquare, label: "Ringkasan", path: "/admin/onegate-whatsapp" },
        { icon: Settings2, label: "Perangkat", path: "/admin/onegate-whatsapp/device" },
        { icon: ShieldCheck, label: "Pairing", path: "/admin/onegate-whatsapp/pairing" },
        { icon: TrendingUp, label: "Kesehatan", path: "/admin/onegate-whatsapp/health" },
        { icon: Send, label: "Pusat Pesan", path: "/admin/onegate-whatsapp/messages" },
        { icon: BookOpen, label: "Template", path: "/admin/onegate-whatsapp/templates" },
        { icon: ClipboardCheck, label: "Antrean", path: "/admin/onegate-whatsapp/queue" },
        { icon: FileText, label: "Log Kirim", path: "/admin/onegate-whatsapp/logs" },
        { icon: UserCog, label: "Keamanan", path: "/admin/onegate-whatsapp/security" },
        { icon: Settings2, label: "Konfigurasi API", path: "/admin/onegate-whatsapp/api" },
      ]
    : [];

  const teamManagementItems: SidebarNavItem[] = isAssociationAdmin
    ? [
        { icon: GraduationCap, label: "Sekolah", path: "/schools" },
        { icon: Building2, label: "Klub", path: "/clubs" },
        { icon: Users, label: "Pemain", path: "/players" },
        { icon: Users, label: "Pelatih", path: "/admin/coaches" },
      ]
    : [];

  const regionName = isAdminProvinsi()
    ? "Sulawesi Selatan"
    : (regions.find((region) => region.id === kabupatenKotaId)?.name ?? "Wilayah belum diatur");
  const profilePath = "/profile";

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const renderNavItem = (item: SidebarNavItem) => (
    <NavLink
      key={item.path}
      to={item.path}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          "relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors",
          collapsed && "justify-center px-0",
          isActive
            ? "bg-primary/10 font-medium text-primary"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )
      }
    >
      <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      {!collapsed && item.statusBadge && (
        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold leading-4 text-amber-800">
          {item.statusBadge}
        </span>
      )}
      {!collapsed && item.badge !== undefined && item.badge > 0 && (
        <span className="min-w-5 rounded-full bg-destructive px-1.5 py-0.5 text-center text-[10px] font-semibold text-destructive-foreground">
          {item.badge > 99 ? "99+" : item.badge}
        </span>
      )}
      {collapsed && item.badge !== undefined && item.badge > 0 && (
        <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-destructive" />
      )}
    </NavLink>
  );

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-r border-border bg-card md:flex",
        collapsed ? "w-16" : "w-64",
      )}
      aria-label="Navigasi utama"
    >
      <div className="min-h-0 flex-1">
        <div
          className={cn(
            "flex h-20 items-center gap-3 border-b border-border px-4",
            collapsed && "justify-center px-2",
          )}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <span className="text-sm font-bold">AF</span>
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">AFP Sulsel</p>
              <p className="truncate text-xs text-muted-foreground">{regionName}</p>
            </div>
          )}
        </div>

        <nav
          className="h-[calc(100%-5rem)] space-y-1 overflow-y-auto p-2"
          aria-label="Menu aplikasi"
        >
          {isAssociationAdmin && !collapsed && (
            <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Operasional AFP/AFK
            </p>
          )}
          {[...mainItems, ...moreItems].map(renderNavItem)}
          {oneGateItems.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                aria-expanded={oneGateOpen}
                aria-label="OneGate WhatsApp Management"
                title={collapsed ? "OneGate WhatsApp" : undefined}
                onClick={() => setOneGateOpen((open) => !open)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-muted",
                  collapsed && "justify-center px-0",
                )}
              >
                <MessageSquare className="h-5 w-5 shrink-0" aria-hidden="true" />
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-left">OneGate WhatsApp</span>
                    <ChevronDown
                      className={cn("h-4 w-4 transition-transform", oneGateOpen && "rotate-180")}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
              {oneGateOpen && (
                <div className={cn("space-y-1", !collapsed && "ml-4 border-l border-border pl-2")}>
                  {oneGateItems.map(renderNavItem)}
                </div>
              )}
            </div>
          )}
          {teamManagementItems.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                aria-expanded={teamManagementOpen}
                aria-label="Manajemen Tim"
                title={collapsed ? "Manajemen Tim" : undefined}
                onClick={() => setTeamManagementOpen((open) => !open)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-muted",
                  collapsed && "justify-center px-0",
                )}
              >
                <Users className="h-5 w-5 shrink-0" aria-hidden="true" />
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-left">Manajemen Tim</span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 transition-transform",
                        teamManagementOpen && "rotate-180",
                      )}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
              {teamManagementOpen && (
                <div className={cn("space-y-1", !collapsed && "ml-4 border-l border-border pl-2")}>
                  {teamManagementItems.map(renderNavItem)}
                </div>
              )}
            </div>
          )}
        </nav>
      </div>

      <div className="space-y-1 border-t border-border p-2">
        {isAdminProvinsi() && !isClubManager && !isSchoolOfficial && (
          <NavLink
            to="/settings"
            title={collapsed ? "Pengaturan" : undefined}
            className={({ isActive }) =>
              cn(
                "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
                collapsed && "justify-center px-0",
                isActive && "bg-primary/10 font-medium text-primary",
              )
            }
          >
            <UserCog className="h-5 w-5 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Pengaturan</span>}
          </NavLink>
        )}
        <NavLink
          to={profilePath}
          title={collapsed ? "Profil" : undefined}
          className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <User className="h-5 w-5 shrink-0" aria-hidden="true" />
          {!collapsed && (
            <span className="min-w-0 flex-1 truncate">{profile?.full_name || "Profil Saya"}</span>
          )}
        </NavLink>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          title={collapsed ? "Keluar" : undefined}
          className={cn(
            "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-destructive hover:bg-destructive/10",
            collapsed && "justify-center px-0",
          )}
        >
          <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
          {!collapsed && <span>Keluar</span>}
        </button>
      </div>
    </aside>
  );
};
