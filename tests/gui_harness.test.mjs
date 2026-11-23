// Header navigation and manager rendering harness for the real Scheduled bundle.
//
// The Desktop never mounts GUI plugins headlessly, so this test loads
// `dist/gui-experimental.cjs` into a happy-dom window with a stub host. Run it
// with the plugin's own runner: `npx --yes bun test`.
//
// Standalone: happy-dom is this plugin's own exact-pinned devDependency
// ("happy-dom": "21.0.4", the same version the sibling voice harness uses), so
// the suite runs with only plugins/scheduled/node_modules present. No path is
// resolved from another plugin's install.
import { afterEach, describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(here, "..")
const require = createRequire(import.meta.url)
const happyDomEntry = require.resolve("happy-dom")
const { Window } = await import(pathToFileURL(happyDomEntry).href)
const solid = require("solid-js/dist/solid.cjs")
// The DOM renderer must use the same reactive runtime as the bundle, not
// Solid's server default under Bun.
const solidMain = require.resolve("solid-js")
require.cache[solidMain] ??= { id: solidMain, filename: solidMain, loaded: true, exports: solid }
const solidWeb = require("solid-js/web/dist/web.cjs")
const bundleFile = resolve(projectRoot, "dist/gui-experimental.cjs")
const bundle = readFileSync(bundleFile, "utf8")

const DOM_GLOBALS = [
  "document", "navigator", "location", "history", "localStorage", "sessionStorage",
  "Node", "Element", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLSelectElement",
  "HTMLTextAreaElement", "SVGElement", "MathMLElement", "DocumentFragment", "Event", "CustomEvent",
  "MouseEvent", "KeyboardEvent", "InputEvent", "FocusEvent", "MutationObserver", "ResizeObserver",
  "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "DOMParser", "XMLSerializer",
]

function installDom() {
  const window = new Window({ url: "http://localhost/" })
  Object.defineProperty(globalThis, "window", { value: window, configurable: true, writable: true })
  for (const name of DOM_GLOBALS) {
    const value = window[name]
    if (value !== undefined) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  }
  Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true, writable: true })
  return window
}

function el(tag, attributes = {}, ...children) {
  const node = globalThis.document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue
    if (name === "style" && typeof value === "object") {
      for (const [property, setting] of Object.entries(value)) node.style.setProperty(property, String(setting))
    } else if (name === "class") node.className = String(value)
    else node.setAttribute(name, value === true ? "" : String(value))
  }
  for (const child of children.flat()) {
    const value = typeof child === "function" ? child() : child
    if (value === undefined || value === null) continue
    if (typeof value === "string" || typeof value === "number") node.appendChild(document.createTextNode(String(value)))
    else if (Array.isArray(value)) node.appendChild(el("span", {}, ...value))
    else if (value?.nodeType) node.appendChild(value)
  }
  return node
}

// Latest props of each stub Select, by label, so tests can drive host selects.
const selectProps = new Map()

function ui() {
  return {
    Icon: props => el("span", { "data-icon": props.name }),
    Button(props) {
      const node = el("button", { type: "button", "data-variant": props.variant ?? "neutral" }, props.children)
      node.disabled = Boolean(props.disabled || props.busy)
      if (props.onClick) node.addEventListener("click", event => { if (!node.disabled) props.onClick(event) })
      return node
    },
    IconButton(props) {
      const node = el("button", { type: "button" })
      solid.createEffect(() => {
        node.setAttribute("aria-label", props.label)
        node.setAttribute("data-icon", props.icon)
      })
      if (props.onClick) node.addEventListener("click", props.onClick)
      return node
    },
    Tooltip: props => el("span", {}, props.children),
    Menu: props => el("span", { "aria-label": props.label }, ...(props.items ?? []).map(item => el("button", {}, item.label))),
    MenuItem: props => el("button", { role: "menuitem" }, props.label),
    MenuSeparator: () => el("hr"),
    MenuGroup: props => el("div", {}, props.children),
    MenuSub: props => el("div", {}, props.children),
    Loader: () => el("span", { role: "progressbar" }),
    Dialog: props => el("div", { role: "dialog", "aria-label": props.title }, el("h1", {}, props.title), props.children),
    Switch: props => el("button", { role: "switch", "aria-label": props.label, "aria-checked": String(Boolean(props.checked)) }),
    TextInput: props => el("input", { "aria-label": props.label, value: props.value }),
    Select: props => { selectProps.set(props.label, props); return el("select", { "aria-label": props.label }) },
    Keybind: props => el("span", {}, (props.keys ?? []).join("+")),
    Markdown: props => el("div", { "data-host-renderer": "markdown" }, props.text),
    Code: props => el("pre", { "data-host-renderer": "code" }, props.content),
    SettingsLayout: props => el("section", {}, props.title, props.children),
    SettingsSection: props => el("section", {}, props.title, props.children),
    SettingsRow: props => el("div", {}, props.title, props.children),
  }
}

