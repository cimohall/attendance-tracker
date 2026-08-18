import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

/**
 * Service-role client. It BYPASSES RLS completely.
 *
 * So every query made through this client must have its authorization checked
 * by hand first — use the helpers in lib/api/guards.ts.
 *
 * The `server-only` import is there so that if a client component ever
 * imports this by mistake the build fails loudly instead of quietly shipping
 * the key to the browser.
 */
export function supabaseAdmin(): SupabaseClient {
  if (cached) return cached;

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");

  cached = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
