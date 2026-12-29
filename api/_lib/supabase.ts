import { createClient } from "@supabase/supabase-js";
import type { getServerConfig } from "./config";

type ServerConfig = ReturnType<typeof getServerConfig>;

export function createAdminClient(config: ServerConfig) {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
