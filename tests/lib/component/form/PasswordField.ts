import {expect} from "chai";
import {after, before, describe} from "mocha";
import {Button, passwordfield, root} from "../../../../script";

describe('PasswordField class', () => {
	describe("Generate password", () => {

		// jsdom has no clipboard: give the copy of the generated password one
		const copied: string[] = [];
		before(() => {
			Object.defineProperty(navigator, "clipboard", {
				configurable: true,
				value: {writeText: async (text: string) => { copied.push(text); }}
			});
		});
		after(() => {
			delete (navigator as any).clipboard;
		});

		const generate = (minLength?: number) => {
			const fld = passwordfield({autocomplete: "new-password", minLength});
			root.items.add(fld);

			let generated = "";
			fld.on("generatepassword", ({password}) => {
				generated = password;
			});

			const button = fld.buttons.find(b => (b as Button).icon == "magic_button")!;
			button.el.click();
			fld.remove();
			return {generated, value: fld.value as string};
		};

		it('Generates 16 characters without a minimum length', function () {
			const {generated, value} = generate();
			expect(generated).to.have.length(16);
			expect(value).to.equal(generated);
			expect(copied.at(-1)).to.equal(generated);
		});

		it('Generates 16 characters when the minimum length is shorter', function () {
			expect(generate(8).generated).to.have.length(16);
		});

		it('Generates the minimum length when it is longer than 16', function () {
			expect(generate(24).generated).to.have.length(24);
		});
	});
});
