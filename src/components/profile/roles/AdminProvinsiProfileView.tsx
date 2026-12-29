import { Link } from "@/lib/navigation";
import { ArrowUpRight, BadgeCheck, CalendarCheck, CreditCard, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const responsibilities = [
  { icon: CalendarCheck, label: "Approval event provinsi" },
  { icon: Users, label: "Penugasan dan Smart Dispatcher wasit" },
  { icon: CreditCard, label: "Verifikasi pencairan honor" },
  { icon: BadgeCheck, label: "Penerbitan ID Card resmi" },
];

const shortcuts = [
  { label: "Event menunggu persetujuan", to: "/events?view=review" },
  { label: "Kelola honor", to: "/admin/honor" },
  { label: "Manajemen pengguna", to: "/users" },
  { label: "Audit log", to: "/audit-logs" },
  { label: "Kalender wilayah", to: "/events/calendar" },
  { label: "Pengaturan sistem", to: "/settings" },
];

export function AdminProvinsiProfileView() {
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Wilayah otoritas</CardTitle>
          <CardDescription>
            Provinsi Sulawesi Selatan · membawahi 24 AFK Kabupaten/Kota
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {responsibilities.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex min-h-14 items-center gap-3 rounded-md border border-border p-3"
            >
              <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="text-sm font-medium">{label}</span>
            </div>
          ))}
        </CardContent>
      </Card>
      <section aria-labelledby="provincial-shortcuts-heading">
        <h2 id="provincial-shortcuts-heading" className="mb-3 text-lg font-semibold">
          Pintasan kerja
        </h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {shortcuts.map((shortcut) => (
            <Button
              key={shortcut.to}
              variant="outline"
              className="h-auto min-h-12 justify-between whitespace-normal py-3 text-left"
              asChild
            >
              <Link to={shortcut.to}>
                {shortcut.label}
                <ArrowUpRight className="ml-2 h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
