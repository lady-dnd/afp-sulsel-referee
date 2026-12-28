import { Input } from "@/components/ui/input";
import type { RegistrationRosterEntry } from "@/lib/tournamentRegistration";

export function JerseyNumberField({
  playerName,
  value,
  disabled,
  locked = false,
  issue,
  onChange,
}: {
  playerName: string;
  value: number;
  disabled: boolean;
  locked?: boolean;
  issue?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-1">
      <Input
        type="number"
        min={1}
        max={99}
        aria-label={`Nomor punggung ${playerName}`}
        aria-invalid={Boolean(issue)}
        placeholder="Nomor"
        value={value || ""}
        disabled={disabled || locked}
        className={issue ? "border-destructive" : undefined}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {(locked || issue) && (
        <p className={`text-xs ${issue ? "text-destructive" : "text-muted-foreground"}`}>
          {locked && "Tetap"}
          {locked && issue ? ` · ${issue}` : issue}
        </p>
      )}
    </div>
  );
}

export function RosterJerseySummary({
  roster,
}: {
  roster: readonly (RegistrationRosterEntry & { fullName: string })[];
}) {
  return (
    <section className="space-y-2 border-t pt-4" aria-label="Ringkasan nomor punggung">
      <h3 className="text-sm font-semibold">Ringkasan nomor punggung</h3>
      <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {roster.map((player) => (
          <li key={player.playerId} className="flex min-w-0 justify-between gap-3">
            <span className="truncate">{player.fullName}</span>
            <span className="shrink-0 font-mono">{player.jerseyNumber || "Belum diisi"}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-amber-700 dark:text-amber-400">
        Nomor punggung tidak dapat diubah setelah tim disahkan.
      </p>
    </section>
  );
}
