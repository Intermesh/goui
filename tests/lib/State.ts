import {expect} from "chai";
import {describe} from "mocha";
import {State} from "../../script/State.js";

describe("State class", () => {

	afterEach(() => {
		State.prefix = "";
		localStorage.clear();
	});

	it("Stores without prefix by default", () => {
		State.get().setItem("grid", {a: 1});
		expect(localStorage.getItem("state-grid")).to.equal('{"a":1}');
	});

	it("Separates the state of users by prefix", () => {
		State.prefix = "1";
		State.get().setItem("grid", {a: 1});
		expect(localStorage.getItem("state-1-grid")).to.equal('{"a":1}');

		State.prefix = "2";
		expect(State.get().hasItem("grid")).to.equal(false);
		expect(State.get().getItem("grid")).to.deep.equal({});
	});

	it("Doesn't let prefix and id collide", () => {
		State.prefix = "1";
		State.get().setItem("2x", {user: 1});

		State.prefix = "12";
		expect(State.get().hasItem("x")).to.equal(false);
	});

	it("Removes an item", () => {
		State.prefix = "1";
		State.get().setItem("grid", {a: 1});
		State.get().removeItem("grid");
		expect(State.get().hasItem("grid")).to.equal(false);
	});

	it("Lists the ids that start with a text for the current prefix only", () => {
		State.prefix = "1";
		State.get().setItem("draft-Note-1", {});
		State.get().setItem("draft-Note-new", {});
		State.get().setItem("grid", {});

		State.prefix = "12";
		State.get().setItem("draft-Note-2", {});

		State.prefix = "1";
		expect(State.get().ids("draft-").sort()).to.deep.equal(["draft-Note-1", "draft-Note-new"]);
	});
});
