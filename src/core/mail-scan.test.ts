import { describe, expect, it } from "vitest";
import { isScanStale, scanDateLabel } from "./mail-scan";

describe("isScanStale (US-17.3)", () => {
  const scannedAt = "2026-12-27T05:00:00.000Z";
  it("warns only beyond 36 hours", () => {
    expect(isScanStale(scannedAt, new Date("2026-12-28T05:15:00.000Z"))).toBe(false);
    expect(isScanStale(scannedAt, new Date("2026-12-28T17:00:00.000Z"))).toBe(false); // exactly 36 h
    expect(isScanStale(scannedAt, new Date("2026-12-28T17:00:01.000Z"))).toBe(true);
  });
});

describe("scanDateLabel (US-17.3)", () => {
  it("gives Paris time, in winter and in summer", () => {
    expect(scanDateLabel("2026-12-28T05:03:00.000Z", "fr")).toMatch(/^lundi 28 décembre.*06:03$/);
    expect(scanDateLabel("2026-07-14T04:03:00.000Z", "fr")).toMatch(/^mardi 14 juillet.*06:03$/);
    expect(scanDateLabel("2026-12-28T05:03:00.000Z", "en")).toMatch(/^Monday, December 28.*06:03\sAM$/);
  });

  it("changes day with Paris, not with UTC", () => {
    expect(scanDateLabel("2026-12-28T23:30:00.000Z", "fr")).toMatch(/^mardi 29 décembre.*00:30$/);
  });
});