function row(id, name, options = {}) {
  const lastRunAt = options.lastRunAt
  return {
    id,
    name,
    server: "sidecar",
    projectID: "project-1",
    sessionID: options.sessionID ?? "ses_this",
    directory: "C:/Scheduled",
    trigger: { type: "cron", cron: "0 9 * * *" },
    tz: "UTC",
    action: { type: "prompt", prompt: options.prompt ?? "", to: { session: options.target ?? "ses_this" } },
    status: options.status ?? "active",
    runCount: lastRunAt ? 1 : 0,
    ...(lastRunAt ? { lastRunAt, lastOutcome: "fired" } : {}),
    time: { created: 1, updated: lastRunAt ?? 1 },
  }
}

function createHarness(options = {}) {
  const window = installDom()
  window.document.body.innerHTML = ""
  const writes = []
  const toasts = []
  const tabs = []
  const layouts = []
  const selections = []
  const confirmations = []
  const notifications = []
  const registrations = { slots: [], menuItems: [], panels: [], commands: [] }
  const commands = {}
  const getters = []
  const mounts = []
  let selectionAnswer = options.selection
  let confirmationAnswer = false

  function mount(render) {
    const container = el("div")
    window.document.body.appendChild(container)
    mounts.push(solidWeb.render(render, container))
    return container
  }

  const state = {
    value: { seen: "{}", history: JSON.stringify(options.history ?? {}), owned: "{}" },
    update(receiver) {
      const draft = structuredClone(this.value)
      receiver(draft)
      this.value = draft
      writes.push(structuredClone(draft))
    },
  }

  const hostGui = {
    Plugin: { define: value => value },
    Store: { global: () => ({ __declaration: true }) },
    Ipc: { define: value => value },
    Command: { kind: "command" },
    MenuItem: { kind: "menu-item" },
    Panel: { kind: "panel" },
    Slot: { kind: "slot" },
    Contract: { define: id => ({ id }) },
  }

  const server = {
    id: "sidecar",
    name: "Local",
    connected: true,
    data: {
      session: {
        get: id => ({ id, title: options.chatTitles?.[id] ?? `Chat ${id}`, time: { updated: 1 } }),
        message: {
          list: id => options.messages?.[id] ?? [],
          sync: async id => { options.synced?.push(id) },
        },
      },
    },
    client: {
      experimental: { automation: { list: options.list ?? (async () => options.rows ?? []) } },
      session: { get: async input => ({ data: { title: `Chat ${input.sessionID}` } }) },
    },
  }

  const session = options.session === null ? undefined : options.session ?? { id: "ses_this", server: { id: "sidecar" } }

  const ctx = {
    id: "opencode-scheduled",
    options: {},
    signal: new AbortController().signal,
    stores: { state },
    sessions: { current: () => session, list: () => (session ? [session] : []) },
    screen: { current: () => undefined },
    servers: {
      list: () => ["sidecar", ...Object.keys(options.remotes ?? {})],
      get: id => (id === "sidecar" ? server : options.remotes?.[id]),
    },
    // Optional Swarm provider (opencode-swarm.nodes v1); inactive unless a test passes one.
    use: token => () => (token?.id === "opencode-swarm.nodes" && options.swarm ? { status: "active", value: options.swarm } : { status: "inactive" }),
    layout: {
      open(key, value, openOptions) { layouts.push({ key, session: value, ...openOptions }) },
      state: () => "closed",
    },
    tabs: {
      open(value, openOptions) { tabs.push({ session: value, ...openOptions }) },
      close() {},
      list: () => [],
    },
    dialogs: {
      open(render) {
        let container
        const dialog = { close() { container?.remove() } }
        container = mount(() => render(dialog))
        return dialog
      },
      active: () => false,
      async confirm(input) { confirmations.push(structuredClone(input)); return confirmationAnswer },
      async alert() {},
      async prompt() { return undefined },
      async select(input) {
        selections.push({
          title: input.title,
          placeholder: input.placeholder,
          options: input.options.map(option => ({ ...option })),
        })
        return selectionAnswer
      },
    },
    toast: {
      show(input) { toasts.push(structuredClone(input)); return { dismiss() {} } },
    },
    attention: {
      async notify(input) { notifications.push(structuredClone(input)); return { notification: false, sound: false } },
    },
    keybinds: { keybind: () => [], keys: value => [value], matches: () => false },
    commands: {
      run(id) {
        const command = commands[id] ?? commands[id?.split(".").at(-1)]
        if (!command) return false
        void command.run()
        return true
      },
    },
    add(component, value) {
      if (component === hostGui.Command) getters.push(value)
      else if (component === hostGui.Slot) registrations.slots.push(value)
      else if (component === hostGui.MenuItem) registrations.menuItems.push(value())
      else if (component === hostGui.Panel) registrations.panels.push(value)
    },
    ui: ui(),
    main() { throw new Error("scheduled has no main Ipc in this harness") },
    log: { write() {} },
  }

  const bundleModule = { exports: {} }
  const localRequire = id => {
    if (id === "@opencode/plugin/gui") return hostGui
    if (id === "@opencode/plugin/rpc") return { Rpc: { define: value => value } }
    if (id === "solid-js") return solid
    if (id === "solid-js/web") return solidWeb
    if (id === "effect") return { Schema: new Proxy({}, { get: () => (...args) => args[0] }) }
    return require(id)
  }
  const source = options.mutateBundle ? options.mutateBundle(bundle) : bundle
  const factory = new Function("exports", "require", "module", "__filename", "__dirname", source)
  factory(bundleModule.exports, localRequire, bundleModule, bundleFile, resolve(projectRoot, "dist"))
  let disposeRoot = () => {}
  solid.createRoot(root => {
    disposeRoot = root
    bundleModule.exports.default.setup(ctx)
  })
  for (const getter of getters) {
    const command = getter()
    commands[command.id] = command
    commands[`${ctx.id}.${command.id}`] = command
  }

  return {
    window,
    document: window.document,
    ctx,
    state,
    toasts,
    tabs,
    layouts,
    selections,
    confirmations,
    notifications,
    registrations,
    commands,
    server,
    session,
    get selectionAnswer() { return selectionAnswer },
    set selectionAnswer(value) { selectionAnswer = value },
    get confirmAnswer() { return confirmationAnswer },
    set confirmAnswer(value) { confirmationAnswer = value },
    settle: (ms = 40) => new Promise(done => setTimeout(done, ms)),
    headerSlot: () => registrations.slots.find(slot => slot.at === "session.header"),
    menuItem: () => registrations.menuItems.find(item => item.menu === "session.panel"),
    command: () => commands[`${ctx.id}.open`],
    chatCommand: () => commands[`${ctx.id}.chats`],
    mountPanel(input) {
      const panel = registrations.panels.find(item => item.id === "main")
      return mount(() => panel.render({ session: input }))
    },
    async clickHeader(input = session, settleBeforeClick = true) {
      const slot = this.headerSlot()
      if (!slot) throw new Error("no session.header slot")
      const container = el("div")
      this.document.body.appendChild(container)
      const dispose = solidWeb.render(() => slot.render({ session: input }), container)
      const button = container.querySelector("button")
      if (!button) throw new Error("header slot rendered no button")
      if (settleBeforeClick) await this.settle(60)
      button.click()
      await this.settle()
      dispose()
      container.remove()
      return button
    },
    dispose() {
      for (const dispose of mounts) dispose()
      disposeRoot()
      this.document.body.innerHTML = ""
    },
  }
}

