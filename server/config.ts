import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 7860),
  host: process.env.HOST ?? '0.0.0.0',
  publicOrigin: process.env.PUBLIC_ORIGIN ?? 'http://localhost:7860',
  sessionSecret: process.env.SESSION_SECRET ?? 'aurora-dev-secret',
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  isProduction: process.env.NODE_ENV === 'production' || process.env.HF_SPACE === '1'
};

export const supabaseConfigured = Boolean(
  config.supabaseUrl && config.supabaseAnonKey && config.supabaseServiceRoleKey
);
