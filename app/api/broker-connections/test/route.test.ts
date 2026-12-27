import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// =================================================
// MOCKS
// =================================================

const mocks = vi.hoisted(() => {
  const queryBuilder = {
    select: vi.fn(),
    eq: vi.fn(),
    single: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
  };

  return {
    createClient: vi.fn(),
    getUser: vi.fn(),
    fetchFlexStatement: vi.fn(),
    from: vi.fn(),
    queryBuilder,
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/server/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: mocks.from,
  },
}));

vi.mock(
  "@/lib/server/brokers/ibkr/fetchFlexStatement",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/lib/server/brokers/ibkr/fetchFlexStatement")
      >();

    return {
      ...actual,
      fetchFlexStatement: mocks.fetchFlexStatement,
    };
  }
);

import {
  FlexStatementError,
} from "@/lib/server/brokers/ibkr/fetchFlexStatement";

// Import route after registering mocks.
import { POST } from "./route";

// =================================================
// TEST FIXTURES
// =================================================

const HEADER_ONLY_CSV = [
  "ClientAccountID",
  "LevelOfDetail",
  "Date/Time",
  "Buy/Sell",
  "Quantity",
  "Symbol",
  "T. Price",
].join(",");

const VALID_REQUEST_BODY = {
  brokerAccountId: "U1234567",
  queryId: "123456",
};

const SAVED_BROKER = {
  id: "broker-1",
  user_id: "user-123",
  flex_token: "saved-flex-token",
};
function createExecutionCsv(
  accountId: string
): string {
  const executionRow = [
    accountId,
    "EXECUTION",
    "2026-12-01 09:30:00",
    "BUY",
    "10",
    "AAPL",
    "100.00",
  ].join(",");

  return [
    HEADER_ONLY_CSV,
    executionRow,
  ].join("\n");
}

// =================================================
// REQUEST HELPER
// =================================================

function createPostRequest(
  body?: Record<string, unknown>,
  authorization = "Bearer test-access-token"
): Request {
  const headers = new Headers();

  if (authorization) {
    headers.set("authorization", authorization);
  }

  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  return new Request(
    "http://localhost/api/broker-connections/test",
    {
      method: "POST",
      headers,
      ...(body !== undefined
        ? { body: JSON.stringify(body) }
        : {}),
    }
  );
}

// =================================================
// TEST SETUP
// =================================================

beforeEach(() => {
  vi.clearAllMocks();

  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://supabase.test";

  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
    "test-anon-key";

  mocks.createClient.mockReturnValue({
    auth: {
      getUser: mocks.getUser,
    },
  });

  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id: "user-123",
      },
    },
    error: null,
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

  mocks.queryBuilder.single.mockResolvedValue({
    data: SAVED_BROKER,
    error: null,
  });

  mocks.fetchFlexStatement.mockResolvedValue(
    HEADER_ONLY_CSV
  );
});

// =================================================
// API ROUTE TESTS
// =================================================

