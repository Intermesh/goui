import {expect} from "chai";
import {describe} from "mocha";
import {comp, list, List, root, store} from "../../../script";

/**
 * Dispatch a drag event, which jsdom doesn't have
 */
function drag(el: Element, type: string) {
	const e = new window.Event(type, {bubbles: true, cancelable: true});
	Object.assign(e, {
		x: 0, y: 0,
		dataTransfer: {setData: () => {}, setDragImage: () => {}, effectAllowed: "", dropEffect: "none"}
	});
	el.dispatchEvent(e);
	return e;
}

describe("Sortable class", () => {
	let source: List, target: List, drops: string[];

	const rows = (l: List) => Array.from(l.el.querySelectorAll(".data"));

	const createList = (name: string) => {
		const l = list({
			store: store({data: [{name: "A"}, {name: "B"}, {name: "C"}]}),
			renderer: r => [comp({text: r.name})],
			sortableGroup: "sortable-test",
			draggableRows: true,
			dropOn: true,
			listeners: {
				drop: ({fromIndex, toIndex}) => {
					drops.push(`${name}: ${fromIndex} on ${toIndex}`);
				}
			}
		});
		root.items.add(l);
		return l;
	};

	beforeEach(() => {
		drops = [];
		source = createList("source");
		target = createList("target");
	});

	afterEach(() => {
		source.remove();
		target.remove();
	});

	it("Fires drop once, on the list that the item is dropped on", () => {
		drag(rows(source)[0], "dragstart");
		expect(drag(rows(target)[2], "dragover").defaultPrevented).to.equal(true);
		drag(rows(target)[2], "drop");
		drag(rows(source)[0], "dragend");

		expect(drops).to.eql(["target: 0 on 2"]);
	});

	it("Fires no drop when the drag is cancelled, and cleans up", () => {
		drag(rows(source)[0], "dragstart");
		expect(rows(source)[0].classList.contains("drag-src")).to.equal(true);
		drag(rows(target)[2], "dragover");
		// escape, or released where it can't be dropped: the browser only fires dragend, on the source
		drag(rows(source)[0], "dragend");

		expect(drops).to.eql([]);
		expect(rows(source)[0].classList.contains("drag-src")).to.equal(false);
		expect(rows(target)[2].classList.contains("drag-over")).to.equal(false);
		expect(root.el.classList.contains("dragging")).to.equal(false);
	});

	it("Drops again after a cancelled drag", () => {
		drag(rows(source)[0], "dragstart");
		drag(rows(target)[2], "dragover");
		drag(rows(source)[0], "dragend");

		drag(rows(source)[1], "dragstart");
		drag(rows(target)[0], "dragover");
		drag(rows(target)[0], "drop");
		drag(rows(source)[1], "dragend");

		expect(drops).to.eql(["target: 1 on 0"]);
	});
});
