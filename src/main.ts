import { Plugin } from "obsidian";
import type {} from "obsidian-typings";

import { DEFAULT_SETTINGS, type HideSidebarsOnWindowResizeSettings, SettingsTab } from "./settings.ts";

type ZenModePlugin = Plugin & {
    // see: https://github.com/paperbenni/obsidian-zenmode/blob/1.5.4/main.ts#L433-L445
    settings: { zenMode: boolean };
};

// setSize and size are desktop sidedock internals, so check them before use.
interface ResizableSidebar {
    collapsed: boolean;
    size: number;
    setSize(size: number): void;
}

export default class HideSidebarsOnWindowResizePlugin extends Plugin {
    override settings!: HideSidebarsOnWindowResizeSettings;
    previousWidth!: number;
    leftClosedByPlugin = false;
    rightClosedByPlugin = false;
    // onLayoutReady cannot be cancelled. Ignore a late startup callback and any
    // resize triggered by restoring widths while the plugin is being disabled.
    private unloading = false;

    override async onload(): Promise<void> {
        await this.loadSettings();
        this.addSettingTab(new SettingsTab(this.app, this));

        this.app.workspace.onLayoutReady(() => {
            if (this.unloading) return;
            this.previousWidth = window.innerWidth;
            this.refreshSidebars();

            // A listener left behind after disable could reapply a narrow width
            // on the next resize, even after we restore the user's layout.
            this.registerEvent(
                this.app.workspace.on("resize", () => {
                    this.refreshSidebars();
                }),
            );
        });
        // Disabling the plugin may be the last event while the window is narrow.
        // Restore both sides now instead of waiting for another window resize.
        this.register(() => {
            this.unloading = true;
            this.updateSidebarWidths();
        });
    }

    refreshSidebars(): void {
        if (this.unloading) return;
        const width = window.innerWidth;

        // Left Sidebar
        if (
            this.settings.manageLeftSidebar &&
            width < this.settings.leftMinWidth &&
            width < this.previousWidth &&
            !this.app.workspace.leftSplit.collapsed
        ) {
            this.app.workspace.leftSplit.collapse();
            this.leftClosedByPlugin = true;
        } else if (
            this.settings.manageLeftSidebar &&
            width > this.settings.leftMinWidth &&
            width > this.previousWidth &&
            this.app.workspace.leftSplit.collapsed &&
            this.settings.showSidebarsBack &&
            !this.isInCompactMode() &&
            (this.settings.reopenManuallyCollapsedSidebars || this.leftClosedByPlugin)
        ) {
            this.app.workspace.leftSplit.expand();
            this.leftClosedByPlugin = false;
        }

        // Right Sidebar
        if (
            this.settings.manageRightSidebar &&
            width < this.settings.rightMinWidth &&
            width < this.previousWidth &&
            !this.app.workspace.rightSplit.collapsed
        ) {
            this.app.workspace.rightSplit.collapse();
            this.rightClosedByPlugin = true;
        } else if (
            this.settings.manageRightSidebar &&
            width > this.settings.rightMinWidth &&
            width > this.previousWidth &&
            this.app.workspace.rightSplit.collapsed &&
            this.settings.showSidebarsBack &&
            !this.isInCompactMode() &&
            (this.settings.reopenManuallyCollapsedSidebars || this.rightClosedByPlugin)
        ) {
            this.app.workspace.rightSplit.expand();
            this.rightClosedByPlugin = false;
        }

        // Clear plugin ownership while the sidebar is open
        if (!this.settings.manageLeftSidebar || !this.app.workspace.leftSplit.collapsed) {
            this.leftClosedByPlugin = false;
        }
        if (!this.settings.manageRightSidebar || !this.app.workspace.rightSplit.collapsed) {
            this.rightClosedByPlugin = false;
        }

        this.previousWidth = width;
        // Apply widths after collapse/expand so a newly visible sidebar gets
        // its narrow width immediately, without changing the hide thresholds.
        this.updateSidebarWidths();
    }

    private updateSidebarWidths(): void {
        const {
            resizeLeftSidebar,
            leftResizeBelow,
            narrowLeftSidebarWidth,
            resizeRightSidebar,
            rightResizeBelow,
            narrowRightSidebarWidth,
        } = this.settings;
        // Evaluate both sides before requesting a single layout update. setSize
        // changes the dock's CSS width without notifying the adjacent editors.
        const left = this.updateWidth("left", resizeLeftSidebar, leftResizeBelow, narrowLeftSidebarWidth);
        const right = this.updateWidth(
            "right",
            resizeRightSidebar,
            rightResizeBelow,
            narrowRightSidebarWidth,
        );
        if (left || right) this.app.workspace.requestResize();
    }

    private updateWidth(side: "left" | "right", enabled: boolean, threshold: number, width: number): boolean {
        const split = this.app.workspace[`${side}Split`] as unknown as ResizableSidebar;
        // Leave hiding functional if Obsidian changes its internal sizing API.
        if (typeof split.setSize !== "function" || !Number.isFinite(split.size) || split.size <= 0)
            return false;

        // Obsidian saves the current dock width in the workspace. Keep the
        // original across restarts without syncing one device's layout to another.
        const key = `${this.manifest.id}:${side}-width`;
        const saved: unknown = this.app.loadLocalStorage(key);
        const original = typeof saved === "number" && Number.isFinite(saved) && saved > 0 ? saved : null;

        // Check dimensions here too because hand-edited settings bypass the UI.
        const narrow =
            !this.unloading &&
            enabled &&
            Number.isFinite(threshold) &&
            window.innerWidth < threshold &&
            Number.isFinite(width) &&
            width > 0;
        if (narrow) {
            // Never open a hidden sidebar or overwrite the baseline on later resizes.
            if (split.collapsed || split.size === width) return false;
            if (original === null) this.app.saveLocalStorage(key, split.size);
            split.setSize(width);
            return true;
        }

        // Restore even a collapsed dock so the next manual expand uses its
        // normal width. Forget it so a later drag can establish a new baseline.
        if (original === null) return false;
        this.app.saveLocalStorage(key, null);
        if (split.size === original) return false;
        split.setSize(original);
        return true;
    }

    /** indicates that the app is in a mode where sidebars should not be auto-expanded */
    isInCompactMode(): boolean {
        const zenModePlugin = this.app.plugins.getPlugin("zenmode") as ZenModePlugin | null;
        return zenModePlugin?.settings.zenMode ?? false;
    }

    async loadSettings(): Promise<void> {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }
}
