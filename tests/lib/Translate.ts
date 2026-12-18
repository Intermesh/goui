import {expect} from "chai";
import {describe} from "mocha";
import {t, translate} from "../../script/Translate.js";

describe("Translate class", () => {
	before(() => {
		translate.load({"Hello": "Hallo core"} as any, "core", "core");
		translate.load({"Hello": "Hallo notes"} as any, "community", "notes");
		translate.load({"Hello": "Hallo mail"} as any, "community", "email");
		translate.setDefaultModule("core", "core");
	});

	after(() => {
		translate.setDefaultModule("core", "core");
	});

	describe("withModule", () => {
		it("Translates with the module while the function runs and sets the module before again", () => {
			translate.setDefaultModule("community", "notes");
			expect(translate.withModule("community", "email", () => t("Hello"))).to.equal("Hallo mail");
			expect(t("Hello")).to.equal("Hallo notes");
		});

		it("Sets the module before again when the function throws", () => {
			translate.setDefaultModule("community", "notes");
			expect(() => translate.withModule("community", "email", () => {
				throw new Error("Failed");
			})).to.throw("Failed");
			expect(t("Hello")).to.equal("Hallo notes");
		});

		it("Falls back to core for a text that the module doesn't have", () => {
			expect(translate.withModule("community", "email", () => t("Only core"))).to.equal("Only core");
		});
	});
});
