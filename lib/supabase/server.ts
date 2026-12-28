import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && key && !url.includes('your-project-id') && !key.includes('your-supabase'));
}

export async function createClient() {
  const cookieStore = await cookies();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be ignored if middleware refreshes sessions.
        }
      },
    },
  });
}

/**
 * Server-only privileged Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * Required for verified payment webhooks and account deletion in auth.users.
 */
export function createServiceRoleClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (
    !isSupabaseConfigured() ||
    !serviceRoleKey ||
    serviceRoleKey.includes('your-supabase')
  ) {
    return null;
  }

  return createAdminClient(supabaseUrl!, serviceRoleKey.trim(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export type ServerAuthResult =
  | {
      authorized: true;
      userId: string;
      userEmail: string | null;
      supabase: Awaited<ReturnType<typeof createClient>> | null;
      isLocalMode: boolean;
    }
  | {
      authorized: false;
      response: NextResponse;
    };

/**
 * Enforces Supabase authentication when Supabase is configured.
 * Allows local single-user mode only when Supabase env vars are not configured.
 */
export async function requireAuthIfConfigured(): Promise<ServerAuthResult> {
  if (!isSupabaseConfigured()) {
    return {
      authorized: true,
      userId: 'local-user',
      userEmail: null,
      supabase: null,
      isLocalMode: true,
    };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return {
        authorized: false,
        response: NextResponse.json(
          { error: 'Authentication required. Please sign in to continue.' },
          { status: 401 }
        ),
      };
    }

    return {
      authorized: true,
      userId: user.id,
      userEmail: user.email || null,
      supabase,
      isLocalMode: false,
    };
  } catch {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: 'Failed to verify authentication session.' },
        { status: 401 }
      ),
    };
  }
}
