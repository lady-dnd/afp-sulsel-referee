/**
 * Calls one of the app's server tasks (the original project's backend functions) with the
 * signed-in user's session. Returns the same { data, error } shape the old SDK call returned.
 */
import { supabase } from "@/integrations/supabase/client";

export interface ServerTaskOptions {
  body?: unknown;
  headers?: Record<string, string>;
  method?: string;
}

export class ServerTaskError extends Error {
  context: Response;
  status: number;
  constructor(message: string, status: number, context: Response) {
    super(message);
    this.name = "ServerTaskError";
    this.status = status;
    this.context = context;
  }
}

function encodeBody(body: unknown, headers: Headers): BodyInit | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === "string" || body instanceof FormData || body instanceof Blob || body instanceof ArrayBuffer) {
    return body as BodyInit;
  }
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return JSON.stringify(body);
}

async function readPayload(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return res.json();
  if (type.startsWith("text/")) return res.text();
  if (res.status === 204) return null;
  return res.blob();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getUsableAccessToken(): Promise<string | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  let session = sessionData.session;
  if (!session) return null;

  const expiresAt = session.expires_at;
  const expiresSoon = typeof expiresAt === "number" && expiresAt * 1000 <= Date.now() + 60_000;
  if (expiresSoon) {
    const { data: refreshedData } = await supabase.auth.refreshSession();
    session = refreshedData.session ?? session;
  }

  return session.access_token || null;
}

async function fetchServerTask<T>(
  name: string,
  options: ServerTaskOptions,
  accessToken: string,
): Promise<{ res: Response; payload: T | unknown | null }> {
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  const res = await fetch(`/api/functions/${name}`, {
    method: options.method ?? "POST",
    headers,
    body: encodeBody(options.body, headers),
  });
  const payload = await readPayload(res).catch(() => null);
  return { res, payload };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function invokeServerTask<T = any>(
  name: string,
  options: ServerTaskOptions = {},
): Promise<{ data: T | null; error: ServerTaskError | null }> {
  const headers = new Headers(options.headers);
  let accessToken = headers.has("Authorization")
    ? headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? null
    : await getUsableAccessToken();

  if (!accessToken) {
    const copy = new Response(
      JSON.stringify({ error: "Sesi login tidak tersedia atau telah berakhir. Masuk kembali lalu coba lagi." }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
    return {
      data: null,
      error: new ServerTaskError("Sesi login tidak tersedia atau telah berakhir. Masuk kembali lalu coba lagi.", 401, copy),
    };
  }

  let { res, payload } = await fetchServerTask<T>(name, options, accessToken);

  if (res.status === 401 && !headers.has("Authorization")) {
    const { data: refreshedData } = await supabase.auth.refreshSession();
    if (refreshedData.session?.access_token) {
      accessToken = refreshedData.session.access_token;
      ({ res, payload } = await fetchServerTask<T>(name, options, accessToken));
    }
  }

  if (!res.ok) {
    const copy = res.clone();
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Server task returned status ${res.status}`;
    return { data: null, error: new ServerTaskError(message, res.status, copy) };
  }
  return { data: payload as T, error: null };
}
