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
    createOrRestoreBrokerConnection: vi.fn(),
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
    createOrRestoreBrokerConnection:
      mocks.createOrRestoreBrokerConnection,
    BrokerConnectionServiceError:
      mocks.BrokerConnectionServiceError,
  })
);

import { POST } from "./route";

// =============================================
// TEST FIXTURES
// =============================================

const USER_ID = "user-123";

const BROKER_CONNECTION_ID =
  "550e8400-e29b-41d4-a716-446655440000";

const VALID_INPUT = {
  accountAlias: "Primary Account",
  brokerAccountId: "U1234567",
  flexQueryId: "123456789",
  flexToken: "test-flex-token",
  flexTokenActivatedAt: "2026-01-01T00:00:00.000Z",
  flexTokenExpiresAt: "2027-01-01T00:00:00.000Z",
};

// =============================================
// REQUEST HELPERS
// =============================================

function createPostRequest(
  body: unknown = VALID_INPUT
): Request {
  return new Request(
    "http://localhost/api/broker-connections",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer test-access-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );
}

function createPostRequestFromRaw(
  body: string
): Request {
  return new Request(
    "http://localhost/api/broker-connections",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer test-access-token",
        "Content-Type": "application/json",
      },
      body,
    }
  );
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

  mocks.createOrRestoreBrokerConnection.mockResolvedValue(
    BROKER_CONNECTION_ID
  );
});

// =============================================
// POST — CREATE OR RESTORE BROKER CONNECTION
// =============================================

describe("POST /api/broker-connections", () => {
  it("rejects unauthenticated requests", async () => {
    mocks.authenticateRequest.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });

    const response = await POST(
      createPostRequest()
    );

    const result = await response.json();

    expect(response.status).toBe(401);
    expect(result.success).toBe(false);

    expect(
      mocks.createOrRestoreBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(
      createPostRequestFromRaw("{invalid-json")
    );

    const result = await response.json();

    expect(response.status).toBe(400);
    expect(result.success).toBe(false);

    expect(
      mocks.createOrRestoreBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects oversized request bodies", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_INPUT,
        accountAlias: "A".repeat(9000),
      })
    );

    const result = await response.json();

    expect(response.status).toBe(413);
    expect(result.success).toBe(false);

    expect(
      mocks.createOrRestoreBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it.each([
    null,
    [],
    "invalid",
    123,
  ])(
    "rejects a request body that is not a JSON object",
    async (body) => {
      const response = await POST(
        createPostRequest(body)
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);

      expect(
        mocks.createOrRestoreBrokerConnection
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects unexpected request fields", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_INPUT,
        userId: "another-user",
      })
    );

    const result = await response.json();

    expect(response.status).toBe(400);
    expect(result.success).toBe(false);

    expect(
      mocks.createOrRestoreBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects a missing account alias", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_INPUT,
        accountAlias: "",
      })
    );

    expect(response.status).toBe(400);

    expect(
      mocks.createOrRestoreBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("rejects a missing broker account ID", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_INPUT,
        brokerAccountId: "",
      })
    );

    expect(response.status).toBe(400);

    expect(
      mocks.createOrRestoreBrokerConnection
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
      const response = await POST(
        createPostRequest({
          ...VALID_INPUT,
          flexQueryId,
        })
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);

      expect(
        mocks.createOrRestoreBrokerConnection
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects a missing Flex token", async () => {
    const response = await POST(
      createPostRequest({
        ...VALID_INPUT,
        flexToken: "",
      })
    );

    expect(response.status).toBe(400);

    expect(
      mocks.createOrRestoreBrokerConnection
    ).not.toHaveBeenCalled();
  });

  it("creates or restores a broker connection with valid input", async () => {
    const response = await POST(
      createPostRequest()
    );

    const result = await response.json();

    expect(response.status).toBe(200);

    expect(result).toEqual({
      success: true,
      brokerConnectionId: BROKER_CONNECTION_ID,
    });

    expect(
      mocks.createOrRestoreBrokerConnection
    ).toHaveBeenCalledWith(
      USER_ID,
{
  accountAlias: "Primary Account",
  brokerAccountId: "U1234567",
  flexQueryId: "123456789",
  flexToken: "test-flex-token",
  flexTokenActivatedAt: "2026-01-01T00:00:00.000Z",
  flexTokenExpiresAt: "2027-01-01T00:00:00.000Z",
}
    );
  });

  it("maps broker connection service errors to their HTTP status", async () => {
    mocks.createOrRestoreBrokerConnection.mockRejectedValueOnce(
      new mocks.BrokerConnectionServiceError(
        "This broker account is already connected.",
        409
      )
    );

    const response = await POST(
      createPostRequest()
    );

    const result = await response.json();

    expect(response.status).toBe(409);

    expect(result).toEqual({
      success: false,
      error: "This broker account is already connected.",
    });
  });

  it("does not expose unexpected internal errors", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      mocks.createOrRestoreBrokerConnection.mockRejectedValueOnce(
        new Error("Sensitive internal database detail")
      );

      const response = await POST(
        createPostRequest()
      );

      const result = await response.json();

      expect(response.status).toBe(500);

      expect(result).toEqual({
        success: false,
        error: "Unable to save the broker connection.",
      });

      expect(
        JSON.stringify(result)
      ).not.toContain(
        "Sensitive internal database detail"
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});