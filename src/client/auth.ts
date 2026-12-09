import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;
let url = '';
let key = '';

export function configureAuth(supabaseUrl: string, anonKey: string): SupabaseClient | null {
  if (!supabaseUrl || !anonKey) return null;
  if (client && url === supabaseUrl && key === anonKey) return client;
  url = supabaseUrl;
  key = anonKey;
  client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  return client;
}

export function authClient(): SupabaseClient | null {
  return client;
}

export async function currentSession(): Promise<Session | null> {
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session;
}

export async function signIn(email: string, password: string): Promise<{ error?: string }> {
  if (!client) return { error: 'Accounts are not configured on this server.' };
  const { error } = await client.auth.signInWithPassword({ email, password });
  return error ? { error: error.message } : {};
}

function emailRedirectTo(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return `${window.location.origin}/`;
}

export async function signUp(email: string, password: string, displayName: string): Promise<{ error?: string; needsConfirmation?: boolean }> {
  if (!client) return { error: 'Accounts are not configured on this server.' };
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: emailRedirectTo()
    }
  });
  if (error) return { error: error.message };
  return { needsConfirmation: !data.session };
}

export async function resendConfirmation(email: string): Promise<{ error?: string }> {
  if (!client) return { error: 'Accounts are not configured on this server.' };
  const { error } = await client.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: emailRedirectTo() }
  });
  return error ? { error: error.message } : {};
}

export async function signOut(): Promise<void> {
  if (!client) return;
  await client.auth.signOut();
}

export function onAuthChange(callback: (session: Session | null) => void): () => void {
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}
