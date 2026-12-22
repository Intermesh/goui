import {expect} from "chai";
import {describe} from "mocha";
import {comp, splitter} from "../../../script";

describe("DraggableComponent", () => {
	it("Turns off the mouse events of iframes while dragging, so the drag goes on over an iframe", () => {
		const panel = comp({width: 200});
		const s = splitter({resizeComponent: panel});
		const container = comp({cls: "hbox"}, panel, s);
		container.render(document.body);

		s.el.dispatchEvent(new MouseEvent("mousedown", {bubbles: true, button: 0, clientX: 200, clientY: 10}));
		expect(document.body.classList.contains("goui-dragging")).to.equal(true);

		document.dispatchEvent(new MouseEvent("mouseup", {bubbles: true, clientX: 250, clientY: 10}));
		expect(document.body.classList.contains("goui-dragging")).to.equal(false);

		container.remove();
	});
});
