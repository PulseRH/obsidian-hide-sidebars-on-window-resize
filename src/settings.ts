import { type App, PluginSettingTab, type SettingDefinitionItem } from "obsidian";

import type HideSidebarsOnWindowResizePlugin from "./main.ts";

export interface HideSidebarsOnWindowResizeSettings {
    manageLeftSidebar: boolean;
    manageRightSidebar: boolean;
    leftMinWidth: number;
    rightMinWidth: number;
    showSidebarsBack: boolean;
    reopenManuallyCollapsedSidebars: boolean;
    // Width and visibility have separate breakpoints so each sidebar can
    // shrink before it hides, or shrink without ever hiding.
    resizeLeftSidebar: boolean;
    leftResizeBelow: number;
    narrowLeftSidebarWidth: number;
    resizeRightSidebar: boolean;
    rightResizeBelow: number;
    narrowRightSidebarWidth: number;
}

export const DEFAULT_SETTINGS: HideSidebarsOnWindowResizeSettings = {
    manageLeftSidebar: true,
    manageRightSidebar: true,
    leftMinWidth: 1_400,
    rightMinWidth: 1_100,
    showSidebarsBack: true,
    reopenManuallyCollapsedSidebars: false,
    // Preserve existing layouts until the user opts in on each side.
    resizeLeftSidebar: false,
    leftResizeBelow: 2_000,
    narrowLeftSidebarWidth: 400,
    resizeRightSidebar: false,
    rightResizeBelow: 2_000,
    narrowRightSidebarWidth: 400,
};

export class SettingsTab extends PluginSettingTab {
    override plugin: HideSidebarsOnWindowResizePlugin;

    constructor(app: App, plugin: HideSidebarsOnWindowResizePlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    // Apply edits (especially turning a width off) without requiring a resize.
    override async setControlValue(key: string, value: unknown): Promise<void> {
        await super.setControlValue(key, value);
        this.plugin.refreshSidebars();
    }

    override getSettingDefinitions(): SettingDefinitionItem<keyof HideSidebarsOnWindowResizeSettings>[] {
        // Share controls and validation so both sides use the same pixel units.
        const widthGroup = (
            side: "Left" | "Right",
        ): SettingDefinitionItem<keyof HideSidebarsOnWindowResizeSettings> => {
            const toggle = side === "Left" ? "resizeLeftSidebar" : "resizeRightSidebar";
            const threshold = side === "Left" ? "leftResizeBelow" : "rightResizeBelow";
            const width = side === "Left" ? "narrowLeftSidebarWidth" : "narrowRightSidebarWidth";
            const validate = (value: number): string | undefined =>
                Number.isFinite(value) && value > 0 ? undefined : "Enter a positive width in pixels";
            return {
                type: "group",
                heading: `${side} sidebar width`,
                items: [
                    {
                        name: "Use a custom width in narrow windows",
                        desc: "Restore the previous width when the window widens. This works independently of automatic hiding.",
                        control: { type: "toggle", key: toggle, defaultValue: DEFAULT_SETTINGS[toggle] },
                    },
                    {
                        name: "Use custom width below window width",
                        desc: "Window width in pixels. Set this above the hiding threshold to shrink the sidebar before hiding it.",
                        control: {
                            type: "number",
                            key: threshold,
                            defaultValue: DEFAULT_SETTINGS[threshold],
                            validate,
                        },
                    },
                    {
                        name: "Sidebar width in narrow windows",
                        desc: "Width in pixels.",
                        control: {
                            type: "number",
                            key: width,
                            defaultValue: DEFAULT_SETTINGS[width],
                            validate,
                        },
                    },
                ],
            };
        };
        return [
            {
                // Clarify that disabling automatic hiding still allows custom widths.
                name: "Automatically manage the left sidebar",
                desc: "Control automatic hiding and reopening of the left sidebar",
                control: {
                    type: "toggle",
                    key: "manageLeftSidebar",
                    defaultValue: DEFAULT_SETTINGS.manageLeftSidebar,
                },
            },
            {
                name: "Automatically manage the right sidebar",
                desc: "Control automatic hiding and reopening of the right sidebar",
                control: {
                    type: "toggle",
                    key: "manageRightSidebar",
                    defaultValue: DEFAULT_SETTINGS.manageRightSidebar,
                },
            },
            {
                name: "Hide the left sidebar when the window is this narrow",
                desc: "Increase this to hide the left sidebar sooner; decrease it to delay hiding",
                control: {
                    type: "number",
                    key: "leftMinWidth",
                    defaultValue: DEFAULT_SETTINGS.leftMinWidth,
                },
            },
            {
                name: "Hide the right sidebar when the window is this narrow",
                desc: "Increase this to hide the right sidebar sooner; decrease it to delay hiding",
                control: {
                    type: "number",
                    key: "rightMinWidth",
                    defaultValue: DEFAULT_SETTINGS.rightMinWidth,
                },
            },
            {
                name: "Show sidebars back when window becomes wide again",
                desc: "Sidebars remain hidden if option is disabled",
                control: {
                    type: "toggle",
                    key: "showSidebarsBack",
                    defaultValue: DEFAULT_SETTINGS.showSidebarsBack,
                },
            },
            {
                name: "Reopen manually collapsed sidebars",
                desc: "Also reopen sidebars you collapsed yourself when the window gets wide enough",
                control: {
                    type: "toggle",
                    key: "reopenManuallyCollapsedSidebars",
                    defaultValue: DEFAULT_SETTINGS.reopenManuallyCollapsedSidebars,
                },
            },
            widthGroup("Left"),
            widthGroup("Right"),
        ];
    }
}
