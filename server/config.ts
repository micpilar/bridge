import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 7860),
  host: process.env.HOST ?? '0.0.0.0',
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
};

export const supabaseConfigured = Boolean(
  config.supabaseUrl && config.supabaseAnonKey && config.supabaseServiceRoleKey
);
