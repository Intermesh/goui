/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Michael de Hart <mdhart@intermesh.nl>
 */

import {assignComponentConfig, comp, Component, ComponentEventMap, createComponent} from "./Component.js";
import {Store, StoreComponent, StoreEventMap, storeRecordType} from "../data";
import {t} from "../Translate.js";
import {E, ObjectUtil} from "../util";
import {rowselect, RowSelect, RowSelectConfig, SelectedRow, Table} from "./table";
import {Config} from "./Observable.js";
import {Window} from "./Window.js";
import {Sortable} from "./Sortable.js";
import {SwipeActions, SwipeActionsConfig} from "./SwipeActions.js";
import type {Menu} from "./menu/Menu.js";

export type RowRenderer = (record: any, row: HTMLElement, list: any, storeIndex: number) => string | Component[] | void;
export type GroupByRenderer = (groupBy: any, record: any, list: List) => string | Promise<string> | Component | Promise<Component>;
export type listStoreType<ListType> = ListType extends List<infer StoreType> ? StoreType : never;

/**
 * @inheritDoc
 */
export interface ListEventMap extends ComponentEventMap {
	/**
	 * Fires when the user scrolled to the bottom.
	 */
	scrolleddown: {};

	/**
	 * Fires when the user sorts the list by a property.
	 */
	sort: {
		/** The property being sorted by. */
		property: string;
	};

	/**
	 * Fires when a row is mousedowned.
	 */
	rowmousedown: {
		/** The index in the store. */
		storeIndex: number;
		/** The row element. */
		row: HTMLElement;
		/** The mouse event. */
		ev: MouseEvent;
	};

	/**
	 * Fires when a row is clicked.
	 */
	rowclick: {
		/** The index in the store. */
		storeIndex: number;
		/** The row element. */
		row: HTMLElement;
		/** The mouse or keyboard event. */
		ev: MouseEvent | KeyboardEvent;
	};

	/**
	 * Fires when a row is double clicked. Not in select mode, see {@link RowSelect.selectMode}.
	 */
	rowdblclick: {
		/** The index in the store. */
		storeIndex: number;
		/** The row element. */
		row: HTMLElement;
		/** The mouse event. */
		ev: MouseEvent;
	};

	/**
	 * Fires when the delete key is pressed.
	 *
	 * @example
	 * ```
	 * delete: async (list) => {
	 *   const ids = list.rowSelection!.selected.map(index => list.store.get(index)!.id);
	 *   await jmapds("Foo").confirmDestroy(ids);
	 * }
	 * ```
	 */
	delete: {};

	/**
	 * Fires when a row is right clicked.
	 */
	rowcontextmenu: {
		/** The index in the store. */
		storeIndex: number;
		/** The row element. */
		row: HTMLElement;
		/** The mouse event. */
		ev: MouseEvent;
	};

	/**
	 * Fires when records are rendered into rows.
	 */
	renderrows: {
		/** The records rendered into rows. */
		records: any[];
	};

	/**
	 * Fires when a row is clicked or navigated with arrows.
	 */
	navigate: {
		/** The index in the store. */
		storeIndex: number;
		/** The store record */
		record: any;
	};

	/**
	 * Fires when something was dropped.
	 *
	 * @remarks
	 * - `dragDataSet.selectedRowIndexes`: The row indexes when a multiselect is dragged.
	 *   If the record dragged is not part of the selection then it will contain the single dragged record.
	 */
	drop: {
		/** The index where it's dropped in this list. */
		toIndex: number;
		/** The index in the source component of the item being dragged. */
		fromIndex: number;
		/** True if dropped on a node and not between. */
		droppedOn: boolean;
		/** The component where the item is dragged from. */
		source: Component;
		/** Arbitrary drag data components may set. */
		dragDataSet: Record<string, any>;
	};

	/**
	 * Fires when the items are dragged over this list.
	 *
	 * Return false to disallow dropping.
	 *
	 * @remarks
	 * - `dragDataSet.selectedRowIndexes`: The row indexes when a multiselect is dragged.
	 *   If the record dragged is not part of the selection then it will contain the single dragged record.
	 */
	dropallowed: {
		/** The index where it's dropped in this list. */
		toIndex: number;
		/** The index in the source component of the item being dragged. */
		fromIndex: number;
		/** True if dropped on a node and not between. */
		droppedOn: boolean;
		/** The component where the item is dragged from. */
		source: Component;
		/** Arbitrary drag data components may set. */
		dragDataSet: Record<string, any>;
	};
}



