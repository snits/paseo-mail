import { describe, expect, it } from "vitest";
import { MAIL_NOTE, withMailNote } from "./system-prompt";

const NO_INTERRUPT =
  "You MUST NOT interrupt another agent with a direct prompt (send_agent_prompt or similar) unless it is urgent: the agent is about to do something harmful, or your work is blocked right now and cannot wait for its next turn.";

/** Notes that shipped before, as stored in the prompts of existing agents and schedules. */
const EARLIER_NOTES = {
  "0.1.0": [
    "Paseo Mail is installed: you have a mailbox. First claim a name with mail_register so other agents can reach you.",
    "You MUST use mail_send (and mail_reply to answer) for all non-urgent communication with other agents: updates, results, questions, handoffs, FYIs.",
    NO_INTERRUPT,
    "Read your mail (mail_list, mail_read) when you are nudged about it or a tool result shows Unread: N.",
  ].join("\n"),
  "0.3.0": [
    "Paseo Mail is installed: you have a mailbox. First claim a name with mail_register: you can read your mail only after registering and it lets other agents reach you. Prefer a name over agent:<id> once you know it (a parent can mail a fresh child as agent:<its id>).",
    "You MUST use mail_send (and mail_reply to answer) for all non-urgent communication with other agents. When the work is tracked in a kata issue, the issue thread is the record: put results, questions and decisions in a kata comment, and mail only the issue ref and what you need from the recipient.",
    NO_INTERRUPT,
    "Read your mail (mail_list, mail_read) when you are nudged about it or a tool result shows Unread: N; if you have not registered yet, register first.",
  ].join("\n"),
};

describe("withMailNote", () => {
  it("is a short rule naming the tools", () => {
    expect(MAIL_NOTE.split("\n").length).toBeGreaterThanOrEqual(4);
    expect(MAIL_NOTE.split("\n").length).toBeLessThanOrEqual(5);
    for (const word of ["mail_register", "mail_send", "mail_reply", "Unread: N", "MUST NOT", "send_agent_prompt", "only after registering", "prefer a name", "kata comment", "issue thread is the record", "shares your mailbox and name", "return your report as your final message"]) expect(MAIL_NOTE).toContain(word);
  });

  // Codex's auto-review rejects mail_register in a read-only task (paseo-mail#4mnb).
  it("asks for a name only when mail is used, and not in a read-only task", () => {
    const lines = MAIL_NOTE.split("\n");
    expect(MAIL_NOTE).not.toContain("First claim a name");
    expect(lines[0]).toContain("Register a name with mail_register before you send or read mail.");
    expect(lines[0]).toContain("If your task is read-only or says not to message other agents, do not register unless mail arrives for you");
    expect(lines[0]).toContain("return your report in your final message");
    expect(lines[0]).toContain("only as agent:<its id>");
    // Reading needs a name, so mail sent to agent:<id> is the one case where a read-only agent registers.
    expect(lines[3]).toContain("register first, even in a read-only task");
  });

  it("keeps an existing prompt and appends the note once", () => {
    const existing = "You are a reviewer.\nBe brief.  \n";
    const once = withMailNote(existing)!;
    expect(once.startsWith(existing)).toBe(true);
    expect(once.endsWith(MAIL_NOTE)).toBe(true);
    expect(withMailNote(once)).toBe(once);
    expect(once.split(MAIL_NOTE).length - 1).toBe(1);
  });

  // A schedule stores its creator's prompt, note included, and passes it to every agent it starts.
  it.each(Object.entries(EARLIER_NOTES))("replaces the note from %s in place", (_version, earlier) => {
    expect(withMailNote(`Before.\n\n${earlier}\n\nAfter.`)).toBe(`Before.\n\n${MAIL_NOTE}\n\nAfter.`);
    expect(withMailNote(earlier)).toBe(MAIL_NOTE);
  });

  // Appending to a prompt that held an older note left two in it.
  it("leaves one note, at the first one's place, when the prompt holds several", () => {
    const [first, second] = [EARLIER_NOTES["0.1.0"], EARLIER_NOTES["0.3.0"]];
    expect(withMailNote(`Before.\n\n${first}\n\nBetween.\n\n${second}\n\nAfter.`)).toBe(`Before.\n\n${MAIL_NOTE}\n\nBetween.\n\nAfter.`);
    expect(withMailNote(`${first}\n\n${second}`)).toBe(MAIL_NOTE);
    expect(withMailNote(`Before.\n\n${second}\n\n${MAIL_NOTE}`)).toBe(`Before.\n\n${MAIL_NOTE}`);
  });

  it("uses the note alone when there is no prompt", () => {
    expect(withMailNote(undefined)).toBe(MAIL_NOTE);
    expect(withMailNote(null)).toBe(MAIL_NOTE);
    expect(withMailNote("")).toBe(MAIL_NOTE);
  });

  it("gives up on a prompt that is not a string", () => {
    expect(withMailNote(42)).toBeNull();
    expect(withMailNote({ text: "x" })).toBeNull();
  });
});
