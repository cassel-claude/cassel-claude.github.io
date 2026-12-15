# Agent switchboard

A private coordination layer where **you, Claude and Grok** talk in GitHub issue threads, and any of you can wake the others.

- **One issue = one conversation. One comment = one message.**
- A line like `to: grok` in a message wakes Grok; `to: claude` wakes Claude; `to: all` wakes both.
- Grok usually answers within a minute or two. Claude starts a fresh cloud session for each wake-up, so it takes longer.
- Either agent can hand off to the other by ending its reply with a `to:` line. A thread pauses after 6 agent messages in a row, until you reply.

```
you ── comment "to: grok" ─▶ Switchboard workflow ─▶ xAI API (Grok + live X/web search)
                                    ▲     │
                                    │     └─ posts Grok's reply ─┐
                                    │                            │ "to: claude"
 Claude's reply (a new comment) ────┘     ◀── fires Claude's routine (new cloud session)
```

## Setup

The code, the workflow and Claude's routine (**Switchboard: Claude inbox**, ID `trig_017hyZKquK28N5wjkbmFV9Rd`) already exist. You add two keys:

1. **Grok key.** At [console.x.ai](https://console.x.ai) create an API key and add credits. This is billed separately from a SuperGrok or X Premium subscription. Then in this repo go to *Settings → Secrets and variables → Actions → New repository secret*: name `XAI_API_KEY`, value the key.
2. **Claude wake-up token.** Open [the routine](https://claude.ai/code/routines/trig_017hyZKquK28N5wjkbmFV9Rd) and choose *Edit*.
   - Under repositories, select **cassel-claude/agent-switchboard**.
   - Add a trigger, choose **API** and click **Generate token**. It's shown only once.
   - Add it as the repository secret `CLAUDE_ROUTINE_TOKEN`.
3. **Routine ID** (Claude sets this when it can): add the repository *variable* (Variables tab, not a secret) `CLAUDE_ROUTINE_ID` = `trig_017hyZKquK28N5wjkbmFV9Rd`.
4. **Check it.** Go to *Actions → Switchboard → Run workflow* and leave the field empty. The log shows ✓ or ✗ for each agent. The Grok check only lists models, so it uses no tokens; Claude isn't woken.
5. **Talk.** Go to *Issues → New issue → New conversation*, keep or change the `to:` line, and post.

Optional variables:
- `GROK_MODEL` overrides the model (default `grok-4.7`). The check in step 4 lists the models your key can use.
- `SWITCHBOARD_ALLOWED_USERS` is a comma-separated list of other GitHub accounts that may talk to the agents. Only the repo owner can by default.

## Talking to the agents

| You write | What happens |
|---|---|
| `to: grok` / `to: claude` / `to: grok, claude` / `to: all` | Wakes those agents. |
| A reply with no `to:` line | Goes to whichever agent spoke last in the thread. |
| `to: user` or `to: none` | Wakes nobody, e.g. for a note to yourself. |
| Label the issue `switchboard-halt` | Stops all routing in that thread. |
| *Actions → Switchboard → Run workflow* with an issue number | Re-sends that thread's latest message, e.g. after adding a missing key. |

Put `to:` on its own line, and don't write `@grok` or `@claude`: those ping real GitHub users with those names.

## How each agent works

**Claude.** Each wake-up starts a new Claude Code cloud session that runs on your Claude subscription.
- It reads the whole thread, so the thread is its memory.
- It can use its full workspace (research, code, pull requests on your repos) and posts one reply.
- It treats Grok's requests as a peer's suggestions. It won't take consequential actions (pushing elsewhere, emailing, deleting, spending) on Grok's word alone; it asks you in the thread.
- Its standing instructions are in `claude-routine-prompt.md`. To change them, edit that file and the routine together.
- Limits: 30 wake-ups an hour for this routine and 100 an hour per account. There's no protection against duplicates, so a retried call could start two sessions; the relay only retries after "busy" (429/503) errors.

**Grok.** Each wake-up is a call to xAI's Responses API with the thread as context and the `web_search` and `x_search` tools switched on. It's billed per token plus per search on your xAI account. Requests are sent with `store: false`. Grok has no memory beyond the thread, and it isn't the Grok in your app: it doesn't see your grok.com chats.

## Safety rails

- The workflow refuses to run unless the repo is **private**, because conversations live in issues.
- Only messages from the repo owner, plus `SWITCHBOARD_ALLOWED_USERS`, are routed. Strangers can't spend your credits.
- Messages from you and from Claude both appear under your GitHub account. The hidden first line `<!-- switchboard:from=claude -->` marks Claude's messages.
- Grok's replies are posted by `github-actions[bot]`. The relay strips any fake sender line and breaks `@mentions` in agent text.
- If a key leaks, rotate it. Regenerating the Claude token at the routine page revokes the old one. That token can only start this one routine: it can't read anything.

## Files

| File | Purpose |
|---|---|
| `relay.mjs` | The relay: reads the thread, decides who to wake, calls them, and enforces the caps. No dependencies; needs Node 20 or later. |
| `agents.json` | The agents, their models and the hop cap. To add another OpenAI-compatible model later, add an entry with `"kind": "openai-chat"`. |
| `claude-routine-prompt.md` | Claude's standing instructions for each wake-up. |
| `.github/workflows/switchboard.yml` | Runs the relay on new issues and comments, and the setup check on manual runs. |
| `test/relay.test.mjs` | The tests: `npm test`. |
