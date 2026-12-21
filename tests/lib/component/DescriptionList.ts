import {expect} from "chai";
import {describe} from "mocha";
import {Component, dl, DLRecord, root} from "../../../script";

/**
 * The tag and text of the elements in the list, so the items are on the page too
 */
function rendered(list: Component): string[] {
	const items = [...list.items].map(item => item.el.tagName.toLowerCase() + ":" + item.text);
	expect([...list.el.children]).to.deep.equal([...list.items].map(item => item.el), "The items are on the page");
	return items;
}

describe("DescriptionList class", () => {
	describe("records", () => {

		it("Renders the records given in the config", () => {
			const list = dl({records: [["From", "a@example.com"], ["To", "b@example.com", "c@example.com"]]});
			root.items.add(list);

			expect(rendered(list)).to.deep.equal(["dt:From", "dd:a@example.com", "dt:To", "dd:b@example.com", "dd:c@example.com"]);
			list.remove();
		});

		it("Renders records that are set after rendering", () => {
			const list = dl();
			root.items.add(list);
			list.records = [["From", "a@example.com"]];

			expect(rendered(list)).to.deep.equal(["dt:From", "dd:a@example.com"]);
			list.remove();
		});

		it("Doesn't change the records it's given", () => {
			const records: DLRecord = [["From", "a@example.com"]];
			const list = dl({records});
			root.items.add(list);

			expect(records).to.deep.equal([["From", "a@example.com"]]);
			list.remove();
		});

		it("Renders a value with a function", () => {
			const list = dl({records: [["Name", dd => dd.items.add(dl())]]});
			root.items.add(list);

			expect(list.items.get(1)!.items.get(0)).to.be.instanceOf(Component);
			list.remove();
		});
	});
});
