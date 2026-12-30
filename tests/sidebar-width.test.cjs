/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS tests load the bundled plugin in a VM. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
/* eslint-enable @typescript-eslint/no-require-imports -- Keep the exception limited to Node test imports. */

// Load the production bundle with small dock and event doubles so npm test
// exercises the same resize and cleanup paths without a running Obsidian vault.
async function fixture(settings = {}, width = 2200, local = new Map(), defer = false) {
    const cleanups = [];
    let ready;
    const events = new Map();
    class Plugin {
        register(fn) {
            cleanups.push(fn);
        }
        registerEvent(off) {
            this.register(off);
        }
        addSettingTab() {}
        async loadData() {
            return settings;
        }
    }
    const win = { innerWidth: width };
    const sidebar = () => ({
        size: 548,
        collapsed: false,
        setSize(value) {
            this.size = value;
        },
        collapse() {
            this.collapsed = true;
        },
        expand() {
            this.collapsed = false;
        },
    });
    const workspace = {
        leftSplit: sidebar(),
        rightSplit: sidebar(),
        onLayoutReady(fn) {
            if (defer) ready = fn;
            else fn();
        },
        on(name, fn) {
            events.set(name, fn);
            return () => events.delete(name);
        },
        // Deliver synchronously to catch resize loops and reapplication on unload.
        requestResize() {
            events.get("resize")?.();
        },
    };
    const context = {
        module: { exports: {} },
        console,
        window: win,
        require: () => ({ Plugin, PluginSettingTab: class {} }),
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../main.js"), "utf8"), context);
    const PluginClass = context.module.exports.default ?? context.module.exports;
    const plugin = new PluginClass();
    plugin.manifest = { id: "test" };
    plugin.app = {
        workspace,
        loadLocalStorage: (key) => local.get(key) ?? null,
        saveLocalStorage(key, value) {
            if (value === null) local.delete(key);
            else local.set(key, value);
        },
        plugins: { getPlugin: () => null },
    };
    await plugin.onload();
    return {
        plugin,
        workspace,
        events,
        local,
        ready,
        resize(value) {
            win.innerWidth = value;
            plugin.refreshSidebars();
        },
        unload() {
            for (const fn of cleanups.reverse()) fn();
        },
    };
}

test("width control is opt-in and restores the original width at its breakpoint", async () => {
    const f = await fixture();
    f.resize(1800);
    assert.equal(f.workspace.leftSplit.size, 548);
    f.plugin.settings.resizeLeftSidebar = true;
    f.resize(1800);
    assert.equal(f.workspace.leftSplit.size, 400);
    assert.equal(f.local.get("test:left-width"), 548);
    f.plugin.settings.narrowLeftSidebarWidth = 350;
    f.resize(1799);
    f.resize(1800);
    assert.equal(f.workspace.leftSplit.size, 350);
    f.resize(2000);
    assert.equal(f.workspace.leftSplit.size, 548);
    assert.equal(f.local.size, 0);
});

test("sidebar hiding remains independent and collapsed sidebars stay collapsed", async () => {
    const f = await fixture({ resizeLeftSidebar: true });
    f.resize(1800);
    f.resize(1000);
    assert.equal(f.workspace.leftSplit.collapsed, true);
    f.resize(1600);
    assert.equal(f.workspace.leftSplit.collapsed, false);
    assert.equal(f.workspace.leftSplit.size, 400);
    f.workspace.leftSplit.collapse();
    f.resize(2200);
    assert.equal(f.workspace.leftSplit.collapsed, true);
    assert.equal(f.workspace.leftSplit.size, 548);
});

test("disabling or unloading restores width and unregisters resize handlers", async () => {
    const f = await fixture({ resizeLeftSidebar: true }, 1800);
    f.plugin.settings.resizeLeftSidebar = false;
    f.resize(1800);
    assert.equal(f.workspace.leftSplit.size, 548);
    f.plugin.settings.resizeLeftSidebar = true;
    f.resize(1800);
    f.unload();
    assert.equal(f.workspace.leftSplit.size, 548);
    assert.equal(f.events.size, 0);
});

test("each side restores its own width even when automatic hiding is off", async () => {
    const f = await fixture({
        resizeLeftSidebar: true,
        resizeRightSidebar: true,
        rightResizeBelow: 1700,
        narrowRightSidebarWidth: 310,
        manageRightSidebar: false,
    });
    const { leftSplit: left, rightSplit: right } = f.workspace;
    right.size = 635;
    f.resize(1800);
    assert.deepEqual([left.size, right.size], [400, 635]);
    f.resize(1000);
    assert.equal(right.collapsed, false);
    assert.equal(right.size, 310);
    f.resize(1700);
    assert.deepEqual([left.size, right.size], [400, 635]);
    f.resize(1500);
    f.unload();
    assert.deepEqual([left.size, right.size], [548, 635]);
    assert.equal(f.local.size, 0);
});

test("a restart while narrow preserves the device's original width", async () => {
    const settings = { resizeRightSidebar: true };
    const first = await fixture(settings, 1800);
    const next = await fixture(settings, 1800, first.local);
    next.resize(2200);
    assert.equal(next.workspace.rightSplit.size, 548);
    assert.equal(first.local.size, 0);
});

test("late layout readiness cannot re-enable a disabled plugin", async () => {
    const f = await fixture({ resizeRightSidebar: true }, 1800, new Map(), true);
    f.unload();
    f.ready();
    assert.equal(f.events.size, 0);
    assert.equal(f.workspace.rightSplit.size, 548);
});

test("bad widths and missing dock methods leave automatic hiding usable", async () => {
    const f = await fixture({
        resizeLeftSidebar: true,
        narrowLeftSidebarWidth: -1,
        resizeRightSidebar: true,
    });
    delete f.workspace.rightSplit.setSize;
    f.resize(1800);
    assert.equal(f.workspace.leftSplit.size, 548);
    f.resize(900);
    assert.equal(f.workspace.rightSplit.collapsed, true);
});
