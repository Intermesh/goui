import {expect} from "chai";
import {describe} from "mocha";
import {btn, column, comp, list, List, Menu, menu, menucolumn, root, store, SwipeActions, SwipeActionsConfig, table} from "../../../script";

let time = 1000;

/**
 * Dispatch a pointer event with a fixed time stamp, so the swipe velocity doesn't depend on how fast the test runs
 */
function pointer(el: Element, type: string, x: number, y = 0, pointerType = "touch") {
	const ev = new (window as any).PointerEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX: x,
		clientY: y,
		pointerId: 1,
		pointerType,
		isPrimary: true,
		button: 0
	});
	time += 100;
	Object.defineProperty(ev, "timeStamp", {value: time});
	el.dispatchEvent(ev);
}

/**
 * A slow swipe from x 200 to the given x
 */
function swipe(el: Element, toX: number, pointerType = "touch") {
	pointer(el, "pointerdown", 200, 0, pointerType);
	const step = toX < 200 ? -15 : 15;
	for (let x = 200 + step; step < 0 ? x > toX : x < toX; x += step) {
		pointer(el, "pointermove", x, 0, pointerType);
	}
	pointer(el, "pointermove", toX, 0, pointerType);
	pointer(el, "pointerup", toX, 0, pointerType);
}

/**
 * Dispatch a touchmove of one finger and return whether a listener prevented it
 */
function touchmove(el: Element, x: number, y = 0) {
	const ev = new Event("touchmove", {bubbles: true, cancelable: true});
	Object.defineProperty(ev, "touches", {value: [{clientX: x, clientY: y}]});
	el.dispatchEvent(ev);
	return ev.defaultPrevented;
}

/**
 * Dispatch a wheel event and return whether a listener prevented it
 */
function wheel(el: Element, deltaX: number, deltaY = 0) {
	const ev = new (window as any).WheelEvent("wheel", {bubbles: true, cancelable: true, deltaX, deltaY});
	el.dispatchEvent(ev);
	return ev.defaultPrevented;
}

/**
 * Wait until a swipe by scrolling ended
 */
function wheelEnd() {
	return new Promise(resolve => setTimeout(resolve, SwipeActions.wheelEndDelay + 20));
}

function click(el: Element) {
	el.dispatchEvent(new MouseEvent("mousedown", {bubbles: true, cancelable: true, detail: 1}));
	el.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, detail: 1}));
}

function createList(swipeActionsConfig: SwipeActionsConfig, extra: Record<string, any> = {}) {
	const l = list({
		store: store(),
		renderer: r => [comp({cls: "name", text: r.name})],
		swipeActionsConfig,
		...extra
	});
	root.items.add(l);
	l.store.loadData([{id: 1, name: "A"}, {id: 2, name: "B"}], false);
	return l;
}

function rows(l: List) {
	return Array.from(l.el.querySelectorAll<HTMLElement>(".data"));
}

