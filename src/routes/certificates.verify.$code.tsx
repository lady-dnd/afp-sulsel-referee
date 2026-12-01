import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useVerifyCertificate } from "@/hooks/useCertificates";

function CertificateVerificationPage() {
  const { code = "" } = Route.useParams();
  const verification = useVerifyCertificate(code);

  if (verification.isLoading) {
    return <main className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-7 w-7 animate-spin text-primary" /></main>;
  }

  if (verification.isError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-lg"><CardContent className="p-6 text-center"><AlertTriangle className="mx-auto h-9 w-9 text-destructive" /><h1 className="mt-3 text-xl font-semibold">Verifikasi tidak dapat dijalankan</h1></CardContent></Card>
      </main>
    );
  }

  const result = verification.data;
  const isVerified = result?.isVerified === true;

  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <Card className="mx-auto max-w-lg border-border">
        <CardContent className="space-y-5 p-6 text-center">
          {isVerified ? <CheckCircle2 className="mx-auto h-12 w-12 text-primary" /> : <AlertTriangle className="mx-auto h-12 w-12 text-destructive" />}
          <div>
            <p className={`font-semibold ${isVerified ? "text-primary" : "text-destructive"}`}>{result?.status ?? "DOKUMEN TIDAK DITEMUKAN"}</p>
            <p className="mt-1 text-xs text-muted-foreground">Kode verifikasi: {code}</p>
          </div>
          {isVerified && (
            <dl className="divide-y divide-border border-y border-border text-left">
              <div className="grid grid-cols-3 gap-3 py-3"><dt className="text-sm text-muted-foreground">Nomor</dt><dd className="col-span-2 font-medium">{result?.certificateNumber}</dd></div>
              <div className="grid grid-cols-3 gap-3 py-3"><dt className="text-sm text-muted-foreground">Penerima</dt><dd className="col-span-2 font-medium">{result?.recipientName}</dd></div>
              <div className="grid grid-cols-3 gap-3 py-3"><dt className="text-sm text-muted-foreground">Predikat/Peran</dt><dd className="col-span-2 font-medium">{result?.recipientRole}</dd></div>
              <div className="grid grid-cols-3 gap-3 py-3"><dt className="text-sm text-muted-foreground">Turnamen</dt><dd className="col-span-2 font-medium">{result?.eventName}</dd></div>
              <div className="grid grid-cols-3 gap-3 py-3"><dt className="text-sm text-muted-foreground">Terbit</dt><dd className="col-span-2 font-medium">{result?.issuedAt ? new Date(result.issuedAt).toLocaleDateString("id-ID") : "-"}</dd></div>
            </dl>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

export const Route = createFileRoute("/certificates/verify/$code")({
  ssr: false,
  head: () => ({ meta: [{ title: "Verifikasi Sertifikat — AFP Sulsel" }] }),
  component: CertificateVerificationPage,
});
