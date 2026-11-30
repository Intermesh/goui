import {expect} from "chai";
import {describe} from "mocha";
import {comp, root, textfield} from "../../../../script";


describe('TextField class', () => {
	describe("Create", () => {

		it('Alters textfield value with events', function () {
			const c = textfield({
				name: "test",
				value: "startval"
			});

			root.items.add(c);

			expect(c.value).to.equal("startval");

			c.on("beforegetvalue", (ev) => {
				ev.value += "-get-append"
			})

			c.on("beforesetvalue", (ev) => {
				ev.value += "-set-append"
			})

			expect(c.value).to.equal("startval-get-append");

			c.value = "foo";

			expect(c.value).to.equal("foo-set-append-get-append");

		});

	});

	describe("Password managers", () => {

		const ignored = (c: ReturnType<typeof textfield>) => ["1pIgnore", "bwignore", "lpignore", "formType"].filter(k => k in c.input.dataset);

		it('Leaves new-password fields to password managers', function () {
			const c = textfield({type: "password", autocomplete: "new-password"});
			expect(c.input.autocomplete).to.equal("new-password");
			expect(c.ignorePasswordManagers).to.equal(false);
			expect(ignored(c)).to.deep.equal([]);
		});

		it('Tells password managers to ignore fields with autocomplete off', function () {
			const c = textfield({autocomplete: "off"});
			expect(c.ignorePasswordManagers).to.equal(true);
			expect(ignored(c)).to.have.length(4);
		});

		it('Tells password managers to ignore a new-password field with ignorePasswordManagers', function () {
			const c = textfield({type: "password", autocomplete: "new-password", ignorePasswordManagers: true});
			expect(c.input.autocomplete).to.equal("new-password");
			expect(ignored(c)).to.have.length(4);

			c.ignorePasswordManagers = false;
			expect(ignored(c)).to.deep.equal([]);
		});

	});


});