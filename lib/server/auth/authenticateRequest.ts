
import "server-only";

import { createClient } from "@supabase/supabase-js";

export type AuthenticateRequestResult =
  | {
      ok: true;
      userId: string;
    }
  | {
      ok: false;
      status: 401 | 500 | 503;
      error: string;
    };

export async function authenticateRequest(
  request: Request
): Promise<AuthenticateRequestResult> {
  const authorizationHeader =
    request.headers.get("authorization");

  const bearerMatch =
    authorizationHeader?.match(/^Bearer\s+(\S+)$/i);

  if (!bearerMatch) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized",
    };
  }

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      status: 500,
      error: "Authentication service is unavailable.",
    };
  }

  try {
    const parsedUrl = new URL(supabaseUrl);

const isLocalDevelopment =
  process.env.NODE_ENV !== "production" &&
  [
    "localhost",
    "127.0.0.1",
    "::1",
    "[::1]",
  ].includes(parsedUrl.hostname);

if (
  parsedUrl.protocol !== "https:" &&
  !isLocalDevelopment
) {
  return {
    ok: false,
    status: 500,
    error: "Authentication service is unavailable.",
  };
}

    const supabase = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      }
    );

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(bearerMatch[1]);

if (error) {
  const status = error.status;

  // Explicit authentication rejection.
  if (
    status === 400 ||
    status === 401 ||
    status === 403
  ) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized",
    };
  }

  // Rate limits, upstream failures, and unexpected
  // responses must not be misclassified as bad credentials.
  return {
    ok: false,
    status: 503,
    error: "Authentication service is unavailable.",
  };
}

    if (!user) {
      return {
        ok: false,
        status: 401,
        error: "Unauthorized",
      };
    }

    return {
      ok: true,
      userId: user.id,
    };
  } catch {
    return {
      ok: false,
      status: 503,
      error: "Authentication service is unavailable.",
    };
  }
}
