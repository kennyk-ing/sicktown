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
    elevated: false,
  };

  const elevationSnapshot = {
    expiresAt: "2026-12-19T05:30:00.000Z",
  };

  it("matches the database audit actions", () => {
    expectTypeOf<AuditEntry["action"]>().toEqualTypeOf<AuditAction>();
  });

  it("accepts enabling elevation with a reason", () => {
    const entry = {
      ...base,
      action: "elevationEnabled",
      targetId: base.actorId,
      reason: "Technical support",
      newValue: elevationSnapshot,
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts disabling elevation without a reason", () => {
    const entry = {
      ...base,
      action: "elevationDisabled",
      targetId: base.actorId,
      elevated: true,
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts a league role change", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      previousValue: { leagueRole: "scorekeeper" },
      newValue: { leagueRole: "tournamentDirector" },
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts assigning a first league role", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      previousValue: { leagueRole: null },
      newValue: { leagueRole: "scorekeeper" },
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts removing a league role", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      previousValue: { leagueRole: "scorekeeper" },
      newValue: { leagueRole: null },
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts account suspension with a reason", () => {
    const entry = {
      ...base,
      action: "accountSuspended",
      reason: "Compromised account",
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it.each([
    "accountRestored",
    "sessionsRevoked",
  ])("accepts %s without a reason", (action) => {
    const entry = { ...base, action };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("rejects unknown actions", () => {
    const entry = { ...base, action: "unknownAction" };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it.each([
    {
      action: "elevationEnabled",
      targetId: base.actorId,
      newValue: elevationSnapshot,
    },
    {
      action: "accountSuspended",
      targetId: base.targetId,
    },
  ])("requires a reason for $action", (data) => {
    const entry = { ...base, ...data };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects unexpected properties", () => {
    const entry = {
      ...base,
      action: "sessionsRevoked",
      password: "sensitive-information",
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects unexpected snapshot properties", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      previousValue: { leagueRole: null },
      newValue: {
        leagueRole: "scorekeeper",
        email: "private@example.test",
      },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it.each([
    {
      action: "elevationEnabled",
      elevated: false,
      reason: "Technical support",
      newValue: elevationSnapshot,
    },
    {
      action: "elevationDisabled",
      elevated: true,
    },
  ])("rejects $action targeting another user", (data) => {
    const entry = { ...base, ...data };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects enabling elevation when already elevated", () => {
    const entry = {
      ...base,
      action: "elevationEnabled",
      targetId: base.actorId,
      elevated: true,
      reason: "Technical support",
      newValue: elevationSnapshot,
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects disabling elevation when not elevated", () => {
    const entry = {
      ...base,
      action: "elevationDisabled",
      targetId: base.actorId,
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("requires a reason for elevated self-assignment", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      targetId: base.actorId,
      elevated: true,
      previousValue: { leagueRole: null },
      newValue: { leagueRole: "leagueAdmin" },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("accepts elevated self-assignment with a reason", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      targetId: base.actorId,
      elevated: true,
      previousValue: { leagueRole: null },
      newValue: { leagueRole: "leagueAdmin" },
      reason: "Taking over league administration",
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts ordinary self-demotion without a reason", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      targetId: base.actorId,
      previousValue: { leagueRole: "leagueAdmin" },
      newValue: { leagueRole: null },
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it("accepts elevated changes to another user's role without a reason", () => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      elevated: true,
      previousValue: { leagueRole: null },
      newValue: { leagueRole: "scorekeeper" },
    };

    expect(auditEntrySchema.parse(entry)).toEqual(entry);
  });

  it.each([
    null,
    "scorekeeper",
    "tournamentDirector",
    "leagueAdmin",
  ])("rejects an unchanged league role of %s", (leagueRole) => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      previousValue: { leagueRole },
      newValue: { leagueRole },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it.each([
    "admin",
    "user",
    "unknown",
  ])("rejects %s as a league role", (leagueRole) => {
    const entry = {
      ...base,
      action: "leagueRoleChanged",
      previousValue: { leagueRole: null },
      newValue: { leagueRole },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("requires an expiration when enabling elevation", () => {
    const entry = {
      ...base,
      action: "elevationEnabled",
      targetId: base.actorId,
      reason: "Technical support",
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects an invalid elevation expiration", () => {
    const entry = {
      ...base,
      action: "elevationEnabled",
      targetId: base.actorId,
      reason: "Technical support",
      newValue: { expiresAt: "tomorrow" },
    };

    expect(auditEntrySchema.safeParse(entry).success).toBe(false);
  });
});
