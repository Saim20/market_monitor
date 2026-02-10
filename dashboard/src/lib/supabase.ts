import { createClient } from "@supabase/supabase-js";
import type { Database } from "@market-monitor/shared";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

// Client-side instance (read/write with RLS policies)
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey);

// Server-side instance (full access, use with caution)
// Only available on server-side routes and server actions
export const supabaseAdmin = supabaseSecretKey
  ? createClient<Database>(supabaseUrl, supabaseSecretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  : null;
