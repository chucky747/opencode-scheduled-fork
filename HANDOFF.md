# Scheduled — handoff

Last updated: 2026-11-28. Component `plugins/scheduled`: the **Scheduled** GUI
plugin for OpenCode Desktop (version 0.1.0). Product documentation is
`README.md`; the code map is `docs/ARCHITECTURE.md`.

## What it is

A docked **Scheduled** side panel for OpenCode Desktop. A task is a saved prompt
plus a schedule (once, every N minutes/hours/days, or a cron expression) kept in
OpenCode's own `experimental.automations` engine. The plugin runs no scheduler
and patches nothing in the app; it lists each connected server's tasks, creates
and manages their chats, and keeps a local history of runs.

## Current state

- The working tree carries uncommitted work: the task-row actions menu with
  Delete, the spinner that turns only while a task is actually running, the panel
  opening scoped to the current chat, the conservative delete rule with the
  child-run chat cascade, and the documentation in this file and
  `docs/ARCHITECTURE.md`. `dist/gui-experimental.cjs` is rebuilt from `src/` and
  is the file the app loads; rebuild after any change under `src/`.
- Delete removes a chat only when the plugin's `owned` store record names that
  exact session. The old "Scheduled folder and same title" fallback is gone: a
  same-titled user chat is kept, and the confirmation names the chat that stays.
- Deleting a **new child each run** task cascades with confirmation to the run
  chats the engine named `ses_<automation id>_<run>`, found by listing the task's
  directory; a run chat still reported running is kept.
- The running spinner reads the engine's `data.session.status` for the run chat,
  so a child run counts in a chat this window never opened. Without an engine
  status and without synced busy times, a recent run start is shown as
  `<task>: run status unknown`, never as idle. A shared chat busy with the user's
  own turn still does not spin.
- Registration: one side panel (`main`, side region, width 560), one
  `session.panel` menu item (`open`, whose `keybind` is the plugin's own
  `<id>.open` command), commands `chats`, `open` (`mod+shift+s`) and `create`
  (`/schedule`), and two slots, `session.header` and `session.location.menu`.
  There is no Settings page.
- Built against the `@opencode/plugin` and `@opencode/client` 2.3.2 packages
  (`package.json`); the packaged app available for checks is Desktop 2.4.2.

## Verified locally

These ran on the current files with the headless test harness, which loads the
built bundle with stand-in host components. It is not a run of the packaged app.

| Check | Command | Result |
| --- | --- | --- |
| Types | `npx --yes bun run typecheck` | exit 0 |
| Tests | `npx --yes bun test` | 73 pass, 0 fail, 325 `expect()` calls; before the delete/spinner change the same suite was 67 pass, 0 fail, 305 calls, and the five new harness assertions failed against the old bundle |
| Build | `npx --yes bun run build` | exit 0 |
| Bundle syntax | `node --check dist/gui-experimental.cjs` | exit 0 |
| Bundle identity | SHA-256 of `dist/gui-experimental.cjs` | before `8DC52A0F53DAE7926C88E1698909E9F109224C7BC62CD91F1273ABA4D3B85C28`, after `10D1F92E21FE81821FD932DC68561FE3E65C1BFDBBF1B35E87F37BFE2A4934E9` |

## Not verified in the packaged app

Implemented and covered by the local tests, but not exercised in the running
app: deleting a task from its row menu, the spinner turning only while a task
runs, and the **This session** switch starting on. In Desktop 2.4.2 no
keyboard-only route was found that opens this plugin's panel, so those controls
could not be reached for a check. That is a limit of what was observed, not a
task for the owner; treat the three as "implemented, locally tested, not
observed" until a route exists.

## Open work, in order

1. Look at the behaviours above in the packaged app once a keyboard or
   accessibility route to the panel exists: deleting a task from its row menu
   (including the child-run cascade), the spinner reading the engine status, and
   the **This session** switch starting on.
2. The memory note `docs/memory/scheduled-spinner-only-while-running.md` still
   describes the old source (synced busy times only). It needs a
   memory-curator update to name `data.session.status` and the unknown state. Do
   not hand-edit it.
3. The stated build target (2.3.2 plugin packages) is older than the app used for
   the checks (Desktop 2.4.2). Read the 2.4.2 GUI plugin API before widening any
   support statement. The engine's run-chat naming rule (`ses_<automation id>_<run>`,
   `ses_aut_` prefix) is repeated in `src/gui.tsx` from `@opencode/schema` 2.3.2
   because the GUI bundle may not import that package; re-check it if the target
   moves.
4. `docs/monorepo-surfaces.md` still records this component as having no
   `HANDOFF.md`; it has one. Build owns that table.

## Rerun the checks

```powershell
npx --yes bun run typecheck
npx --yes bun test
npx --yes bun run build
npx --yes bun test
node --check dist/gui-experimental.cjs
```

Run the tests before and after the build; the count above is from both runs.
None of these needs the packaged app.
