import { REDIRECT_URI } from "@/ipc/mcp";

interface ClientIdFieldProps {
  id: string;
  /** The server that can't register trace itself. */
  host: string;
  value: string;
  onChange: (clientId: string) => void;
}

// Asked for when a server can't register trace itself (`NEEDS_CLIENT_ID`). A wrong ID
// fails on the server's own page and never comes back to trace, so the hint says what
// that looks like.
export function ClientIdField({ id, host, value, onChange }: ClientIdFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>Client ID</label>
      <input id={id} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="hint">
        {host} can't register trace itself. Whoever runs it registers trace once, as a public client
        (no secret) with redirect <code>{REDIRECT_URI}</code>, and gives you its client ID. If your
        browser shows an error instead of a login, the ID is wrong: cancel and try again.
      </span>
    </div>
  );
}
