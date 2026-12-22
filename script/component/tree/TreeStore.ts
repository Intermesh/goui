import {Store} from "../../data/Store";
import {Component, NodeProvider} from "../../component";
import {TreeRecord} from "./TreeRecord";


/**
 * A data store for {@see Tree} components
 *
 * @link https://goui.io/#tree Examples
 */
export class TreeStore extends Store<TreeRecord> {

	private expandedRecordCache:Record<string, true> = {};

	constructor(private nodeProvider:NodeProvider, records?: TreeRecord[]) {
		super(records);

		this.sort = [{isAscending:true, property:'text'}];
	}

	/**
	 * The IDs of the expanded nodes. A node with one of these IDs is expanded when it's loaded, also after a reload. A
	 * {@link Tree} with a stateId saves them.
	 */
	public get expandedIds(): string[] {
		return Object.keys(this.expandedRecordCache);
	}

	public set expandedIds(ids: string[]) {
		this.expandedRecordCache = {};
		for (const id of ids) {
			this.expandedRecordCache[id] = true;
		}
	}

	/**
	 * Load the nodes again
	 *
	 * The nodes are loaded before the rows change, so the tree doesn't show without its children meanwhile. When the
	 * nodes have the same IDs in the same places as before, the records stay: they get the new values and the rows of the
	 * changed ones are rendered again (see {@link Store.recordChanged()}). Otherwise the records are replaced. Nodes
	 * without an ID are always replaced.
	 */
	async reload() {
		const records = await this.provideNodes();
		const current = this.getArray().filter(r => !r.level);
		if(current.length && TreeStore.sameStructure(current, records)) {
			this.mergeNodes(current, records);
			return this.getArray();
		}

		this.reloaded = records;
		//remove children
		this.filter(i => !i.level);
		this.forEach(i => i.isExpanded = false);

		return super.reload();
	}

	/**
	 * The nodes that {@link reload()} loaded already
	 */
	private reloaded?: TreeRecord[];

	protected async internalLoad(append: boolean): Promise<TreeRecord[]> {
		const records = this.reloaded ?? await this.provideNodes();
		this.reloaded = undefined;
		this.loadData(records, append);
		return records;
	}

	/**
	 * The root nodes, with the children of the expanded ones
	 */
	private async provideNodes(): Promise<TreeRecord[]> {
		const records = await this.nodeProvider(undefined, this);
		for(const record of records) {
			await this.populateChildren(record);
		}
		return records;
	}

	/**
	 * The properties that the store keeps up to date itself, not the values of a node
	 */
	private static readonly TREE_PROPERTIES = ["children", "expanded", "isExpanded", "level"];

	/**
	 * Whether loaded nodes have the same IDs in the same places as the nodes of the store. Children that one of them
	 * hasn't loaded don't count: the node isn't expanded then.
	 */
	private static sameStructure(nodes: TreeRecord[], fresh: TreeRecord[]): boolean {
		return nodes.length === fresh.length && nodes.every((node, i) => {
			const update = fresh[i];
			if(node.id === undefined || node.id !== update.id) {
				return false;
			}
			if(node.children === undefined || update.children === undefined) {
				// an expanded node always has its children loaded again
				return !node.isExpanded;
			}
			return TreeStore.sameStructure(node.children, update.children);
		});
	}

	/**
	 * Copy the values of loaded nodes into the nodes of the store, which have the same structure
	 */
	private mergeNodes(nodes: TreeRecord[], fresh: TreeRecord[]) {
		nodes.forEach((node, i) => {
			const update = fresh[i];
			let changed = false;
			for(const key of new Set([...Object.keys(node), ...Object.keys(update)])) {
				if(TreeStore.TREE_PROPERTIES.includes(key) || TreeStore.equals(node[key], update[key])) {
					continue;
				}
				if(key in update) {
					node[key] = update[key];
				} else {
					delete node[key];
				}
				changed = true;
			}

			if(node.children && update.children) {
				this.mergeNodes(node.children, update.children);
			} else {
				// loaded again when it's expanded
				node.children = update.children;
			}

			if(changed) {
				this.recordChanged(node);
			}
		});
	}

	private static equals(a: any, b: any): boolean {
		if(a === b) {
			return true;
		}
		if(typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
			return false;
		}
		try {
			return JSON.stringify(a) === JSON.stringify(b);
		} catch(e) {
			return false;
		}
	}

	private async populateChildren(record: TreeRecord) {
		if(record.expanded || this.expandedRecordCache[record.id!]) {
			record.expanded = true;
			if(record.children === undefined) {
				record.children = await this.nodeProvider(record, this);
				for(const child of record.children) {
					await this.populateChildren(child);
				}
			}
		}
	}


	protected onAdd(record: TreeRecord) {
		if(!record.id){
			record.id = 'gen-' + Component.uniqueID()
		}
		if(record.expanded  || this.expandedRecordCache[record.id!]) {
			void this.expand(record);
		}
	}

	public async expand(record: TreeRecord) {

		if(record.isExpanded) {
			// this may happen on reloading after sort for example
			return;
		}

		//keeps track of the expanded state and may also be provided by the data store
		record.expanded = true;
		this.expandedRecordCache[record.id!] = true;

		if(record.children === undefined) {
			await this.populateChildren(record);
		}

		if(!record.children || !record.children.length) {
			return;
		}

		//indicates that the records are rendered
		record.isExpanded = true;
		let startIndex = this.findIndex(r => r == record);
		startIndex++;
		const level =  record.level ? record.level + 1 : 1;

		for(let i = 0, l = record.children.length; i < l; i++) {
			const child = record.children[i];
			child.level = level;

			this.insert(startIndex++, child);

			// the node might have gotten sub nodes recursively in onAdded() -> expand(). So we have to fast forward them here.
			let currItem = this.items[startIndex];
			while(currItem && currItem.level && currItem.level >= level) {
				currItem = this.items[++startIndex];
			}

		}
	}

	public collapse(record: TreeRecord) {
		record.expanded = false;
		record.isExpanded = false;

		delete this.expandedRecordCache[record.id!];

		let startIndex = this.findIndex(r => r == record);
		startIndex++;
		const level =  record.level ? record.level + 1 : 1;

		let curr = this.get(startIndex);
		while(curr && curr.level && curr.level >= level) {
			curr.isExpanded = false;
			this.removeAt(startIndex);
			curr = this.get(startIndex);
		}

	}
}

// export const treestore = (config?: StoreConfig<TreeRecord>) => createComponent(new TreeStore(), config);