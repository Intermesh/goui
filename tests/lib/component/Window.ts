import {expect} from "chai";
import {describe} from "mocha";
import {comp, Window, win} from "../../../script";

/**
 * Makes matchMedia report a small device or not. jsdom has no matchMedia.
 */
function setSmallDevice(small: boolean | undefined) {
	if(small === undefined) {
		delete (window as any).matchMedia;
		return;
	}
	(window as any).matchMedia = (query: string) => ({
		matches: small && query.includes("max-width"),
		media: query,
		addEventListener() {},
		removeEventListener() {}
	});
}

function overlay() {
	const overlays = document.querySelectorAll<HTMLElement>(".goui-window-modal-overlay");
	return overlays[overlays.length - 1];
}

function windowEl() {
	const windows = document.querySelectorAll<HTMLElement>(".goui-window");
	return windows[windows.length - 1];
}

describe("Window class", () => {

	afterEach(() => {
		setSmallDevice(undefined);
	});

	describe("sheet", () => {

		it("Isn't maximized and has the sheet class", function () {
			const w = win({sheet: true, maximized: true, modal: true}, comp({text: "Hi"}));
			w.show();

			expect(w.el.classList.contains("sheet")).to.equal(true);
			expect(w.isMaximized()).to.equal(false);

			w.close();
		});

		it("Closes by the user on a tap next to it on a small device", function () {
			setSmallDevice(true);
			let byUser: boolean | undefined;
			const w = win({sheet: true, modal: true, listeners: {close: e => byUser = e.byUser}});
			w.show();
			expect(w.isSheet()).to.equal(true);

			overlay().click();

			expect(byUser).to.equal(true);
			expect(w.el.isConnected).to.equal(false);
		});

		it("Stays open on a tap next to it on a large screen", function () {
			setSmallDevice(false);
			const w = win({sheet: true, modal: true});
			w.show();
			expect(w.isSheet()).to.equal(false);

			overlay().click();

			expect(w.el.isConnected).to.equal(true);
			w.close();
		});

		it("Doesn't close an ordinary window on a tap next to it", function () {
			setSmallDevice(true);
			const w = win({modal: true});
			w.show();

			overlay().click();

			expect(w.el.isConnected).to.equal(true);
			w.close();
		});
	});

	describe("confirm", () => {

		it("Is a sheet and resolves false on a tap next to it", async function () {
			setSmallDevice(true);
			const p = Window.confirm("Sure?");
			expect(windowEl().classList.contains("sheet")).to.equal(true);

			overlay().click();

			expect(await p).to.equal(false);
		});

		it("Resolves true with yes", async function () {
			const p = Window.confirm("Sure?");
			windowEl().querySelector<HTMLElement>(".primary")!.click();
			expect(await p).to.equal(true);
		});
	});

	describe("alert", () => {

		it("Is a sheet that closes with the ok button", async function () {
			const p = Window.alert("Done", "Title");
			const el = windowEl();
			expect(el.classList.contains("sheet")).to.equal(true);

			el.querySelector<HTMLElement>(".primary")!.click();
			await p;
			expect(el.isConnected).to.equal(false);
		});
	});
});
