import { describe, expect, it, vi } from "vitest";
import { AuthRequiredError, TaskSourceError } from "@/core/task-repository";
import { buildSampleProposals } from "@/mocks/proposals";
import { readSupabaseConfig, readSupabaseUserConfig } from "@/lib/tasks/supabase-table";
import { createSupabaseProposalRepository, fromProposalRow, toProposalRow } from "./supabase-repository";

const NOW = new Date("2026-12-14T09:00:00.000Z");
const samples = () => buildSampleProposals("2026-12-14", "fr", NOW);
const userEnv = { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" };
const OWNER = "11111111-2222-3333-4444-555555555555";

/** A fake fetch answering each call in turn with the given JSON bodies. */
function fakeFetch(...bodies: unknown[]) {
  const queue = [...bodies];
  return vi.fn(async () => new Response(JSON.stringify(queue.shift() ?? []), { status: 200 }));
}

function call(fetchFn: ReturnType<typeof vi.fn>, index: number) {
  const [url, init] = fetchFn.mock.calls[index] as unknown as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined };
}

const userRepository = (fetchFn: typeof fetch, token = "user-jwt") =>
  createSupabaseProposalRepository(readSupabaseUserConfig(userEnv, async () => token), fetchFn);

describe("proposal rows", () => {
  it("round-trips a proposal, dates back in the app's format", () => {
    const proposal = samples()[0];
    const row = { ...toProposalRow(proposal), origin_received_at: proposal.origin.receivedAt.replace("Z", "+00:00") };
    expect(fromProposalRow(row)).toEqual(proposal);
  });
});

describe("createSupabaseProposalRepository (US-7.5)", () => {
  it("lists the waiting proposals as the signed-in user, oldest email first", async () => {
    const fetchFn = fakeFetch(samples().map(toProposalRow));
    const listed = await userRepository(fetchFn).list();
    expect(listed.map((p) => p.id)).toEqual(["mail-m08", "mail-m06", "mail-m04", "mail-m03", "mail-m01"]);
    const { url, headers } = call(fetchFn, 0);
    expect(url).toContain("/rest/v1/proposals?select=");
    expect(url).toContain("handled_at=is.null");
    expect(headers.Authorization).toBe("Bearer user-jwt");
  });

  it("refuses rows that break the proposal rules", async () => {
    const broken = { ...toProposalRow(samples()[0]), origin_url: "javascript:alert(1)" };
    await expect(userRepository(fakeFetch([broken])).list()).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("marks a proposal as handled instead of deleting it, and refuses an unknown id", async () => {
    const fetchFn = fakeFetch([{ id: "mail-m03" }], []);
    const repository = userRepository(fetchFn);
    await repository.remove("mail-m03");
    const { url, init, body, headers } = call(fetchFn, 0);
    expect(init.method).toBe("PATCH");
    expect(url).toContain("id=eq.mail-m03&handled_at=is.null");
    expect(typeof body.handled_at).toBe("string");
    expect(headers.Prefer).toBe("return=representation");
    // Already handled (second click, another tab): nothing matches.
    await expect(repository.remove("mail-m03")).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("puts a rejected proposal back in the inbox, and refuses one still waiting (US-19.2)", async () => {
    const fetchFn = fakeFetch([{ id: "mail-m03" }], []);
    const repository = userRepository(fetchFn);
    await repository.restore("mail-m03");
    const { url, init, body } = call(fetchFn, 0);
    expect(init.method).toBe("PATCH");
    expect(url).toContain("id=eq.mail-m03&handled_at=not.is.null");
    expect(body).toEqual({ handled_at: null });
    await expect(repository.restore("mail-m03")).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("adds only the new proposals, then remembers the emails analysed", async () => {
    const fetchFn = fakeFetch([{ id: "mail-m01" }, { id: "mail-m03" }], []);
    const added = await userRepository(fetchFn).add(samples(), ["m01", "m02", "m01"]);
    expect(added).toBe(2); // the database skipped the three already there
    const proposals = call(fetchFn, 0);
    expect(proposals.url).toBe("https://demo.supabase.co/rest/v1/proposals?on_conflict=user_id,id&select=id");
    expect(proposals.headers.Prefer).toBe("resolution=ignore-duplicates,return=representation");
    expect(proposals.body).toHaveLength(5);
    expect(proposals.body[0]).not.toHaveProperty("user_id"); // auth.uid() fills it
    const scanned = call(fetchFn, 1);
    expect(scanned.url).toBe("https://demo.supabase.co/rest/v1/scanned_mails?on_conflict=user_id,mail_id");
    expect(scanned.body).toEqual([{ mail_id: "m01" }, { mail_id: "m02" }]);
  });

  it("only remembers the emails when the scan proposed nothing, and does nothing for nothing", async () => {
    const fetchFn = fakeFetch([]);
    expect(await userRepository(fetchFn).add([], ["m05"])).toBe(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(call(fetchFn, 0).url).toContain("/scanned_mails");
    const idle = fakeFetch();
    expect(await userRepository(idle).add([])).toBe(0);
    expect(idle).not.toHaveBeenCalled();
  });

  it("never saves a broken proposal", async () => {
    const fetchFn = fakeFetch();
    const broken = { ...samples()[0], title: " " };
    await expect(userRepository(fetchFn).add([broken], ["m01"])).rejects.toBeInstanceOf(TaskSourceError);
    expect(fetchFn).not.toHaveBeenCalled(); // nor the emails, so the next scan tries them again
  });

  it("reads the most recent analysed emails", async () => {
    const fetchFn = fakeFetch([{ mail_id: "m02" }, { mail_id: "m01" }]);
    expect(await userRepository(fetchFn).scannedMailIds()).toEqual(["m02", "m01"]);
    expect(call(fetchFn, 0).url).toBe("https://demo.supabase.co/rest/v1/scanned_mails?select=mail_id&order=scanned_at.desc&limit=500");
  });

  it("asks to sign in when nobody is signed in", async () => {
    const fetchFn = fakeFetch();
    const repository = createSupabaseProposalRepository(readSupabaseUserConfig(userEnv, async () => undefined), fetchFn);
    await expect(repository.list()).rejects.toBeInstanceOf(AuthRequiredError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("pins every call to the owner with the secret key (scripts, daily scan)", async () => {
    const ownerEnv = { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_test", SUPABASE_OWNER_ID: OWNER };
    const fetchFn = fakeFetch([], [{ id: "mail-m01" }], []);
    const repository = createSupabaseProposalRepository(readSupabaseConfig(ownerEnv), fetchFn);
    await repository.list();
    expect(call(fetchFn, 0).url).toContain(`&user_id=eq.${OWNER}`);
    await repository.add([samples()[0]], ["m01"]);
    expect(call(fetchFn, 1).body[0].user_id).toBe(OWNER);
    expect(call(fetchFn, 2).body).toEqual([{ mail_id: "m01", user_id: OWNER }]);
  });
});
