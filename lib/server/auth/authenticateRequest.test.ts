import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// =================================================
// MOCKS
// =================================================

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import {
  authenticateRequest,
} from "./authenticateRequest";

// =================================================
// REQUEST HELPER
// =================================================

function createRequest(
  authorization = "Bearer test-access-token"
): Request {
  return new Request(
    "https://app.test/api/test",
    {
      method: "GET",
      headers: {
        authorization,
      },
    }
  );
}

// =================================================
// TEST SETUP
// =================================================

beforeEach(() => {
  vi.clearAllMocks();

  vi.stubEnv("NODE_ENV", "production");

  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_URL",
    "https://supabase.test"
  );

  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "test-anon-key"
  );

  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id: "user-123",
      },
    },
    error: null,
  });

  mocks.createClient.mockReturnValue({
    auth: {
      getUser: mocks.getUser,
    },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// =================================================
// AUTHENTICATION TESTS
// =================================================

describe("authenticateRequest", () => {

  it("rejects requests without a Bearer token", async () => {
    const result = await authenticateRequest(
      createRequest("")
    );

    expect(result).toEqual({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });

    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects malformed authorization headers", async () => {
    const result = await authenticateRequest(
      createRequest("Basic invalid-token")
    );

    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.status).toBe(401);
    }

    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("returns an authenticated user ID", async () => {
    const result = await authenticateRequest(
      createRequest()
    );

    expect(result).toEqual({
      ok: true,
      userId: "user-123",
    });

    expect(mocks.createClient).toHaveBeenCalledWith(
      "https://supabase.test",
      "test-anon-key",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      }
    );

    expect(mocks.getUser).toHaveBeenCalledWith(
      "test-access-token"
    );
  });

  it("rejects requests when Supabase configuration is missing", async () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SUPABASE_URL",
      ""
    );

    const result = await authenticateRequest(
      createRequest()
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      error: "Authentication service is unavailable.",
    });

    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects insecure remote HTTP URLs in production", async () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SUPABASE_URL",
      "http://supabase.test"
    );

    const result = await authenticateRequest(
      createRequest()
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      error: "Authentication service is unavailable.",
    });

    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("permits local HTTP URLs outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");

    vi.stubEnv(
      "NEXT_PUBLIC_SUPABASE_URL",
      "http://localhost:54321"
    );

    const result = await authenticateRequest(
      createRequest()
    );

    expect(result).toEqual({
      ok: true,
      userId: "user-123",
    });

    expect(mocks.createClient).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401, 403])(
    "returns 401 for Supabase authentication rejection (%i)",
    async (status) => {
      mocks.getUser.mockResolvedValueOnce({
        data: {
          user: null,
        },
        error: {
          status,
        },
      });

      const result = await authenticateRequest(
        createRequest()
      );

      expect(result).toEqual({
        ok: false,
        status: 401,
        error: "Unauthorized",
      });
    }
  );

  it.each([404, 429, 500, 503])(
    "returns 503 for upstream authentication failures (%i)",
    async (status) => {
      mocks.getUser.mockResolvedValueOnce({
        data: {
          user: null,
        },
        error: {
          status,
        },
      });

      const result = await authenticateRequest(
        createRequest()
      );

      expect(result).toEqual({
        ok: false,
        status: 503,
        error: "Authentication service is unavailable.",
      });
    }
  );

  it("rejects responses without an authenticated user", async () => {
    mocks.getUser.mockResolvedValueOnce({
      data: {
        user: null,
      },
      error: null,
    });

    const result = await authenticateRequest(
      createRequest()
    );

    expect(result).toEqual({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });
  });

  it("handles unexpected Supabase network failures", async () => {
    mocks.getUser.mockRejectedValueOnce(
      new Error("Network unavailable")
    );

    const result = await authenticateRequest(
      createRequest()
    );

    expect(result).toEqual({
      ok: false,
      status: 503,
      error: "Authentication service is unavailable.",
    });
  });

});