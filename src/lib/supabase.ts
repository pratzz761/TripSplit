import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const environmentSchema = z.object({
  VITE_SUPABASE_URL: z.union([z.string().url(), z.literal("")]).optional(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
});

const parsed = environmentSchema.safeParse(import.meta.env);
const env = parsed.success ? parsed.data : null;
const url = env?.VITE_SUPABASE_URL?.trim();
const key = env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const supabaseConfigError = !parsed.success
  ? "Supabase settings are malformed. Check VITE_SUPABASE_URL in your local environment."
  : Boolean(url) !== Boolean(key)
    ? "Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or leave both blank."
    : null;

export const hasSupabaseConfiguration = !supabaseConfigError && Boolean(url && key);
let client: SupabaseClient | null = null;

export async function getSupabase(): Promise<SupabaseClient | null> {
  if (!hasSupabaseConfiguration || !url || !key) return null;
  if (client) return client;
  const { createClient } = await import("@supabase/supabase-js");
  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}
