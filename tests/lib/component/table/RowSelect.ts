import {expect} from "chai";
import {describe} from "mocha";
import {checkboxselectcolumn, column, mstbar, root, selectmodebtn, store, table, Table, tbar} from "../../../../script";

function createTable(extra: Record<string, any> = {}) {
	const t = table({
		store: store(),
		rowSelectionConfig: {multiSelect: true},
		columns: [column({id: "name", header: "Name"})],
		...extra
	});
	root.items.add(t);
	t.store.loadData([{id: 1, name: "A"}, {id: 2, name: "B"}, {id: 3, name: "C"}], false);
	return t;
}

function rows(t: Table) {
	return Array.from(t.el.querySelectorAll<HTMLElement>("tr.data"));
}

function tap(el: HTMLElement) {
	el.dispatchEvent(new MouseEvent("mousedown", {bubbles: true, cancelable: true, detail: 1}));
	el.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, detail: 1}));
}

function selectedNames(t: Table) {
	return t.rowSelection!.getSelected().map(r => r.record.name);
}

/**
 * selectionchange is buffered
 */
const tick = () => new Promise(resolve => setTimeout(resolve));

describe("RowSelect class", () => {
	describe("selectMode", () => {

		it("Toggles rows on a tap instead of replacing the selection", function () {
			const t = createTable();

			tap(rows(t)[0].querySelector("td")!);
			tap(rows(t)[1].querySelector("td")!);
			expect(selectedNames(t)).to.deep.equal(["B"]);

			t.rowSelection!.selectMode = true;
			tap(rows(t)[0].querySelector("td")!);
			tap(rows(t)[2].querySelector("td")!);
			expect(selectedNames(t)).to.deep.equal(["A", "C"]);
			expect(rows(t)[2].classList.contains("selected")).to.equal(true);

			tap(rows(t)[0].querySelector("td")!);
			expect(selectedNames(t)).to.deep.equal(["C"]);
			expect(rows(t)[0].classList.contains("selected")).to.equal(false);

			t.remove();
		});

		it("Clears the selection and restores clickToAdd when switched on and off", function () {
			const t = createTable();
			const changes: boolean[] = [];
			t.rowSelection!.on("selectmodechange", ({selectMode}) => changes.push(selectMode));

			t.rowSelection!.add(t.store.get(0)!);
			t.rowSelection!.selectMode = true;
			expect(selectedNames(t)).to.deep.equal([]);
			expect(t.rowSelection!.clickToAdd).to.equal(true);

			t.rowSelection!.add(t.store.get(1)!);
			t.rowSelection!.selectMode = false;
			expect(selectedNames(t)).to.deep.equal([]);
			expect(t.rowSelection!.clickToAdd).to.equal(false);

			// setting the same value again does nothing
			t.rowSelection!.selectMode = false;
			expect(changes).to.deep.equal([true, false]);

			t.remove();
		});

		it("Doesn't navigate to a tapped row", async function () {
			const t = createTable();
			const navigated: string[] = [];
			t.on("navigate", ({record}) => navigated.push(record.name));

			t.rowSelection!.selectMode = true;
			tap(rows(t)[1].querySelector("td")!);
			await tick();
			expect(navigated).to.deep.equal([]);

			t.rowSelection!.selectMode = false;
			tap(rows(t)[2].querySelector("td")!);
			await tick();
			expect(navigated).to.deep.equal(["C"]);

			t.remove();
		});

		it("Doesn't fire rowdblclick", function () {
			const t = createTable();
			let dblclicks = 0;
			t.on("rowdblclick", () => dblclicks++);
			const td = rows(t)[0].querySelector("td")!;

			td.dispatchEvent(new MouseEvent("dblclick", {bubbles: true, cancelable: true}));
			expect(dblclicks).to.equal(1);

			t.rowSelection!.selectMode = true;
			td.dispatchEvent(new MouseEvent("dblclick", {bubbles: true, cancelable: true}));
			expect(dblclicks).to.equal(1);

			t.remove();
		});

		it("Moves only the focus with the arrow keys", function () {
			const t = createTable();
			t.rowSelection!.selectMode = true;
			tap(rows(t)[0].querySelector("td")!);

			t.el.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true, cancelable: true}));
			expect(selectedNames(t)).to.deep.equal(["A"]);

			t.remove();
		});

		it("Shows a check mark when the table has no checkbox column", function () {
			const t = createTable();
			t.rowSelection!.selectMode = true;
			expect(t.el.classList.contains("select-mode")).to.equal(true);
			expect(t.el.classList.contains("select-mode-check")).to.equal(true);
			t.rowSelection!.selectMode = false;
			expect(t.el.classList.contains("select-mode")).to.equal(false);
			expect(t.el.classList.contains("select-mode-check")).to.equal(false);
			t.remove();

			const withCheckbox = createTable({columns: [checkboxselectcolumn(), column({id: "name", header: "Name"})]});
			withCheckbox.rowSelection!.selectMode = true;
			expect(withCheckbox.el.classList.contains("select-mode")).to.equal(true);
			expect(withCheckbox.el.classList.contains("select-mode-check")).to.equal(false);
			withCheckbox.remove();
		});

		it("Doesn't open swipe actions", function () {
			const t = createTable({swipeActionsConfig: {mouse: true, end: [{icon: "delete", text: "Delete"}]}});

			expect(t.swipeActions!.open(0)).to.not.equal(false);
			t.rowSelection!.selectMode = true;
			expect(t.swipeActions!.isOpen()).to.equal(false);
			expect(t.swipeActions!.open(0)).to.equal(false);

			t.remove();
		});
	});
});

