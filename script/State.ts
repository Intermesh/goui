/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */

/**
 * State object to store component state
 *
 * @see Component.saveState
 */
export class State {

	/**
	 * Prefix for the state keys, for example the user id after login.
	 *
	 * Users that share a browser then don't get each other's state. A separator is added
	 * automatically, so prefix "1" with id "2x" and prefix "12" with id "x" don't collide.
	 */
	public static prefix = "";

	public static get() {
		return new State();
	}

	private key(id: string) {
		return "state-" + (State.prefix !== "" ? State.prefix + "-" : "") + id;
	}

	hasItem(id: string) {
		return localStorage.getItem(this.key(id)) !== null;
	}

	getItem(id: string): Record<string, any> {
		const json = localStorage.getItem(this.key(id));
		if (!json) {
			return {}
		}

		return JSON.parse(json);
	}

	setItem(id: string, state: Record<string, any>) {
		localStorage.setItem(this.key(id), JSON.stringify(state));
	}

	removeItem(id: string) {
		localStorage.removeItem(this.key(id));
	}

	/**
	 * Get the ids of the stored items that start with the given text, for the current prefix only
	 *
	 * @param idPrefix Start of the id, for example "draft-"
	 */
	ids(idPrefix = ""): string[] {
		const start = this.key(idPrefix), keyStart = this.key(""), ids: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key !== null && key.startsWith(start)) {
				ids.push(key.substring(keyStart.length));
			}
		}
		return ids;
	}
}
