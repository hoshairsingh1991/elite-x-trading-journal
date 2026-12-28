import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// ============================================================
// MOCKS
// ============================================================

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
    updateBrokerConnectionTokenValidity: vi.fn(),
    BrokerConnectionServiceError:
      MockBrokerConnectionServiceError,
  };
});

vi.mock(
  "@/lib/server/auth/authenticateRequest",
  () => ({
    authenticateRequest: mocks.authenticateRequest,
  })
);

vi.mock(
  "@/lib/server/brokers/brokerConnectionService",
  () => ({
    updateBrokerConnectionTokenValidity:
      mocks.updateBrokerConnectionTokenValidity,
    BrokerConnectionServiceError:
      mocks.BrokerConnectionServiceError,
  })
);

import { PATCH } from "./route";

// ============================================================
// TEST FIXTURES
// ============================================================

const USER_ID = "user-123";

const BROKER_ID =
  "550e8400-e29b-41d4-a716-446655440000";

const VALID_INPUT = {
  expectedFlexTokenActivatedAt:
    "2025-01-01T00:00:00.000Z",
  expectedFlexTokenExpiresAt:
    "2026-01-01T00:00:00.000Z",
  flexTokenActivatedAt:
    "2026-01-01T00:00:00.000Z",
  flexTokenExpiresAt:
    "2027-01-01T00:00:00.000Z",
};

// ============================================================
// REQUEST HELPERS
// ============================================================

