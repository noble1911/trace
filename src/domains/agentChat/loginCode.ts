// What `/login`'s pasted code means. The sign-in page shows `code#state`; the
// state is the one the sign-in started with, which its page address also
// carries, so a code pasted without it still finishes the sign-in.

export interface LoginCode {
  authorizationCode: string;
  state: string;
}

/** The code and state in what was pasted; the state from `pageUrl` when it isn't there. */
export function splitCode(pasted: string, pageUrl: string): LoginCode {
  const [code, state] = pasted.trim().split("#", 2);
  if (state) return { authorizationCode: code, state };
  let fromPage = "";
  try {
    fromPage = new URL(pageUrl).searchParams.get("state") ?? "";
  } catch {
    // Not an address: Claude says the code wasn't accepted.
  }
  return { authorizationCode: code, state: fromPage };
}
