import { afterEach, describe, expect, it, vi } from "vitest";

const { createAppWindow, showOnActiveDesktop, windowContext } = vi.hoisted(() => ({
	createAppWindow: vi.fn(),
	showOnActiveDesktop: vi.fn(),
	windowContext: {
		views: {} as { trayViewWindow?: unknown },
		main: null as unknown,
		sendToAllViews: () => {},
	},
}));

vi.mock("electron", () => ({ screen: {} }));
vi.mock("@electron-toolkit/utils", () => ({ platform: { isMacOS: false, isWindows: true } }));
vi.mock("@main/core/baseProvider", () => ({
	BaseProvider: class {
		windowContext = windowContext;
		getProvider() {
			return { get: () => false, onSettingChange: () => {}, Tray: null };
		}
	},
}));
vi.mock("@main/domain/showOnActiveDesktop", () => ({ showOnActiveDesktop }));
vi.mock("@main/domain/trayPosition", () => ({ positionNearTray: () => {} }));
vi.mock("@main/handlers/quitPolicy", () => ({ isAppQuitting: () => false, shouldCancelWindowClose: () => false }));
vi.mock("@main/trpc/routers/settings/service", () => ({ default: class {} }));
vi.mock("@main/trpc/routers/tray/service", () => ({ default: class {} }));
vi.mock("@main/windows/windowUtils", () => ({
	createAppWindow,
	wrapWindowHandler: async () => ({ state: null, saveState: () => {}, restored: false }),
}));

import TrayViewProvider from "./service";

function fakeWindow(visible = false, minimized = false, focused = false) {
	return {
		isDestroyed: () => false,
		isVisible: () => visible,
		isMinimized: () => minimized,
		isFocused: () => focused,
		hide: vi.fn(),
		minimize: vi.fn(),
		show: vi.fn(),
		focus: vi.fn(),
		moveTop: vi.fn(),
		restore: vi.fn(),
		on: vi.fn(),
		setResizable: vi.fn(),
		setMinimizable: vi.fn(),
		setMaximizable: vi.fn(),
		setMovable: vi.fn(),
		setAlwaysOnTop: vi.fn(),
		setSkipTaskbar: vi.fn(),
		setVisibleOnAllWorkspaces: vi.fn(),
		webContents: { on: vi.fn(), setBackgroundThrottling: vi.fn() },
	};
}

function deferredWindow() {
	let resolve!: (win: ReturnType<typeof fakeWindow>) => void;
	createAppWindow.mockReturnValueOnce(new Promise((r) => (resolve = r)));
	return (win: ReturnType<typeof fakeWindow>) => resolve(win);
}

describe("TrayViewProvider tray clicks", () => {
	afterEach(() => {
		vi.clearAllMocks();
		windowContext.views = {};
		windowContext.main = null;
	});

	it("shows the mini-player on a single click", async () => {
		const resolveWindow = deferredWindow();
		const provider = new TrayViewProvider({} as never);
		const toggled = provider.toggle();
		resolveWindow(fakeWindow());
		expect(await toggled).not.toBeNull();
		expect(showOnActiveDesktop).toHaveBeenCalledTimes(1);
	});

	it("does not show the mini-player over the main window when a double-click lands while it is still loading", async () => {
		const main = fakeWindow(false);
		windowContext.main = main;
		const resolveWindow = deferredWindow();
		const provider = new TrayViewProvider({} as never);
		const toggled = provider.toggle();
		await provider.toggleMain();
		resolveWindow(fakeWindow());
		expect(await toggled).toBeNull();
		expect(showOnActiveDesktop).not.toHaveBeenCalled();
		expect(main.show).toHaveBeenCalledTimes(1);
		expect(main.focus).toHaveBeenCalledTimes(1);
	});

	it("minimizes the main window on a double-click when it is in front", async () => {
		const main = fakeWindow(true, false, true);
		windowContext.main = main;
		const miniPlayer = fakeWindow(true);
		windowContext.views.trayViewWindow = miniPlayer;
		await new TrayViewProvider({} as never).toggleMain();
		expect(main.minimize).toHaveBeenCalledTimes(1);
		expect(main.show).not.toHaveBeenCalled();
		expect(miniPlayer.hide).toHaveBeenCalledTimes(1);
	});

	it("minimizes the main window when the tray click just took its focus, with one blur listener when AfterInit repeats", async () => {
		const main = fakeWindow(true);
		windowContext.main = main;
		const provider = new TrayViewProvider({} as never);
		await provider.AfterInit();
		await provider.AfterInit();
		const blurListeners = main.on.mock.calls.filter(([event]) => event === "blur");
		expect(blurListeners).toHaveLength(1);
		blurListeners[0][1]();
		await provider.toggleMain();
		expect(main.minimize).toHaveBeenCalledTimes(1);
	});

	it("brings a covered main window to the front on a double-click", async () => {
		const main = fakeWindow(true);
		windowContext.main = main;
		await new TrayViewProvider({} as never).toggleMain();
		expect(main.minimize).not.toHaveBeenCalled();
		expect(main.focus).toHaveBeenCalledTimes(1);
		expect(main.moveTop).toHaveBeenCalledTimes(1);
	});

	it("restores the main window on a double-click when it is minimized", async () => {
		const main = fakeWindow(true, true);
		windowContext.main = main;
		await new TrayViewProvider({} as never).toggleMain();
		expect(main.minimize).not.toHaveBeenCalled();
		expect(main.restore).toHaveBeenCalledTimes(1);
		expect(main.focus).toHaveBeenCalledTimes(1);
	});
});