function createPatchRequest(
  body: unknown = VALID_INPUT
): Request {
  return new Request(
    `http://localhost/api/broker-connections/${BROKER_ID}/token-validity`,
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
    `http://localhost/api/broker-connections/${BROKER_ID}/token-validity`,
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

function createContext(brokerId = BROKER_ID) {
  return {
    params: Promise.resolve({
      brokerId,
    }),
  };
}

// ============================================================
// TEST SETUP
// ============================================================

beforeEach(() => {
  vi.clearAllMocks();

  mocks.authenticateRequest.mockResolvedValue({
    ok: true,
    userId: USER_ID,
  });

  mocks.updateBrokerConnectionTokenValidity.mockResolvedValue(
    undefined
  );
});

// ============================================================
// PATCH — TOKEN VALIDITY
// ============================================================

describe(
  "PATCH /api/broker-connections/[brokerId]/token-validity",
  () => {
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
        mocks.updateBrokerConnectionTokenValidity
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
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("rejects malformed JSON", async () => {
      const response = await PATCH(
        createPatchRequestFromRaw("{invalid-json"),
        createContext()
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("rejects oversized request bodies", async () => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          extra: "A".repeat(9000),
        }),
        createContext()
      );

      expect(response.status).toBe(413);

      expect(
        mocks.updateBrokerConnectionTokenValidity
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
        const response = await PATCH(
          createPatchRequest(body),
          createContext()
        );

        const result = await response.json();

        expect(response.status).toBe(400);
        expect(result.success).toBe(false);

        expect(
          mocks.updateBrokerConnectionTokenValidity
        ).not.toHaveBeenCalled();
      }
    );

    it("rejects unexpected request fields", async () => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          userId: "another-user",
        }),
        createContext()
      );

      const result = await response.json();

      expect(response.status).toBe(400);
      expect(result.success).toBe(false);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("rejects missing validity fields", async () => {
      const response = await PATCH(
        createPatchRequest({
          flexTokenActivatedAt:
            VALID_INPUT.flexTokenActivatedAt,
          flexTokenExpiresAt:
            VALID_INPUT.flexTokenExpiresAt,
        }),
        createContext()
      );

      expect(response.status).toBe(400);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it.each([
      {
        label: "expected activation",
        field: "expectedFlexTokenActivatedAt",
      },
      {
        label: "expected expiration",
        field: "expectedFlexTokenExpiresAt",
      },
      {
        label: "new activation",
        field: "flexTokenActivatedAt",
      },
      {
        label: "new expiration",
        field: "flexTokenExpiresAt",
      },
    ])(
      "rejects an invalid $label timestamp",
      async ({ field }) => {
        const response = await PATCH(
          createPatchRequest({
            ...VALID_INPUT,
            [field]: "not-a-valid-timestamp",
          }),
          createContext()
        );

        expect(response.status).toBe(400);

        expect(
          mocks.updateBrokerConnectionTokenValidity
        ).not.toHaveBeenCalled();
      }
    );

    it("rejects mismatched expected validity dates", async () => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          expectedFlexTokenExpiresAt: null,
        }),
        createContext()
      );

      expect(response.status).toBe(400);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("rejects mismatched new validity dates", async () => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          flexTokenExpiresAt: null,
        }),
        createContext()
      );

      expect(response.status).toBe(400);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("rejects an expected expiration before activation", async () => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          expectedFlexTokenActivatedAt:
            "2026-01-01T00:00:00.000Z",
          expectedFlexTokenExpiresAt:
            "2025-01-01T00:00:00.000Z",
        }),
        createContext()
      );

      expect(response.status).toBe(400);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("rejects a new expiration before activation", async () => {
      const response = await PATCH(
        createPatchRequest({
          ...VALID_INPUT,
          flexTokenActivatedAt:
            "2027-01-01T00:00:00.000Z",
          flexTokenExpiresAt:
            "2026-01-01T00:00:00.000Z",
        }),
        createContext()
      );

      expect(response.status).toBe(400);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).not.toHaveBeenCalled();
    });

    it("updates validity dates with expected values", async () => {
      const response = await PATCH(
        createPatchRequest(),
        createContext()
      );

      const result = await response.json();

      expect(response.status).toBe(200);

      expect(result).toEqual({
        success: true,
      });

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).toHaveBeenCalledWith(
        USER_ID,
        BROKER_ID,
        {
          expectedFlexTokenActivatedAt:
            "2025-01-01T00:00:00.000Z",
          expectedFlexTokenExpiresAt:
            "2026-01-01T00:00:00.000Z",
          flexTokenActivatedAt:
            "2026-01-01T00:00:00.000Z",
          flexTokenExpiresAt:
            "2027-01-01T00:00:00.000Z",
        }
      );
    });

    it("allows clearing validity dates when expected values match", async () => {
      const response = await PATCH(
        createPatchRequest({
          expectedFlexTokenActivatedAt:
            "2025-01-01T00:00:00.000Z",
          expectedFlexTokenExpiresAt:
            "2026-01-01T00:00:00.000Z",
          flexTokenActivatedAt: null,
          flexTokenExpiresAt: null,
        }),
        createContext()
      );

      expect(response.status).toBe(200);

      expect(
        mocks.updateBrokerConnectionTokenValidity
      ).toHaveBeenCalledWith(
        USER_ID,
        BROKER_ID,
        {
          expectedFlexTokenActivatedAt:
            "2025-01-01T00:00:00.000Z",
          expectedFlexTokenExpiresAt:
            "2026-01-01T00:00:00.000Z",
          flexTokenActivatedAt: null,
          flexTokenExpiresAt: null,
        }
      );
    });

    it("maps stale-update conflicts to HTTP 409", async () => {
      mocks.updateBrokerConnectionTokenValidity.mockRejectedValueOnce(
        new mocks.BrokerConnectionServiceError(
          "Broker connection has changed. Refresh and try again.",
          409
        )
      );

      const response = await PATCH(
        createPatchRequest(),
        createContext()
      );

      const result = await response.json();

      expect(response.status).toBe(409);

      expect(result).toEqual({
        success: false,
        error:
          "Broker connection has changed. Refresh and try again.",
      });
    });

    it("maps missing broker connections to HTTP 404", async () => {
      mocks.updateBrokerConnectionTokenValidity.mockRejectedValueOnce(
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

    it("does not expose unexpected internal errors", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      try {
        mocks.updateBrokerConnectionTokenValidity.mockRejectedValueOnce(
          new Error("Sensitive internal database detail")
        );

        const response = await PATCH(
          createPatchRequest(),
          createContext()
        );

        const result = await response.json();

        expect(response.status).toBe(500);

        expect(result).toEqual({
          success: false,
          error:
            "Unable to update token validity information.",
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
  }
);