describe("MultiSelectToolbar class", () => {

	function createToolbar() {
		const t = createTable();
		const selectBtn = selectmodebtn({table: t});
		const ms = mstbar({table: t});
		const bar = tbar({}, selectBtn, ms);
		root.items.add(bar);
		return {t, selectBtn, ms, bar};
	}

	it("Shows in select mode, also without a selection", async function () {
		const {t, selectBtn, ms, bar} = createToolbar();
		expect(ms.hidden).to.equal(true);

		selectBtn.el.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, detail: 1}));
		expect(t.rowSelection!.selectMode).to.equal(true);
		expect(ms.hidden).to.equal(false);
		expect((ms.el.querySelector("h3") as HTMLElement).innerText).to.equal("0 selected");

		tap(rows(t)[1].querySelector("td")!);
		await tick();
		expect((ms.el.querySelector("h3") as HTMLElement).innerText).to.equal("1 selected");

		bar.remove();
		t.remove();
	});

	it("Shows the select button only on a touch screen", function () {
		const t = createTable();
		expect(selectmodebtn({table: t}).hidden).to.equal(true);

		Object.defineProperty(navigator, "maxTouchPoints", {value: 5, configurable: true});
		try {
			expect(selectmodebtn({table: t}).hidden).to.equal(false);
		} finally {
			delete (navigator as any).maxTouchPoints;
		}

		t.remove();
	});

	it("Ends the select mode with the back button or when hidden after an action", function () {
		const {t, ms, bar} = createToolbar();

		t.rowSelection!.selectMode = true;
		ms.el.querySelector("button")!.click();
		expect(t.rowSelection!.selectMode).to.equal(false);
		expect(ms.hidden).to.equal(true);

		t.rowSelection!.selectMode = true;
		expect(ms.hidden).to.equal(false);
		ms.hide();
		expect(t.rowSelection!.selectMode).to.equal(false);

		bar.remove();
		t.remove();
	});

	it("Still shows for a selection of more than one row without select mode", async function () {
		const {t, ms, bar} = createToolbar();

		t.rowSelection!.add(t.store.get(0)!);
		await tick();
		expect(ms.hidden).to.equal(true);

		t.rowSelection!.add(t.store.get(1)!);
		await tick();
		expect(ms.hidden).to.equal(false);

		ms.el.querySelector("button")!.click();
		await tick();
		expect(selectedNames(t)).to.deep.equal([]);
		expect(ms.hidden).to.equal(true);

		bar.remove();
		t.remove();
	});
});
