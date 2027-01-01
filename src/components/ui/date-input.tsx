import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CalendarIcon } from "lucide-react";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateForInput, maskDisplayDateInput, parseDisplayDate } from "@/lib/dateInput";
import { cn } from "@/lib/utils";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface DateInputProps {
  id?: string;
  value?: string | null;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

interface DateTimeInputProps {
  id?: string;
  value?: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

function parseBound(value?: string) {
  if (!value) return undefined;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function DateInput({
  id,
  value,
  onChange,
  min,
  max,
  required,
  disabled,
  className,
  "aria-label": ariaLabel,
}: DateInputProps) {
  const formattedValue = formatDateForInput(value);
  const [draft, setDraft] = useState(formattedValue);
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretPosition = useRef<number | null>(null);

  useEffect(() => setDraft(formattedValue), [formattedValue]);
  useBrowserLayoutEffect(() => {
    const caretPosition = pendingCaretPosition.current;
    if (caretPosition === null) return;
    inputRef.current?.setSelectionRange(caretPosition, caretPosition);
    pendingCaretPosition.current = null;
  }, [draft]);

  const isoValue = parseDisplayDate(draft);
  const outsideBounds = Boolean(
    isoValue && ((min && isoValue < min) || (max && isoValue > max)),
  );
  const invalid = draft !== "" && (!isoValue || outsideBounds);
  const errorId = id ? `${id}-error` : undefined;

  const handleInput = (rawValue: string, selectionStart: number | null) => {
    const nextValue = maskDisplayDateInput(rawValue);
    const digitCount = Math.min(rawValue.replace(/\D/g, "").length, 8);
    const digitsBeforeCaret = Math.min(
      rawValue.slice(0, selectionStart ?? rawValue.length).replace(/\D/g, "").length,
      digitCount,
    );
    const separatorsBeforeCaret =
      Number(digitCount > 2 && digitsBeforeCaret >= 2) +
      Number(digitCount > 4 && digitsBeforeCaret >= 4);
    pendingCaretPosition.current = Math.min(
      digitsBeforeCaret + separatorsBeforeCaret,
      nextValue.length,
    );
    setDraft(nextValue);
    if (nextValue === "") {
      onChange("");
      return;
    }
    const parsed = parseDisplayDate(nextValue);
    if (parsed && (!min || parsed >= min) && (!max || parsed <= max)) onChange(parsed);
  };

  const selectDate = (date?: Date) => {
    if (!date) return;
    const nextValue = format(date, "yyyy-MM-dd");
    pendingCaretPosition.current = null;
    setDraft(format(date, "dd/MM/yyyy"));
    setTouched(false);
    onChange(nextValue);
  };

  const selectedDate = value ? parseBound(value) : undefined;
  const minDate = parseBound(min);
  const maxDate = parseBound(max);

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        <Input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/YYYY"
          value={draft}
          onChange={(event) => handleInput(event.target.value, event.target.selectionStart)}
          onBlur={() => setTouched(true)}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={touched && invalid}
          aria-describedby={touched && invalid ? errorId : undefined}
          className={cn("min-w-0", className)}
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled}
              aria-label="Pilih tanggal dari kalender"
              className="shrink-0"
            >
              <CalendarIcon className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="end">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={selectDate}
              disabled={(date) => Boolean(
                (minDate && date < minDate) || (maxDate && date > maxDate),
              )}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      </div>
      {touched && invalid && (
        <p id={errorId} className="text-xs text-destructive" role="alert">
          Masukkan tanggal yang valid dengan urutan tanggal/bulan/tahun.
        </p>
      )}
    </div>
  );
}

export function DateTimeInput({ id, value, onChange, disabled, className, "aria-label": ariaLabel }: DateTimeInputProps) {
  const date = value?.slice(0, 10) ?? "";
  const time = value?.slice(11, 16) ?? "";

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,8rem)] gap-2", className)}>
      <DateInput
        id={id ? `${id}-date` : undefined}
        value={date}
        onChange={(nextDate) => onChange(nextDate ? `${nextDate}T${time || "00:00"}` : "")}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel}, tanggal` : "Tanggal"}
      />
      <Input
        id={id ? `${id}-time` : undefined}
        type="time"
        value={time}
        onChange={(event) => onChange(date ? `${date}T${event.target.value || "00:00"}` : "")}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel}, waktu` : "Waktu"}
      />
    </div>
  );
}