let current
afterEach(() => current?.dispose())

describe("W6 Scheduled header manager launch (harness, no real app)", () => {
  test.each([
    ["zero", []],
    ["one", [row("auto_1", "Morning brief")]],
    ["several", [
      row("auto_old", "Old task", { target: "ses_old_chat" }),
      row("auto_new", "New task", { target: "ses_new_chat" }),
    ]],
  ])("the header opens the manager with %s matching tasks", async (_count, rows) => {
    current = createHarness({ rows })
    const button = await current.clickHeader()
    expect(button.textContent.trim()).toBe("Scheduled")
    expect(current.layouts).toEqual([{ key: "opencode-scheduled:main", session: current.session }])
    expect(current.toasts).toEqual([])
    expect(current.tabs).toEqual([])
    expect(current.selections).toEqual([])
  })

  test("the manager uses the header session and opens before the task list resolves", async () => {
    let finish
    const load = new Promise(resolve => { finish = resolve })
    current = createHarness({ list: () => load })
    const header = { id: "ses_header", server: { id: "sidecar" } }
    try {
      await current.clickHeader(header, false)
      expect(current.layouts).toEqual([{ key: "opencode-scheduled:main", session: header }])
      expect(current.tabs).toEqual([])
      expect(current.selections).toEqual([])
      expect(current.toasts).toEqual([])
    } finally {
      finish([])
    }
  })

  test("none: the separate scheduled-chats command shows the no-chats hint", async () => {
    current = createHarness({ rows: [] })
    await current.settle()
    await current.chatCommand().run()
    expect(current.toasts.map(toast => toast.title)).toContain("No scheduled chats for this session")
    expect(current.tabs).toEqual([])
    expect(current.layouts).toEqual([])
  })

  test("one: the scheduled-chats command focuses that chat directly", async () => {
    current = createHarness({ rows: [row("auto_1", "Morning brief", { lastRunAt: 1_000 })] })
    await current.settle()
    await current.chatCommand().run()
    expect(current.selections).toEqual([])
    expect(current.tabs).toEqual([{ session: { server: "sidecar", id: "ses_this" }, focus: true }])
    expect(current.toasts).toEqual([])
    expect(current.state.value.seen).toContain("auto_1")
  })

  test("several: the picker lists name/status/last-run per chat and opens the picked one", async () => {
    const rows = [
      row("auto_old", "Old task", { lastRunAt: 1_000, target: "ses_old_chat" }),
      row("auto_new", "New task", { lastRunAt: 400_000_000_000, status: "paused" }),
    ]
    current = createHarness({ rows, selection: "sidecar\u0000auto_old" })
    await current.settle()
    await current.chatCommand().run()
    expect(current.selections).toHaveLength(1)
    expect(current.selections[0].title).toBe("Scheduled chats")
    expect(current.selections[0].placeholder).toBe("Search scheduled chats")
    expect(current.selections[0].options.map(option => [option.title, option.value])).toEqual([
      ["New task", "sidecar\u0000auto_new"],
      ["Old task", "sidecar\u0000auto_old"],
    ])
    for (const option of current.selections[0].options) {
      expect(option.description).toMatch(/(Active|Paused) · Last run /)
    }
    const options = new Map(current.selections[0].options.map(option => [option.title, option]))
    // Each row's own text: the chat name is the option title, and the
    // description carries that chat's status and last run.
    expect(options.get("New task").description).toMatch(/^Paused · Last run .+ · \d+d ago$/)
    expect(options.get("Old task").description).toMatch(/^Active · Last run .+ · \d+d ago$/)
    expect(options.get("New task").description).not.toBe(options.get("Old task").description)
    // The two chats have distinct target sessions, so opening the second one
    // must use its own id; opening the first chat's id would fail here.
    expect(current.tabs).toEqual([{ session: { server: "sidecar", id: "ses_old_chat" }, focus: true }])
    expect(current.tabs[0].session.id).not.toBe("ses_this")
  })

  test("manager still opens from the + menu, the palette and mod+shift+s", async () => {
    current = createHarness({ rows: [] })
    const menu = current.menuItem()
    expect(menu.menu).toBe("session.panel")
    menu.run()
    expect(current.layouts.at(-1)).toMatchObject({
      key: "opencode-scheduled:main",
      session: current.session,
    })
    expect(current.layouts.at(-1).background).toBeUndefined()

    const command = current.command()
    expect(command.id).toBe("open")
    expect(command.bind).toBe("mod+shift+s")
    expect(current.ctx.commands.run("opencode-scheduled.open")).toBe(true)
    expect(current.layouts.length).toBe(2)
    command.run()
    expect(current.layouts.length).toBe(3)
    expect(current.layouts).toEqual([
      { key: "opencode-scheduled:main", session: current.session },
      { key: "opencode-scheduled:main", session: current.session },
      { key: "opencode-scheduled:main", session: current.session },
    ])
  })

  test("side region: the harness records panel width but cannot reproduce the live width:0px", async () => {
    current = createHarness({ rows: [] })
    const panel = current.registrations.panels.find(item => item.id === "main")
    expect(panel).toBeTruthy()
    expect(panel.region).toBe("side")
    expect(panel.width).toBe(560)
    // The harness does not render or size the host's side region. A live
    // `aside style="width: 0px"` is a host layout state this DOM harness cannot
    // reproduce; layout.open is only recorded.
    expect(current.document.querySelector("aside")).toBeNull()
  })

})

