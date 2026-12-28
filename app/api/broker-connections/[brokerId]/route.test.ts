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
  class MockBrokerConnectionServiceError extends Error {
    constructor(
      message: string,
      public readonly status: number
    ) {
      super(message);
      this.name = "BrokerConnectionServiceError";
    }
  }

  return {
    authenticateRequest: vi.fn(),
    updateBrokerConnection: vi.fn(),
    archiveBrokerConnection: vi.fn(),
    BrokerConnectionServiceError:
      MockBrokerConnectionServiceError,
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
  "@/lib/server/brokers/brokerConnectionService",
  () => ({
    updateBrokerConnection:
      mocks.updateBrokerConnection,
    archiveBrokerConnection:
      mocks.archiveBrokerConnection,
    BrokerConnectionServiceError:
      mocks.BrokerConnectionServiceError,
  })
);

import { PATCH, DELETE } from "./route";

// =============================================
// TEST FIXTURES
// =============================================

const BROKER_ID =
  "550e8400-e29b-41d4-a716-446655440000";

const USER_ID = "user-123";

const VALID_INPUT = {
  accountAlias: "Primary Account",
  flexQueryId: "123456789",
};

// =============================================
// REQUEST HELPERS
// =============================================

function createPatchRequest(
  body: unknown = VALID_INPUT
): Request {
  return new Request(
    `http://localhost/api/broker-connections/${BROKER_ID}`,
    {
      method: "PATCH",
      headers: {
        Authorization: "Bearer test-access-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );
}

function createPatchRequestFromRaw(
  body: string
): Request {
  return new Request(
    `http://localhost/api/broker-connections/${BROKER_ID}`,
    {
      method: "PATCH",
      headers: {
        Authorization: "Bearer test-access-token",
        "Content-Type": "application/json",
      },
      body,
    }
  );
}

function createDeleteRequest(): Request {
  return new Request(
    `http://localhost/api/broker-connections/${BROKER_ID}`,
    {
      method: "DELETE",
      headers: {
        Authorization: "Bearer test-access-token",
      },
    }
  );
}

function createContext(brokerId = BROKER_ID) {
  return {
    params: Promise.resolve({
      brokerId,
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

  mocks.updateBrokerConnection.mockResolvedValue(2);

  mocks.archiveBrokerConnection.mockResolvedValue(3);
});

// =============================================
// PATCH — EDIT BROKER CONNECTION
// =============================================

describe("PATCH /api/broker-connections/[brokerId]", () => {
  it("rejects unauthenticated requests", async () => {
    mocks.authenticateRequest.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });

    const response = await PATCH(
      createPatchRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(401);
    expect(result.success).toBe(false);

    expect(
      mocks.updateBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid broker IDs", async () => {
    const response = await PATCH(
      createPatchRequest(),
      createContext("invalid-id")
    );

    const result = await response.json();

    expect(response.status).toBe(400);
    expect(result.success).toBe(false);

    expect(
      mocks.updateBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await PATCH(
      createPatchRequestFromRaw("{invalid-json"),
      createContext()
    );

    expect(response.status).toBe(400);

    expect(
      mocks.updateBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects oversized request bodies", async () => {
    const response = await PATCH(
      createPatchRequest({
        accountAlias: "A".repeat(9000),
        flexQueryId: "123456",
      }),
      createContext()
    );

    expect(response.status).toBe(413);

    expect(
      mocks.updateBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects unexpected request fields", async () => {
    const response = await PATCH(
      createPatchRequest({
        ...VALID_INPUT,
        brokerAccountId: "unauthorized-change",
      }),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(400);
    expect(result.success).toBe(false);

    expect(
      mocks.updateBrokerConnection
    ).not.toHaveBeenCalled();
  });

it("rejects expected validity dates when validity updates are disabled", async () => {
  const response = await PATCH(
    createPatchRequest({
      ...VALID_INPUT,
      expectedFlexTokenActivatedAt: null,
      expectedFlexTokenExpiresAt: null,
    }),
    createContext()
  );

  const result = await response.json();

  expect(response.status).toBe(400);
  expect(result.success).toBe(false);

  expect(
    mocks.updateBrokerConnection
  ).not.toHaveBeenCalled();
});

  it.each([
    {
      label: "contains letters",
      flexQueryId: "123abc",
    },
    {
      label: "contains special characters",
      flexQueryId: "123-456",
    },
    {
      label: "exceeds 32 digits",
      flexQueryId: "1".repeat(33),
    },
    {
      label: "is empty",
      flexQueryId: "",
    },
  ])(
    "rejects a Flex Query ID that $label",
    async ({ flexQueryId }) => {
      const response = await PATCH(
        createPatchRequest({
          accountAlias: "Primary Account",
          flexQueryId,
        }),
        createContext()
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);

      expect(
        mocks.updateBrokerConnection
      ).not.toHaveBeenCalled();
    }
  );

  it("updates a broker connection without replacing its token", async () => {
    const response = await PATCH(
      createPatchRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(200);

    expect(result).toEqual({
      success: true,
      connectionVersion: 2,
    });

    expect(
      mocks.updateBrokerConnection
    ).toHaveBeenCalledWith(
      USER_ID,
      BROKER_ID,
{
  accountAlias: "Primary Account",
  flexQueryId: "123456789",
  flexToken: undefined,
  expectedFlexTokenActivatedAt: null,
  expectedFlexTokenExpiresAt: null,
  updateTokenValidity: false,
  flexTokenActivatedAt: null,
  flexTokenExpiresAt: null,
}
    );
  });

  it("trims and passes a replacement Flex token", async () => {
    const response = await PATCH(
createPatchRequest({
  ...VALID_INPUT,
  flexToken: "  replacement-token  ",
  expectedFlexTokenActivatedAt:
    "2025-01-01T00:00:00.000Z",
  expectedFlexTokenExpiresAt:
    "2026-01-01T00:00:00.000Z",
  updateTokenValidity: true,
  flexTokenActivatedAt:
    "2026-01-01T00:00:00.000Z",
  flexTokenExpiresAt:
    "2027-01-01T00:00:00.000Z",
}),
      createContext()
    );

    expect(response.status).toBe(200);

expect(
  mocks.updateBrokerConnection
).toHaveBeenCalledWith(
  USER_ID,
  BROKER_ID,
  {
    accountAlias: "Primary Account",
    flexQueryId: "123456789",
    flexToken: "replacement-token",
    expectedFlexTokenActivatedAt:
      "2025-01-01T00:00:00.000Z",
    expectedFlexTokenExpiresAt:
      "2026-01-01T00:00:00.000Z",
    updateTokenValidity: true,
    flexTokenActivatedAt:
      "2026-01-01T00:00:00.000Z",
    flexTokenExpiresAt:
      "2027-01-01T00:00:00.000Z",
  }
);
  });

  it.each([
    {
      label: "is not a string",
      flexToken: 12345,
    },
    {
      label: "exceeds 256 characters",
      flexToken: "T".repeat(257),
    },
    {
      label: "contains a control character",
      flexToken: "bad\u0000token",
    },
  ])(
    "rejects a Flex token that $label",
    async ({ flexToken }) => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          flexToken,
        }),
        createContext()
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);

      expect(
        mocks.updateBrokerConnection
      ).not.toHaveBeenCalled();
    }
  );

  it("maps broker connection service errors to their HTTP status", async () => {
    mocks.updateBrokerConnection.mockRejectedValueOnce(
      new mocks.BrokerConnectionServiceError(
        "Broker connection was not found.",
        404
      )
    );

    const response = await PATCH(
      createPatchRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(404);

    expect(result).toEqual({
      success: false,
      error: "Broker connection was not found.",
    });
  });

it("maps stale validity-date conflicts to HTTP 409", async () => {
  mocks.updateBrokerConnection.mockRejectedValueOnce(
    new mocks.BrokerConnectionServiceError(
      "Broker connection has changed. Refresh and try again.",
      409
    )
  );

  const response = await PATCH(
    createPatchRequest({
      ...VALID_INPUT,
      expectedFlexTokenActivatedAt:
        "2025-01-01T00:00:00.000Z",
      expectedFlexTokenExpiresAt:
        "2026-01-01T00:00:00.000Z",
      updateTokenValidity: true,
      flexTokenActivatedAt:
        "2026-01-01T00:00:00.000Z",
      flexTokenExpiresAt:
        "2027-01-01T00:00:00.000Z",
    }),
    createContext()
  );

  const result = await response.json();

  expect(response.status).toBe(409);

  expect(result).toEqual({
    success: false,
    error: "Broker connection has changed. Refresh and try again.",
  });
});

  it("does not expose unexpected internal errors", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mocks.updateBrokerConnection.mockRejectedValueOnce(
      new Error("Sensitive internal database detail")
    );

    const response = await PATCH(
      createPatchRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(500);

    expect(
      JSON.stringify(result)
    ).not.toContain(
      "Sensitive internal database detail"
    );

    consoleError.mockRestore();
  });
});

// =============================================
// DELETE — ARCHIVE BROKER CONNECTION
// =============================================

describe("DELETE /api/broker-connections/[brokerId]", () => {
  it("rejects unauthenticated requests", async () => {
    mocks.authenticateRequest.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });

    const response = await DELETE(
      createDeleteRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(401);
    expect(result.success).toBe(false);

    expect(
      mocks.archiveBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid broker IDs", async () => {
    const response = await DELETE(
      createDeleteRequest(),
      createContext("invalid-id")
    );

    const result = await response.json();

    expect(response.status).toBe(400);
    expect(result.success).toBe(false);

    expect(
      mocks.archiveBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("archives the authenticated user's broker connection", async () => {
    const response = await DELETE(
      createDeleteRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(200);

    expect(result).toEqual({
      success: true,
      archived: true,
      connectionVersion: 3,
    });

    expect(
      mocks.archiveBrokerConnection
    ).toHaveBeenCalledWith(
      USER_ID,
      BROKER_ID
    );
  });

  it("maps archive service errors to their HTTP status", async () => {
    mocks.archiveBrokerConnection.mockRejectedValueOnce(
      new mocks.BrokerConnectionServiceError(
        "Broker connection was not found.",
        404
      )
    );

    const response = await DELETE(
      createDeleteRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(404);

    expect(result).toEqual({
      success: false,
      error: "Broker connection was not found.",
    });
  });

  it("does not expose unexpected internal archive errors", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mocks.archiveBrokerConnection.mockRejectedValueOnce(
      new Error("Sensitive internal database detail")
    );

    const response = await DELETE(
      createDeleteRequest(),
      createContext()
    );

    const result = await response.json();

    expect(response.status).toBe(500);

    expect(
      JSON.stringify(result)
    ).not.toContain(
      "Sensitive internal database detail"
    );

    consoleError.mockRestore();
  });
});