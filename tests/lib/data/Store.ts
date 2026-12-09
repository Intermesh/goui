import {expect} from "chai";
import {describe} from "mocha";
import {store} from "../../../script";

describe("Store class", () => {
	describe("beforeload", () => {

		it("Tells that reload() refreshes the same records", async function () {
			const s = store();
			const reloads: boolean[] = [];
			s.on("beforeload", ({reload}) => {
				reloads.push(reload);
			});

			await s.load();
			await s.reload();
			await s.load();

			expect(reloads).to.deep.equal([false, true, false]);
		});
	});
});
