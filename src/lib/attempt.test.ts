import { describe, expect, it } from "vitest";
import { attempt } from "./attempt";

describe("attempt", () => {
  it("returns what the action answers", async () => {
    expect(await attempt(async () => ({ ok: true }), { ok: false })).toEqual({ ok: true });
  });

  it("turns a rejected call (no network) into the given failure", async () => {
    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await attempt(offline, { ok: false })).toEqual({ ok: false });
  });
});