describe("SwipeActions class", () => {

	const deleted: any[] = [];
	const deleteAction = {
		icon: "delete" as const,
		text: "Delete",
		cls: "danger",
		handler: (record: any, index: number) => {
			deleted.push({record, index});
		}
	};

	beforeEach(() => {
		deleted.length = 0;
	});

	describe("swipe", () => {

		it("Reveals the end buttons when swiping to the left", function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[1];

			swipe(row.querySelector(".name")!, 100);

			expect(l.swipeActions!.isOpen()).to.equal(true);
			expect(l.swipeActions!.getOpenRow()).to.equal(row);
			expect(row.style.transform).to.equal("translateX(-72px)");

			const layer = l.el.querySelector(".swipe-actions-layer.end")!;
			expect(layer).to.not.equal(null);
			expect(layer.querySelectorAll(".swipe-action").length).to.equal(1);
			expect(layer.classList.contains("data")).to.equal(false);

			l.remove();
		});

		it("Keeps the swipe-actions class when cls is set", function () {
			const l = createList({end: [deleteAction]}, {cls: "fit"});
			l.cls = "fit scroll";

			expect(l.el.classList.contains("swipe-actions")).to.equal(true);

			l.remove();
		});

		it("Reveals the start buttons when swiping to the right", function () {
			const l = createList({start: [{text: "Archive", handler: () => {}}], end: [deleteAction]});

			swipe(rows(l)[0], 300);

			expect(l.swipeActions!.isOpen()).to.equal(true);
			expect(l.el.querySelector(".swipe-actions-layer.start")).to.not.equal(null);
			expect(l.el.querySelector(".swipe-actions-layer.end")).to.equal(null);
			expect(rows(l)[0].style.transform).to.equal("translateX(72px)");

			l.remove();
		});

		it("Snaps back after a short swipe", function () {
			const l = createList({end: [deleteAction]});

			swipe(rows(l)[0], 175);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(rows(l)[0].style.transform).to.equal("translateX(0px)");

			l.remove();
		});

		it("Keeps the row open when the browser cancels a long swipe", function () {
			const l = createList({start: [{text: "Edit", handler: () => {}}]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200);
			for (let x = 215; x <= 290; x += 15) {
				pointer(row, "pointermove", x);
			}
			pointer(row, "pointercancel", 290);

			expect(l.swipeActions!.isOpen()).to.equal(true);
			expect(row.style.transform).to.equal("translateX(72px)");

			l.remove();
		});

		it("Closes the row when the browser cancels a short swipe", function () {
			const l = createList({start: [{text: "Edit", handler: () => {}}]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200);
			pointer(row, "pointermove", 215);
			pointer(row, "pointermove", 230);
			pointer(row, "pointercancel", 230);

			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Prevents the touchmove of a swipe, so the browser doesn't navigate back", function () {
			const l = createList({start: [{text: "Edit", handler: () => {}}]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200);
			// too small to tell a swipe from a scroll
			expect(touchmove(row, 203)).to.equal(false);
			// before the pointermove of the same movement
			expect(touchmove(row, 215)).to.equal(true);
			pointer(row, "pointermove", 215);
			expect(touchmove(row, 230)).to.equal(true);
			pointer(row, "pointerup", 230);

			expect(touchmove(row, 240)).to.equal(false);

			l.remove();
		});

		it("Doesn't prevent the touchmove of a scroll or a swipe to a side without buttons", function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200);
			expect(touchmove(row, 205, 30)).to.equal(false);
			pointer(row, "pointermove", 205, 30);
			expect(touchmove(row, 100, 60)).to.equal(false);
			pointer(row, "pointerup", 100, 60);

			pointer(row, "pointerdown", 200);
			expect(touchmove(row, 230)).to.equal(false);
			pointer(row, "pointerup", 230);

			l.remove();
		});

		it("Doesn't swipe to a side without buttons", function () {
			const l = createList({end: [deleteAction]});

			swipe(rows(l)[0], 300);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(l.el.querySelector(".swipe-actions-layer")).to.equal(null);

			l.remove();
		});

		it("Leaves vertical movement to the browser", function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200, 0);
			pointer(row, "pointermove", 195, 30);
			pointer(row, "pointermove", 100, 60);
			pointer(row, "pointerup", 100, 60);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(row.style.transform).to.equal("");

			l.remove();
		});

		it("Ignores the mouse unless enabled", function () {
			const l = createList({end: [deleteAction]});

			swipe(rows(l)[0], 100, "mouse");
			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.swipeActionsConfig = {mouse: true};
			swipe(rows(l)[0], 100, "mouse");
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});

		it("Doesn't swipe when disabled", function () {
			const l = createList({end: [deleteAction]});
			l.swipeActions!.open(0);

			l.swipeActions!.disabled = true;
			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(l.el.classList.contains("swipe-actions")).to.equal(false);

			swipe(rows(l)[0], 100);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(l.swipeActions!.open(0)).to.equal(false);

			l.swipeActions!.disabled = false;
			expect(l.el.classList.contains("swipe-actions")).to.equal(true);
			swipe(rows(l)[0], 100);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});

		it("Gets the buttons per record from a function", function () {
			const l = createList({
				end: (record) => record.name == "A" ? [] : [deleteAction]
			});

			swipe(rows(l)[0], 100);
			expect(l.swipeActions!.isOpen()).to.equal(false);

			swipe(rows(l)[1], 100);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});
	});

	describe("wheel", () => {

		const delay = SwipeActions.wheelEndDelay;

		before(() => {
			SwipeActions.wheelEndDelay = 10;
		});

		after(() => {
			SwipeActions.wheelEndDelay = delay;
		});

		it("Reveals the end buttons when scrolling to the right", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[1];

			expect(wheel(row.querySelector(".name")!, 4)).to.equal(true);
			expect(row.style.transform).to.equal("");

			expect(wheel(row, 30)).to.equal(true);
			expect(row.style.transform).to.equal("translateX(-34px)");
			expect(wheel(row, 20)).to.equal(true);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			await wheelEnd();

			expect(l.swipeActions!.getOpenRow()).to.equal(row);
			expect(row.style.transform).to.equal("translateX(-72px)");
			expect(l.el.classList.contains("swiping")).to.equal(false);

			l.remove();
		});

		it("Reveals the start buttons when scrolling to the left", async function () {
			const l = createList({start: [{text: "Archive", handler: () => {}}], end: [deleteAction]});

			wheel(rows(l)[0], -60);
			await wheelEnd();

			expect(l.el.querySelector(".swipe-actions-layer.start")).to.not.equal(null);
			expect(rows(l)[0].style.transform).to.equal("translateX(72px)");

			l.remove();
		});

		it("Snaps back after a short scroll", async function () {
			const l = createList({end: [deleteAction]});

			wheel(rows(l)[0], 20);
			expect(l.swipeActions!.isOpen()).to.equal(true);
			await wheelEnd();

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(rows(l)[0].style.transform).to.equal("translateX(0px)");

			l.remove();
		});

		it("Runs the last end button when scrolling far to the right", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[1];

			// fingers don't slow down steadily
			[20, 30, 28, 30, 25, 20, 22, 10].forEach(d => wheel(row, d));
			expect(row.style.transform).to.equal("translateX(-185px)");
			expect(l.el.querySelector(".swipe-actions-layer.full")).to.not.equal(null);
			expect(deleted.length).to.equal(0);

			await wheelEnd();

			expect(deleted.length).to.equal(1);
			expect(deleted[0].record.id).to.equal(2);
			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Doesn't run a button when the scroll goes on after a flick, but opens the row", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			[8, 14].forEach(d => wheel(row, d));
			// the scroll slows down steadily after the fingers lifted
			for (let d = 20; d > 0; d -= 2) {
				expect(wheel(row, d)).to.equal(true);
			}
			// 8 + 14 + 20 and the first three events that slow down
			expect(row.style.transform).to.equal("translateX(-90px)");
			expect(l.el.querySelector(".swipe-actions-layer.full")).to.equal(null);

			await wheelEnd();

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);
			expect(row.style.transform).to.equal("translateX(-72px)");

			l.remove();
		});

		it("Opens the row by a flick that ends before half of the buttons", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			[4, 9, 8, 7, 6, 5, 4, 3, 2, 1].forEach(d => wheel(row, d));
			expect(row.style.transform).to.equal("translateX(-34px)");

			await wheelEnd();

			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});

		it("Follows the fingers again when they turn after slowing down", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			[60, 50, 40, 6, 5, 4, 3, 2].forEach(d => wheel(row, d));
			expect(row.style.transform).to.equal("translateX(-156px)");

			wheel(row, -100);
			expect(row.style.transform).to.equal("translateX(-56px)");

			await wheelEnd();

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});

		it("Stops at the buttons when fullSwipe is off", async function () {
			const l = createList({end: [deleteAction], fullSwipe: false});
			const row = rows(l)[0];

			[50, 60, 50, 60, 50, 60].forEach(d => wheel(row, d));
			expect(row.style.transform).to.equal("translateX(-72px)");

			wheel(row, -20);
			expect(row.style.transform).to.equal("translateX(-52px)");

			await wheelEnd();

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});

		it("Closes the open row when scrolling back", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];
			l.swipeActions!.open(0);

			wheel(row, -60);
			expect(row.style.transform).to.equal("translateX(-12px)");
			await wheelEnd();

			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Leaves a vertical scroll and a side without buttons to the browser", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			expect(wheel(row, 2, 30)).to.equal(false);
			// the scroll drifts sideways
			expect(wheel(row, 60, 0)).to.equal(false);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			await wheelEnd();

			expect(wheel(row, -5)).to.equal(false);
			expect(wheel(row, -60)).to.equal(false);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			await wheelEnd();

			l.remove();
		});

		it("Only closes the open row when scrolling on another row", async function () {
			const l = createList({end: [deleteAction]});
			l.swipeActions!.open(0);

			wheel(rows(l)[1], 60);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			await wheelEnd();
			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Stops when a button closes the row while the scroll goes on", async function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			wheel(row, 80);
			l.el.querySelector<HTMLElement>(".swipe-action")!.click();
			expect(deleted.length).to.equal(1);

			wheel(row, 80);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			await wheelEnd();

			l.remove();
		});

		it("Doesn't swipe when wheel is off, disabled or pinching", function () {
			const l = createList({end: [deleteAction], wheel: false});
			const row = rows(l)[0];

			expect(wheel(row, 60)).to.equal(false);

			l.swipeActions!.wheel = true;
			l.swipeActions!.disabled = true;
			expect(wheel(row, 60)).to.equal(false);

			l.swipeActions!.disabled = false;
			const ev = new (window as any).WheelEvent("wheel", {bubbles: true, cancelable: true, deltaX: 60, ctrlKey: true});
			row.dispatchEvent(ev);
			expect(ev.defaultPrevented).to.equal(false);
			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Swipes a table row from its buttons, which are outside the table", async function () {
			const container = comp();
			root.items.add(container);
			const t = table({
				store: store(),
				columns: [column({id: "name"})],
				swipeActionsConfig: {end: [deleteAction]}
			});
			container.items.add(t);
			t.store.loadData([{id: 1, name: "A"}], false);
			const row = t.el.querySelector<HTMLElement>("tr.data")!;
			t.swipeActions!.open(0);

			expect(wheel(t.el.parentElement!.querySelector(".swipe-action")!, -80)).to.equal(true);
			expect(row.style.transform).to.equal("translateX(0px)");
			await wheelEnd();

			expect(t.swipeActions!.isOpen()).to.equal(false);

			container.remove();
		});
	});

	describe("full swipe", () => {

		const archived: any[] = [];
		const archiveAction = {text: "Archive", handler: (record: any) => archived.push(record)};

		beforeEach(() => {
			archived.length = 0;
		});

		it("Runs the last end button when swiping far to the left", function () {
			const l = createList({end: [archiveAction, deleteAction]});

			// the buttons are 144px wide in jsdom, so a full swipe needs 192px
			swipe(rows(l)[1], 0);

			expect(deleted.length).to.equal(1);
			expect(deleted[0].record.id).to.equal(2);
			expect(archived.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Runs the first start button when swiping far to the right", function () {
			const l = createList({start: [archiveAction, deleteAction]});

			swipe(rows(l)[0], 400);

			expect(archived.length).to.equal(1);
			expect(archived[0].id).to.equal(1);
			expect(deleted.length).to.equal(0);

			l.remove();
		});

		it("Grows the outermost button and opens the row when the swipe goes back before the end", function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200);
			for (let x = 185; x >= 50; x -= 15) {
				pointer(row, "pointermove", x);
			}

			const layer = l.el.querySelector<HTMLElement>(".swipe-actions-layer")!,
				bar = layer.querySelector<HTMLElement>(".swipe-actions-bar")!;
			expect(row.style.transform).to.equal("translateX(-150px)");
			expect(bar.style.width).to.equal("150px");
			expect(layer.classList.contains("full")).to.equal(true);
			expect(layer.querySelector(".swipe-action-full")).to.not.equal(null);

			pointer(row, "pointermove", 100);
			expect(bar.style.width).to.equal("100px");
			expect(layer.classList.contains("full")).to.equal(false);

			pointer(row, "pointermove", 110);
			pointer(row, "pointerup", 110);

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);
			expect(row.style.transform).to.equal("translateX(-72px)");
			expect(bar.style.width).to.equal("");

			l.remove();
		});

		it("Doesn't run a button when the browser cancels a full swipe", function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			pointer(row, "pointerdown", 200);
			for (let x = 185; x >= 50; x -= 15) {
				pointer(row, "pointermove", x);
			}
			pointer(row, "pointercancel", 50);

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});

		it("Doesn't run a button when fullSwipe is off", function () {
			const l = createList({end: [deleteAction], fullSwipe: false});

			swipe(rows(l)[0], 0);

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);
			expect(l.el.querySelector(".swipe-action-full")).to.equal(null);

			l.remove();
		});

		it("Doesn't open a menu with a full swipe", function () {
			const l = createList({end: [deleteAction, {icon: "more_vert", text: "More", menu: "row"}]});

			swipe(rows(l)[0], 0);

			expect(deleted.length).to.equal(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);

			l.remove();
		});
	});

	describe("click", () => {

		it("Doesn't select or click the row after a swipe", function () {
			let rowClicks = 0;
			const l = createList({end: [deleteAction]}, {
				rowSelectionConfig: {multiSelect: false},
				listeners: {rowclick: () => rowClicks++}
			});
			const row = rows(l)[0];

			swipe(row, 100);
			click(row);

			expect(rowClicks).to.equal(0);
			expect(l.rowSelection!.getSelected().length).to.equal(0);

			l.remove();
		});

		it("Closes the open row on a tap without selecting it", function () {
			let rowClicks = 0;
			const l = createList({end: [deleteAction]}, {
				rowSelectionConfig: {multiSelect: false},
				listeners: {rowclick: () => rowClicks++}
			});
			const row = rows(l)[0];

			swipe(row, 100);
			pointer(row, "pointerdown", 150);
			pointer(row, "pointerup", 150);
			click(row);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(rowClicks).to.equal(0);
			expect(l.rowSelection!.getSelected().length).to.equal(0);

			l.remove();
		});

		it("Clicks the row on the next tap after closing it", function () {
			let rowClicks = 0;
			const l = createList({end: [deleteAction]}, {listeners: {rowclick: () => rowClicks++}});
			const row = rows(l)[0];

			swipe(row, 100);
			pointer(row, "pointerdown", 150);
			pointer(row, "pointerup", 150);
			click(row);
			expect(rowClicks).to.equal(0);

			pointer(row, "pointerdown", 150);
			pointer(row, "pointerup", 150);
			click(row);
			expect(rowClicks).to.equal(1);

			l.remove();
		});

		it("Closes the open row on a tap on another row", function () {
			let rowClicks = 0;
			const l = createList({end: [deleteAction]}, {listeners: {rowclick: () => rowClicks++}});

			swipe(rows(l)[0], 100);
			pointer(rows(l)[1], "pointerdown", 150);
			pointer(rows(l)[1], "pointerup", 150);
			click(rows(l)[1]);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(rowClicks).to.equal(0);

			l.remove();
		});

		it("Calls the handler with the record and closes the row", function () {
			const l = createList({end: [deleteAction]});

			swipe(rows(l)[1], 100);
			click(l.el.querySelector(".swipe-action")!);

			expect(deleted.length).to.equal(1);
			expect(deleted[0].record.id).to.equal(2);
			expect(deleted[0].index).to.equal(1);
			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});
	});

	describe("close", () => {

		it("Closes when the store loads", function () {
			const l = createList({end: [deleteAction]});

			swipe(rows(l)[0], 100);
			l.store.loadData([{id: 3, name: "C"}], false);

			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(l.el.querySelector(".swipe-actions-layer")).to.equal(null);

			l.remove();
		});

		it("Closes on escape", function () {
			const l = createList({end: [deleteAction]});

			swipe(rows(l)[0], 100);
			document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}));

			expect(l.swipeActions!.isOpen()).to.equal(false);

			l.remove();
		});

		it("Closes on a tap outside the list", function () {
			const l = createList({end: [deleteAction]});
			const outside = comp();
			root.items.add(outside);

			swipe(rows(l)[0], 100);
			pointer(outside.el, "pointerdown", 0);

			expect(l.swipeActions!.isOpen()).to.equal(false);

			outside.remove();
			l.remove();
		});

		it("Doesn't click next to the list with the tap that closes the row", function () {
			const l = createList({end: [deleteAction]});
			let clicks = 0;
			const outside = comp();
			outside.el.addEventListener("click", () => clicks++);
			root.items.add(outside);

			swipe(rows(l)[0], 100);
			pointer(outside.el, "pointerdown", 0);
			click(outside.el);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(clicks).to.equal(0);

			// the next tap clicks
			pointer(outside.el, "pointerdown", 0);
			click(outside.el);
			expect(clicks).to.equal(1);

			outside.remove();
			l.remove();
		});

		it("Doesn't click in the list next to the rows with the tap that closes the row", function () {
			const l = createList({end: [deleteAction]});
			let clicks = 0;
			l.el.addEventListener("click", () => clicks++);

			swipe(rows(l)[0], 100);
			// below the last row
			pointer(l.el, "pointerdown", 0);
			click(l.el);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(clicks).to.equal(0);

			l.remove();
		});

		it("Lets a mouse click next to the list click", function () {
			const l = createList({end: [deleteAction]});
			let clicks = 0;
			const outside = comp();
			outside.el.addEventListener("click", () => clicks++);
			root.items.add(outside);

			swipe(rows(l)[0], 100);
			pointer(outside.el, "pointerdown", 0, 0, "mouse");
			click(outside.el);
			expect(l.swipeActions!.isOpen()).to.equal(false);
			expect(clicks).to.equal(1);

			outside.remove();
			l.remove();
		});

		it("Removes the layer without animation", function () {
			const l = createList({end: [deleteAction]});
			const row = rows(l)[0];

			l.swipeActions!.open(0);
			expect(l.swipeActions!.isOpen()).to.equal(true);
			l.swipeActions!.close(false);

			expect(l.el.querySelector(".swipe-actions-layer")).to.equal(null);
			expect(row.style.transform).to.equal("");
			expect(row.classList.contains("swipe-row")).to.equal(false);

			l.remove();
		});
	});

	describe("Table", () => {

		it("Puts the layer next to the table, not in it", function () {
			const container = comp();
			root.items.add(container);
			const t = table({
				store: store(),
				columns: [column({id: "name"})],
				swipeActionsConfig: {end: [deleteAction]}
			});
			container.items.add(t);
			t.store.loadData([{id: 1, name: "A"}], false);

			const row = t.el.querySelector<HTMLElement>("tr.data")!;
			swipe(row.querySelector("td")!, 100);

			expect(t.swipeActions!.isOpen()).to.equal(true);
			expect(t.el.querySelector(".swipe-actions-layer")).to.equal(null);
			expect(container.el.querySelector(":scope > .swipe-actions-layer")).to.not.equal(null);

			click(container.el.querySelector(".swipe-action")!);
			expect(deleted[0].record.id).to.equal(1);

			container.remove();
		});
		describe("menu", () => {
			// jsdom has no ResizeObserver, which a menu uses to stay aligned
			let original: any;
			before(() => {
				original = (window as any).ResizeObserver;
				(window as any).ResizeObserver = class {observe() {} disconnect() {}};
			});
			after(() => {
				(window as any).ResizeObserver = original;
			});

			function createTable(rowMenu: Menu) {
				const container = comp();
				root.items.add(container);
				const t = table({
					store: store(),
					columns: [column({id: "name"}), menucolumn({menu: rowMenu})],
					swipeActionsConfig: {end: [{icon: "more_vert", text: "More", menu: "row"}]}
				});
				container.items.add(t);
				t.store.loadData([{id: 1, name: "A"}, {id: 2, name: "B"}], false);
				return {container, t, row: t.el.querySelectorAll<HTMLElement>("tr.data")[1]};
			}

			it("Opens the row menu for the row and keeps the row open until the menu closes", async function () {
				const clicked: number[] = [];
				const rowMenu = menu({}, btn({cls: "edit", text: "Edit", handler: () => clicked.push(rowMenu.dataSet.rowIndex)}));
				const {container, t, row} = createTable(rowMenu);

				expect(t.getRowMenu()).to.equal(rowMenu);

				swipe(row.querySelector("td")!, 100);
				click(container.el.querySelector(".swipe-action")!);

				expect(rowMenu.hidden).to.equal(false);
				expect(rowMenu.dataSet.rowIndex).to.equal(1);
				expect(rowMenu.dataSet.table).to.equal(t);

				// a tap in the menu is outside the row
				pointer(rowMenu.el, "pointerdown", 0);
				expect(t.swipeActions!.isOpen()).to.equal(true);

				// like a tap: the menu closes on mouse up, after the handler
				const item = rowMenu.el.querySelector<HTMLElement>(".edit")!;
				item.dispatchEvent(new MouseEvent("mouseup", {bubbles: true}));
				item.click();
				expect(clicked).to.deep.equal([1]);
				await new Promise(resolve => setTimeout(resolve));
				expect(rowMenu.hidden).to.equal(true);
				expect(t.swipeActions!.isOpen()).to.equal(false);

				container.remove();
				rowMenu.remove();
			});

			it("Closes the menu when the row closes", function () {
				const rowMenu = menu({}, btn({text: "Edit"}));
				const {container, t, row} = createTable(rowMenu);

				swipe(row.querySelector("td")!, 100);
				click(container.el.querySelector(".swipe-action")!);
				expect(rowMenu.hidden).to.equal(false);

				t.swipeActions!.close(false);
				expect(rowMenu.hidden).to.equal(true);

				// the menu can open again
				swipe(row.querySelector("td")!, 100);
				click(container.el.querySelector(".swipe-action")!);
				expect(rowMenu.hidden).to.equal(false);
				expect(t.swipeActions!.isOpen()).to.equal(true);

				container.remove();
				rowMenu.remove();
			});

			it("Closes the row when the list has no row menu", function () {
				const warn = console.warn;
				console.warn = () => {};
				const l = createList({end: [{icon: "more_vert", text: "More", menu: "row"}]});

				swipe(rows(l)[0], 100);
				click(l.el.querySelector(".swipe-action")!);
				expect(l.swipeActions!.isOpen()).to.equal(false);

				console.warn = warn;
				l.remove();
			});
		});
	});
});
