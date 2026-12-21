/** Price in dollars per million tokens (input, output), to print what an API run cost. Thinking counts as output. */
export const API_PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** Dollars spent for these tokens, or null when the model's price is unknown. */
export function apiCost(model: string, input: number, output: number): number | null {
  const price = API_PRICES[model];
  return price ? (input * price.input + output * price.output) / 1_000_000 : null;
}
