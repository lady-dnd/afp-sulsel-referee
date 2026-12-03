import { generateResponse } from "@lovable.dev/ai-gateway";
import { createClient, Deno } from "../edge-runtime";

export interface TournamentChecklistInput {
  eventName: string;
  category: string;
  teamCountEstimate?: number;
  startDate?: string;
  endDate?: string;
  venueName?: string;
  venueType?: "indoor" | "semi-indoor" | "outdoor";
  notes?: string;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !userData?.user) {
    return Response.json({ error: "Invalid token" }, { status: 401 });
  }

  const body = (await req.json()) as TournamentChecklistInput;
  if (!body.eventName) {
    return Response.json({ error: "Nama event wajib diisi" }, { status: 400 });
  }

  const prompt = `Anda adalah Direktur Teknis & Pengawas Pertandingan Futsal Resmi AFP Sulsel (Asosiasi Futsal Provinsi Sulawesi Selatan).
Susun daftar periksa kesiapan operasional (Operational Readiness Checklist) yang dipersonalisasi dan siap eksekusi untuk turnamen berikut:
- Nama Event: ${body.eventName}
- Kategori/Level: ${body.category || "Umum/Pelajar"}
- Estimasi Jumlah Tim: ${body.teamCountEstimate || 16} tim
- Tanggal Pelaksanaan: ${body.startDate || "-"} s/d ${body.endDate || "-"}
- Venue/Lapangan: ${body.venueName || "GOR Lokal"} (${body.venueType || "indoor"})
- Catatan Khusus: ${body.notes || "Sesuai regulasi futsal standar FFI/AFP Sulsel"}

Berikan output murni dalam format JSON yang valid tanpa markdown code block, dengan struktur berikut:
{
  "summary": "Ringkasan kesiapan operasional untuk event ini...",
  "pillars": [
    { "id": "administrasi", "name": "Administrasi & Regulasi", "items": [{ "id": "adm-1", "title": "...", "description": "...", "priority": "high" | "medium" | "low" }] },
    { "id": "lapangan", "name": "Kelayakan Lapangan & Venue", "items": [...] },
    { "id": "perangkat", "name": "Perangkat Pertandingan & Wasit", "items": [...] },
    { "id": "medis", "name": "Medis & Keselamatan", "items": [...] },
    { "id": "keamanan_logistik", "name": "Keamanan & Logistik", "items": [...] }
  ]
}`;

  try {
    const response = await generateResponse({
      model: "openai/gpt-6.1-sol",
      instructions: "Anda adalah asisten resmi penyusun standar operasional futsal AFP Sulsel. Balas selalu dalam format JSON valid sesuai skema yang diminta.",
      input: prompt,
    });

    const textOutput = response.output
      .flatMap((item) => item.type === "message" ? item.content : [])
      .filter((content) => content.type === "output_text")
      .map((content) => content.text)
      .join("");
    const cleanedJson = textOutput.replace(/^```json\s*/, "").replace(/\s*```$/, "").trim();
    const parsedData = JSON.parse(cleanedJson);

    return Response.json({ success: true, data: parsedData });
  } catch (error) {
    console.error("AI Gateway operational checklist error:", error);
    return Response.json({
      error: "Gagal menyusun checklist via AI Gateway: " + (error instanceof Error ? error.message : String(error)),
    }, { status: 500 });
  }
}
