/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */
import {Store, StoreComponent, StoreConfig, StoreEventMap, StoreRecord} from "../data/Store.js";
import {
	AbstractDataSource,
	BaseEntity,
	Changes,
	dataSourceEntityType,
	DataSourceEventMap,
	DefaultEntity,
	EntityID,
	Filter,
	QueryParams
} from "./AbstractDataSource.js";
import {ObjectUtil} from "../util/index.js";
import {Component, createComponent, ListenersConfig} from "../component/index.js";


/**
 * Entity relation
 */
type Relation<EntityType extends BaseEntity> = Partial<Record<keyof EntityType, {
	/**
	 * Data source to get relation from
	 */
	dataSource: AbstractDataSource<EntityType, DataSourceEventMap>,

	/**
	 * JSON pointer to relation key
	 *
	 * @see ObjectUtil.get()
	 */
	path: string
}>>

type RecordBuilder<EntityType, StoreRecord> = (entity: EntityType) => Promise<StoreRecord> | StoreRecord;

/**
 * DataSourceStore class
 *
 * Uses an {@link AbstractDataSource} to present data in the view.
 * @category Data
 */
export class DataSourceStore<
		DataSource extends AbstractDataSource = AbstractDataSource,
		RecordType extends StoreRecord = dataSourceEntityType<DataSource>
	>
	extends Store<RecordType> {

	public queryParams: Omit<QueryParams, "sort"> = {};

	public hasMore = false;

	/**
	 * En entity relations
	 */
	public relations?: Relation<any>;

	/**
	 * The server properties required
	 */
	public properties: string[] = [];

	/**
	 * Reload when the datasource changes
	 */
	public monitorChanges = true;

	/**
	 * Also reload right away when none of the bound components is visible
	 *
	 * By default the reload waits until a bound component becomes visible. Turn it on for a store that more than its
	 * components depend on, like a count on a button for a list in a hidden panel.
	 */
	public reloadWhenHidden = false;

	/**
	 * Builds record from entity
	 * @param entity
	 */
	public buildRecord: RecordBuilder<dataSourceEntityType<DataSource>, RecordType> = async (entity) => <RecordType><unknown>entity;

	/**
	 * Pass a method to alter or client side sort records just before they load into the store.
	 */
	public onBeforeLoad?: <T extends RecordType>(records:T[]) => Promise<T[]>;

	constructor(public dataSource:DataSource) {
		super();

		// Always start listening for changes. If no component is bound then it will always stay in memory.


		// I must evaluate this.
		this.listen();
	}

	private listening = false;

	/**
	 * Set when the datasource changed but none of the bound components were visible, so the reload
	 * was postponed. The store will reload as soon as a bound component becomes visible.
	 */
	private dirty = false;

	private visibilityObserver?: IntersectionObserver;

	/**
	 * Reloads the store when the datasource changes.
	 *
	 * If none of the bound components are currently visible, the reload is postponed until one of
	 * them becomes visible so we don't reload data that isn't shown to the user.
	 *
	 * @protected
	 */
	protected onDSChange(ev?: DataSourceEventMap['change']) {
		if (!this.loaded || !this.monitorChanges || this.loading) {
			return;
		}

		if (ev && this.isOwnChange(ev)) {
			// We made this change ourselves and were in sync before it, so we're still up-to-date. The origin
			// already shows the new values, but our records don't have them yet.
			this.applyPatches(ev.patches);
			this.loadedState = ev.changes.newState;
			return;
		}

		if (this.reloadWhenHidden || !this.components.length || this.hasVisibleComponent()) {
			void this.reload();
		} else {
			this.dirty = true;
			this.watchForVisibility();
		}
	}

	/**
	 * The data source state the current data was loaded in. Used to verify that nothing else changed between
	 * loading and a change that we made ourselves.
	 */
	private loadedState?: string;

	private applyPatches(patches?: DataSourceEventMap['change']['patches']) {
		for (const id of Object.keys(patches ?? {})) {
			const record = this.findById(id);
			if (record) {
				ObjectUtil.patch(record, patches![id]);
			}
		}
	}

	/**
	 * True if the change is just updates, and we know what changed for every updated entity. The server can also
	 * update entities we sent no patch for (for example related events). We know nothing about those.
	 *
	 * @private
	 */
	private isOnlyPatched(changes: Changes, patches: Record<EntityID, Record<string, any>>) {
		return !changes.created?.length && !changes.destroyed?.length && (changes.updated ?? []).every(id => id in patches);
	}

	/**
	 * Checks if a data source change was made by this store (or a component bound to it) and nothing else changed
	 * since we loaded. In that case there's no need to reload.
	 *
	 * Only updates qualify. Creating or destroying entities always changes the list.
	 *
	 * @private
	 */
	private isOwnChange({changes, origin, patches}: DataSourceEventMap['change']) {
		if (!origin || !patches || !this.loadedState || changes.oldState !== this.loadedState || !changes.newState) {
			return false;
		}

		if (!this.isOnlyPatched(changes, patches)) {
			return false;
		}

		if (origin === this) {
			return true;
		}

		// Every bound component must belong to the origin. Otherwise another component would keep showing old data.
		return this.components.length > 0 && this.components.every(comp => comp === origin || (origin instanceof Component && origin.el.contains(comp.el)));
	}

	/**
	 * Clears a reload that was postponed by {@link onDSChange} because nothing was visible.
	 *
	 * @private
	 */
	private cancelPostponedReload() {
		this.dirty = false;
		this.visibilityObserver?.disconnect();
		this.visibilityObserver = undefined;
	}

	/**
	 * Checks if any of it's bound components is visible
	 * @private
	 */
	private hasVisibleComponent() {
		return this.components.some(comp => comp.el.isConnected && comp.el.getClientRects().length > 0);
	}

	/**
	 * Watches the bound components and reloads the store as soon as one of them becomes visible.
	 * Used to postpone a reload triggered by {@link onDSChange} while nothing is visible.
	 *
	 * @private
	 */
	private watchForVisibility() {

		console.log("watch");
		if (!this.visibilityObserver) {
			this.visibilityObserver = new IntersectionObserver(entries => {
				if (entries.some(entry => entry.isIntersecting)) {

					console.log("reload!");
					void this.reload();
				}
			}, {threshold: 0.01}); // fires as soon as even 1% is visible
		}

		this.components.forEach(comp => this.visibilityObserver!.observe(comp.el));
	}

	bindComponent(comp: StoreComponent<this, RecordType>) {
		super.bindComponent(comp);
		this.listen();

		if (this.dirty) {
			this.watchForVisibility();
		}
	}

	private listen() {
		if(!this.listening) {
			this.dataSource.on('change', this.onDSChange, {bind: this});
			this.listening = true;
		}
	}

	unbindComponent(comp: StoreComponent<this, RecordType>) {
		super.unbindComponent(comp);

		this.visibilityObserver?.unobserve(comp.el);

		if(!this.components.length) {
			this.dataSource.un("change", this.onDSChange);
			this.listening = false;
		}
	}

	/**
	 * Stops listening for datasource changes so this store can be garbage collected.
	 *
	 * A store bound to a component already stops listening once its last component unbinds (see
	 * {@link unbindComponent}). This is only needed for a store that's used without ever binding a
	 * component - for example one that's just loaded and queried directly. Without calling this,
	 * such a store stays subscribed to its datasource for as long as the datasource lives, per the
	 * comment in the constructor.
	 */
	public destroy() {
		this.cancelPostponedReload();
		this.dataSource.un("change", this.onDSChange);
		this.listening = false;
	}


	/**
	 * Counts the loads, so the result of a load that a newer one replaced is dropped
	 */
	private loadRun = 0;

	protected async internalLoad(append = false) {

		this.cancelPostponedReload();
		const run = ++this.loadRun;

		const queryParams:QueryParams = structuredClone(this.queryParams);
		queryParams.sort = this.sort;

		if (queryParams.limit) {
			//to see if the remote has more data we query one ID more.
			queryParams.limit++;
		}

		const queryResponse = await this.dataSource.query(queryParams);
		// query() brings the data source up-to-date, so this is the state our data corresponds to.
		const state = await this.dataSource.getState();

		if (this.queryParams.limit) {
			// check if the server has more data.
			this.hasMore = queryResponse.ids.length > this.queryParams.limit;
			if (this.hasMore) {
				queryResponse.ids.pop();
			}
		}

		let list;
		if(queryResponse.list) {
			list = queryResponse.list as dataSourceEntityType<DataSource>[];
		} else {
			const getResponse = await this.dataSource.get(queryResponse.ids, this.properties);
			list = getResponse.list as dataSourceEntityType<DataSource>[];
		}

		if(queryResponse.total !== undefined) {
			this.total = queryResponse.total;
		} else {
			this.total = undefined;
		}

		const records = await this.buildRecords(await this.fetchRelations(list, this.relations));
		if (run !== this.loadRun) {
			// a newer load, like a search with other text, started while the server was busy with this one. A search can
			// take long, so this one may finish last.
			return this.data;
		}
		this.loadData(records, append);
		this.loadedState = state;

		return records;
	}

	/**
	 * When the queryParams have calculateTotal set to true, this will hold the total number of records
	 * on the server.
	 */
	public total:number|undefined;

	protected async buildRecords(entities:dataSourceEntityType<DataSource>[]) {

		let records = await Promise.all(entities.map(this.buildRecord));

		if(this.onBeforeLoad) {
			const r = this.onBeforeLoad(records);
			if(r instanceof Promise) {
				records = await r;
			} else {
				records = r;
			}
		}

		return records;

	}

	private async fetchRelations(records: dataSourceEntityType<DataSource>[], relations: Relation<any>|undefined) {

		if (!relations) {
			return records;
		}

		const promises:Promise<any>[] = [];

		const nextRunRelations: Relation<any> = {};

		for (const relationName in relations) {

			const rel = relations[relationName]!// as Relation<any>;

			const parts = ObjectUtil.explodePointer(rel.path);

			let requiredRelation = parts[0];

			if(requiredRelation in relations) {
				// this relation depends on another relation not resolved yet.
				nextRunRelations[relationName] = rel;
				continue;
			}

			let ids:any;
			for (const record of records) {

				try {
					ids = ObjectUtil.get(record, rel.path);
				}catch(e) {

					// could be normal that a relation is not found
					console.warn("Failed to fetch relation '" + relationName + '"', e, record);
					continue;
				}

				if (!ids) {
					continue;
				}

				if (!Array.isArray(ids)) {
					promises.push(rel.dataSource.single(ids).then((e) => {
							if (e) {
								record[relationName as (keyof dataSourceEntityType<DataSource>)] = e as never;
							}
						}).catch(e => {
							console.warn("Failed to fetch relation '" + relationName + '"', e, record)
						})
					);
				} else {
					const idToEntity = (id: EntityID) => {
						return rel.dataSource.single(id);
					}
					promises.push(Promise.all(ids.map(idToEntity)).then((entities: any) => {

						record[relationName as (keyof dataSourceEntityType<DataSource>)] = entities;
					}).catch(e => {
						console.warn("Failed to fetch relation '" + relationName + '"', e, record)
					}));

				}
			}

		}

		return Promise.all(promises).then(async ():Promise<dataSourceEntityType<DataSource>[]> => {

			if(Object.keys(nextRunRelations).length) {
				console.log("Next pass for relations", nextRunRelations)
				return await this.fetchRelations(records, nextRunRelations);
			} else {
				return records
			}
		});
	}

	private keepPosition = false;

	reload(): Promise<RecordType[]> {
		const limit = this.queryParams.limit, pos = this.queryParams.position ;
		this.queryParams.position = 0;
		if(limit) {
			this.queryParams.limit = Math.max(limit, this.data.length);
		}

		this.keepPosition = true;
		const r = super.reload();
		this.keepPosition = false;
		this.queryParams.limit = limit;
		this.queryParams.position = pos;

		return r;
	}

	load(append: boolean = false): Promise<RecordType[]> {
		if(!this.keepPosition) {
			this.queryParams.position = 0;
		}
		return super.load(append);
	}

	public loadNext(append = false) {
		if (!this.queryParams.limit) {
			throw new Error("Limit must be set for pagination");
		}

		this.queryParams.position = this.queryParams.position || 0;
		this.queryParams.position += this.queryParams.limit;

		this.keepPosition = true;
		const r = this.load(append);
		this.keepPosition = false;
		return r;
	}

	loadPrevious(): Promise<RecordType[]> {
		if (!this.queryParams.limit) {
			throw new Error("Limit and position must be set!");
		}

		this.queryParams.position = this.queryParams.position || 0;
		this.queryParams.position -= this.queryParams.limit;

		return this.load(false);
	}

	public hasNext() {
		return this.hasMore;
	}

	public hasPrevious() {
		return this.queryParams.position! > 0;
	}


	/**
	 * Patch an existing filter with extra filter options
	 *
	 * @param ref
	 * @param filter
	 */
	public patchFilter(ref: string, filter: Filter | undefined) {
		const f = this.getFilter(ref) ?? {};

		return this.setFilter(ref, Object.assign(f, filter));
	}

	private filters: Record<string, any> = {};

	/**
	 * Set a filter for the {@link AbstractDataSource::query()} method
	 *
	 * @param ref A reference name so it can be replaced later by the component.
	 * @param filter
	 */
	public setFilter(ref: string, filter: Filter | undefined) {

		if (filter === undefined) {
			delete this.filters[ref];
		} else {
			this.filters[ref] = filter;
		}

		const conditions = [];
		for (const k in this.filters) {
			conditions.push(this.filters[k]);
		}

		switch (conditions.length) {
			case 0:
				delete this.queryParams.filter;
				break;
			case 1:
				this.queryParams.filter = conditions[0];
				break;
			default:
				this.queryParams.filter = {
					operator: "AND",
					conditions: conditions
				};
				break;
		}

		return this;
	}

	public clearFilter(...names: string[]) {
		names.forEach(n => this.setFilter(n, undefined));
	}

	public getFilter(name: string) {
		return this.filters[name];
	}
}

