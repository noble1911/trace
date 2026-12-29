/**
 * When a locked app asks by itself, rather than waiting for its button: each time it comes
 * into sight, except back from its own prompt. Some Androids draw that over the app as
 * another screen, so cancelling it would otherwise only bring it up again.
 */
export function promptOnReturn() {
  let wasAsking = false;
  return {
    /** The app went out of sight, with its prompt up or not. */
    hidden(isAsking: boolean): void {
      wasAsking = isAsking;
    },
    /** It's in sight. Whether to ask. */
    shown(): boolean {
      const asks = !wasAsking;
      wasAsking = false;
      return asks;
    },
  };
}
