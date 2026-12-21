// Private archive helper. Issues short-lived signed upload/download URLs for the private 'archives' bucket and lists it.
// The service-role key stays inside the function (Supabase injects it); callers must send the archive token
// (kept in private.config, checked by public.archive_token_ok, which only the service role may call); the token is never
// in the app or the repository. No other bucket or action is allowed.
import { createClient } from "jsr:@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const tok = req.headers.get("x-archive-token") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: ok } = await sb.rpc("archive_token_ok", { p_token: tok });
  if (ok !== true) return new Response("forbidden", { status: 403 });
  let body: { action?: string; path?: string; prefix?: string };
  try { body = await req.json(); } catch { return new Response("bad json", { status: 400 }); }
  const path = body.path ?? body.prefix ?? "";
  if (!/^[A-Za-z0-9._\/=-]*$/.test(path) || path.includes("..") || path.startsWith("/")) return new Response("bad path", { status: 400 });
  const bucket = sb.storage.from("archives");
  if (body.action === "sign_upload") {
    const { data, error } = await bucket.createSignedUploadUrl(path);
    return Response.json(error ? { error: error.message } : data, { status: error ? 500 : 200 });
  }
  if (body.action === "sign_download") {
    const { data, error } = await bucket.createSignedUrl(path, 600);
    return Response.json(error ? { error: error.message } : data, { status: error ? 500 : 200 });
  }
  if (body.action === "list") {
    const { data, error } = await bucket.list(path, { limit: 1000 });
    return Response.json(error ? { error: error.message } : data, { status: error ? 500 : 200 });
  }
  return new Response("unknown action", { status: 400 });
});