// Somehow using Config<DataSourceStore...> didn't work because it uses dataSourceEntityType<DataSource>
// that's why we relist the props here.

export type DataSourceStoreConfig<DataSource extends AbstractDataSource, RecordType extends StoreRecord> =

	// Config<DataSourceStore<DataSource, RecordType>, StoreEventMap<DataSourceStore<DataSource, RecordType>, RecordType>,  "dataSource" >
	//
	// &

	Omit<StoreConfig<RecordType>, "listeners"> &

	{
		/**
		 * The server properties required
		 */
		properties?: string[],

		/**
		 * Query parameters to send
		 */
		queryParams?: QueryParams,

		/**
		 * Data source
		 */
		dataSource: DataSource,

		/**
		 * Function to build a record from the entity.
		 * Defaults to returning just the entity
		 */
		buildRecord?: RecordBuilder<dataSourceEntityType<DataSource>, RecordType>,

		/**
		 * Can be provided so you can alter the records from the API
		 *
		 * For example:
		 *
		 *
		 * ```
		 * onBeforeLoad: records => {
		 *
		 * 		records = ArrayUtil.multiSort(records, [{
		 * 			property: "title"
		 * 		}])
		 *
		 * 		records = records.sort((a, b) => {
		 * 			const groupKey = this.groupId ?? "null";
		 * 			const checkedA = (a.permissions && a.permissions[groupKey]) ? 1 : 0, checkedB = (b.permissions && b.permissions[groupKey]) ? 1 : 0;
		 *
		 * 			return checkedB - checkedA;
		 * 		})
		 * 		return records;
		 * 	}
		 *
		 * ```
		 *
		 * @param records
		 */
		onBeforeLoad?: <T extends RecordType>(records:T[]) => Promise<T[]> | T[]

		/**
		 * Fetch relations of the entity
		 *

		 * For example:
		 * ```
		 * relations: {
		 *  			project: {
		 * 					path: "projectId",
		 * 					dataSource: jmapds("Project3")
		 * 				},
		 * 				customer: {
		 * 					// this sub path will require an extra async pass as the "project" relation above must be fetched first.
		 * 					path: "project/customerId",
		 * 					dataSource: jmapds("Contact")
		 * 				}
		 * }
		 * 	```
		 */
		relations?: Relation<DefaultEntity>,

		/**
		 * Also reload right away when none of the bound components is visible. See {@link DataSourceStore.reloadWhenHidden}.
		 */
		reloadWhenHidden?: boolean,

		/**
		 * Event listeners
		 */
		listeners?: ListenersConfig<DataSourceStore<DataSource, RecordType>, StoreEventMap<RecordType>>

		/**
		 * Filters for the query
		 */
		filters?: Record<string, Record<string, any>>
	}


/**
 * Shorthand function to create a {@link DataSourceStore}
 *
 * @param config
 */
export const datasourcestore =
	<DataSource extends AbstractDataSource = AbstractDataSource, RecordType extends StoreRecord = dataSourceEntityType<DataSource>>(config: DataSourceStoreConfig<DataSource, RecordType>) => {

		let f;
		if(config.filters) {
			f = config.filters;
			delete config.filters;
		}
	  const store = createComponent(new DataSourceStore<DataSource, RecordType>(config.dataSource), config);

		if(f) {
			for (const filterName in f) {
        store.setFilter(filterName, f[filterName]);
      }
		}


		return store;
	}