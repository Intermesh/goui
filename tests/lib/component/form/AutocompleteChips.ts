import {expect} from "chai";
import {before, describe} from "mocha";
import {autocompletechips, checkboxselectcolumn, column, root, store, table} from "../../../../script";

const rightsList = (multiSelect: boolean) => table({
	headers: false,
	store: store({
		data: [{id: "a", name: "A"}, {id: "b", name: "B"}]
	}),
	columns: [
		checkboxselectcolumn(),
		column({id: "name"})
	],
	rowSelectionConfig: {multiSelect}
});

const pressKey = (f: {editor: {el: HTMLElement}}, key: string) =>
	f.editor.el.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));

describe('AutocompleteChips class', () => {

	before(() => {
		// jsdom doesn't scroll, selecting a row scrolls it into view
		if(!HTMLElement.prototype.scrollIntoView) {
			HTMLElement.prototype.scrollIntoView = () => {};
		}
	});

	describe('Picking from the list', () => {

		it('Fires change when a value is added in a multi select list', () => {
			const list = rightsList(true);
			const f = autocompletechips({list, value: ["a"]});
			root.items.add(f);

			const changes: any[] = [];
			f.on("change", ({newValue}) => changes.push([...newValue]));

			// The menu opens and selects the current value, the user ticks "b" and the menu closes
			(f as any).menu.show();
			list.rowSelection!.add(list.store.get(0)!);
			list.rowSelection!.add(list.store.get(1)!);
			(f as any).menu.hide();

			expect(f.value).to.deep.equal(["a", "b"]);
			expect(changes).to.deep.equal([["a", "b"]]);
		});

		it('Fires change when a value is added in a single select list', () => {
			const list = rightsList(false);
			const f = autocompletechips({list});
			root.items.add(f);

			const changes: any[] = [];
			f.on("change", ({newValue}) => changes.push([...newValue]));

			(f as any).menu.show();
			list.rowSelection!.add(list.store.get(1)!);
			list.fire("rowclick", {storeIndex: 1, ev: new MouseEvent("click")} as any);

			expect(f.value).to.deep.equal(["b"]);
			expect(changes).to.deep.equal([["b"]]);
		});

		it('Adds the selected suggestion of a single select list on Enter', () => {
			const list = rightsList(false);
			const f = autocompletechips({list});
			root.items.add(f);

			const changes: any[] = [];
			f.on("change", ({newValue}) => changes.push([...newValue]));

			// typing opens the menu and the list selects its first row by itself
			(f as any).menu.show();
			list.rowSelection!.selectIndex(0);
			pressKey(f, "Enter");

			expect(f.value).to.deep.equal(["a"]);
			expect(changes).to.deep.equal([["a"]]);
			expect((f as any).menu.hidden).to.be.true;
		});

		it('Adds nothing from a single select list when the menu closes without Enter', () => {
			const list = rightsList(false);
			const f = autocompletechips({list});
			root.items.add(f);

			let changed = false;
			f.on("change", () => changed = true);

			// Escape
			(f as any).menu.show();
			list.rowSelection!.selectIndex(0);
			pressKey(f, "Escape");
			expect((f as any).menu.hidden).to.be.true;

			// clicking outside the field or moving the focus away hides the menu as well
			(f as any).menu.show();
			list.rowSelection!.selectIndex(0);
			(f as any).menu.hide();

			expect(f.value).to.be.empty;
			expect(changed).to.be.false;
		});

		it('Adds the typed text on Enter after Escape, not the suggestion that is still selected', async () => {
			const list = rightsList(false);
			const f = autocompletechips({list, textInputToValue: async (text: string) => text});
			root.items.add(f);

			(f as any).menu.show();
			list.rowSelection!.selectIndex(0);
			pressKey(f, "Escape");

			f.editor.el.innerText = "typed";
			pressKey(f, "Enter");
			// the typed text becomes a value asynchronously
			await new Promise(resolve => setTimeout(resolve));

			expect(f.value).to.deep.equal(["typed"]);
		});

		it('Fires no change when nothing changed', () => {
			const list = rightsList(true);
			const f = autocompletechips({list, value: ["a"]});
			root.items.add(f);

			let changed = false;
			f.on("change", () => changed = true);

			(f as any).menu.show();
			list.rowSelection!.add(list.store.get(0)!);
			(f as any).menu.hide();

			expect(f.value).to.deep.equal(["a"]);
			expect(changed).to.be.false;
		});
	});
});
