import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// =============================================
// MOCKS
// =============================================

const mocks = vi.hoisted(() => {
  const queryBuilder = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    maybeSingle: vi.fn(),
  };

  return {
    authenticateRequest: vi.fn(),
    from: vi.fn(),
    queryBuilder,
  };
});

vi.mock(
  "@/lib/server/auth/authenticateRequest",
  () => ({
    authenticateRequest:
      mocks.authenticateRequest,
  })
);

vi.mock(
  "@/lib/server/supabaseAdmin",
  () => ({
    supabaseAdmin: {
      from: mocks.from,
    },
  })
);

import { GET } from "./route";

// =============================================
// TEST FIXTURES
// =============================================

const BROKER_ID =
  "550e8400-e29b-41d4-a716-446655440000";

const USER_ID = "user-123";

const FLEX_TOKEN = "test-flex-token";

// =============================================
// REQUEST HELPER
// =============================================

function createGetRequest(): Request {
  return new Request(
    `http://localhost/api/broker-connections/${BROKER_ID}/token`,
    {
      method: "GET",
      headers: {
        Authorization: "Bearer test-access-token",
      },
    }
  );
}

function createContext() {
  return {
    params: Promise.resolve({
      brokerId: BROKER_ID,
    }),
  };
}

// =============================================
// TEST SETUP
// =============================================

beforeEach(() => {
  vi.clearAllMocks();

  mocks.authenticateRequest.mockResolvedValue({
    ok: true,
    userId: USER_ID,
  });

  mocks.from.mockReturnValue(
    mocks.queryBuilder
  );

  mocks.queryBuilder.select.mockReturnValue(
    mocks.queryBuilder
  );

  mocks.queryBuilder.eq.mockReturnValue(
    mocks.queryBuilder
  );

    mocks.queryBuilder.is.mockReturnValue(
    mocks.queryBuilder
  );

  mocks.queryBuilder.maybeSingle.mockResolvedValue({
    data: {
      flex_token: FLEX_TOKEN,
    },
    error: null,
  });
});

// =============================================
// GET FLEX TOKEN TESTS
// =============================================

describe("GET /api/broker-connections/[brokerId]/token", () => {

  it("rejects unauthenticated requests", async () => {
    mocks.authenticateRequest.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });

    const response = await GET(
      createGetRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(401);

    expect(result.success).toBe(false);

    expect(mocks.from).not.toHaveBeenCalled();

    expect(
      response.headers.get("Cache-Control")
    ).toBe("no-store, max-age=0");
  });

  it("rejects invalid broker IDs", async () => {
    const response = await GET(
      createGetRequest(),
      {
        params: Promise.resolve({
          brokerId: "invalid-id",
        }),
      }
    );

    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);

    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("returns the token only for the authenticated user's broker", async () => {
    const response = await GET(
      createGetRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(200);

    expect(result).toEqual({
      success: true,
      flexToken: FLEX_TOKEN,
    });

    expect(mocks.from).toHaveBeenCalledWith(
      "broker_connections"
    );

    expect(
      mocks.queryBuilder.select
    ).toHaveBeenCalledWith("flex_token");

    expect(
      mocks.queryBuilder.eq
    ).toHaveBeenNthCalledWith(
      1,
      "id",
      BROKER_ID
    );

    expect(
      mocks.queryBuilder.eq
    ).toHaveBeenNthCalledWith(
      2,
      "user_id",
      USER_ID
    );

        expect(
      mocks.queryBuilder.is
    ).toHaveBeenCalledWith(
      "deleted_at",
      null
    );

    expect(
      mocks.queryBuilder.maybeSingle
    ).toHaveBeenCalled();

    expect(
      response.headers.get("Cache-Control")
    ).toBe("no-store, max-age=0");
  });

  it("returns 404 when the broker is not owned by the authenticated user", async () => {
    mocks.queryBuilder.maybeSingle.mockResolvedValue({
      data: null,
      error: null,
    });

    const response = await GET(
      createGetRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(404);

    expect(result.success).toBe(false);

    expect(result.error).toBe(
      "Broker connection not found."
    );

    expect(
      mocks.queryBuilder.eq
    ).toHaveBeenNthCalledWith(
      2,
      "user_id",
      USER_ID
    );
  });

  it("returns 404 for archived broker connections", async () => {
    mocks.queryBuilder.maybeSingle.mockResolvedValue({
      data: null,
      error: null,
    });

    const response = await GET(
      createGetRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(404);

    expect(result.success).toBe(false);

    expect(result.error).toBe(
      "Broker connection not found."
    );

    expect(
      mocks.queryBuilder.is
    ).toHaveBeenCalledWith(
      "deleted_at",
      null
    );
  });

  it("does not expose database errors", async () => {
    mocks.queryBuilder.maybeSingle.mockResolvedValue({
      data: null,
      error: {
        code: "XX000",
        message: "Sensitive internal database detail",
      },
    });

    const response = await GET(
      createGetRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(500);

    expect(result.error).toBe(
      "Unable to retrieve Flex Token."
    );

    expect(
      JSON.stringify(result)
    ).not.toContain(
      "Sensitive internal database detail"
    );

    expect(
      response.headers.get("Cache-Control")
    ).toBe("no-store, max-age=0");
  });
});