/**
 * List component
 *
 * Create a list with a custom item renderer. Also capable of selecting rows.
 *
 * @link https://goui.io/#list Examples
 */
export class List<StoreType extends Store = Store, EventMapType extends ListEventMap = ListEventMap, ElementType extends HTMLElement = HTMLElement> extends Component<EventMapType, ElementType> implements StoreComponent<StoreType> {
	/**
	 * Shown when the list is empty.
	 */
	public emptyStateHtml = `<div class="goui-empty-state"><i class="icon">article</i><p>${t("No items found")}</p></div>`

	/**
	 * Shown when the list is empty, instead of {@link emptyStateHtml}. Use it for an empty state with buttons, like one
	 * that creates the first item.
	 */
	public emptyState?: Component

	protected emptyStateTag: keyof HTMLElementTagNameMap = 'div';
	private emptyEl?: HTMLElement

	/**
	 * Show rows of blank placeholders instead of the mask while the list loads
	 *
	 * - A load of other rows, like after a filter changed, hides the rows and shows placeholders.
	 * - Loading more rows when scrolling down adds a few placeholders below the rows.
	 * - {@link Store.reload()} refreshes the same rows, so it shows the mask and the rows and selection stay visible.
	 */
	public loadingSkeleton = true;

	private skeletonEl?: HTMLElement;

	private rowSelect?: RowSelect<StoreType, storeRecordType<StoreType>>;

	/**
	 * Allow rows to be dragged
	 *
	 * This adds a draggable attribute to the rows when rendering them. So when you toggle this it only has affect after
	 * rendering rows. It may require a reload
	 *
	 */
	public get draggableRows() {
		return this._draggableRows;
	}

	public set draggableRows(d) {
		this._draggableRows = d;
		this.toggleSortable();
	}

	private _draggableRows = false;

	/**
	 * Allow to drop between items
	 */
	public set dropBetween(dropBetween:boolean) {
		this.getSortable().dropBetween = dropBetween;
		this.toggleSortable();
	}
	public get dropBetween() {
		return this.getSortable().dropBetween;
	}

	private toggleSortable() {
		//sortable for _draggableRows is needed when dragging rows to another component with a sortable
		(this.dropBetween || this.dropOn || this._draggableRows) ? this.getSortable().connect() : this.getSortable().disconnect();
	}

	/**
	 * Allow to drop on items
	 */
	public set dropOn(dropOn:boolean) {
		this.getSortable().dropOn = dropOn;
		this.toggleSortable();
	}
	public get dropOn() {
		return this.getSortable().dropOn;
	}

	/**
	 * Group for sortable when drag and drop is used
	 */
	public set sortableGroup(group:string|undefined) {
		this.getSortable().group = group;
	};

	public get sortableGroup() {
		return this.getSortable().group;
	}


	/**
	 * When enabled, it will register it's container as scrolling element to the {@link Store}.
	 * @see Store.addScrollLoader();
	 */
	public scrollLoad:boolean|number = false;


	/**
	 * Group the table by this property.
	 */
	public groupBy?: string;

	/**
	 * Makes the groups collapsible
	 */
	public groupByCollapsible = true;

	/**
	 * Group renderer function
	 */
	public groupByRenderer: GroupByRenderer = groupBy => groupBy ?? t("None")


	protected itemTag: keyof HTMLElementTagNameMap = 'li'


	protected lastGroup: string = JSON.stringify("");

	/**
	 * Row selection object
	 * @param rowSelectionConfig
	 */
	set rowSelectionConfig(rowSelectionConfig: boolean | Partial<RowSelectConfig>) {
		if (typeof rowSelectionConfig != "boolean") {
			if (!this.rowSelect) {
				(rowSelectionConfig as RowSelectConfig).list = this as never;
				this.rowSelect = rowselect(rowSelectionConfig as RowSelectConfig<StoreType>);
			} else {
				assignComponentConfig(this.rowSelect, rowSelectionConfig);
			}
		} else if (!this.rowSelect) {
			this.rowSelect = rowselect({list: this as never});
		}
	}

