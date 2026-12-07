import {expect} from "chai";
import {describe} from "mocha";
import {
	AbstractDataSource,
	Changes,
	CommitResponse,
	DefaultEntity,
	EntityID,
	GetResponse,
	MergeResponse,
	QueryParams,
	QueryResponse
} from "../../../script/data/AbstractDataSource.js";
import {datasourcestore} from "../../../script/data/DataSourceStore.js";
import {list} from "../../../script/component/List.js";
import {root} from "../../../script/component/Root.js";

/**
 * Data source that keeps its entities in memory and counts the queries
 */
class MemoryDataSource extends AbstractDataSource {
	public entities: DefaultEntity[] = [{id: "1"}, {id: "2"}];
	public queries = 0;

	constructor() {
		super("memory");
		this.persist = false;
	}

	protected async internalGet(ids: EntityID[]): Promise<GetResponse<DefaultEntity>> {
		return {list: this.entities.filter(e => ids.includes(e.id)), notFound: [], state: "1"};
	}

	protected async internalQuery(params: QueryParams): Promise<QueryResponse<DefaultEntity>> {
		this.queries++;
		return {ids: this.entities.map(e => e.id), queryState: "1"};
	}

	protected async internalRemoteChanges(): Promise<Changes> {
		return {};
	}

	protected async internalCommit(): Promise<CommitResponse<DefaultEntity>> {
		throw new Error("Not implemented");
	}

	protected async internalMerge(): Promise<MergeResponse<DefaultEntity>> {
		throw new Error("Not implemented");
	}
}

const destroyed = (ds: MemoryDataSource) => {
	ds.entities = ds.entities.slice(1);
	ds.fire("change", {changes: {destroyed: ["1"], oldState: "1", newState: "2"}});
};

/**
 * A list in the page that isn't visible, like one in a closed panel
 */
const lists: ReturnType<typeof list>[] = [];
const hiddenList = (store: any) => {
	const l = list({store, renderer: () => [], hidden: true});
	root.items.add(l);
	lists.push(l);
	return l;
};

// The store watches for the list to become visible. jsdom has no IntersectionObserver.
(globalThis as any).IntersectionObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

// The store reloads asynchronously
const settle = () => new Promise(resolve => setTimeout(resolve, 10));

describe("DataSourceStore", () => {
	afterEach(() => {
		lists.splice(0).forEach(l => l.remove());
	});

	describe("Change of the data source", () => {

		it("Waits with the reload until a bound component is visible", async () => {
			const ds = new MemoryDataSource(),
				store = datasourcestore({dataSource: ds});
			hiddenList(store);
			await store.load();

			destroyed(ds);
			await settle();

			expect(ds.queries).to.equal(1);
			expect(store.count()).to.equal(2);
			store.destroy();
		});

		it("Reloads right away with reloadWhenHidden", async () => {
			const ds = new MemoryDataSource(),
				store = datasourcestore({dataSource: ds, reloadWhenHidden: true});
			hiddenList(store);
			await store.load();

			destroyed(ds);
			await settle();

			expect(ds.queries).to.equal(2);
			expect(store.count()).to.equal(1);
			store.destroy();
		});
	});
});