describe("Scheduled manager chat metadata (harness, no real app)", () => {
  const taskName = "W2-W6 live checks (1am, this chat)"
  const targetTitle = "Agent framework and memory plan review"
  const owner = { id: "ses_owner", server: { id: "sidecar" } }
  const unrelated = { id: "ses_kanban", server: { id: "sidecar" } }
  const otherServer = { id: owner.id, server: { id: "remote" } }

  function manager(session, sessionID = owner.id) {
    return createHarness({
      session,
      chatTitles: { [owner.id]: targetTitle },
      rows: [{
        ...row("auto_once", taskName, { sessionID, target: owner.id }),
        directory: "project",
        trigger: { type: "at", at: "2026-11-23T01:00:00.000Z" },
      }],
    })
  }

  const relation = /\b(?:in )?this chat\b/gi
  const isMuted = node => node.style.getPropertyValue("color").includes("--v2-text-text-muted")

  function checkRelation(container, matches, titleCount = 1) {
    const walker = container.ownerDocument.createTreeWalker(container, window.NodeFilter.SHOW_TEXT)
    const parts = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent.trim())
    // Authored titles may contain the phrase; only generated text counts as metadata.
    expect(parts.filter(part => part === taskName)).toHaveLength(titleCount)
    const generated = parts.filter(part => part !== taskName).join("\n")
    expect(generated.match(relation) ?? []).toEqual(matches ? ["In this chat"] : [])
  }

  function checkRow(container, matches) {
    const button = container.querySelector(".sched-row")
    expect(button).not.toBeNull()
    const metadata = button.children[1]
    expect(isMuted(metadata)).toBe(true)
    expect(metadata.textContent).toEndWith(matches ? " · In this chat" : ` · Chat · ${targetTitle}`)
    checkRelation(button, matches)
    return button
  }

  function checkDetail(container, matches, listVisible = false) {
    const titleCount = listVisible ? 2 : 1
    const details = [...container.querySelectorAll('button[role="tab"]')].find(button => button.textContent.trim() === "Details")
    expect(details).toBeDefined()
    checkRelation(container, matches, titleCount)
    details.click()
    expect(details.getAttribute("aria-selected")).toBe("true")
    const summary = [...container.querySelectorAll("div[style]")].find(node =>
      node.childElementCount === 0 && node.textContent.trim().startsWith("Once · "))
    expect(summary).toBeDefined()
    expect(isMuted(summary)).toBe(true)
    expect(summary.textContent.match(relation) ?? []).toEqual(matches ? ["In this chat"] : [])
    expect([...container.querySelectorAll("span")].some(node => node.textContent.trim() === `Chat · ${targetTitle}`)).toBe(true)
    checkRelation(container, matches, titleCount)
  }

  test.each([
    ["the owner", owner, unrelated, owner.id, true],
    ["the explicit destination (different from the automation session)", owner, unrelated, unrelated.id, true],
    ["an unrelated chat, even when the automation session equals its destination", unrelated, owner, owner.id, false],
    ["the automation's original session when the destination differs", unrelated, owner, unrelated.id, false],
    ["the same session ID on a different server", otherServer, owner, owner.id, false],
  ])("only the panel's exact destination is labeled: %s", async (_name, panelSession, activeSession, sessionID, matches) => {
    current = manager(activeSession, sessionID)
    const panel = current.mountPanel(panelSession)
    await current.settle()
    checkRow(panel, matches).click()
    checkDetail(panel, matches)
  })

  test("the standalone manager shows a neutral destination in both row and detail", async () => {
    current = manager(null)
    current.command().run()
    const dialog = current.document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(current.layouts).toEqual([])
    await current.settle()
    checkRow(dialog, false)
    checkDetail(dialog, false, true)
  })
})

