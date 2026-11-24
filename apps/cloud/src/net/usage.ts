// Counts the tokens of a model reply as it streams through the worker, for the budget.
export type Usage = {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null;
  /** OpenAI counts cached input inside input_tokens and says how much of it was cached here. */
  input_tokens_details?: { cached_tokens?: number | null } | null;
};

/** Cache reads are re-sent context at a tenth of the price. They are left out so a budget means new work. */
export const countTokens = (u: Usage): number =>
  Math.max(0, (u.input_tokens ?? 0) - (u.input_tokens_details?.cached_tokens ?? 0)) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0);

/** Feeds on a text/event-stream body. `total` is right once the stream ends. */
export class UsageMeter {
  #buffer = "";
  #usage: Usage = {};

  push(text: string): void {
    this.#buffer += text;
    let end: number;
    while ((end = this.#buffer.indexOf("\n")) >= 0) {
      this.#line(this.#buffer.slice(0, end).trimEnd());
      this.#buffer = this.#buffer.slice(end + 1);
    }
  }

  get total(): number {
    return countTokens(this.#usage);
  }

  #line(line: string): void {
    if (!line.startsWith("data:") || !line.includes('"usage"')) return;
    try {
      // Anthropic reports usage on the message or the event. OpenAI reports it on the response, when it completes.
      const event = JSON.parse(line.slice(5)) as { message?: { usage?: Usage }; response?: { usage?: Usage }; usage?: Usage };
      this.#merge(event.message?.usage ?? event.response?.usage ?? event.usage);
    } catch {
      // A broken line is skipped. The stream itself is passed on untouched.
    }
  }

  // message_start carries the input side. message_delta carries the running output count.
  #merge(u: Usage | undefined): void {
    if (!u) return;
    for (const key of ["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"] as const) {
      const value = u[key];
      if (typeof value === "number") this.#usage[key] = Math.max(this.#usage[key] ?? 0, value);
    }
    const cached = u.input_tokens_details?.cached_tokens;
    if (typeof cached === "number") this.#usage.input_tokens_details = { cached_tokens: Math.max(this.#usage.input_tokens_details?.cached_tokens ?? 0, cached) };
  }
}

export function usageOfJson(body: string): number {
  try {
    const parsed = JSON.parse(body) as { usage?: Usage };
    return parsed.usage ? countTokens(parsed.usage) : 0;
  } catch {
    return 0;
  }
}
