import {expect} from "chai";
import {describe} from "mocha";
import {btn, menu, root, tbar} from "../../../script";

describe("Menu class", () => {
	describe("Move items", () => {

		it("Removes the li of an item that moves to another component", function () {
			const b = btn({text: "Bold"}),
				m = menu({}, b),
				t = tbar({});

			root.items.add(m, t);

			expect(m.el.querySelectorAll("li").length).to.equal(1);

			// like a toolbar that takes a button back from its overflow menu
			t.items.add(b);

			expect(m.el.querySelectorAll("li").length).to.equal(0);
			expect(b.el.parentElement).to.equal(t.el);

			m.remove();
			t.remove();
		});

		it("Doesn't leave empty li's when an item moves back and forth", function () {
			const b = btn({text: "Bold"}),
				m = menu({}),
				t = tbar({}, b);

			root.items.add(m, t);

			for (let i = 0; i < 3; i++) {
				m.items.insert(0, b);
				t.items.add(b);
			}
			m.items.insert(0, b);

			const lis = m.el.querySelectorAll("li");
			expect(lis.length).to.equal(1);
			expect(lis[0].firstElementChild).to.equal(b.el);

			m.remove();
			t.remove();
		});

		it("Keeps the li's when the menu itself is detached and added again", function () {
			const b = btn({text: "Bold"}),
				m = menu({}, b);

			root.items.add(m);
			root.items.remove(m);
			root.items.add(m);

			const lis = m.el.querySelectorAll("li");
			expect(lis.length).to.equal(1);
			expect(lis[0].firstElementChild).to.equal(b.el);

			m.remove();
		});

		it("Removes the li when the item is removed", function () {
			const b = btn({text: "Bold"}),
				m = menu({}, b);

			root.items.add(m);
			b.remove();

			expect(m.el.querySelectorAll("li").length).to.equal(0);

			m.remove();
		});
	});
});
