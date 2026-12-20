import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: {} }));
vi.mock("@electron-toolkit/utils", () => ({ is: {}, platform: { isMacOS: false } }));
vi.mock("@main/infra/devUtils", () => ({ defaultUri: new URL("https://music.youtube.com/") }));
vi.mock("@main/ipc/serverEvents", () => ({ serverMain: new EventEmitter() }));

import { syncMainWindowStates } from "./webContentUtils";

function fakeContext() {
	const history = { canGoBack: false, canGoForward: false };
	const main = Object.assign(new EventEmitter(), {
		visible: true,
		id: 1,
		isVisible: () => main.visible,
		isDestroyed: () => false,
		getBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
		isMaximized: () => false,
		isMinimized: () => false,
		isAlwaysOnTop: () => false,
	});
	const webContents = Object.assign(new EventEmitter(), {
		id: 2,
		isDestroyed: () => false,
		navigationHistory: { canGoBack: () => history.canGoBack, canGoForward: () => history.canGoForward, getActiveIndex: () => 0 },
	});
	const sendToAllViews = vi.fn();
	const ctx = { main, views: { youtubeView: { webContents } }, sendToAllViews };
	syncMainWindowStates(ctx as never);
	return { main, webContents, history, sendToAllViews };
}

const lastNavigation = (send: ReturnType<typeof vi.fn>) => send.mock.calls.at(-1)?.[1].navigation;

describe("syncMainWindowStates", () => {
	it("sends the back button state after a page change", () => {
		const { webContents, history, sendToAllViews } = fakeContext();
		history.canGoBack = true;
		webContents.emit("did-navigate-in-page");
		expect(lastNavigation(sendToAllViews)).toMatchObject({ canGoBack: true, canGoForward: false });
	});

	it("sends nothing while the window is hidden", () => {
		const { main, webContents, sendToAllViews } = fakeContext();
		main.visible = false;
		main.emit("hide");
		webContents.emit("did-navigate-in-page");
		expect(sendToAllViews).not.toHaveBeenCalled();
	});

	it("keeps the back and forward buttons current after a hidden window shows without a show event", () => {
		const { main, webContents, history, sendToAllViews } = fakeContext();
		main.visible = false;
		main.emit("hide");
		main.visible = true;
		history.canGoBack = true;
		history.canGoForward = true;
		webContents.emit("did-navigate-in-page");
		expect(lastNavigation(sendToAllViews)).toMatchObject({ canGoBack: true, canGoForward: true });
	});
});