	protected baseCls = "list";

	constructor(readonly store: StoreType, readonly renderer: RowRenderer, tagName: keyof HTMLElementTagNameMap = "div") {
		super(tagName);
		this.tabIndex = 0;
	}
	get rowSelection() {
		return this.rowSelect;
	}

	private _swipeActions?: SwipeActions;

	/**
	 * Swipe a row to reveal buttons, like delete. See {@link SwipeActions}.
	 *
	 * @param config
	 */
	set swipeActionsConfig(config: SwipeActionsConfig<storeRecordType<StoreType>>) {
		if (!this._swipeActions) {
			this._swipeActions = new SwipeActions(this as never, config);
		} else {
			Object.assign(this._swipeActions, config);
		}
	}

	/**
	 * The swipe actions, when {@link swipeActionsConfig} is set
	 */
	get swipeActions() {
		return this._swipeActions;
	}

	/**
	 * The menu of each row, like the menu of a {@link menucolumn} in a {@link Table}. A swipe action with menu "row" opens
	 * it.
	 */
	public getRowMenu(): Menu | undefined {
		return undefined;
	}

	protected internalRender() {
		const el = super.internalRender();

		this.initNavigateEvent();

		el.on("mousedown", (e) => {
			this.onMouseEvent(e, "rowmousedown");
		}).on("dblclick", (e) => {
			// in select mode two quick taps select and deselect the row, they don't open it
			if (!this.rowSelect?.selectMode) {
				this.onMouseEvent(e, "rowdblclick");
			}
		}).on("click", (e) => {
			this.onMouseEvent(e, "rowclick");
		}).on("contextmenu", (e) => {
			this.onMouseEvent(e, "rowcontextmenu");
		}).on("keydown", (e) => {
			this.onKeyDown(e);
		})

		this.renderEmptyState();
		this.renderBody();
		this.initStore();

		if (this.rowSelect) {
			this.rowSelect.on('rowselect', (ev) => {

				const tr = this.getRowElements()[ev.row.storeIndex];

				if (!tr) {
					//row not rendered (yet?). selected class will also be added on render
					return;
				}
				tr.classList.add('selected');

				tr.scrollIntoView({block: "nearest", inline: "nearest"});
			});

			this.rowSelect.on('rowdeselect', (ev) => {
				const tr = this.getRowElements()[ev.row.storeIndex];
				if (!tr) {
					console.error("No row found for selected index: " + ev.row.storeIndex + ". Maybe it's not rendered yet?");
					return;
				}
				tr.classList.remove('selected');
			});

			this.rowSelect.on('selectmodechange', () => {
				this._swipeActions?.close(false);
			});
		}

		return el;
	}

	private sortable:Sortable<this>|undefined;

	protected getSortable() {

		if(!this.sortable) {
			const sortable = new Sortable(this, ".data");
			sortable.dropOn = false;
			sortable.dropBetween = false;
			sortable.group = "sortable-" + Component.uniqueID();

			sortable.on("sort", (ev) => {
				return this.fire("drop", ev);
			});

			sortable.on("dropallowed", (ev) => {
				return this.fire("dropallowed", ev);
			});

			sortable.on("dragstart", (ev) => {

				//Multiselect movement support here. Don't move selection if the dragged element wasn't part of the selection
				if (this.rowSelect && this.rowSelect.multiSelect && this.rowSelect.getSelected().length > 1 && this.rowSelect.isSelected(this.store.get(ev.dragData.fromIndex) as storeRecordType<StoreType>)) {
					ev.dragData.dataSet.selectedRowIndexes = this.rowSelect.getSelected();
					ev.ev.setDragComponent(comp({cls: "card pad", html: this.rowSelect.getSelected().length + " selected rows"}))
				} else {
					ev.dragData.dataSet.selectedRowIndexes = [new SelectedRow(this.store, this.store.get(ev.dragData.fromIndex)!)];
				}
			});

			sortable.on("dragend", (ev) => {
				delete ev.dragData.dataSet.selectedRowIndexes;
			})

			this.sortable = sortable;
		}

		return this.sortable;
	}

	/**
	 * Fires the delete event. Doesn't actually do anything else but this way you can implement the same logic for
	 * pressing the delete key or clicking the delete button.
	 */
	public delete() {
		this.fire("delete", {});
	}

