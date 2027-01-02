import { describe, expect, expectTypeOf, it } from "vitest";
import type { AuditAction } from "#/db/schema";
import {
  type AuditEntry,
  auditEntrySchema,
  auditReasonSchema,
} from "./schemas";

describe("auditReasonSchema", () => {
  it("accepts and trims a reason", () => {
    expect(auditReasonSchema.parse("  Technical support  ")).toBe(
      "Technical support",
    );
  });

  it("accepts exactly 500 characters", () => {
    const reason = "a".repeat(500);

    expect(auditReasonSchema.parse(reason)).toBe(reason);
  });

  it.each([
    "",
    "   ",
    "\t\n",
    "a".repeat(501),
    null,
    undefined,
  ])("rejects invalid reasons: %s", (reason) => {
    expect(auditReasonSchema.safeParse(reason).success).toBe(false);
  });
});

describe("auditEntrySchema", () => {
  const base = {
    actorId: "actor",
    targetId: "target",
  };

  const roleChange = {
    ...base,
    action: "roleChanged",
    previousValue: { role: "user" },
    newValue: { role: "scorekeeper" },
  };

  it("matches the database audit actions", () => {
    expectTypeOf<AuditEntry["action"]>().toEqualTypeOf<AuditAction>();
  });

  it("accepts a role change without a reason", () => {
    expect(auditEntrySchema.parse(roleChange)).toEqual(roleChange);
  });

  it("accepts account suspension with a reason", () => {
    const entry = {
      ...base,
      action: "accountSuspended",
      reason: "Compromised account",
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts account restoration without a reason", () => {
    const entry = { ...base, action: "accountRestored" };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("requires a reason for account suspension", () => {
    const entry = {
      ...base,
      action: "accountSuspended",
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  describe.each(["playerBanned", "playerReinstated"])("%s", (action) => {
    const entry = {
      action,
      actorId: "actor",
      targetPlayerId: "01900000-0000-7000-8000-000000000001",
      reason: "League decision",
    };

    it("accepts a player without an account", () => {
      expect(auditEntrySchema.parse(entry)).toEqual(entry);
    });

    it.each([
      { reason: undefined },
      { targetPlayerId: undefined },
      { targetPlayerId: "invalid" },
      { targetId: "account" },
    ])("rejects invalid fields %o", (fields) => {
      expect(auditEntrySchema.safeParse({ ...entry, ...fields }).success).toBe(
        false,
      );
    });
  });

  it("rejects unknown actions", () => {
    const entry = { ...base, action: "unknownAction" };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects unexpected properties", () => {
    const entry = {
      ...base,
      action: "accountRestored",
      password: "sensitive-information",
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects unexpected snapshot properties", () => {
    const entry = {
      ...roleChange,
      newValue: {
        role: "scorekeeper",
        email: "private@example.test",
      },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects unchanged roles", () => {
    const entry = {
      ...roleChange,
      newValue: roleChange.previousValue,
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it.each([
    null,
    "unknown",
  ])("rejects an invalid role in a snapshot: %s", (role) => {
    const entry = {
      ...roleChange,
      newValue: { role },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });
});
