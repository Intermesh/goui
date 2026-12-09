import {expect} from "chai";
import {describe} from "mocha";
import {column, root, store, table} from "../../../../script";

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

			t.store.fire("beforeload", {append: false});

			const rows = t.el.querySelectorAll("tbody.goui-skeleton tr");
			expect(rows.length).to.be.greaterThan(0);
			expect(rows[0].querySelectorAll("td").length).to.equal(2);
			expect(t.el.querySelector("tbody.goui-skeleton .data")).to.equal(null);

			t.store.loadData([{name: "A", email: "a@example.com"}], false);
			expect(t.el.querySelector(".goui-skeleton")).to.equal(null);

			t.remove();
		});
	});
});