	protected onKeyDown(e: KeyboardEvent) {
		if (e.key == "Delete" || e.metaKey && e.key == "Backspace") {
			e.preventDefault();
			this.delete();
		}

		if(e.key == "Enter") {
			const r = this.getFocussedRow();
			if(r) {
				e.preventDefault();
				this.fire("rowclick", {storeIndex: r.index, row: r.rowEl, ev:e});
			}
		}
	}

	protected initStore() {
		this.store.bindComponent(this);

		if (this.scrollLoad && this.parent) {
			const pageSize = typeof this.scrollLoad === "number" ? this.scrollLoad : 30;
			this.store.addScrollLoader(this.parent.el, pageSize);
		}
	}

	public onStoreLoadException(ev:StoreEventMap['loadexception']) {
		void Window.error(ev.reason);
		this.hideSkeleton();
		this.unmask();
	}


	public onBeforeStoreLoad(ev:StoreEventMap['beforeload']) {
		if(!this.loadingSkeleton || (ev.reload && this.store.count() > 0)) {
			this.mask();
		} else {
			this.showSkeleton(ev.append);
		}

		if(this.store.loaded && !ev.append) {
			// when loading (not reloading, then this.store.loaded is false) we want to reset the parent's scrolltop
			if(this.parent && this.parent.el.scrollTop) {
				this.parent.el.scrollTop = 0;
			}
		}
	}

	public onStoreLoad() {
		this.hideSkeleton();
		this.unmask();
		if (this.emptyEl) {
			this.emptyEl.hidden = this.store.count() > 0;
		}
	}

	public onRecordUpdate(ev:StoreEventMap<any>['update']) {
		this.refreshRow(ev.index);
	}

	/**
	 * Render the row of a record again, after it changed in place. The other rows stay as they are, so the list doesn't
	 * flicker or lose its scroll position.
	 *
	 * @param storeIndex The index of the record in the store
	 */
	public refreshRow(storeIndex: number) {
		const old = this.getRowElements()[storeIndex];
		const record = this.store.get(storeIndex);
		if(!old || !record) {
			return;
		}
		const row = this.renderRow(record, storeIndex);
		const focused = old.contains(document.activeElement);
		old.replaceWith(row);
		if(focused) {
			row.focus();
		}
	}

	public onRecordRemove(ev:StoreEventMap<any>['remove']) {

		let groupEl;
		const rows = this.getRowElements();
		if(this.groupBy) {
			groupEl = rows[ev.index]?.parentElement;
		}

		rows[ev.index]?.remove();

		// Remove row from selection too if it's not caused by a store load. Then we want to maintain the selection.
		if (!this.store.loading && this.rowSelection) {
			this.rowSelection.remove(ev.item, true);
		}

		//cleanup group if only group header is left
		if(groupEl && groupEl.children.length == 1) {
			groupEl.remove();
			if(this.groupEl == groupEl) {
				this.groupEl = undefined;
				this.lastGroup = JSON.stringify("");
			}
		}
	}

	//todo inserting doesn't work with groups yet. It can only append to the last
	public onRecordAdd(ev:any) {

		const newGroup = this.isNewGroup(ev.item);
		if(!this.groupEl || newGroup !== false) {
			this.groupEl = this.renderGroup(ev.item);
			this.el.append(this.groupEl);
		}

		const row = this.renderRow(ev.item, ev.index);

		// if this is the last row just appended we can append here too. Otherwise we must insert.
		if (ev.index == ev.target.count() - 1) {
			this.groupEl.append(row);
		} else {
			const before = this.getRowElements()[ev.index];
			before.parentElement!.insertBefore(row, before);
		}
	}

	protected getRowElements() : HTMLElement[] {
		return Array.from(this.el.getElementsByClassName("data"))  as HTMLElement[];
	}

	private initNavigateEvent() {

		if (this.rowSelection) {

			this.rowSelection.on("selectionchange", ({target, selected}) => {
				// in select mode a tap selects the row instead of opening it
				if (selected.length && !target.selectMode) {
					this.fire("navigate", {storeIndex: selected[0].storeIndex, record: selected[0].record});
				}
			});

			this.el.addEventListener('keydown', (ev:any) => {

				if (!ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !this.rowSelect!.selectMode && (ev.key == "ArrowDown" || ev.key == "ArrowUp")) {

					const selected = this.rowSelect!.getSelected();
					if (selected.length) {
						this.fire("navigate", {storeIndex: selected[0].storeIndex, record: selected[0].record});
					}
				}
			});

		} else {
			this.on('rowmousedown', ({ev, storeIndex}) => {
				const record = this.store.get(storeIndex);
				this.fire("navigate", {storeIndex: storeIndex, record: record});
			});
		}
	}

