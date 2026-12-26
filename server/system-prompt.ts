/**
 * The rule added to the system prompt of every new agent (docs/adrs/2026-11-10-system-prompt-note.md,
 * docs/adrs/2026-12-26-register-only-to-use-mail.md).
 * Edit the wording here; keep it to four or five lines, and keep NOTE matching it. Only the prompt enforces it: the plugin
 * cannot block direct sends between agents.
 */
export const MAIL_NOTE = [
  "Paseo Mail is installed: you have a mailbox. Register a name with mail_register before you send or read mail. If your task is read-only or says not to message other agents, do not register unless mail arrives for you; return your report in your final message instead of mailing it. An agent with no name or role can be mailed only as agent:<its id>, which is how a parent reaches a child it just created; prefer a name once you know it.",
  "You MUST use mail_send (and mail_reply to answer) for all non-urgent communication with other agents. When the work is tracked in a kata issue, the issue thread is the record: put results, questions and decisions in a kata comment, and mail only the issue ref and what you need from the recipient.",
  "You MUST NOT interrupt another agent with a direct prompt (send_agent_prompt or similar) unless it is urgent: the agent is about to do something harmful, or your work is blocked right now and cannot wait for its next turn.",
  "Read your mail (mail_list, mail_read) when you are nudged about it or a tool result shows Unread: N. Mail can be read only after registering, so if you have no name yet, register first, even in a read-only task.",
  "A subagent started inside your session (Codex spawn_agent, Claude's Agent tool) shares your mailbox and name: if you are one, do not call mail_register and do not mail the agent that started you; return your report as your final message.",
].join("\n");

/** Every copy of the note, of any version, with the blank line before it: its first line, two more, the "Read your mail" line, and the subagent line if present. */
const NOTE = /(\n\n)?Paseo Mail is installed: you have a mailbox\.[^\n]*(?:\n[^\n]*){2}\nRead your mail \(mail_list, mail_read\)[^\n]*(?:\nA subagent started inside your session [^\n]*)?/g;

/**
 * Appends the note to an existing system prompt, keeping the rest of that prompt as it is. If the
 * prompt already has notes, from this or an earlier version, the first is replaced in place and
 * the others are removed: a schedule passes on the prompt of the agent that created it. Returns
 * null when the prompt cannot be handled safely (not a string).
 */
export function withMailNote(prompt: unknown): string | null {
  if (prompt === undefined || prompt === null || prompt === "") return MAIL_NOTE;
  if (typeof prompt !== "string") return null;
  let found = false;
  const replaced = prompt.replace(NOTE, (_note, gap = "") => {
    if (found) return "";
    found = true;
    return gap + MAIL_NOTE;
  });
  return found ? replaced : `${prompt}\n\n${MAIL_NOTE}`;
}
