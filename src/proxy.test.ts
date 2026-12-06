import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The matcher is a regular expression on the path: pages go through the proxy (language, sign-in),
// files the phone fetches to install the app must not (US-5.3), or they would be sent to /login.
// Read from the source: Next.js wants it as a literal in proxy.ts, and importing the proxy in a test
// pulls in next-intl's middleware, which does not load outside Next.js.
const source = readFileSync(new URL("./proxy.ts", import.meta.url), "utf8");
const matcher = JSON.parse(source.match(/matcher:\s*("(?:[^"\\]|\\.)*")/)![1]) as string;
const runsProxy = (path: string) => new RegExp(`^${matcher}$`).test(path);

describe("proxy matcher", () => {
  it("runs on pages", () => {
    expect(runsProxy("/")).toBe(true);
    expect(runsProxy("/login")).toBe(true);
  });

  it("skips the manifest and the home screen icons", () => {
    expect(runsProxy("/manifest.webmanifest")).toBe(false);
    expect(runsProxy("/icon/192")).toBe(false);
    expect(runsProxy("/icon/512")).toBe(false);
    expect(runsProxy("/apple-icon")).toBe(false);
  });

  it("still protects paths that only start like an icon", () => {
    expect(runsProxy("/apple-icon-x")).toBe(true);
    expect(runsProxy("/icon/x")).toBe(true);
  });

  it("skips API routes", () => {
    expect(runsProxy("/api/auth/confirm")).toBe(false);
  });
});