	protected internalRemove() {
		this.emptyState?.remove();
		return super.internalRemove();
	}

	protected renderEmptyState() {
		this.emptyEl = E(this.emptyStateTag).css({'captionSide': 'bottom', height: '100%'});
		this.emptyEl.hidden = this.store.count() > 0;
		if(this.emptyState) {
			// On a rerender this moves the component to the new element
			this.emptyState.render(this.emptyEl);
		} else {
			this.emptyEl.innerHTML = this.emptyStateHtml;
		}
		this.el.appendChild(this.emptyEl);
	}

	protected renderBody() {
		this.renderRows(this.store.all());
	}

	/**
	 * Show the rows of blank placeholders, see {@link loadingSkeleton}
	 *
	 * @param append Add a few placeholders below the rows instead of replacing the rows
	 */
	protected showSkeleton(append = false) {
		if(this.skeletonEl) {
			return;
		}
		if(this.emptyEl) {
			this.emptyEl.hidden = true;
		}
		if(!append) {
			// the rows of the previous load
			this.el.classList.add("skeleton-loading");
		}
		this.skeletonEl = this.renderSkeleton(append ? 3 : this.skeletonRowCount());
		this.skeletonEl.classList.add("goui-skeleton");
		this.skeletonEl.setAttribute("aria-hidden", "true");
		this.el.append(this.skeletonEl);
	}

	/**
	 * Remove the rows of blank placeholders
	 */
	protected hideSkeleton() {
		// also after a rerender, which removed the placeholders already
		this.el.classList.remove("skeleton-loading");
		if(!this.skeletonEl) {
			return;
		}
		this.skeletonEl.remove();
		this.skeletonEl = undefined;
		if(this.emptyEl) {
			this.emptyEl.hidden = this.store.count() > 0;
		}
	}

	/**
	 * The number of placeholder rows: enough to fill the visible part of the list
	 *
	 * A list without a height yet, like the suggestions in a menu that is about to open, gets 3 rows.
	 */
	protected skeletonRowCount() {
		const height = this.parent?.el.clientHeight || this.el.clientHeight;
		return Math.min(20, Math.max(3, Math.ceil(height / 48)));
	}

	/**
	 * Render the placeholder rows. The rows don't have the "data" class of real rows, so selection and keyboard
	 * navigation skip them.
	 *
	 * @param count The number of rows
	 */
	protected renderSkeleton(count: number): HTMLElement {
		const ul = document.createElement("ul");
		for(let i = 0; i < count; i++) {
			const li = document.createElement("li");
			li.append(E("div").cls("bar"));
			ul.append(li);
		}
		return ul;
	}

	public focusRow(index: number) {

		const tr = this.getRowElements()[index];
		if (!tr) {
			return false;
		}
		tr.focus();
		return true;

	}

	public getFocussedRow() {
		if(!document.activeElement) {
			return undefined;
		}
		const rows = this.getRowElements();
		const index = rows.indexOf(document.activeElement as HTMLElement);
		if (index == -1) {
			return undefined;
		}

		return {rowEl: rows[index], index: index};
	}

	protected rerender() {
		this.emptyEl = undefined;
		this.skeletonEl = undefined;
		this.groupEl = undefined;
		this.lastGroup = JSON.stringify("");
		this.el.innerHTML = "";

		this.renderBody();
	}

	protected groupEl: HTMLElement | undefined;

	protected renderRows(records: any[]) {

		for (let i = 0, l = records.length; i < l; i++) {
			const newGroup = this.isNewGroup(records[i]);
			if(!this.groupEl || newGroup !== false) {

				this.groupEl = this.renderGroup(records[i]);
				this.el.append(this.groupEl);
			}

			const row = this.renderRow(records[i], i);
			this.groupEl.append(row);
		}

		this.groupEl = undefined;
		this.fire("renderrows", {records});
	}

