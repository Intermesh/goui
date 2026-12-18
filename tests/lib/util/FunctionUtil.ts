import {expect} from "chai";
import { describe } from "mocha";
import {FunctionUtil} from "../../../script/index.js";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('FunctionUtil class', () => {



	let count = 0;

	const fn = FunctionUtil.buffer(0, () => {
		count++;
	});

	it('Should increment one time',  async () => {
		void fn();
		void fn();
		await fn();

		expect(count).to.equal(1);
	});

	describe("throttle()", () => {

		it("Runs once with the last arguments after calls stop", async () => {
			const calls: number[] = [];
			const throttled = FunctionUtil.throttle(20, 1000, (n: number) => calls.push(n));

			throttled(1);
			throttled(2);
			throttled(3);
			expect(calls).to.deep.equal([]);

			await sleep(40);
			expect(calls).to.deep.equal([3]);
			expect(throttled.pending()).to.equal(false);
		});

		it("Runs during a stream of calls without a pause", async () => {
			let runs = 0;
			const throttled = FunctionUtil.throttle(30, 60, () => runs++);

			// a call every 10ms never pauses for 30ms
			for (let i = 0; i < 15; i++) {
				throttled();
				await sleep(10);
			}
			throttled.cancel();

			expect(runs).to.be.at.least(1);
		});

		it("Runs a pending call on flush() and nothing on cancel()", async () => {
			let runs = 0;
			const throttled = FunctionUtil.throttle(20, 100, () => runs++);

			throttled();
			expect(throttled.pending()).to.equal(true);
			throttled.flush();
			expect(runs).to.equal(1);

			// nothing pending: flush does nothing
			throttled.flush();
			expect(runs).to.equal(1);

			throttled();
			throttled.cancel();
			await sleep(40);
			expect(runs).to.equal(1);
		});
	});

});