describe("Scheduled prompt preview (built bundle)", () => {
  const prompt = "# Morning checks\n\n- Open the report\n- Review **changes**"

  async function preview() {
    const session = { id: "ses_this", server: { id: "sidecar" } }
    current = createHarness({ session, rows: [row("aut_preview", "Morning checks", { prompt })] })
    const panel = current.mountPanel(session)
    await current.settle()
    panel.querySelector(".sched-row").click()
    return panel.querySelector('section[aria-label="Scheduled prompt"]')
  }

  test("defaults to rendered Markdown and toggles the same text to raw source and back", async () => {
    const pane = await preview()
    expect(pane).not.toBeNull()
    expect(pane.querySelector('[data-host-renderer="markdown"]').textContent).toBe(prompt)
    expect(pane.querySelector('[data-host-renderer="code"]')).toBeNull()
    const toggle = pane.querySelector('button[aria-label="Show prompt source"]')
    expect(toggle.getAttribute("data-icon")).toBe("outline-code-brackets")
    toggle.click()
    expect(pane.querySelector('[data-host-renderer="markdown"]')).toBeNull()
    expect(pane.querySelector('[data-host-renderer="code"]').textContent).toBe(prompt)
    expect(toggle.getAttribute("aria-label")).toBe("Render prompt as Markdown")
    toggle.click()
    expect(pane.querySelector('[data-host-renderer="markdown"]').textContent).toBe(prompt)
  })

  test("starts larger, resizes by pointer and keyboard, and keeps the height on toggle", async () => {
    const pane = await preview()
    const content = pane.querySelector('[role="region"]')
    const handle = pane.querySelector('[role="separator"]')
    expect(content.style.height).toBe("460px")
    expect(content.style.maxHeight).toBe("min(960px, 85dvh)")
    expect(content.style.overflow).toBe("auto")
    const captured = []
    handle.setPointerCapture = id => captured.push(id)
    const pointer = (name, clientY, pointerId = 5) =>
      handle.dispatchEvent(new window.PointerEvent(name, { bubbles: true, cancelable: true, button: 0, clientY, pointerId }))
    pointer("pointerdown", 100)
    pointer("pointermove", 151, 9)
    expect(content.style.height).toBe("460px")
    pointer("pointermove", 151)
    expect(captured).toEqual([5])
    expect(content.style.height).toBe("511px")
    pointer("lostpointercapture", 151)
    pointer("pointermove", 202)
    expect(content.style.height).toBe("511px")
    handle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }))
    expect(content.style.height).toBe("527px")
    pane.querySelector('button[aria-label="Show prompt source"]').click()
    expect(content.style.height).toBe("527px")
    handle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }))
    expect(Number.parseInt(content.style.height, 10)).toBe(
      Math.min(960, Math.floor(window.innerHeight * 0.85)),
    )
    handle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }))
    expect(content.style.height).toBe("120px")
  })
})

