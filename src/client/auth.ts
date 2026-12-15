import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { looksLikeEmail, syntheticEmailForUsername } from '../shared/account';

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

export async function signIn(identifier: string, password: string): Promise<{ error?: string }> {
  if (!client) return { error: 'Accounts are not configured on this server.' };
  const value = identifier.trim();
  let email = looksLikeEmail(value) ? value : syntheticEmailForUsername(value);
  if (!looksLikeEmail(value)) {
    // The stored handle is authoritative. Resolve it server-side so an old
    // or differently-cased login input cannot derive the wrong synthetic email.
    try {
      const response = await fetch(`/api/login-email?username=${encodeURIComponent(value)}`);
      if (response.ok) {
        const data = (await response.json()) as { email?: string };
        if (data.email) email = data.email;
      }
    } catch {
      // Fall back to the local derivation.
    }
  }
  const { error } = await client.auth.signInWithPassword({ email, password });
  return error ? { error: error.message } : {};
}

export async function registerAccount(username: string, password: string): Promise<{ error?: string }> {
  if (!client) return { error: 'Accounts are not configured on this server.' };
  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) return { error: data.error ?? 'Could not create the account.' };
    return signIn(username, password);
  } catch {
    return { error: 'Failed to fetch' };
  }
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
