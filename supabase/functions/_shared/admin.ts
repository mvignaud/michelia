// Client Supabase « service_role » partagé par les fonctions Michel Pro (sans le poids de stancer.ts).
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

export const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);
