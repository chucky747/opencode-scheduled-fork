# Set up opencode-scheduled

This is the executable checklist for an agent. The plugin needs no account, key
or credential and runs no service of its own: it is a panel over OpenCode's
native automation engine.

## What this changes

| Change | Where |
| --- | --- |
| Installs dependencies | `plugins/scheduled/node_modules`, the lockfile unchanged |
| Builds the Desktop bundle | `plugins/scheduled/dist/gui-experimental.cjs` |
| Adds one plugin entry and enables the automation engine | `~/.config/opencode/opencode.jsonc` |
| Uses one directory for task chats | `~/Scheduled` by default, created by the owner or the agent |
| Reloads the app | the running OpenCode Desktop |

The plugin does not patch `app.asar`, start a scheduler or create a project. The
owner registers the Scheduled directory as a project in the app.

## Prerequisites

| Requirement | Check | Expected |
| --- | --- | --- |
| OpenCode Desktop with the GUI plugin API (2.3.2 packages) | **Settings → About** | a compatible Desktop build |
| Bun, fetched by `npx` (Node 20 or newer provides `npx`) | `npx --yes bun --version` | a version prints |
| `experimental.automations` available in the host | the config schema or the app version | the key is accepted |
| A directory for task chats | `Test-Path ~/Scheduled` | create it if missing |

`npx --yes bun` fetches Bun when it is not installed; no global Bun is required.

## 1. Inspect (read-only)

```sh
git -C plugins/scheduled status --porcelain
```

Expected: clean. Read the config for an existing `scheduled` entry, for
`experimental.automations`, and for an existing `directory` option. Ask the owner
which directory should hold task chats if `~/Scheduled` does not suit them; that
is a path choice, not a credential.

## 2. Dry run (no writes)

1. Show the owner the proposed configuration. The engine switch is required; the
   directory is the one the owner chose:

   ```jsonc
   {
     "plugins": [
       { "package": "./plugins/scheduled", "options": { "directory": "~/Scheduled" } }
     ],
     "experimental": { "automations": true }
   }
   ```

   `~`, `%VAR%`, `$VAR` and `${VAR}` are expanded by the plugin's server half.
   Keep any unrelated `experimental` keys.

2. Back up the config:
   `cp ~/.config/opencode/opencode.jsonc ~/.config/opencode/opencode.jsonc.bak`
   (Windows: `Copy-Item`).

3. Install and type-check without loading the plugin:

   ```sh
   cd plugins/scheduled
   npx --yes bun install --frozen-lockfile
   npx --yes bun run typecheck
   ```

Expected: the lockfile is unchanged and the type check exits 0.

## 3. Apply

```sh
npx --yes bun run build
```

Merge the entry and the `experimental.automations: true` key, create the
directory, then reload:

```powershell
& "$env:LOCALAPPDATA\Programs\ai.opencode.desktop\resources\opencode-cli.exe" reload
```

The owner then registers the directory as a project: **Settings → Projects → Add
project**. The plugin names the project **Scheduled** when it creates sessions.

## 4. Verify

```sh
npx --yes bun run build
npx --yes bun test
npx --yes bun run typecheck
```

Expected: all three exit 0. `dist/gui-experimental.cjs` is rebuilt by the first
command.

In the running app:

- **Scheduled** appears in the chat header, the command palette (`Ctrl+Shift+S`)
  and the panel menu.
- A new one-shot task appears in the panel and its own chat opens.
- **Run task** starts the prompt immediately and the button shows the host's busy
  state.

## 5. Roll back

1. Restore the config from the backup and reload.
2. Optionally delete `dist/gui-experimental.cjs` and `node_modules`.

Existing tasks are native automations, not plugin data: removing the plugin
leaves them in the host's automation list. Pause or delete them in the panel
first if they should stop running.

## What this does not do

- It does not run its own scheduler; every job is a native automation.
- It does not create the Scheduled directory or register it as a project.
- It does not enable Swarm. Cross-node targets appear only when Swarm is active.
- It does not prove every panel interaction in the packaged app; the README's
  Limits section names the three interactions not yet exercised there.
