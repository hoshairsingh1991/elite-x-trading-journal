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
    is: vi.fn(),
    maybeSingle: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
  };

  return {
    authenticateRequest: vi.fn(),
    fetchFlexStatement: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
    queryBuilder,
  };
});

vi.mock(
  "@/lib/server/auth/authenticateRequest",
  () => ({
    authenticateRequest: mocks.authenticateRequest,
  })
);

vi.mock("@/lib/server/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: mocks.from,
    rpc: mocks.rpc,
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

const BROKER_ID = "550e8400-e29b-41d4-a716-446655440000";

const SAVED_BROKER = {
  id: BROKER_ID,
  broker_account_id: "U1234567",
  is_active: true,
  flex_query_id: "123456",
  connection_version: 1,
};

const SAVED_BROKER_CREDENTIAL = {
  flex_token: "saved-flex-token",
  connection_version: 1,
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

  mocks.authenticateRequest.mockResolvedValue({
    ok: true,
    userId: "user-123",
  });

  mocks.from.mockReturnValue(
    mocks.queryBuilder
  );

let selectedColumns = "";

mocks.queryBuilder.select.mockImplementation(
  (columns: string) => {
    selectedColumns = columns;
    return mocks.queryBuilder;
  }
);

  mocks.queryBuilder.eq.mockReturnValue(
    mocks.queryBuilder
  );

  mocks.queryBuilder.is.mockReturnValue(
    mocks.queryBuilder
  );

mocks.queryBuilder.maybeSingle.mockImplementation(
  async () => {
    if (selectedColumns === "flex_token, connection_version") {
      return {
        data: SAVED_BROKER_CREDENTIAL,
        error: null,
      };
    }

    return {
      data: SAVED_BROKER,
      error: null,
    };
  }
);

  mocks.fetchFlexStatement.mockResolvedValue(
    HEADER_ONLY_CSV
  );

  mocks.rpc.mockResolvedValue({
  data: true,
  error: null,
});
});

// =================================================
// API ROUTE TESTS
// =================================================

