import { afterEach, describe, expect, it } from "vitest";
import { setup, toolContext } from "../test/fixtures";
import type { Mailer } from "./mailer";
import { mailTools, TOOL_NAMES } from "./tools";

let current: Mailer | null = null;
afterEach(async () => {
  await current?.dispose();
  current = null;
});

async function tools() {
  const env = await setup({ debounceMs: 60_000 });
  current = env.mailer;
  env.paseo.add("a", { title: "Alice", workspaceId: "w1" });
  env.paseo.add("b", { title: "Bob", workspaceId: "w1" });
  const byName = Object.fromEntries(mailTools(env.mailer).map((tool) => [tool.name, tool]));
  const call = (name: string, input: unknown, agent: string) => byName[name]!.execute(byName[name]!.input.parse(input), toolContext(agent, env.paseo.agents.get(agent)?.title ?? null));
  return { ...env, byName, call };
}

describe("tools", () => {
  it("exposes the documented names", async () => {
    const { byName } = await tools();
    expect(Object.keys(byName)).toEqual(TOOL_NAMES);
  });

  it("runs a full exchange, with the unread count on every result", async () => {
    const { call } = await tools();
    expect((await call("mail_register", { name: "alice" }, "a")).text).toContain("Name: alice");
    await call("mail_register", { name: "bob", roles: ["qa"] }, "b");
    expect((await call("mail_directory", {}, "a")).text).toContain('bob roles: qa — "Bob"');
    const sent = await call("mail_send", { to: "role:qa", subject: "Review", body: "Please" }, "a");
    expect(sent.isError).toBeUndefined();
    expect(sent.text).toMatch(/Sent 1 mail:\n- m_\w+ → bob \(via role:qa\) — use "bob" from now on\n\nUnread: 0$/);
    const listed = await call("mail_list", { unread_only: true }, "b");
    expect(listed.text).toContain("from alice: Review");
    expect(listed.text!.endsWith("Unread: 1")).toBe(true);
    const id = (listed.structuredContent as { mails: { id: string }[] }).mails[0]!.id;
    const read = await call("mail_read", { id }, "b");
    expect(read.text).toContain("Please");
    expect(read.text!.endsWith("Unread: 0")).toBe(true);
    expect((await call("mail_reply", { id, body: "Done" }, "b")).text).toContain("→ alice");
    expect((await call("mail_list", {}, "a")).text).toContain("Re: Review");
  });

  // Wrong: falling back to the typed address when the local recipient has no name.
  it("reports the local recipient name separately from the address in mail_send", async () => {
    const { call } = await tools();
    const input = { to: "agent:b", subject: "s", body: "b" };
    const unnamed = await call("mail_send", input, "a");
    expect(unnamed.structuredContent).toMatchObject({ sent: [{ to: null, via: "agent:b" }] });

    await call("mail_register", { name: "bob" }, "b");
    const named = await call("mail_send", input, "a");
    expect(named.structuredContent).toMatchObject({ sent: [{ to: "bob", via: "agent:b" }] });
  });

  // A Codex spawn_agent child registering its own name renames the lead it runs inside.
  it("warns when a registration replaces the caller's name, and names the old one", async () => {
    const { call } = await tools();
    expect((await call("mail_register", { name: "lead" }, "a")).text).not.toContain("no longer reaches you");
    const renamed = await call("mail_register", { name: "child-review" }, "a");
    expect(renamed.text).toContain("Name: child-review");
    expect(renamed.text).toContain('Your previous name "lead" no longer reaches you');
    expect(renamed.text).toContain('register "lead" again and return your report as your final message');
    expect((await call("mail_register", { roles: ["qa"] }, "a")).text).not.toContain("no longer reaches you");
  });

  it("passes the caller's parent on, so an unknown name is answered with the parent's address", async () => {
    const { byName, paseo } = await tools();
    const context = toolContext("a", "Alice");
    const send = byName.mail_send!;
    const result = await send.execute(send.input.parse({ to: "nobody", subject: "s", body: "b" }), { ...context, agent: { ...context.agent, parentAgentId: paseo.agents.get("b")!.id } });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("This Paseo agent was created by agent:b");
  });

  it("returns refusals as tool errors", async () => {
    const { call } = await tools();
    const result = await call("mail_send", { to: "nobody", subject: "s", body: "b" }, "a");
    expect(result.isError).toBe(true);
    expect(result.text).toContain('no live agent is registered as "nobody"');
  });

  it("refuses to list or read until a name is registered, then shows the same mail", async () => {
    const { call } = await tools();
    await call("mail_register", { name: "alice" }, "a");
    await call("mail_send", { to: "agent:b", subject: "Secret subject", body: "Secret body" }, "a");
    for (const [name, input] of [["mail_list", {}], ["mail_read", { id: "x" }]] as const) {
      const refused = await call(name, input, "b");
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain("mail_register { name }");
      expect(refused.text).toContain("1 unread mail is waiting");
      expect(refused.text).not.toContain("Secret");
      expect(refused.text).toContain("Unread: 1 (you cannot read mail until you register a name");
    }
    await call("mail_register", { roles: ["qa"] }, "b");
    expect((await call("mail_list", {}, "b")).isError).toBe(true);
    await call("mail_register", { name: "bob" }, "b");
    const listed = await call("mail_list", {}, "b");
    expect(listed.text).toContain("from alice: Secret subject");
    expect(listed.text!.endsWith("Unread: 1")).toBe(true);
    const id = (listed.structuredContent as { mails: { id: string }[] }).mails[0]!.id;
    expect((await call("mail_read", { id }, "b")).text).toContain("Secret body");
  });

  it("warns an unnamed sender, and points recipients' names out", async () => {
    const { call } = await tools();
    await call("mail_register", { name: "bob" }, "b");
    const sent = await call("mail_send", { to: "bob", subject: "Hi", body: "x" }, "a");
    expect(sent.text).toContain('use "bob" from now on');
    expect(sent.text).toContain("recipients cannot reply to you by alias until you call mail_register");
    const toId = await call("mail_send", { to: "agent:a", subject: "Hi", body: "x" }, "b");
    expect(toId.text).not.toContain("from now on");
    expect(toId.text).not.toContain("cannot reply to you by alias");
  });

  // a mailed while unregistered, so the reply goes to agent:a; a has registered since. The local
  // reply line keeps its via, as on main. Wrong: a via shown only for typed addresses (a remote rule).
  it("keeps the via on a local reply to a sender who has registered since", async () => {
    const { call } = await tools();
    await call("mail_register", { name: "bob" }, "b");
    await call("mail_send", { to: "bob", subject: "Hi", body: "x" }, "a");
    await call("mail_register", { name: "alice" }, "a");
    const id = ((await call("mail_list", {}, "b")).structuredContent as { mails: { id: string }[] }).mails[0]!.id;
    const replied = await call("mail_reply", { id, body: "Done" }, "b");
    expect(replied.text).toMatch(/^Replied: m_\w+ → alice \(via agent:a\) — use "alice" from now on\n\nUnread: 1$/);
  });

  it("names unregistered senders by title", async () => {
    const { call } = await tools();
    await call("mail_register", { name: "bob" }, "b");
    await call("mail_send", { to: "bob", subject: "Hi", body: "x" }, "a");
    expect((await call("mail_list", {}, "b")).text).toContain('from "Alice" (unregistered): Hi');
  });
});
