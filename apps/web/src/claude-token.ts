// Finding a Claude subscription token on a terminal's screen, so the owner can keep it with one press instead of
// selecting it by hand. `claude setup-token` prints it on a line of its own, and breaks it where the screen ends.

const START = /sk-ant-oat[\w-]*$/;
const MORE = /^[\w-]+$/;

/** The token shown in these screen lines, or null. A token cut across lines is put back together. */
export function tokenIn(lines: readonly string[]): string | null {
  for (let row = lines.length - 1; row >= 0; row--) {
    const first = START.exec(lines[row]!.trim());
    if (!first || first.index !== 0) continue;
    let token = first[0];
    // The lines that follow are part of it for as long as they hold nothing but what a token is made of.
    for (let next = row + 1; next < lines.length && MORE.test(lines[next]!.trim()); next++) token += lines[next]!.trim();
    if (isClaudeToken(token)) return token;
  }
  return null;
}

/** Whether text has the shape of a Claude subscription token. Spaces and line breaks from copying are forgiven. */
export const isClaudeToken = (text: string): boolean => /^sk-ant-oat[\w-]{40,}$/.test(text.replace(/\s+/g, ""));
