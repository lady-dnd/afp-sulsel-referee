import {
  CalendarDays,
  PlusCircle,
  Star,
  Trophy,
  Building2,
  GraduationCap,
  ClipboardCheck,
  MoreHorizontal,
  LayoutDashboard,
  Wallet,
  IdCard,
  BookOpen,
  CircleHelp,
  MessageSquare,
  User,
  Users,
  Calendar,
  SearchCheck,
  Ticket,
  Megaphone,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { AppRole } from "@/contexts/AuthContext";

interface QuickMenuItem {
  icon: LucideIcon;
  label: string;
  path: string;
  primary?: boolean;
}

const publicItems: QuickMenuItem[] = [
  { icon: CalendarDays, label: "Kalender Event", path: "/events/calendar", primary: true },
  { icon: PlusCircle, label: "Ajukan Event", path: "/events/submit" },
  { icon: SearchCheck, label: "Cek Rekomendasi", path: "/review" },
  { icon: Trophy, label: "Turnamen", path: "/events" },
  { icon: Building2, label: "Klub", path: "/clubs" },
  { icon: GraduationCap, label: "Sekolah", path: "/schools" },
  { icon: ClipboardCheck, label: "Penilaian Wasit", path: "/referee/assessments" },
];

const roleItems: Partial<Record<AppRole, QuickMenuItem[]>> = {
  wasit: [
    { icon: LayoutDashboard, label: "Event Saya", path: "/referee/events", primary: true },
    { icon: Wallet, label: "Honor Saya", path: "/referee/honor" },
    { icon: IdCard, label: "ID Card", path: "/referee/id-card" },
    { icon: BookOpen, label: "Materi Belajar", path: "/referee/learning" },
    { icon: CircleHelp, label: "Kuis", path: "/referee/assessments" },
    { icon: MessageSquare, label: "Forum Diskusi", path: "/referee/discussions" },
    { icon: User, label: "Profil", path: "/profile" },
  ],
  admin_provinsi: [
    { icon: ClipboardCheck, label: "Persetujuan Event", path: "/approvals", primary: true },
    { icon: Users, label: "Penugasan Wasit", path: "/administration/event-assignments" },
    { icon: User, label: "Daftar Wasit", path: "/referees" },
    { icon: Star, label: "Evaluasi", path: "/evaluations" },
    { icon: Wallet, label: "Honor", path: "/admin/honor" },
    { icon: Building2, label: "Klub & Sekolah", path: "/organization" },
    { icon: Megaphone, label: "Banner & Iklan", path: "/admin/banners" },
  ],
  admin_kab_kota: [
    { icon: ClipboardCheck, label: "Persetujuan Event", path: "/approvals", primary: true },
    { icon: Users, label: "Penugasan Wasit", path: "/administration/event-assignments" },
    { icon: User, label: "Daftar Wasit", path: "/referees" },
    { icon: Star, label: "Evaluasi", path: "/evaluations" },
    { icon: Wallet, label: "Honor", path: "/admin/honor" },
    { icon: Building2, label: "Klub & Sekolah", path: "/organization" },
    { icon: Megaphone, label: "Banner & Iklan", path: "/admin/banners" },
  ],
  super_admin: [
    { icon: ClipboardCheck, label: "Persetujuan Event", path: "/approvals", primary: true },
    { icon: Users, label: "Penugasan Wasit", path: "/administration/event-assignments" },
    { icon: User, label: "Daftar Wasit", path: "/referees" },
    { icon: Star, label: "Evaluasi", path: "/evaluations" },
    { icon: Wallet, label: "Honor", path: "/admin/honor" },
    { icon: Building2, label: "Klub & Sekolah", path: "/organization" },
    { icon: Megaphone, label: "Banner & Iklan", path: "/admin/banners" },
  ],
  manajer_klub: [
    { icon: Users, label: "Skuad Pemain", path: "/players", primary: true },
    { icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" },
    { icon: Trophy, label: "Turnamen", path: "/events" },
    { icon: Calendar, label: "Jadwal & Hasil", path: "/club-dashboard" },
    { icon: User, label: "Ofisial", path: "/club-dashboard" },
    { icon: Building2, label: "Profil Organisasi", path: "/club-dashboard" },
    { icon: CalendarDays, label: "Riwayat", path: "/club-dashboard" },
  ],
  official_sekolah: [
    { icon: Users, label: "Skuad Pemain", path: "/players", primary: true },
    { icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" },
    { icon: Trophy, label: "Turnamen", path: "/events" },
    { icon: Calendar, label: "Jadwal & Hasil", path: "/school-dashboard" },
    { icon: User, label: "Ofisial", path: "/school-dashboard" },
    { icon: GraduationCap, label: "Profil Organisasi", path: "/school-dashboard" },
    { icon: CalendarDays, label: "Riwayat", path: "/school-dashboard" },
  ],
  panitia: [
    { icon: Trophy, label: "Turnamen Saya", path: "/tournament-control-center", primary: true },
    { icon: LayoutDashboard, label: "Pusat Kendali", path: "/organizer-dashboard" },
    { icon: Calendar, label: "Jadwal Laga", path: "/tournament-schedule" },
    { icon: PlusCircle, label: "Ajukan Event", path: "/events/submit" },
    { icon: CalendarDays, label: "Kalender", path: "/events/calendar" },
    { icon: SearchCheck, label: "Scan Check-In", path: "/ticketing-preview" },
    { icon: Ticket, label: "Tiketing", path: "/ticketing-preview" },
  ],
};

interface RoleQuickMenuProps {
  role?: AppRole | null;
  onMore?: () => void;
  className?: string;
}

export function RoleQuickMenu({ role, onMore, className }: RoleQuickMenuProps) {
  const items = role ? (roleItems[role] ?? publicItems) : publicItems;

  return (
    <div className={cn("grid grid-cols-4 gap-2 sm:gap-3", className)}>
      {items.map((item) => (
        <Link
          key={item.path}
          to={item.path}
          className="group flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-lg border border-border/70 bg-card px-1 py-3 text-center transition-colors hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-full",
              item.primary ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
            )}
          >
            <item.icon className="h-5 w-5" />
          </span>
          <span className="line-clamp-2 text-[11px] font-semibold leading-tight sm:text-xs">{item.label}</span>
        </Link>
      ))}
      <button
        type="button"
        onClick={onMore}
        className="group flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-lg border border-border/70 bg-card px-1 py-3 text-center transition-colors hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground"><MoreHorizontal className="h-5 w-5" /></span>
        <span className="text-[11px] font-semibold leading-tight sm:text-xs">Lainnya</span>
      </button>
    </div>
  );
}
