import {expect} from "chai";
import {describe} from "mocha";
import {State, Tree, TreeRecord} from "../../../../script";

describe("Tree", () => {
	const nodes = (): TreeRecord[] => [
		{id: "a", text: "A", children: [{id: "a1", text: "A1", children: [{id: "a11", text: "A11", children: []}]}]},
		{id: "b", text: "B", children: [{id: "b1", text: "B1", children: []}]}
	];

	const createTree = async () => {
		const tree = new Tree(() => nodes());
		tree.stateId = "tree-test";
		tree.render(document.body);
		await tree.store.load();
		return tree;
	};

	const texts = (tree: Tree) => tree.store.getArray().map(r => r.text);
	const node = (tree: Tree, id: string) => tree.store.getArray().find(r => r.id == id)!;

	afterEach(() => State.get().removeItem("tree-test"));

	it("Remembers the expanded nodes in the state", async () => {
		const tree = await createTree();
		expect(texts(tree)).to.deep.equal(["A", "B"]);

		await tree.expand(node(tree, "a"));
		await tree.expand(node(tree, "b"));
		expect(texts(tree)).to.deep.equal(["A", "A1", "B", "B1"]);
		expect(State.get().getItem("tree-test").expanded).to.deep.equal(["a", "b"]);

		tree.collapse(node(tree, "b"));
		expect(State.get().getItem("tree-test").expanded).to.deep.equal(["a"]);
		tree.remove();

		// a new tree, like after a reload of the page
		const again = await createTree();
		expect(texts(again)).to.deep.equal(["A", "A1", "B"]);
		again.remove();
	});

	it("Expands remembered nested nodes when their parent loads", async () => {
		State.get().setItem("tree-test", {expanded: ["a", "a1"]});
		const tree = await createTree();
		expect(texts(tree)).to.deep.equal(["A", "A1", "A11", "B"]);
		tree.remove();
	});

	it("Expands remembered nodes that loaded before the state", async () => {
		const tree = new Tree(() => nodes());
		tree.render(document.body);
		await tree.store.load();
		tree.stateId = "tree-test";
		State.get().setItem("tree-test", {expanded: ["b"]});
		tree.initState();
		await new Promise(r => setTimeout(r));
		expect(texts(tree)).to.deep.equal(["A", "B", "B1"]);
		tree.remove();
	});

	describe("reload", () => {
		const rows = (tree: Tree) => [...tree.el.getElementsByClassName("data")] as HTMLElement[];

		it("Keeps the rows that didn't change and renders the changed ones again", async () => {
			let data = nodes();
			const tree = new Tree(() => data);
			tree.render(document.body);
			await tree.store.load();
			await tree.expand(node(tree, "a"));
			const before = rows(tree);
			const a1 = node(tree, "a1");

			data = nodes();
			data[0].children![0].text = "A1 changed";
			await tree.store.reload();

			expect(texts(tree)).to.deep.equal(["A", "A1 changed", "B"]);
			expect(node(tree, "a1")).to.equal(a1, "the record stays");
			const after = rows(tree);
			expect(after[1]).to.not.equal(before[1]);
			expect(after[0]).to.equal(before[0]);
			expect(after[2]).to.equal(before[2]);
			tree.remove();
		});

		it("Replaces the nodes when the structure changed, without removing the rows before the nodes are loaded", async () => {
			let data = nodes();
			let release: () => void = () => {};
			let wait = false;
			const tree = new Tree(async () => {
				if (wait) {
					await new Promise<void>(r => release = r);
				}
				return data;
			});
			tree.render(document.body);
			await tree.store.load();
			await tree.expand(node(tree, "a"));

			data = nodes();
			data.push({id: "c", text: "C", children: []});
			wait = true;
			const reloading = tree.store.reload();
			// the provider is still loading: the tree shows what it showed
			await new Promise(r => setTimeout(r));
			expect(rows(tree)).to.have.length(3);
			release();
			await reloading;
			await new Promise(r => setTimeout(r));
			expect(texts(tree)).to.deep.equal(["A", "A1", "B", "C"]);
			tree.remove();
		});

		it("Forgets the children of a collapsed node, which load again when it's expanded", async () => {
			let data = nodes();
			const tree = new Tree(() => data);
			tree.render(document.body);
			await tree.store.load();
			await tree.expand(node(tree, "b"));
			tree.collapse(node(tree, "b"));

			data = nodes();
			data[1].children = [{id: "b1", text: "B1 new", children: []}];
			await tree.store.reload();
			await tree.expand(node(tree, "b"));
			expect(texts(tree)).to.deep.equal(["A", "B", "B1 new"]);
			tree.remove();
		});
	});

	describe("refreshRow", () => {
		it("Renders the row of a record that changed in place", async () => {
			const tree = new Tree(() => nodes());
			tree.render(document.body);
			await tree.store.load();
			const record = node(tree, "b");
			const before = [...tree.el.getElementsByClassName("data")];
			record.text = "B changed";
			tree.store.recordChanged(record);
			const after = [...tree.el.getElementsByClassName("data")] as HTMLElement[];
			expect(after[1]).to.not.equal(before[1]);
			expect(after[0]).to.equal(before[0]);
			expect((after[1].querySelector(".label") as HTMLElement).innerText).to.equal("B changed");
			tree.remove();
		});
	});
});
