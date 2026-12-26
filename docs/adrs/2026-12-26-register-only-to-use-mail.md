# The mail rule asks for a name only when mail is used

Status: Accepted

## Context

`2026-11-10-system-prompt-note.md` tells every new agent to claim a name first. Agents on
read-only tasks obey it, and Codex's auto-review rejects the call as an unauthorized state
change (kata paseo-mail#4mnb). A subagent started inside an agent's session (Codex
`spawn_agent`, Claude's Agent tool) obeys it too, and renames the agent it runs in (kata
paseo-mail#1ncj).

A changed note also meets prompts that hold an earlier one. Paseo copies the prompt of the
agent that creates a schedule into that schedule, and runs `agent.create.before` again for each
agent the schedule starts. Appending would give those agents both rules, which contradict.

## Decision

- This supersedes the "claim a name first" and "already contains the rule" parts of
  `2026-11-10-system-prompt-note.md`, and the `MAIL_NOTE` "register first" bullet of
  `2026-11-10-alias-required-to-read.md`. The rest of both stands.
- `MAIL_NOTE` says to register before sending or reading mail. In a task that is read-only or
  says not to message other agents, the agent does not register and returns its report in its
  final message.
- The exception is mail that arrives for such an agent: it registers then, because
  `mail_list` and `mail_read` still refuse an agent with no name.
- The note tells a subagent started inside an agent's session not to register, and to return its
  report as its final message. `mail_register` still accepts the call, and warns when it replaces
  a name.
- If the prompt already holds notes, from this or an earlier version, the first is replaced in
  place and the others are removed.

## Consequences

- An agent that has registered neither a name nor a role can be mailed only as `agent:<id>` and is not in
  `mail_directory`. The note says that a parent reaches a new child that way.
- An auto-review can still reject the registration of a read-only agent that was sent mail.
- An agent that is already running keeps the note it was created with.
