import { generateResponse } from "@lovable.dev/ai-gateway";
import { createClient, Deno } from "../edge-runtime";
import { resolveCaller } from "./_shared/authorization";
import { canGenerateChecklist, parseChecklistInput } from "./_shared/operational-checklist";

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !supabaseServiceKey) {
    return Response.json({ error: "Server configuration error" }, { status: 500 });
  }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const caller = await resolveCaller(req, supabaseAdmin);
  if (!caller) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > 8192) {
      return Response.json({ error: "Ukuran permintaan terlalu besar" }, { status: 413 });
    }
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Format permintaan tidak valid" }, { status: 400 });
  }

  const input = parseChecklistInput(payload);
  if (!input) {
    return Response.json({ error: "Data checklist tidak valid" }, { status: 400 });
  }

  const { data: event, error: eventError } = await supabaseAdmin
    .from("events")
    .select(
      "id, name, category, start_date, end_date, location, kabupaten_kota_id, created_by, organizer_user_id",
    )
    .eq("id", input.eventId)
    .is("deleted_at", null)
    .maybeSingle();

  if (eventError) {
    return Response.json({ error: "Gagal memvalidasi event" }, { status: 500 });
  }
  if (!event) {
    return Response.json({ error: "Event tidak ditemukan" }, { status: 404 });
  }
  if (!canGenerateChecklist(caller, event)) {
    return Response.json({ error: "Tidak memiliki akses ke event ini" }, { status: 403 });
  }

  const prompt = `Anda adalah Direktur Teknis & Pengawas Pertandingan Futsal Resmi AFP Sulsel (Asosiasi Futsal Provinsi Sulawesi Selatan).
Susun daftar periksa kesiapan operasional (Operational Readiness Checklist) yang dipersonalisasi dan siap eksekusi untuk turnamen berikut:
- Nama Event: ${event.name}
- Kategori/Level: ${input.category || event.category || "Umum/Pelajar"}
- Estimasi Jumlah Tim: ${input.teamCountEstimate || 16} tim
- Tanggal Pelaksanaan: ${input.startDate || event.start_date || "-"} s/d ${input.endDate || event.end_date || "-"}
- Venue/Lapangan: ${input.venueName || event.location || "GOR Lokal"} (${input.venueType || "indoor"})
- Catatan Khusus: ${input.notes || "Sesuai regulasi futsal standar FFI/AFP Sulsel"}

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
      instructions:
        "Anda adalah asisten resmi penyusun standar operasional futsal AFP Sulsel. Balas selalu dalam format JSON valid sesuai skema yang diminta.",
      input: prompt,
    });

    const textOutput = response.output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .filter((content) => content.type === "output_text")
      .map((content) => content.text)
      .join("");
    const cleanedJson = textOutput
      .replace(/^```json\s*/, "")
      .replace(/\s*```$/, "")
      .trim();
    const parsedData = JSON.parse(cleanedJson);

    return Response.json({ success: true, data: parsedData });
  } catch (error) {
    console.error("AI Gateway operational checklist error:", error);
    return Response.json(
      {
        error: "Gagal menyusun checklist melalui AI Gateway",
      },
      { status: 500 },
    );
  }
}
