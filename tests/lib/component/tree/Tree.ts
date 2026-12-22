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
});
