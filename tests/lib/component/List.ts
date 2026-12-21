import {expect} from "chai";
import {describe} from "mocha";
import {btn, comp, list, root, store} from "../../../script";

describe("List class", () => {
	describe("emptyState", () => {

		it("Shows the empty state component instead of the HTML", function () {
			const s = store();
			const l = list({
				store: s,
				renderer: r => [comp({text: r.name})],
				emptyState: comp({cls: "my-empty"}, btn({text: "Add"}))
			});

			root.items.add(l);

			const empty = l.el.querySelector(".my-empty")!;
			expect(empty).to.not.equal(null);
			expect(empty.parentElement!.hidden).to.equal(false);
			expect(l.el.querySelector(".goui-empty-state")).to.equal(null);

			l.remove();
		});

		it("Hides the empty state when records are loaded", function () {
			const s = store();
			const l = list({
				store: s,
				renderer: r => [comp({text: r.name})],
				emptyState: comp({cls: "my-empty"})
			});

			root.items.add(l);
			s.loadData([{name: "A"}], false);

			expect(l.el.querySelector(".my-empty")!.parentElement!.hidden).to.equal(true);

			l.remove();
		});

		it("Removes the empty state with the list", function () {
			const emptyState = comp({cls: "my-empty"});
			const l = list({
				store: store(),
				renderer: r => [comp({text: r.name})],
				emptyState
			});

			root.items.add(l);
			l.remove();

			expect(emptyState.removed).to.equal(true);
		});

		it("Shows the HTML without an empty state component", function () {
			const l = list({
				store: store(),
				renderer: r => [comp({text: r.name})]
			});

			root.items.add(l);

			expect(l.el.querySelector(".goui-empty-state")).to.not.equal(null);

			l.remove();
		});
	});

	describe("loadingSkeleton", () => {

		const createList = () => {
			const s = store();
			const l = list({
				store: s,
				renderer: r => [comp({text: r.name})]
			});
			root.items.add(l);
			return l;
		}

		it("Shows placeholder rows instead of the empty state while the first rows load", function () {
			const l = createList();

			l.store.fire("beforeload", {append: false, reload: false});

			expect(l.el.querySelectorAll(".goui-skeleton li").length).to.be.greaterThan(0);
			expect(l.el.querySelector(".goui-skeleton .data")).to.equal(null);
			expect(l.el.querySelector(".goui-empty-state")!.parentElement!.hidden).to.equal(true);

			l.remove();
		});

		it("Doesn't add the placeholder rows twice", function () {
			const l = createList();

			l.store.fire("beforeload", {append: false, reload: false});
			l.store.fire("beforeload", {append: false, reload: false});

			expect(l.el.querySelectorAll(".goui-skeleton").length).to.equal(1);

			l.remove();
		});

		it("Removes the placeholder rows when the rows are loaded", function () {
			const l = createList();

			l.store.fire("beforeload", {append: false, reload: false});
			l.store.loadData([{name: "A"}], false);

			expect(l.el.querySelector(".goui-skeleton")).to.equal(null);
			expect(l.el.querySelectorAll(".data").length).to.equal(1);

			l.remove();
		});

		it("Removes the placeholder rows when loading fails", function () {
			const l = createList();

			l.store.fire("beforeload", {append: false, reload: false});
			l.onStoreLoadException({reason: "test", target: l.store} as any);

			expect(l.el.querySelector(".goui-skeleton")).to.equal(null);
			expect(l.el.querySelector(".goui-empty-state")!.parentElement!.hidden).to.equal(false);

			l.remove();
			document.querySelectorAll(".goui-window").forEach(w => w.remove());
		});

		it("Keeps the rows when it reloads", function () {
			const l = createList();
			l.store.loadData([{name: "A"}], false);

			l.store.fire("beforeload", {append: false, reload: true});

			expect(l.el.querySelector(".goui-skeleton")).to.equal(null);
			expect(l.el.classList.contains("skeleton-loading")).to.equal(false);
			expect(l.el.querySelectorAll(".data").length).to.equal(1);

			l.remove();
		});

		it("Hides the rows while it loads other rows", function () {
			const l = createList();
			l.store.loadData([{name: "A"}], false);

			l.store.fire("beforeload", {append: false, reload: false});

			expect(l.el.querySelector(".goui-skeleton")).to.not.equal(null);
			expect(l.el.classList.contains("skeleton-loading")).to.equal(true);

			l.store.loadData([{name: "B"}], false);

			expect(l.el.querySelector(".goui-skeleton")).to.equal(null);
			expect(l.el.classList.contains("skeleton-loading")).to.equal(false);

			l.remove();
		});

		it("Adds a few placeholder rows below the rows when it loads more", function () {
			const l = createList();
			l.store.loadData([{name: "A"}], false);

			l.store.fire("beforeload", {append: true, reload: false});

			expect(l.el.querySelectorAll(".goui-skeleton li").length).to.equal(3);
			expect(l.el.lastElementChild!.classList.contains("goui-skeleton")).to.equal(true);
			expect(l.el.classList.contains("skeleton-loading")).to.equal(false);

			l.remove();
		});

		it("Shows no placeholder rows when they are turned off", function () {
			const l = createList();
			l.loadingSkeleton = false;

			l.store.fire("beforeload", {append: false, reload: false});

			expect(l.el.querySelector(".goui-skeleton")).to.equal(null);

			l.remove();
		});
	});
});