test("task details open first and Runs previews only the selected run", async () => {
  const session = { id: "ses_this", server: { id: "sidecar" } }
  const prompt = "Run the checks"
  const at = 100_000
  const synced = []
  const user = (text, created) => ({ type: "user", text, time: { created } })
  const reply = text => ({ type: "assistant", content: [{ type: "text", text }] })
  current = createHarness({
    session, synced,
    rows: [row("aut_history", "Checks", { prompt, lastRunAt: at + 60_000 })].map(value => ({ ...value, runCount: 3, lastOutput: "Latest delivery" })),
    history: { ["sidecar\0aut_history"]: [
      { run: 2, at, outcome: "fired", sessionID: "ses_this", prompt, output: "Earlier delivery" },
      { run: 1, at: 10_000, outcome: "fired" },
    ] },
    messages: { ses_this: [
      user("Unrelated question", at - 4_000), reply("Unrelated answer"),
      user(prompt, at), reply("Earlier run reply"),
      user(prompt, at + 60_000), reply("Latest run reply"),
      user("Private follow-up", at + 65_000), reply("Follow-up reply"),
    ] },
  })
  const panel = current.mountPanel(session)
  await current.settle()
  panel.querySelector(".sched-row").click()
  const tabs = [...panel.querySelectorAll('[role="tab"]')]
  expect(tabs.map(tab => tab.textContent.trim())).toEqual(["Details", "Runs"])
  expect(tabs[0].getAttribute("aria-selected")).toBe("true")
  const promptPane = panel.querySelector('[aria-label="Scheduled prompt"]')
  expect(promptPane.closest("[hidden]")).toBeNull()
  expect(synced).toEqual([])
  tabs[1].click()
  await current.settle()
  expect(promptPane.closest("[hidden]")).not.toBeNull()
  const preview = number => panel.querySelector(`[aria-label="Run ${number} conversation"]`)
  expect(preview(3).textContent).toContain("Latest run reply")
  expect(preview(3).textContent).toContain("Latest delivery")
  expect(preview(3).textContent).not.toContain("Follow-up")
  expect(preview(3).textContent).not.toContain("Earlier run reply")
  const select = number => [...panel.querySelectorAll('[aria-label="Recent runs"] button')]
    .find(button => button.textContent.trim().startsWith(`Run ${number} ·`)).click()
  select(2)
  await current.settle()
  expect(preview(2).textContent).toContain("Earlier run reply")
  expect(preview(2).textContent).toContain("Earlier delivery")
  expect(preview(2).textContent).not.toContain("Latest run reply")
  expect(preview(2).textContent).not.toContain("Unrelated answer")
  select(1)
  expect(preview(1).textContent).toContain("No conversation recorded")
  expect(synced).toEqual(["ses_this", "ses_this"])
  tabs[0].click()
  expect(promptPane.closest("[hidden]")).toBeNull()
})

