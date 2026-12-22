import {expect} from "chai";
import {describe} from "mocha";
import {fab} from "../../../script";

describe("fab", () => {
	it("Is a filled primary button that floats, on small devices only", () => {
		let clicked = 0;
		const b = fab({icon: "edit", title: "New message", handler: () => clicked++});
		b.render(document.body);
		expect(Array.from(b.el.classList)).to.include.members(["goui-button", "fab", "filled", "primary", "for-small-device"]);
		expect(b.el.title).to.equal("New message");
		b.el.click();
		expect(clicked).to.equal(1);
		b.remove();
	});

	it("Replaces the small device class with cls", () => {
		const b = fab({icon: "add", cls: "accent"});
		expect(b.el.classList.contains("for-small-device")).to.equal(false);
		expect(Array.from(b.el.classList)).to.include.members(["fab", "filled", "primary", "accent"]);
	});
});