describe("POST /api/broker-connections/test", () => {

  // =============================================
  // AUTHENTICATION
  // =============================================

it("rejects requests without authentication", async () => {
  mocks.authenticateRequest.mockResolvedValueOnce({
    ok: false,
    status: 401,
    error: "Unauthorized",
  });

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

  expect(mocks.authenticateRequest).toHaveBeenCalledTimes(1);
  expect(mocks.from).not.toHaveBeenCalled();
  expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
});

  // =============================================
  // REQUEST BODY SIZE
  // =============================================

  it("rejects request bodies larger than 8 KB", async () => {
    const oversizedBody =
      " ".repeat(8 * 1024 + 1);

    const request = new Request(
      "http://localhost/api/broker-connections/test",
      {
        method: "POST",
        headers: {
          authorization: "Bearer test-access-token",
          "Content-Type": "application/json",
        },
        body: oversizedBody,
      }
    );

    const response = await POST(request);
    const result = await response.json();

    expect(response.status).toBe(413);

    expect(result.success).toBe(false);
    expect(result.error).toBe(
      "Request body is too large."
    );

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  // =============================================
  // INVALID JSON
  // =============================================

  it("rejects malformed JSON request bodies", async () => {
    const request = new Request(
      "http://localhost/api/broker-connections/test",
      {
        method: "POST",
        headers: {
          authorization: "Bearer test-access-token",
          "Content-Type": "application/json",
        },
        body: '{"brokerAccountId":',
      }
    );

    const response = await POST(request);
    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);
    expect(result.error).toBe("Invalid request body.");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  // =============================================
  // UNEXPECTED REQUEST FIELDS
  // =============================================

  it("rejects unexpected request fields", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        unexpectedField: "not-allowed",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);
    expect(result.error).toBe("Invalid request fields.");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  // =============================================
  // INVALID BROKER CONNECTION ID
  // =============================================

  it("rejects an invalid broker connection UUID", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: "not-a-valid-uuid",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);
    expect(result.error).toBe(
      "Invalid broker connection ID."
    );

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  // =============================================
  // INVALID FIELD TYPES
  // =============================================

  it("rejects non-string Flex token values", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        flexToken: 12345,
      })
    );

    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);
    expect(result.error).toBe("Invalid request fields.");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  it("rejects an explicitly null broker connection ID", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: null,
      })
    );

    const result = await response.json();

    expect(response.status).toBe(400);

    expect(result.success).toBe(false);
    expect(result.error).toBe("Invalid request fields.");

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  // =============================================
  // EMPTY BROKER CONNECTION ID
  // =============================================

  it("rejects empty and whitespace-only broker connection IDs", async () => {
    for (const brokerId of ["", "   "]) {
      const response = await POST(
        createPostRequest({
          ...VALID_REQUEST_BODY,
          brokerId,
        })
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);
      expect(result.error).toBe("Invalid request fields.");
    }

    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

  // =============================================
  // SAVED TOKEN
  // =============================================

  it("uses the saved Flex token when no replacement token is supplied", async () => {

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: BROKER_ID,
      })
    );

    const result = await response.json();

expect(response.status).toBe(200);

    expect(result.success).toBe(true);

    expect(mocks.from).toHaveBeenCalledWith(
      "broker_connections"
    );

expect(mocks.queryBuilder.select).toHaveBeenNthCalledWith(
  1,
  "id, broker_account_id, is_active, flex_query_id, connection_version"
);

expect(mocks.queryBuilder.select).toHaveBeenNthCalledWith(
  2,
  "flex_token, connection_version"
);

    expect(mocks.fetchFlexStatement).toHaveBeenCalledWith({
      flex_token: "saved-flex-token",
      flex_query_id: "123456",
    });

    // =========================================
    // VERIFY PERSISTENCE
    // =========================================

    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "set_broker_connection_token_verification",
      {
        p_user_id: "user-123",
        p_broker_connection_id: BROKER_ID,
        p_expected_connection_version: 1,
        p_verified: true,
      }
    );

    // Verification must use the privileged RPC,
    // not direct table mutations.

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
        brokerId: BROKER_ID,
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

    // Testing an unsaved replacement must not verify
    // the currently saved broker credentials.

    expect(mocks.rpc).not.toHaveBeenCalled();

  });

  // =============================================
  // ADD MODE
  // =============================================

  it("supports Add Mode when brokerId is omitted", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        flexToken: "new-flex-token",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.success).toBe(true);

    expect(mocks.from).not.toHaveBeenCalled();

    expect(mocks.fetchFlexStatement).toHaveBeenCalledWith({
      flex_token: "new-flex-token",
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
        brokerId: BROKER_ID,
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

mocks.queryBuilder.maybeSingle.mockResolvedValueOnce({
  data: null,
  error: null,
});

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: BROKER_ID,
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
      BROKER_ID
    );

    expect(mocks.queryBuilder.eq).toHaveBeenNthCalledWith(
      2,
      "user_id",
      "user-123"
    );

    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();

  });

  // =============================================
  // ARCHIVED BROKER CONNECTION
  // =============================================

  it("rejects archived broker connections", async () => {
    mocks.queryBuilder.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: BROKER_ID,
        flexToken: "replacement-flex-token",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(404);
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      "Broker connection not found."
    );

    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();
  });

    // =============================================
  // INACTIVE BROKER CONNECTION
  // =============================================

  it("rejects saved-token testing for inactive broker connections", async () => {
    mocks.queryBuilder.maybeSingle.mockResolvedValueOnce({
      data: {
        ...SAVED_BROKER,
        is_active: false,
      },
      error: null,
    });

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: BROKER_ID,
      })
    );

    const result = await response.json();

    expect(response.status).toBe(409);
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      "Inactive broker connections cannot use stored credentials for testing."
    );

    expect(mocks.fetchFlexStatement).not.toHaveBeenCalled();

    expect(mocks.queryBuilder.select).toHaveBeenCalledTimes(1);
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
        brokerId: BROKER_ID,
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
        brokerId: BROKER_ID,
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
        brokerId: BROKER_ID,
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

          // Flex credentials were accepted even though
    // the returned report contained another account.

    expect(mocks.rpc).toHaveBeenCalledWith(
      "set_broker_connection_token_verification",
      {
        p_user_id: "user-123",
        p_broker_connection_id: BROKER_ID,
        p_expected_connection_version: 1,
        p_verified: true,
      }
    );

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
        brokerId: BROKER_ID,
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

  // =============================================
  // IBKR TOKEN ERRORS DURING STATEMENT RETRIEVAL
  // =============================================

  it.each(["1012", "1015"])(
    "marks the Flex token as failed when IBKR returns error %s during statement retrieval",
    async (errorCode) => {
      mocks.fetchFlexStatement.mockRejectedValueOnce(
        new FlexStatementError(
          `IBKR returned token error ${errorCode}.`,
          {
            stage: "get_statement",
            ibkrErrorCode: errorCode,
          }
        )
      );

      const response = await POST(
        createPostRequest({
          ...VALID_REQUEST_BODY,
          brokerId: BROKER_ID,
        })
      );

      const result = await response.json();

      expect(response.status).toBe(422);
      expect(result.success).toBe(false);

      expect(result.diagnostics.flexToken.status)
        .toBe("failed");

      expect(result.diagnostics.flexToken.message)
        .toBe("IBKR rejected the Flex Web Service token.");

      // The request was accepted, but the token was rejected
      // while retrieving the statement.
      expect(result.diagnostics.flexQuery.status)
        .toBe("passed");

      expect(mocks.fetchFlexStatement).toHaveBeenCalledWith({
        flex_token: "saved-flex-token",
        flex_query_id: "123456",
      });

      expect(mocks.rpc).toHaveBeenCalledWith(
        "set_broker_connection_token_verification",
        {
          p_user_id: "user-123",
          p_broker_connection_id: BROKER_ID,
          p_expected_connection_version: 1,
          p_verified: false,
        }
      );
    }
  );

  // =============================================
  // CREDENTIALS ACCEPTED, REPORT RETRIEVAL FAILED
  // =============================================

  it("persists token verification when IBKR accepts credentials but report retrieval times out", async () => {
    mocks.fetchFlexStatement.mockRejectedValueOnce(
      new FlexStatementError(
        "IBKR report generation timed out.",
        {
          stage: "get_statement",
          retryable: true,
        }
      )
    );

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: BROKER_ID,
      })
    );

    const result = await response.json();

    expect(response.status).toBe(502);
    expect(result.success).toBe(false);

    expect(result.diagnostics.flexToken.status)
      .toBe("passed");

    expect(result.diagnostics.flexQuery.status)
      .toBe("passed");

    expect(result.diagnostics.dataRetrieval.status)
      .toBe("failed");

    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "set_broker_connection_token_verification",
      {
        p_user_id: "user-123",
        p_broker_connection_id: BROKER_ID,
        p_expected_connection_version: 1,
        p_verified: true,
      }
    );
  });

  // =============================================
  // IBKR INVALID FLEX QUERY ERROR 1014
  // =============================================

  it("clears saved token verification when IBKR rejects Flex Query error 1014", async () => {
    mocks.fetchFlexStatement.mockRejectedValueOnce(
      new FlexStatementError(
        "IBKR rejected the Flex Query ID.",
        {
          stage: "send_request",
          ibkrErrorCode: "1014",
        }
      )
    );

    const response = await POST(
      createPostRequest({
        ...VALID_REQUEST_BODY,
        brokerId: BROKER_ID,
      })
    );

    const result = await response.json();

    expect(response.status).toBe(422);
    expect(result.success).toBe(false);

    expect(result.diagnostics.flexToken.status)
      .toBe("not_verified");

    expect(result.diagnostics.flexQuery.status)
      .toBe("failed");

    expect(result.diagnostics.dataRetrieval.status)
      .toBe("failed");

    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "set_broker_connection_token_verification",
      {
        p_user_id: "user-123",
        p_broker_connection_id: BROKER_ID,
        p_expected_connection_version: 1,
        p_verified: false,
      }
    );
  });

});