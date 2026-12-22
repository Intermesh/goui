import {expect} from "chai";
import {describe} from "mocha";
import {btn, checkboxselectcolumn, column, comp, datetimecolumn, menu, menucolumn, root, store, table, tree} from "../../../../script";

/**
 * A media query list that the test switches. jsdom has no matchMedia.
 */
function fakeMatchMedia(matches: boolean) {
	const listeners: (() => void)[] = [];
	const mql = {
		matches,
		addEventListener: (_type: string, l: () => void) => listeners.push(l),
		removeEventListener: (_type: string, l: () => void) => listeners.splice(listeners.indexOf(l), 1),
		set(m: boolean) {
			this.matches = m;
			listeners.forEach(l => l());
		},
		listeners,
		queries: [] as string[]
	};
	const original = (window as any).matchMedia;
	(window as any).matchMedia = (query: string) => {
		if(query.includes("pointer")) {
			// a device without a touch screen
			return {matches: false, addEventListener: () => {}, removeEventListener: () => {}};
		}
		mql.queries.push(query);
		return mql;
	};
	return {mql, restore: () => (window as any).matchMedia = original};
}

describe("Table class", () => {
	describe("loadingSkeleton", () => {

		it("Shows a placeholder cell for every visible column", function () {
			const t = table({
				store: store(),
				columns: [
					column({id: "name"}),
					column({id: "email"}),
					column({id: "phone", hidden: true})
				]
			});
			root.items.add(t);

			t.store.fire("beforeload", {append: false, reload: false});

			const rows = t.el.querySelectorAll("tbody.goui-skeleton tr");
			expect(rows.length).to.be.greaterThan(0);
			expect(rows[0].querySelectorAll("td").length).to.equal(2);
			expect(t.el.querySelector("tbody.goui-skeleton .data")).to.equal(null);

			t.store.loadData([{name: "A", email: "a@example.com"}], false);
			expect(t.el.querySelector(".goui-skeleton")).to.equal(null);

			t.remove();
		});
	});

	describe("cls", () => {

		it("Accepts extra spaces in the classes of a column", function () {
			for (const headers of [true, false]) {
				const t = table({
					store: store(),
					headers,
					columns: [column({id: "name", header: "Name", cls: " bold  red "})]
				});
				root.items.add(t);
				t.store.loadData([{name: "A"}], false);

				const td = t.el.querySelector("tr.data td")!;
				expect(td.className.split(" ")).to.include.members(["bold", "red"]);
				const header = headers ? t.el.querySelector("thead th")! : t.el.querySelector("colgroup col")!;
				expect(header.classList.contains("bold")).to.equal(true);

				t.remove();
			}
		});
	});

	describe("sort", () => {

		function createTable() {
			const t = table({
				store: store({sort: [{property: "name", isAscending: true}]}),
				columns: [
					column({id: "name", header: "Name", sortable: true}),
					column({id: "email", header: "E-mail", sortable: true}),
					column({id: "phone", header: "Phone"})
				]
			});
			root.items.add(t);
			t.store.loadData([{name: "A", email: "a@example.com", phone: "1"}], false);
			return t;
		}

		it("Sorts by a column and reverses the order when sorted by it already", function () {
			const t = createTable();
			const th = (id: string) => t.findColumnById(id)!.headerEl as HTMLElement;

			t.sort("email");
			expect(t.store.sort).to.deep.equal([{property: "email", isAscending: true}]);
			expect(th("email").classList.contains("sorted")).to.equal(true);
			expect(th("email").classList.contains("asc")).to.equal(true);
			expect(th("name").classList.contains("sorted")).to.equal(false);

			t.sort("email");
			expect(t.store.sort[0].isAscending).to.equal(false);
			expect(th("email").classList.contains("desc")).to.equal(true);

			t.sort("name", true);
			expect(t.store.sort).to.deep.equal([{property: "name", isAscending: true}]);

			// a click on the header does the same
			th("email").click();
			expect(t.store.sort[0].property).to.equal("email");

			t.remove();
		});

		it("Makes the columns button a sort button in compact rows", function () {
			const {mql, restore} = fakeMatchMedia(false);
			// jsdom has no ResizeObserver, which a menu uses to stay aligned
			const resizeObserver = (window as any).ResizeObserver;
			(window as any).ResizeObserver = class {observe() {} disconnect() {}};
			const t = createTable();
			const button = t.getVisibleColumnButton();
			const iconOnly = t.initVisibleColumnButton(btn({icon: "view_column"}));

			const items = () => {
				t.getVisibleColumnMenu().hide();
				t.getVisibleColumnMenu().show();
				return [...t.getVisibleColumnMenu().items];
			};

			expect(button.icon).to.equal("view_column");
			expect(button.text).to.equal("View columns");
			// the checkboxes of the columns
			expect(items().length).to.equal(3);

			mql.set(true);
			expect(button.icon).to.equal("sort");
			expect(button.text).to.equal("Sort");
			expect(iconOnly.icon).to.equal("sort");
			expect(iconOnly.text).to.equal("");
			expect(iconOnly.title).to.equal("Sort");

			// the sortable columns, the current one pressed with the order
			let sortItems = items() as any[];
			expect(sortItems.map(b => b.text)).to.deep.equal(["Name", "E-mail"]);
			expect(sortItems[0].icon).to.equal("arrow_upward");
			expect(sortItems[0].el.classList.contains("pressed")).to.equal(true);
			expect(sortItems[1].icon).to.equal("");

			sortItems[1].el.click();
			expect(t.store.sort[0].property).to.equal("email");
			sortItems = items() as any[];
			expect(sortItems[1].icon).to.equal("arrow_upward");

			mql.set(false);
			expect(button.icon).to.equal("view_column");
			expect(button.text).to.equal("View columns");
			expect(iconOnly.title).to.equal("View columns");

			// a new table that gets the button while it's a sort button, like in reports
			mql.set(true);
			const t2 = createTable();
			t2.initVisibleColumnButton(button);
			mql.set(false);
			expect(button.text).to.equal("View columns");
			t2.getVisibleColumnMenu().remove();
			t2.remove();

			t.getVisibleColumnMenu().remove();
			t.remove();
			(window as any).ResizeObserver = resizeObserver;
			restore();
		});
	});

	describe("headers", () => {
		it("Marks a table with headers, for the sticky headings of groups", () => {
			const t = table({store: store(), columns: [column({id: "name", header: "Name"})]});
			t.render(document.body);
			expect(t.el.classList.contains("has-headers")).to.equal(true);
			t.remove();

			const without = table({store: store(), headers: false, columns: [column({id: "name"})]});
			without.render(document.body);
			expect(without.el.classList.contains("has-headers")).to.equal(false);
			without.remove();
		});
	});

	describe("compact", () => {

		const records = [{name: "Alpha", email: "a@example.com", modifiedAt: null}, {name: "Beta", email: "b@example.com", modifiedAt: null}];

		function createTable(compact: any, extra: any = {}) {
			const t = table({
				store: store(),
				columns: [
					column({id: "name", header: "Name", htmlEncode: false, renderer: v => "<b>" + v + "</b>"}),
					column({id: "email", header: "E-mail", hidden: true}),
					datetimecolumn({id: "modifiedAt", header: "Modified"})
				],
				compact,
				...extra
			});
			root.items.add(t);
			t.store.loadData(records, false);
			return t;
		}

		it("Gives the cell at the start the compact width of its column", function () {
			const {restore} = fakeMatchMedia(true);
			const t = table({
				store: store(),
				columns: [
					column({id: "avatar", header: "Avatar", width: 200, compactPosition: "start", compactWidth: 64}),
					column({id: "name", header: "Name"}),
					column({id: "more", header: "More", width: 32, compactPosition: "end"})
				],
				compact: {lines: ["name"]}
			});
			root.items.add(t);
			t.store.loadData([{avatar: "A", name: "Alpha"}], false);

			const sides = t.el.querySelectorAll<HTMLElement>("tr.data td.compact-side");
			expect(sides.length).to.equal(2);
			expect(sides[0].style.width).to.equal("6.4rem");
			// the cell between the sides takes all the width, so the side needs a minimum too
			expect(sides[0].style.minWidth).to.equal("6.4rem");
			// without a compact width the stylesheet sets it, not the width of the column
			expect(sides[1].style.width).to.equal("");

			t.remove();
			restore();
		});

		it("Renders the lines with the column renderers on a small screen", function () {
			const {restore} = fakeMatchMedia(true);
			const t = createTable({lines: [["name", "modifiedAt"], "email"]});

			expect(t.isCompact()).to.equal(true);
			expect(t.el.classList.contains("compact-rows")).to.equal(true);

			const row = t.el.querySelector("tr.data")!;
			expect(row.querySelectorAll("td").length).to.equal(1);

			const lines = row.querySelectorAll(".compact-line");
			expect(lines.length).to.equal(2);
			expect(lines[0].classList.contains("primary")).to.equal(true);
			expect(lines[0].querySelectorAll(".compact-value").length).to.equal(2);
			expect(lines[0].querySelector(".compact-value b")!.textContent).to.equal("Alpha");
			// the renderer of the date column
			expect((lines[0].querySelectorAll(".compact-value")[1] as HTMLElement).innerText).to.equal("-");
			// a hidden column can be a line
			expect((lines[1].querySelector(".compact-value") as HTMLElement).innerText).to.equal("a@example.com");

			t.remove();
			restore();
		});

		it("Renders at most 3 lines and skips unknown columns", function () {
			const {restore} = fakeMatchMedia(true);
			const t = createTable({lines: ["name", "email", ["modifiedAt", "nope"], "name"]});

			const lines = t.el.querySelectorAll("tr.data")[0].querySelectorAll(".compact-line");
			expect(lines.length).to.equal(3);
			expect(lines[2].querySelectorAll(".compact-value").length).to.equal(1);

			t.remove();
			restore();
		});

		it("Renders the row with a custom renderer", function () {
			const {restore} = fakeMatchMedia(true);
			const t = createTable({renderer: (r: any) => [comp({cls: "custom", text: r.name + " <" + r.email + ">"})]});

			const cell = t.el.querySelector("tr.data td.compact-cell")!;
			expect(cell.querySelector<HTMLElement>(".custom")!.innerText).to.equal("Alpha <a@example.com>");

			t.remove();
			restore();
		});

		it("Renders the columns on a big screen", function () {
			const {restore} = fakeMatchMedia(false);
			const t = createTable({lines: ["name"]});

			expect(t.isCompact()).to.equal(false);
			expect(t.el.classList.contains("compact-rows")).to.equal(false);
			expect(t.el.querySelector("tr.data")!.querySelectorAll("td").length).to.equal(2);

			t.remove();
			restore();
		});

		it("Switches when the media query changes and keeps the selection", function () {
			const {mql, restore} = fakeMatchMedia(false);
			const t = createTable({lines: ["name"]});
			t.rowSelectionConfig = true;
			t.rowSelection!.add(t.store.get(1)!);

			mql.set(true);
			expect(t.isCompact()).to.equal(true);
			expect(t.el.querySelectorAll("tr.data td.compact-cell").length).to.equal(2);
			expect(t.el.querySelectorAll("tr.data")[1].classList.contains("selected")).to.equal(true);

			mql.set(false);
			expect(t.el.querySelectorAll("tr.data td.compact-cell").length).to.equal(0);
			expect(t.el.querySelector("tr.data")!.querySelectorAll("td").length).to.equal(2);

			t.remove();
			expect(mql.listeners.length).to.equal(0);
			restore();
		});

		it("Shows one placeholder cell per row while loading", function () {
			const {restore} = fakeMatchMedia(true);
			const t = createTable({lines: ["name"]});

			t.store.fire("beforeload", {append: false, reload: false});
			expect(t.el.querySelector("tbody.goui-skeleton tr")!.querySelectorAll("td").length).to.equal(1);

			t.remove();
			restore();
		});
		it("Shows the first 3 visible columns when compact isn't set", function () {
			const {restore} = fakeMatchMedia(true);
			const t = createTable(undefined);

			expect(t.isCompact()).to.equal(true);
			const lines = t.el.querySelector("tr.data")!.querySelectorAll(".compact-line");
			// the e-mail column is hidden
			expect(lines.length).to.equal(2);
			expect(lines[0].querySelector(".compact-value b")!.textContent).to.equal("Alpha");

			t.remove();
			restore();
		});

		it("Isn't compact when it's disabled, for a table without headers or for a tree", function () {
			const {restore} = fakeMatchMedia(true);

			const disabled = createTable(false);
			expect(disabled.isCompact()).to.equal(false);
			expect(disabled.el.querySelector("tr.data td.compact-cell")).to.equal(null);
			disabled.remove();

			const noHeaders = createTable(undefined, {headers: false});
			expect(noHeaders.isCompact()).to.equal(false);
			noHeaders.remove();

			// a table without headers that asks for it
			const asked = createTable({lines: ["name"]}, {headers: false});
			expect(asked.isCompact()).to.equal(true);
			asked.remove();

			const tr = tree({nodeProvider: () => []});
			root.items.add(tr);
			expect(tr.isCompact()).to.equal(false);
			tr.remove();

			restore();
		});

		it("Applies a change of compact after rendering", function () {
			const {mql, restore} = fakeMatchMedia(true);
			const t = createTable({lines: ["name"]});

			t.compact = {lines: ["email"]};
			expect((t.el.querySelector("tr.data .compact-value") as HTMLElement).innerText).to.equal("a@example.com");
			expect(mql.listeners.length).to.equal(1);

			t.compact = false;
			expect(t.isCompact()).to.equal(false);
			expect(t.el.classList.contains("compact-rows")).to.equal(false);
			expect(t.el.querySelector("tr.data")!.querySelectorAll("td").length).to.equal(2);
			expect(mql.listeners.length).to.equal(0);

			t.compact = undefined;
			expect(t.isCompact()).to.equal(true);
			expect(mql.listeners.length).to.equal(1);

			t.remove();
			expect(mql.listeners.length).to.equal(0);
			restore();
		});

		it("Uses the small device breakpoint of the stylesheet", function () {
			const {mql, restore} = fakeMatchMedia(true);
			document.documentElement.style.setProperty("--breakpoint-small", "600px");

			const t = createTable(undefined);
			expect(mql.queries).to.deep.equal(["(max-width: 600px)"]);
			t.remove();

			document.documentElement.style.removeProperty("--breakpoint-small");
			const t2 = createTable({lines: ["name"], media: "(max-width: 100px)"});
			expect(mql.queries[1]).to.equal("(max-width: 100px)");
			t2.remove();

			restore();
		});

		it("Keeps the checkbox and the menu in their own cells", async function () {
			const {restore} = fakeMatchMedia(true);
			const rowMenu = menu({}, btn({text: "Delete"}));
			const t = table({
				store: store(),
				rowSelectionConfig: {multiSelect: true},
				columns: [
					checkboxselectcolumn(),
					column({id: "name", header: "Name"}),
					column({id: "email", header: "E-mail"}),
					menucolumn({menu: rowMenu})
				]
			});
			root.items.add(t);
			t.store.loadData(records, false);

			let rowClicks = 0;
			t.on("rowclick", () => rowClicks++);

			const cells = t.el.querySelector("tr.data")!.querySelectorAll("td");
			expect(cells.length).to.equal(3);
			expect(cells[0].classList.contains("compact-side")).to.equal(true);
			expect(cells[0].classList.contains("checkbox-select-column")).to.equal(true);
			expect(cells[1].classList.contains("compact-cell")).to.equal(true);
			expect(cells[1].querySelectorAll(".compact-line").length).to.equal(2);
			expect(cells[2].classList.contains("menu-column")).to.equal(true);

			// the checkbox follows the selection, which fires its change buffered
			t.rowSelection!.add(t.store.get(0)!);
			await new Promise(resolve => setTimeout(resolve));
			const checkbox = cells[0].querySelector<HTMLInputElement>("input[type=checkbox]")!;
			expect(checkbox.checked).to.equal(true);

			// the menu button doesn't click the row
			cells[2].querySelector<HTMLButtonElement>("button")!.click();
			expect(rowClicks).to.equal(0);
			expect(rowMenu.hidden).to.equal(false);

			cells[1].click();
			expect(rowClicks).to.equal(1);

			t.remove();
			restore();
		});
		it("Leaves out the menu when a swipe action opens it", function () {
			const {restore} = fakeMatchMedia(true);
			const create = (swipeActionsConfig: any) => {
				const t = table({
					store: store(),
					columns: [column({id: "name", header: "Name"}), menucolumn({menu: menu({}, btn({text: "Delete"}))})],
					swipeActionsConfig
				});
				root.items.add(t);
				t.store.loadData(records, false);
				return t;
			};
			const cellCount = (t: any, i: number) => t.el.querySelectorAll("tr.data")[i].querySelectorAll("td").length;

			const swipeMenu = create({mouse: true, end: (r: any) => r.name == "Alpha" ? [{icon: "more_vert", text: "More", menu: "row"}] : []});
			// Alpha has the menu a swipe away, Beta doesn't
			expect(cellCount(swipeMenu, 0)).to.equal(1);
			expect(cellCount(swipeMenu, 1)).to.equal(2);
			swipeMenu.remove();

			// without a touch screen only the mouse could swipe, and it may not
			const noTouch = create({end: [{icon: "more_vert", text: "More", menu: "row"}]});
			expect(noTouch.swipeActions!.isUsable()).to.equal(false);
			expect(cellCount(noTouch, 0)).to.equal(2);
			noTouch.remove();

			restore();
		});

		it("Gives the column classes and the element of the value in a line to the renderer", function () {
			const {restore} = fakeMatchMedia(true);
			const elements: HTMLElement[] = [];
			const t = table({
				store: store(),
				columns: [
					column({id: "name", header: "Name", cls: "bold red", renderer: (v, record, td) => {
						elements.push(td);
						return v;
					}})
				]
			});
			root.items.add(t);
			t.store.loadData(records, false);

			const value = t.el.querySelector<HTMLElement>("tr.data .compact-value")!;
			expect(value.classList.contains("bold")).to.equal(true);
			expect(value.classList.contains("red")).to.equal(true);
			expect(elements[0]).to.equal(value);
			// the row, like for a renderer that colors it
			expect(elements[0].closest("tr")).to.equal(t.el.querySelector("tr.data"));

			t.remove();
			restore();
		});

		it("Keeps a sticky column at the end in its own cell", function () {
			const {restore} = fakeMatchMedia(true);
			const t = table({
				store: store(),
				columns: [
					column({id: "name", header: "Name", sticky: true}),
					column({id: "email", header: "E-mail"}),
					column({id: "actions", sticky: true, renderer: () => btn({icon: "more_vert"})})
				]
			});
			root.items.add(t);
			t.store.loadData(records, false);

			const cells = t.el.querySelector("tr.data")!.querySelectorAll("td");
			expect(cells.length).to.equal(2);
			// the sticky name at the start is a line
			expect(cells[0].querySelectorAll(".compact-line").length).to.equal(2);
			expect(cells[1].classList.contains("compact-side")).to.equal(true);
			expect(cells[1].querySelector("button")).to.not.equal(null);

			t.remove();
			restore();
		});
	});
});