describe("POST /api/broker-connections/test", () => {

  // =============================================
  // AUTHENTICATION
  // =============================================

  it("rejects requests without authentication", async () => {

    const response = await POST(
      createPostRequest(
        undefined,
        ""
      )
    );

    const result = await response.json();

    expect(response.status).toBe(401);

    expect(result.success).toBe(false);

    expect(result.error).toBe("Unauthorized");

    expect(mocks.createClient).not.toHaveBeenCalled();

    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();

  });

  // =============================================
  // SAVED TOKEN
  // =============================================

  it("uses the saved Flex token when no replacement token is supplied", async () => {

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(200);

    expect(result.success).toBe(true);

    expect(mocks.from).toHaveBeenCalledWith(
      "broker_connections"
    );

    expect(mocks.queryBuilder.select).toHaveBeenCalledWith(
      "id, user_id, flex_token"
    );

    expect(mocks.fetchFlexStatement).toHaveBeenCalledWith({
      flex_token: "saved-flex-token",
      flex_query_id: "123456",
    });

    // =========================================
    // VERIFY NO DATABASE WRITES
    // =========================================

    expect(mocks.queryBuilder.insert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.update).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.upsert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.delete).not.toHaveBeenCalled();

  });

  // =============================================
  // TOKEN REPLACEMENT
  // =============================================

  it("uses the supplied replacement token instead of the saved token", async () => {

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
        flexToken: "replacement-flex-token",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(200);

    expect(result.success).toBe(true);

    expect(mocks.fetchFlexStatement).toHaveBeenCalledWith({
      flex_token: "replacement-flex-token",
      flex_query_id: "123456",
    });

  });

  // =============================================
  // EMPTY REPLACEMENT TOKEN
  // =============================================

  it("rejects an explicitly empty replacement token", async () => {

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
        flexToken: "",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);

    expect(result.error).toBe(
      "A non-empty Flex Web Service token is required."
    );

    expect(mocks.from).not.toHaveBeenCalled();

    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();

  });

  // =============================================
  // BROKER OWNERSHIP
  // =============================================

  it("rejects a broker connection that does not belong to the authenticated user", async () => {

    mocks.queryBuilder.single.mockResolvedValueOnce({
      data: null,
      error: {
        message: "No rows found",
      },
    });

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(404);

    expect(result.success).toBe(false);

    expect(result.error).toBe(
      "Broker connection not found."
    );

    expect(mocks.queryBuilder.eq).toHaveBeenNthCalledWith(
      1,
      "id",
      "broker-1"
    );

    expect(mocks.queryBuilder.eq).toHaveBeenNthCalledWith(
      2,
      "user_id",
      "user-123"
    );

    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();

  });

  // =============================================
  // EMPTY REPORT
  // =============================================

  it("successfully validates a report with zero executions", async () => {

    mocks.fetchFlexStatement.mockResolvedValueOnce(
      HEADER_ONLY_CSV
    );

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.success).toBe(true);

    expect(result.diagnostics.dataRetrieval.status)
      .toBe("passed");

    expect(result.diagnostics.accountVerification.status)
      .toBe("not_verified");

    expect(mocks.queryBuilder.insert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.update).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.upsert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.delete).not.toHaveBeenCalled();

  });

  // =============================================
  // MATCHING ACCOUNT
  // =============================================

  it("successfully verifies a report containing the configured account", async () => {

    mocks.fetchFlexStatement.mockResolvedValueOnce(
      createExecutionCsv("U1234567")
    );

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.success).toBe(true);

    expect(result.diagnostics.flexToken.status)
      .toBe("passed");

    expect(result.diagnostics.flexQuery.status)
      .toBe("passed");

    expect(result.diagnostics.dataRetrieval.status)
      .toBe("passed");

expect(result.diagnostics.accountVerification.status)
  .toBe("passed");

// Verify the successful connection test performs no database writes.
expect(mocks.queryBuilder.insert).not.toHaveBeenCalled();
expect(mocks.queryBuilder.update).not.toHaveBeenCalled();
expect(mocks.queryBuilder.upsert).not.toHaveBeenCalled();
expect(mocks.queryBuilder.delete).not.toHaveBeenCalled();

});

  // =============================================
  // ACCOUNT MISMATCH
  // =============================================

  it("rejects a report containing a different account", async () => {

    mocks.fetchFlexStatement.mockResolvedValueOnce(
      createExecutionCsv("U9999999")
    );

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(422);
    expect(result.success).toBe(false);

    expect(result.diagnostics.flexToken.status)
      .toBe("passed");

    expect(result.diagnostics.flexQuery.status)
      .toBe("passed");

    expect(result.diagnostics.dataRetrieval.status)
      .toBe("passed");

    expect(result.diagnostics.accountVerification.status)
      .toBe("failed");

    expect(mocks.queryBuilder.insert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.update).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.upsert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.delete).not.toHaveBeenCalled();

  });

  // =============================================
  // IBKR ACCOUNT ERROR 1016
  // =============================================

  it("returns account verification failure when IBKR rejects error 1016", async () => {

    mocks.fetchFlexStatement.mockRejectedValueOnce(
      new FlexStatementError(
        "The IBKR account associated with the request is invalid.",
        {
          stage: "send_request",
          ibkrErrorCode: "1016",
        }
      )
    );

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "broker-1",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(422);
    expect(result.success).toBe(false);

    expect(result.diagnostics.accountVerification.status)
      .toBe("failed");

    expect(result.diagnostics.dataRetrieval.status)
      .toBe("failed");

    expect(mocks.queryBuilder.insert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.update).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.upsert).not.toHaveBeenCalled();
    expect(mocks.queryBuilder.delete).not.toHaveBeenCalled();

  });

});