test("an observed run keeps its recorded destination when the current task configuration differs", async () => {
  const session = { id: "ses_this", server: { id: "sidecar" } }
  const at = 100_000
  const synced = []
  current = createHarness({
    session, synced,
    rows: [{ ...row("aut_moved", "Moved task", { prompt: "New prompt", target: "ses_new", lastRunAt: at }), runCount: 1 }],
    history: { ["sidecar\0aut_moved"]: [
      { run: 1, at, outcome: "fired", sessionID: "ses_old", prompt: "Original prompt", output: "Original output" },
    ] },
    messages: {
      ses_old: [{ type: "user", text: "Original prompt", time: { created: at } }],
      ses_new: [{ type: "user", text: "New prompt", time: { created: at } }],
    },
  })
  const panel = current.mountPanel(session)
  await current.settle()
  panel.querySelector(".sched-row").click()
  ;[...panel.querySelectorAll('[role="tab"]')].find(tab => tab.textContent.trim() === "Runs").click()
  await current.settle()
  expect(synced).toEqual(["ses_old"])
  const preview = panel.querySelector('[aria-label="Run 1 conversation"]')
  expect(preview.textContent).toContain("Original prompt")
  expect(preview.textContent).toContain("Original output")
  expect(preview.textContent).not.toContain("New prompt")
})

