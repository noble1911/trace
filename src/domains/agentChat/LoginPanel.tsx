import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/app/toast";
import { BusyLabel } from "@/components/BusyLabel";
import { Modal } from "@/components/Modal";
import { Segmented } from "@/components/Segmented";
import { Spinner } from "@/components/Spinner";
import {
  type ClaudeAccount,
  type ClaudeSignIn,
  claudeOAuthCode,
  claudeSignIn,
  claudeSignInDone,
} from "@/ipc/chatControl";
import { splitCode } from "./loginCode";

type Kind = "claudeAi" | "console";

const KINDS: { value: Kind; label: string }[] = [
  { value: "claudeAi", label: "Claude account" },
  { value: "console", label: "Anthropic Console" },
];

interface LoginPanelProps {
  workspaceId: string;
  running: boolean;
  onClose: () => void;
}

// `/login` in the chat: Claude Code's own sign-in, as the terminal's `/login`
// does it, through the running agent. The browser page finishes it by itself
// (it redirects to Claude's own listener), or shows a code to paste here, for
// when that redirect can't arrive. The login is Claude Code's, for every session
// on this computer; sandboxes get theirs from Integrations → Vercel.
export function LoginPanel({ workspaceId, running, onClose }: LoginPanelProps) {
  const [kind, setKind] = useState<Kind>("claudeAi");
  const [started, setStarted] = useState<ClaudeSignIn | null>(null);
  const [starting, setStarting] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [code, setCode] = useState("");
  const [account, setAccount] = useState<ClaudeAccount | null>(null);
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    []
  );
  // Each sign-in ends once: a pasted code and the wait for it both answer.
  const attempt = useRef(0);

  const finished = (which: number) => (who: ClaudeAccount) => {
    if (!open.current || which !== attempt.current) return;
    attempt.current += 1;
    setAccount(who);
    toast.success(who.email ? `Signed in as ${who.email}.` : "Signed in.");
  };
  const failed = (which: number) => (e: unknown) => {
    if (!open.current || which !== attempt.current) return;
    attempt.current += 1;
    toast.error(`Couldn't sign in: ${String(e)}`);
    setStarted(null);
    setPasting(false);
    setCode("");
  };

  const start = async () => {
    setStarting(true);
    const which = ++attempt.current;
    try {
      const pages = await claudeSignIn(workspaceId, kind === "claudeAi");
      setStarted(pages);
      await openUrl(pages.automaticUrl);
      // Answers once the browser's redirect (or a pasted code) finishes it.
      claudeSignInDone(workspaceId).then(finished(which), failed(which));
    } catch (e) {
      failed(which)(e);
    } finally {
      setStarting(false);
    }
  };
  const pasteInstead = () => {
    if (!started) return;
    setPasting(true);
    void openUrl(started.manualUrl);
  };
  // A code that isn't taken leaves the box to try again; if it ended the
  // sign-in, the wait above says so.
  const sendCode = () => {
    if (!started || !code.trim()) return;
    const { authorizationCode, state } = splitCode(code, started.manualUrl);
    claudeOAuthCode(workspaceId, authorizationCode, state).then(finished(attempt.current), (e) =>
      toast.error(String(e))
    );
  };

  const body = () => {
    if (!running) {
      return (
        <div className="ib-empty">The agent isn't running. Start it to sign in from here.</div>
      );
    }
    if (account) {
      const who = [account.email, account.organization].filter(Boolean).join(" · ");
      return <div className="ac-login-note">Signed in{who ? ` as ${who}` : ""}.</div>;
    }
    if (!started) {
      return (
        <>
          <div className="ac-login-note">
            Sign Claude Code in on this computer. Every session here uses the login.
          </div>
          <Segmented label="Account" value={kind} options={KINDS} onChange={setKind} />
        </>
      );
    }
    return (
      <>
        <div className="ac-login-wait">
          <Spinner size={14} /> Finish signing in in your browser.
        </div>
        {pasting ? (
          <div className="field">
            <label htmlFor="login-code">The code the page shows</label>
            <input
              id="login-code"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendCode()}
            />
          </div>
        ) : (
          <button type="button" className="link-btn" onClick={pasteInstead}>
            Didn't work? Get a code to paste instead
          </button>
        )}
      </>
    );
  };

  const footer =
    !running || account ? (
      <button type="button" className="btn" onClick={onClose}>
        Close
      </button>
    ) : started ? (
      pasting && (
        <button type="button" className="btn primary" disabled={!code.trim()} onClick={sendCode}>
          Sign in
        </button>
      )
    ) : (
      <button type="button" className="btn primary" disabled={starting} onClick={start}>
        <BusyLabel busy={starting} idle="Sign in…" working="Opening…" />
      </button>
    );
  return (
    <Modal title="Log in to Claude" onClose={onClose} footer={footer || undefined}>
      {body()}
    </Modal>
  );
}
