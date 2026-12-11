import {expect} from "chai";
import {describe} from "mocha";
import {secrets} from "../../../script/util/Secrets.js";

describe('Secrets class', () => {
	describe("password()", () => {

		it('Generates 16 characters by default', function () {
			expect(secrets.password()).to.have.length(16);
		});

		it('Generates the given number of characters', function () {
			expect(secrets.password(30)).to.have.length(30);
		});

		it('Only uses characters of the password character set', function () {
			for (const c of secrets.password(200)) {
				expect(Secrets_PASSWORD).to.include(c);
			}
		});
	});
});

const Secrets_PASSWORD = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789!@#$%^&*';