// SX1: optional Swarm node picker in the create form (contract opencode-swarm.nodes v1, local token, no Swarm import).
describe("SX1 Swarm node picker (harness, no real app)", () => {
  const remoteServer = () => {
    const calls = { sessionCreate: [], automationCreate: [], rename: [] }
    return {
      calls,
      server: {
        id: "pi",
        name: "pi",
        connected: true,
        data: { session: { get: id => ({ id, title: `Remote ${id}`, time: { updated: 1 } }), message: { list: () => [], sync: async () => {} } } },
        client: {
          experimental: {
            automation: {
              list: async () => [],
              create: async input => { calls.automationCreate.push(structuredClone(input)); return { ...input, id: "auto_remote", server: "pi", status: "active" } },
            },
          },
          session: {
            create: async input => { calls.sessionCreate.push(structuredClone(input)); return { id: "ses_remote", projectID: "p_remote" } },
            get: async input => ({ data: { title: `Remote ${input.sessionID}` } }),
            remove: async () => {},
          },
          model: { list: async () => ({ data: [] }) },
          project: { list: async () => [], update: async input => { calls.rename.push(input) } },
        },
      },
    }
  }
  const swarmStub = (automations = true) => {
    const picked = {}
    const tracked = []
    const nodes = [
      { id: "sidecar", name: "This machine", local: true, health: "healthy", connected: true, compatible: true, capabilities: { automations: true } },
      { id: "pi", name: "pi", local: false, health: "healthy", connected: true, compatible: true, capabilities: { automations } },
    ]
    return {
      picked,
      tracked,
      value: {
        version: 1,
        nodes: () => nodes,
        node: id => nodes.find(node => node.id === id),
        refreshProjects: async () => {},
        track: (server, id, label) => tracked.push([server, id, label]),
        NodePicker: props => { picked.node = props; return el("span", { "data-test-node-picker": "", "data-value": props.value, "data-require": props.require }) },
        ProjectPicker: props => { picked.project = props; return el("span", { "data-test-project-picker": props.node }) },
      },
    }
  }
  async function openCreate(h) {
    h.commands[`${h.ctx.id}.create`].run("Check the remote deploy and report only problems.")
    const panel = h.mountPanel(h.session)
    await h.settle(80)
    // With an open chat the form defaults to "This session"; the node choice belongs to "New session".
    const sendTo = selectProps.get("Send to")
    expect(sendTo.options.map(option => option.value)).toContain("new")
    sendTo.onChange("new")
    await h.settle()
    return panel
  }
  const createButton = panel => [...panel.querySelectorAll("button")].find(button => button.textContent.trim() === "Create task")

  test("without the Swarm contract the create form shows no node picker", async () => {
    current = createHarness({ rows: [] })
    const panel = await openCreate(current)
    expect(createButton(panel)).toBeTruthy()
    expect(panel.querySelector("[data-sched-node-picker]")).toBeNull()
    expect(panel.querySelector("[data-test-node-picker]")).toBeNull()
    expect(panel.textContent).not.toContain("Run on")
  })

  test("with Swarm, a remote node and project create the session and automation through that node's client", async () => {
    const swarm = swarmStub(true)
    const remote = remoteServer()
    current = createHarness({ rows: [], swarm: swarm.value, remotes: { pi: remote.server } })
    const panel = await openCreate(current)
    const picker = panel.querySelector("[data-test-node-picker]")
    expect(picker).toBeTruthy()
    expect(picker.getAttribute("data-value")).toBe("sidecar")
    expect(picker.getAttribute("data-require")).toBe("automations")
    swarm.picked.node.onChange("pi")
    await current.settle()
    expect(panel.querySelector('[data-test-project-picker="pi"]')).toBeTruthy()
    swarm.picked.project.onChange("/srv/remote-project")
    await current.settle()
    expect(panel.textContent).toContain("Tied to: a new session in /srv/remote-project on pi")
    createButton(panel).click()
    await current.settle(120)
    expect(remote.calls.sessionCreate).toHaveLength(1)
    expect(remote.calls.sessionCreate[0].location).toEqual({ directory: "/srv/remote-project" })
    expect(remote.calls.automationCreate).toHaveLength(1)
    expect(remote.calls.automationCreate[0].sessionID).toBe("ses_remote")
    expect(remote.calls.automationCreate[0].action.to).toEqual({ session: "ses_remote" })
    expect(remote.calls.rename).toEqual([])
    expect(swarm.tracked).toEqual([["pi", "ses_remote", remote.calls.automationCreate[0].name]])
    expect(current.toasts.at(-1)?.description).toContain("new session on pi")
  })

  test("a node without automations shows the reason and creates nothing", async () => {
    const swarm = swarmStub(false)
    const remote = remoteServer()
    current = createHarness({ rows: [], swarm: swarm.value, remotes: { pi: remote.server } })
    const panel = await openCreate(current)
    swarm.picked.node.onChange("pi")
    await current.settle()
    expect(panel.querySelector("[data-sched-node-blocked]")?.textContent).toBe("Enable experimental.automations on pi.")
    swarm.picked.project?.onChange("/srv/remote-project")
    await current.settle()
    createButton(panel).click()
    await current.settle(80)
    expect(remote.calls.sessionCreate).toEqual([])
    expect(remote.calls.automationCreate).toEqual([])
  })
})
