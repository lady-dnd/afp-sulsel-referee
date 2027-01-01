import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface EventPublicInfoFieldsProps {
  description: string;
  onDescriptionChange: (description: string) => void;
  file: File | null;
  onFileChange: (file: File | null) => void;
  currentFlyerUrl?: string | null;
  removeCurrentFlyer?: boolean;
  onRemoveCurrentFlyer?: () => void;
  onRestoreCurrentFlyer?: () => void;
}

export function EventPublicInfoFields({
  description,
  onDescriptionChange,
  file,
  onFileChange,
  currentFlyerUrl,
  removeCurrentFlyer = false,
  onRemoveCurrentFlyer,
  onRestoreCurrentFlyer,
}: EventPublicInfoFieldsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const previewUrl = filePreviewUrl ?? (removeCurrentFlyer ? null : currentFlyerUrl);

  const clearSelectedFile = () => {
    onFileChange(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="public-event-description">Deskripsi publik</Label>
        <Textarea
          id="public-event-description"
          maxLength={2000}
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          placeholder="Informasi publik turnamen"
          rows={4}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="public-event-flyer">Flyer publik</Label>
        <input
          ref={inputRef}
          id="public-event-flyer"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
          className="block w-full text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
        />
        <p className="text-xs text-muted-foreground">JPG, PNG, atau WebP · Maksimal 10 MB</p>
      </div>
      {previewUrl && (
        <div className="flex justify-center overflow-hidden rounded-md border border-border bg-muted p-2">
          <img src={previewUrl} alt="Pratinjau flyer publik" className="max-h-72 max-w-full object-contain" />
        </div>
      )}
      {file && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="min-w-0 break-all text-muted-foreground">Flyer baru: {file.name}</span>
          <Button type="button" size="sm" variant="ghost" onClick={clearSelectedFile}>Batalkan pilihan</Button>
        </div>
      )}
      {currentFlyerUrl && !removeCurrentFlyer && !file && onRemoveCurrentFlyer && (
        <Button type="button" size="sm" variant="outline" onClick={onRemoveCurrentFlyer}>Hapus Flyer</Button>
      )}
      {removeCurrentFlyer && onRestoreCurrentFlyer && (
        <Button type="button" size="sm" variant="outline" onClick={onRestoreCurrentFlyer}>Batalkan penghapusan</Button>
      )}
    </div>
  );
}