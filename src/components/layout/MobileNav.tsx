import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Home,
  Calendar,
  Users,
  ClipboardCheck,
  MoreHorizontal,
  Megaphone,
  Building2,
  GraduationCap,
  UserCog,
  UserCheck,
  Database,
  BookOpen,
  MessageSquare,
  IdCard,
  FileText,
  PlusCircle,
  Settings2,
  Ticket,
  CalendarDays,
  ChevronDown,
  TrendingUp,
  LayoutDashboard,
  Trophy,
  Wallet,
  User,
  Milestone,
  Search,
  ScanLine,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useNavigate, useLocation } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { usePendingCount } from "@/hooks/useRegistrations";
import { usePendingEventsCount } from "@/hooks/useEvents";
import { usePendingHonorsCount } from "@/hooks/useHonors";
import { usePendingAssignments } from "@/hooks/useRefereeEvents";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export const MobileNav = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdminProvinsi, isAdmin, kabupatenKotaId, role } = useAuth();
  const { data: pendingUserCount } = usePendingCount();
  const { data: pendingHonorCount } = usePendingHonorsCount();
  const { data: pendingEventCount } = usePendingEventsCount(
    isAdminProvinsi() ? undefined : kabupatenKotaId || undefined,
  );
  const { data: pendingAssignments } = usePendingAssignments();
  const [sheetOpen, setSheetOpen] = useState(false);

  // Total pending for badge on "More" button
  const totalPendingCount =
    (pendingUserCount || 0) + (pendingEventCount || 0) + (isAdmin() ? pendingHonorCount || 0 : 0);
  const isPanitia = role === "panitia" && !isAdmin();
  const isWasit = role === "wasit";
  const isEvaluator = role === "evaluator";
  const isClubManager = role === "manajer_klub";
  const isSchoolOfficial = role === "official_sekolah";
  const isAssociationAdmin = role === "admin_provinsi" || role === "admin_kab_kota";
  const pendingAssignmentsCount = pendingAssignments?.length ?? 0;

  const panitiaMainNavItems = [
    { icon: LayoutDashboard, label: "Dashboard", path: "/organizer-dashboard" },
    { icon: Trophy, label: "Kendali", path: "/tournament-control-center" },
    { icon: Calendar, label: "Jadwal", path: "/tournament-schedule" },
    { icon: PlusCircle, label: "Ajukan", path: "/events/submit" },
    { icon: CalendarDays, label: "Kalender", path: "/events/calendar" },
  ];
  const adminMainNavItems = [
    { icon: Home, label: "Beranda", path: "/dashboard" },
    { icon: Calendar, label: "Event", path: "/events", badge: isAssociationAdmin ? pendingEventCount : undefined },
    { icon: Users, label: "Wasit", path: "/referees" },
    { icon: ClipboardCheck, label: "Evaluasi", path: "/evaluations" },
  ];
  const wasitMainNavItems = [
    { icon: LayoutDashboard, label: "Home", path: "/referee" },
    { icon: CalendarDays, label: "Event", path: "/referee/events", badge: pendingAssignmentsCount },
    { icon: Wallet, label: "Honor", path: "/referee/honor" },
    { icon: MessageSquare, label: "Diskusi", path: "/referee/discussions" },
    { icon: User, label: "Profil", path: "/profile" },
  ];
  const evaluatorMainNavItems = [
    { icon: ClipboardCheck, label: "Evaluasi", path: "/evaluations" },
    { icon: PlusCircle, label: "Input", path: "/referee-assessments/new" },
    { icon: TrendingUp, label: "Peringkat", path: "/admin/referee-performance" },
    { icon: CalendarDays, label: "Event & Laga", path: "/events" },
  ];
  const publicMainNavItems: { icon: LucideIcon; label: string; path: string; badge?: number }[] = [
    { icon: Home, label: "Beranda", path: "/" },
    { icon: Calendar, label: "Kalender", path: "/events/calendar" },
    { icon: PlusCircle, label: "Ajukan", path: "/events/submit" },
    { icon: User, label: "Masuk", path: "/login" },
  ];
  const roleMainNavItems: { icon: LucideIcon; label: string; path: string; badge?: number }[] =
    !role
      ? publicMainNavItems
      : isClubManager
      ? [
          { icon: Building2, label: "Dashboard", path: "/club-dashboard" },
          { icon: Users, label: "Pemain", path: "/players" },
          { icon: Calendar, label: "Turnamen", path: "/events" },
        ]
      : isSchoolOfficial
        ? [
            { icon: GraduationCap, label: "Dashboard", path: "/school-dashboard" },
            { icon: Users, label: "Siswa", path: "/players" },
            { icon: Calendar, label: "Turnamen", path: "/events" },
          ]
        : isWasit
          ? wasitMainNavItems
          : isEvaluator
            ? evaluatorMainNavItems
            : isPanitia
              ? panitiaMainNavItems
              : adminMainNavItems;
  const fullMainNavItems = isWasit
    ? roleMainNavItems
    : [...roleMainNavItems, { icon: User, label: "Profil", path: "/profile" }];

  // Additional items for "More" menu
  const roleMoreNavItems = isPanitia
    ? [{ icon: Ticket, label: "Tiketing", path: "/ticketing-preview", statusBadge: "Segera Hadir" }, { icon: Megaphone, label: "Banner", path: "/admin/banners" }]
    : isWasit
      ? [
          { icon: IdCard, label: "ID Card Wasit", path: "/referee/id-card" },
          { icon: BookOpen, label: "Materi Belajar", path: "/referee/learning" },
          { icon: ClipboardCheck, label: "Penugasan Kuis", path: "/referee/assessments" },
          { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
        ]
      : isClubManager || isSchoolOfficial
        ? [
            { icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" },
            { icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" },
          ]
        : isEvaluator
          ? [{ icon: Milestone, label: "Journey Futsal", path: "/journey", statusBadge: "Segera Hadir" }]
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
              ...(isAdmin()
                ? [{ icon: IdCard, label: "ID Card Wasit", path: "/admin/id-cards" }]
                : []),
            ];

  const teamManagementNavItems = isAssociationAdmin
    ? [
        { icon: GraduationCap, label: "Sekolah", path: "/schools" },
        { icon: Building2, label: "Klub", path: "/clubs" },
        { icon: Users, label: "Pemain", path: "/players" },
        { icon: Users, label: "Pelatih", path: "/admin/coaches" },
      ]
    : [];

  const hasOverflow = fullMainNavItems.length + (roleMoreNavItems.length ? 1 : 0) > 5;
  const mainNavItems = hasOverflow ? fullMainNavItems.slice(0, 4) : fullMainNavItems;
  const moreNavItems = [...(hasOverflow ? fullMainNavItems.slice(4) : []), ...roleMoreNavItems];
  const hasMoreItems = moreNavItems.length > 0;

  const canScanQr = isPanitia || isWasit;
  const centerAction = canScanQr
    ? { icon: ScanLine, label: "Scan QR", path: "/ticketing-preview" }
    : { icon: Search, label: "Cari", path: "/events" };

  const handleMoreItemClick = (path: string) => {
    setSheetOpen(false);
    navigate(path);
  };

  const renderMoreItem = (item: (typeof moreNavItems)[number]) => {
    const statusBadge = "statusBadge" in item ? (item.statusBadge as string | undefined) : undefined;
    return (
    <Button
      variant="ghost"
      key={item.path}
      onClick={() => handleMoreItemClick(item.path)}
      className="relative flex h-auto min-h-[80px] flex-col items-center gap-2 whitespace-normal rounded-lg p-3 transition-all hover:bg-muted active:bg-muted"
    >
      {"badge" in item && item.badge && item.badge > 0 && (
        <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground">
          {item.badge}
        </span>
      )}
      <div className="icon-circle-sm bg-primary/10">
        <item.icon className="h-5 w-5 text-primary" />
      </div>
      <span className="text-center text-xs font-medium leading-tight">{item.label}</span>
      {statusBadge && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold leading-4 text-amber-800">
          {statusBadge}
        </span>
      )}
    </Button>
    );
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-card pb-safe shadow-(--mobile-nav-shadow) md:hidden h-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom,0px))]">
      <div className="relative grid h-full grid-cols-[1fr_64px_1fr] items-center px-2">
        <div className="grid grid-cols-2">
        {mainNavItems.slice(0, 2).map((item) => {
          const isActive =
            location.pathname === item.path ||
            (item.path !== "/profile" && location.pathname.startsWith(`${item.path}/`));
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={cn(
                "flex h-auto flex-col items-center justify-center gap-1 px-1 py-1 rounded-lg transition-all flex-1 min-w-0 min-h-[44px] relative whitespace-nowrap",
                isActive
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground active:bg-muted",
              )}
            >
              {isActive && <span className="absolute bottom-0 h-1.5 w-1.5 rounded-full bg-primary" />}
              <div
                className={cn(
                  "flex items-center justify-center w-10 h-10 rounded-xl transition-all",
                  isActive && "bg-primary/10",
                )}
              >
                <item.icon className={cn("h-5 w-5", isActive && "stroke-[2.5]")} />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute right-2 top-1 h-4 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-destructive-foreground">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                )}
              </div>
              <span className={cn("text-xs font-medium", isActive && "font-semibold")}>
                {item.label}
              </span>
            </NavLink>
          );
        })}
        </div>

        <Button
          type="button"
          variant="default"
          size="icon"
          onClick={() => navigate(centerAction.path)}
          aria-label={centerAction.label}
          className="absolute left-1/2 top-0 h-14 w-14 -translate-x-1/2 -translate-y-4 rounded-full border-4 border-card bg-primary text-primary-foreground shadow-lg"
        >
          <centerAction.icon className="h-6 w-6" />
          <span className="sr-only">{centerAction.label}</span>
        </Button>

        <div className="col-start-3 grid grid-cols-2">
          {mainNavItems.slice(2, 4).map((item) => {
            const isActive = location.pathname === item.path || (item.path !== "/profile" && location.pathname.startsWith(`${item.path}/`));
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={cn("relative flex min-h-[44px] flex-col items-center justify-center gap-1 px-1 py-1 flex-1 min-w-0 whitespace-nowrap", isActive ? "text-primary" : "text-muted-foreground")}
              >
                {isActive && <span className="absolute bottom-0 h-1.5 w-1.5 rounded-full bg-primary" />}
                <item.icon className="h-5 w-5" />
                <span className="text-xs font-medium">{item.label}</span>
              </NavLink>
            );
          })}
        </div>

        {hasMoreItems && (
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                aria-label="Menu lainnya"
                className={cn(
                  "flex h-auto flex-col items-center justify-center gap-1 px-1 py-1 rounded-lg transition-all flex-1 min-w-0 min-h-[44px] relative whitespace-nowrap",
                  "text-muted-foreground hover:text-foreground active:bg-muted",
                )}
              >
                <div className="relative flex items-center justify-center w-10 h-10 rounded-xl">
                  <MoreHorizontal className="h-5 w-5" />
                  {totalPendingCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 h-4 w-4 bg-destructive text-destructive-foreground text-[10px] rounded-full flex items-center justify-center font-semibold">
                      {totalPendingCount > 9 ? "9+" : totalPendingCount}
                    </span>
                  )}
                </div>
                <span className="text-xs font-medium">Lainnya</span>
              </Button>
            </SheetTrigger>
            <SheetContent
              side="bottom"
              className="pb-safe max-h-[80dvh] overflow-y-auto rounded-t-lg"
            >
              <SheetHeader className="pb-4">
                <SheetTitle>Menu Lainnya</SheetTitle>
              </SheetHeader>
              {isAssociationAdmin ? (
                <div className="space-y-5 pb-4">
                  <section aria-labelledby="mobile-operational-menu">
                    <h3
                      id="mobile-operational-menu"
                      className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      Operasional AFP/AFK
                    </h3>
                    <div className="grid grid-cols-3 gap-3">
                      {roleMoreNavItems.map(renderMoreItem)}
                    </div>
                  </section>
                  <section aria-labelledby="mobile-team-management-menu">
                    <h3
                      id="mobile-team-management-menu"
                      className="mb-2 text-sm font-semibold text-foreground"
                    >
                      Manajemen Tim
                    </h3>
                    <div className="grid grid-cols-3 gap-3">
                      {teamManagementNavItems.map(renderMoreItem)}
                    </div>
                  </section>
                  {hasOverflow && (
                    <div className="grid grid-cols-3 gap-3">
                      {fullMainNavItems.slice(4).map(renderMoreItem)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-4 pb-4">
                  {moreNavItems.map(renderMoreItem)}
                </div>
              )}
            </SheetContent>
          </Sheet>
        )}
      </div>
    </nav>
  );
};