	protected isNewGroup(record:any) {
		const groupBy = JSON.stringify(this.groupBy ? ObjectUtil.get(record, this.groupBy) : "");

		return this.lastGroup !== groupBy;
	}


	protected renderGroup(record: any): HTMLElement {

		const ul = document.createElement("ul");

		if(this.groupBy) {
			const groupTitle = document.createElement("li");
			groupTitle.classList.add("group");

			this.renderGroupToEl(record, groupTitle);

			ul.append(groupTitle);
		} else {
			this.lastGroup = JSON.stringify("");
		}
		return ul;
	}

	private wrapGroupByCollapsible(groupDisplayEl:HTMLElement) {

		// this component will replace the original
		const groupDisplayComp = comp();

		const groupRow = comp({
				cls: "hbox"
			},
			comp({
				tagName: "i",
				itemId: "expander",
				cls: "icon",
				text: "expand_more"
			}),
			groupDisplayComp
		);

		groupRow.render(groupDisplayEl);

		groupRow.el.addEventListener("click", (ev) => {
			this.toggleGroup(groupRow);
		});

		return groupDisplayComp.el;
	}

	protected groupSelector = "ul";

	private toggleGroup(groupRow:Component) {
		const groupContainer = groupRow.el.closest(this.groupSelector);
		if (!groupContainer) {
			return
		}

		const icon = groupRow.findChild("expander")!;
		icon.text == "expand_more" ? icon.text = "chevron_right" : icon.text = "expand_more";

		const dataRows = groupContainer.querySelectorAll<HTMLTableRowElement>(".data");

		dataRows.forEach((tableRow) => {
			tableRow.style.display == "none" ? tableRow.style.display = "" : tableRow.style.display = "none";
		});
	}


	protected renderGroupToEl(record: any, groupDisplayEl:HTMLElement) {

		if(this.groupByCollapsible) {
			groupDisplayEl = this.wrapGroupByCollapsible(groupDisplayEl);
		}

		const groupBy = ObjectUtil.get(record, this.groupBy!);

		this.lastGroup = JSON.stringify(groupBy);

		const r = this.groupByRenderer(groupBy, record, this);

		if(r) {
			if (typeof r === "string") {
				groupDisplayEl.innerHTML = r;
			} else if (r instanceof Component) {
				r.render(groupDisplayEl);
			} else if (r instanceof Promise) {
				r.then((s) => {

					if (!s || this.removed) {
						return;
					}

					if (s instanceof Component) {
						s.render(groupDisplayEl);
					} else {
						groupDisplayEl.innerHTML = s;
					}
				})
			} else {
				console.warn("Renderer returned invalid value: ", r);
			}
		}
	}

	protected renderRow(record: any, storeIndex: number): HTMLElement {

		const row = E(this.itemTag)
			.cls('+data')
			.attr('tabindex', '0');

		if (this._draggableRows) {
			row.draggable = true;
		}
		const r = this.renderer(record, row, this, storeIndex);
		if (typeof r === "string") {
			row.innerHTML = r;
		} else if (Array.isArray(r)) {
			r.forEach(c => {
				c.parent = this;
				c.render(row)
			});
		} // else NO-OP renderder will be responsible for appending html to the row @see Table

		if (this.rowSelection && this.rowSelection.isSelected(record)) {
			row.classList.add("selected");
		}
		return row;
	}

	private onMouseEvent(e: UIEvent & { target: HTMLElement }, type: any) {

		const row = this.findRowByEvent(e),
			index = row ? this.getRowElements().indexOf(row) : -1;

		if (index !== -1) {
			this.fire(type, {storeIndex: index, row, ev: e});
		}
	}


	private findRowByEvent(e: UIEvent & { target: HTMLElement }) {
		return e.target.closest(".data") as HTMLElement;
	}
}

export type ListConfig<EventMapType extends ListEventMap, StoreType extends Store> = Omit<Config<List<StoreType, EventMapType>, "store" | "renderer">, "rowSelection" | "swipeActions">

/**
 * Shorthand function to create {@link List}
 *
 * @link https://goui.io/#list Examples
 *
 * @param config
 */
export const list = <StoreType extends Store>(config: ListConfig<ListEventMap, StoreType>): List<StoreType, ListEventMap> => createComponent(new List(config.store, config.renderer), config);