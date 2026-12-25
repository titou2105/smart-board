import { unstable_rethrow } from "next/navigation";

/**
 * Runs a server action from the browser. When the network is down the call itself rejects: without this,
 * the whole page would be replaced by an error page. It becomes a plain failure that the screen can show.
 */
export async function attempt<R, F>(action: () => Promise<R>, failure: F): Promise<R | F> {
  try {
    return await action();
  } catch (error) {
    // A redirect asked by the action also arrives as a rejection: let Next.js handle it.
    unstable_rethrow(error);
    return failure;
  }
}
