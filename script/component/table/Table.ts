/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */

import {comp, Component, ComponentState, createComponent} from "../Component.js";
import {Store} from "../../data/Store.js";
import {ArrayUtil, E, FunctionUtil, ObjectUtil} from "../../util/index";
import {menu, Menu} from "../menu/Menu.js";
import {checkbox, CheckboxField} from "../form/index";
import {Notifier} from "../../Notifier.js";
import {draggable} from "../DraggableComponent.js";
import {TableColumn} from "./TableColumns.js";
import {List, ListEventMap, RowRenderer} from "../List.js";
import {Config} from "../Observable.js";
import {Sortable} from "../Sortable";
import {btn, Button} from "../Button.js";
import {t} from "../../Translate.js";


/**
 * Configuration of {@link Table.compact}
 */
export interface TableCompactConfig {
	/**
	 * The lines of a row, at most 3. A line is the id of a column, or a list of ids for several values on one line. The
	 * first value of a line takes the free space, the others are aligned at the end. The column renderers render the
	 * values, also of hidden columns. Defaults to the first 3 visible columns.
	 *
	 * @example
	 * ```
	 * lines: [["name", "modifiedAt"], "modifier/name"]
	 * ```
	 */
	lines?: (string | string[])[];

	/**
	 * Renders the cell of a row instead of {@link lines}, like the renderer of a {@link List}. The element passed is
	 * the cell between the cells of the columns with a {@link TableColumn.compactPosition}.
	 */
	renderer?: RowRenderer;

	/**
	 * Media query that switches to compact rows. Defaults to {@link Table.smallDeviceMedia}.
	 */
	media?: string;
}

/**
 * Table component
 *
 * @link https://goui.io/#table Example
 *
 * @example
 * ```
 * const records:StoreRecord[] = [];
 *
 * 	for(let i = 1; i <= 100; i++) {
 * 		records.push({number: i, description: "Test " + i, createdAt: (new DateTime()).format("c")});
 * 	}
 *
 * 	const table = table({
 * 		store: const store = jmapstore({
 * 			entity: "TaskList",
 * 			properties: ['id', 'name', 'support'],
 * 			queryParams: {
 * 				limit: 20,
 * 				filter: {
 * 					forSupport: true,
 * 					role: "support", //support tasklists
 * 				}
 * 			},
 * 			sort: [{property: "name", isAscending: true}]
 * 		}),
 *
 * 		columns: [
 * 			{
 * 				header: "Index",
 * 				id: "id",
 * 				renderer: (value, record, td, table) => {
 * 					return table.getStore().findRecordIndex(r => record.number == r.number).toString();
 * 				},
 * 				resizable: true,
 * 				width: 60,
 * 				sortable: false
 * 			},
 * 			{
 * 				header: "Number",
 * 				id: "number",
 * 				sortable: true,
 * 				resizable: true,
 * 				width: 200
 * 			},
 * 			{
 * 				header: "Description",
 * 				id: "description",
 * 				sortable: true,
 * 				resizable: true,
 * 				width: 300
 * 			},
 * 			datecolumn({
 * 				header: "Created At",
 * 				id: "createdAt",
 * 				sortable: true
 * 			})
 * 			]
 * 	});
 *  ```
 *
 *
 */
export class Table<StoreType extends Store = Store, EventMap extends ListEventMap = ListEventMap> extends List<StoreType, EventMap > {
	private _columns!: Record<string,TableColumn>;

	private columnsInitialized = false;
	private autoColumnWidthDisabled: boolean = false;
	private containerIsBigger: boolean = false;
	private hasAutoSizeCol: boolean = false;

	/**
	 * The table columns
	 *
	 * @param columns
	 */
	public set columns(columns:TableColumn[]) {
		this._columns = {};
		this.columnsInitialized = false;
		columns.forEach(c => {
			this._columns[c.id] = c;
		});

		if(this.rendered) {
			this.rerender();
		}
	}

	public get columns() {
		return Object.values(this._columns);
	}
	/**
	 *
	 * @param store Store to provide data
	 * @param columns The table columns
	 */
	constructor(store: StoreType,  columns: TableColumn[]) {

		super(store, (record, row, me, storeIndex) => {

			if(this.compactActive) {
				return this.renderCompactRow(record, row, storeIndex);
			}

			const sort = this.getColumnSort(), frozenIndex = this.getFrozenIndex(sort);
			let left = 0, stickyLeft = true, index = -1;
			for (let id of sort) {
				const c = this._columns[id];
				index++

				c.parent = this;

				if (c.hidden) {
					continue;
				}
				const td = document.createElement("td");
				row.append(td);

				this.renderCell(c, record, td, storeIndex);

				if (c.align) {
					td.style.textAlign = c.align;
				}

				if (c.cls) {
					td.classList.add(...c.getClasses());
				}

				if (this.isSticky(c, index, frozenIndex)) {
					td.classList.add("sticky-col");
					if (stickyLeft) {
						td.style.left = left / 10 + "rem";
						if (c.width)
							left += c.width;
						if (index == frozenIndex)
							td.classList.add("sticky-last");
					} else {
						td.style.right = this.calcStickyRight(index) / 10 + "rem";
					}
				} else {
					stickyLeft = false;
				}
			}

		}, "table");

		this.columns = columns;


		this.observeContainer();
		this.observeVisibleWidth();

		this.reorderColumns = true;
	}

	/**
	 * Renders the value of a column in a cell, or in an element of a compact row
	 */
	private renderCell(c: TableColumn, record: any, td: HTMLElement, storeIndex: number) {
		let value = undefined;
		try {
			value = c.property ? ObjectUtil.get(record, c.property) : undefined;
		} catch (e)
		{
			//ignore invalid pointers.
		}

		const strToTd = (str:string) => {
			if(c.htmlEncode) {
				td.innerText = str;
			} else {
				td.innerHTML = str;
			}
		}


		let r, rendered = false;
		if(storeIndex === -1 && c.footerRenderer) {
			// rendering footer
			r = c.footerRenderer(value, record, td as HTMLTableCellElement, this, c);
			rendered = true;

		} else {
			if(c.renderer) {
				r = c.renderer(value, record, td, this, storeIndex, c);
				if(storeIndex !== -1) {
					c.fire("render", {result: r, record, storeIndex, td});
				}
				rendered = true;
			}
		}

		if (rendered) {

			if (r) {

				if (typeof r === "string") {
					strToTd(r);
				} else if (r instanceof Component) {
					r.parent = this;
					r.render(td);
				} else if(r instanceof Promise) {
					r.then((s) => {
						if (!s || this.removed) {
							return;
						}
						if (s instanceof Component) {
							s.parent = this;
							s.render(td);
						} else {
							strToTd(s);
						}
					})
				} else {
					strToTd(r + "");
				}
			}
		} else {

			strToTd(value != undefined && value != null ? value : "");
		}
	}

	/**
	 * Show each row as a list item of 1 to 3 lines when the screen is small. The headers are hidden then, and the table is
	 * as wide as its container, so it doesn't scroll horizontally. Columns with a {@link TableColumn.compactPosition},
	 * like the checkbox and the menu, keep their own cell before or after the lines. So does a sticky column after a normal
	 * column, which sticks to the right like a menu. The menu of a {@link menucolumn} is left out when a swipe action
	 * opens it, see {@link SwipeActions.opensRowMenu}.
	 *
	 * When not set, a table with headers shows its first 3 visible columns on 3 lines. Set it to false to always show the
	 * columns, like for an editable grid.
	 *
	 * @example
	 * ```
	 * compact: {lines: [["name", "modifiedAt"], "modifier/name"]}
	 * ```
	 */
	public set compact(compact: TableCompactConfig | false | undefined) {
		this._compact = compact;
		if(this.rendered) {
			const was = this.compactActive;
			this.initCompact();
			if(was || this.compactActive) {
				this.rerender();
			}
		}
	}

	public get compact(): TableCompactConfig | false | undefined {
		return this._compact;
	}

	private _compact?: TableCompactConfig | false;

	private compactActive = false;

	/**
	 * Kept, because Firefox may garbage collect a media query list without a reference, and its change listener with it
	 */
	private compactMql?: MediaQueryList;

	private compactListener?: () => void;

	/**
	 * True when the rows are rendered compact, see {@link compact}
	 */
	public isCompact() {
		return this.compactActive;
	}

	/**
	 * The media query of a small device. The breakpoint is the --breakpoint-small property of the stylesheet, so the
	 * scripts and the stylesheet switch at the same width.
	 */
	public static smallDeviceMedia() {
		const breakpoint = getComputedStyle(document.documentElement).getPropertyValue("--breakpoint-small").trim();
		// without the GOUI stylesheet, like in tests: the default of $breakpointSmall in _config.scss
		return `(max-width: ${breakpoint || "576px"})`;
	}

	private setCompactActive(active: boolean) {
		this.compactActive = active;
		this.el.classList.toggle("compact-rows", active);
		this.updateColumnButtons();
	}

	private initCompact() {
		this.stopCompact();

		const enabled = this._compact !== false && (this._compact !== undefined || this.headers);
		if(!enabled || !window.matchMedia) {
			this.setCompactActive(false);
			return;
		}

		const mql = this.compactMql = window.matchMedia((this._compact && this._compact.media) || Table.smallDeviceMedia());
		this.setCompactActive(mql.matches);

		this.compactListener = () => {
			const was = this.compactActive;
			this.setCompactActive(mql.matches);
			if(was != this.compactActive && this.rendered) {
				this.rerender();
			}
		};
		mql.addEventListener("change", this.compactListener);
	}

	private stopCompact() {
		if(this.compactMql && this.compactListener) {
			this.compactMql.removeEventListener("change", this.compactListener);
		}
		this.compactMql = undefined;
		this.compactListener = undefined;
	}

	/**
	 * The menu of the {@link menucolumn}
	 */
	public getRowMenu(): Menu | undefined {
		return this.columns.find(c => c.rowMenu)?.rowMenu;
	}

	/**
	 * The visible columns with their place in a compact row: their {@link TableColumn.compactPosition}, or "end" for a
	 * sticky column after a normal column, which sticks to the right like a menu. The others can be lines.
	 */
	private getCompactColumns() {
		const columns: {column: TableColumn, position?: "start" | "end"}[] = [];
		let afterNormal = false;
		for(const id of this.getColumnSort()) {
			const c = this._columns[id];
			if(!c || c.hidden) {
				continue;
			}
			columns.push({column: c, position: c.compactPosition ?? (c.sticky && afterNormal ? "end" : undefined)});
			if(!c.sticky) {
				afterNormal = true;
			}
		}
		return columns;
	}

	/**
	 * The lines of {@link compact}, or the first 3 visible columns
	 */
	private getCompactLines(columns: ReturnType<Table["getCompactColumns"]>): (string | string[])[] {
		if(this._compact && this._compact.lines) {
			return this._compact.lines;
		}
		return columns.filter(c => !c.position).slice(0, 3).map(c => c.column.id);
	}

	private renderCompactRow(record: any, row: HTMLElement, storeIndex: number) {
		if(storeIndex === -1) {
			// no footer in compact mode
			return;
		}

		const columns = this.getCompactColumns();

		// the row menu is a swipe away, so the row doesn't need the menu button too
		const swipeMenu = this.swipeActions?.opensRowMenu(record, storeIndex) ?? false;

		const renderSide = (position: "start" | "end") => {
			for(const {column: c, position: p} of columns) {
				if(p != position || (swipeMenu && c.rowMenu)) {
					continue;
				}
				c.parent = this;
				const sideTd = E("td").cls("compact-side");
				if (c.cls) {
					sideTd.classList.add(...c.getClasses());
				}
				if (c.compactWidth !== undefined) {
					// the stylesheet has the default width
					sideTd.style.width = c.compactWidth / 10 + "rem";
				}
				row.append(sideTd);
				this.renderCell(c, record, sideTd, storeIndex);
			}
		}

		renderSide("start");

		const td = E("td").cls("compact-cell");
		row.append(td);

		renderSide("end");

		if(this._compact && this._compact.renderer) {
			const r = this._compact.renderer(record, td, this, storeIndex);
			if (typeof r === "string") {
				td.innerHTML = r;
			} else if (Array.isArray(r)) {
				r.forEach(c => {
					c.parent = this;
					c.render(td);
				});
			}
			return;
		}

		this.getCompactLines(columns).slice(0, 3).forEach((line, index) => {
			const lineEl = E("div").cls("compact-line" + (index == 0 ? " primary" : ""));
			td.append(lineEl);

			for(const id of Array.isArray(line) ? line : [line]) {
				const c = this._columns[id];
				if(!c) {
					console.warn("Compact line has an unknown column: " + id);
					continue;
				}
				c.parent = this;
				const valueEl = E("span").cls("compact-value");
				if(c.cls) {
					valueEl.classList.add(...c.getClasses());
				}
				lineEl.append(valueEl);
				this.renderCell(c, record, valueEl, storeIndex);
			}
		});
	}

	/**
	 * Show headers
	 *
	 * When disabled, a colgroup element will be rendered for the column sizes instead.
	 *
	 * If there are no headers and there is an auto size column (column without width) {@link fit} will be enabled automatically.
	 */
	public headers = true;

	/**
	 * Fit the table to its container width
	 *
	 * When fit is enabled the table width will be set to 100% which won't allow any vertical scrolling and auto column.
	 * This disables JS to automatically size columns and will use CSS styles to automatically size any columns without
	 * widths.
	 *
	 * If {@link headers} = false and there is an auto size column (column without width), {@link fit} will be enabled automatically.
	 */
	public fit = false;

	protected emptyStateTag: keyof HTMLElementTagNameMap = 'caption'

	protected baseCls = "goui-table";

	private headersRow?: HTMLTableRowElement;

	protected itemTag: keyof HTMLElementTagNameMap = 'tr';

	/**
	 * Allow reordering columns by drag and drop
	 */
	public reorderColumns = true;

	/**
	 * Freeze all columns up to and including the column with this id.
	 *
	 * Frozen columns stick to the left side when scrolling horizontally. It's saved in the component state.
	 *
	 * @see freezeUpTo()
	 */
	public frozenColumn?: string;

	/**
	 * Allow users to freeze columns via the header context menu
	 */
	public freezeColumns = true;

	/**
	 * Show the full text as a tooltip when hovering a cell whose text is cut off with an ellipsis.
	 *
	 * A title that is set by a column renderer is never changed.
	 */
	public overflowTooltip = true;

	protected internalRemove() {
		this.stopCompact();
		if (this.columnMenu) {
			this.columnMenu.remove();
		}
		return super.internalRemove();
	}

	protected internalRender() {

		this.initColumns();
		this.initCompact();

		const el =  super.internalRender();

		if(!this.fit && this.autoColumnWidthDisabled) {
			this.containerIsBigger = this.el.offsetWidth < this.getContainerWidth();
		}

		if(this.fit) {
			this.el.style.width = "100%";
		}

		if(this.headers && this.reorderColumns) {
			this.getHeaderSortable().connect();
		}

		if(this.overflowTooltip) {
			this.el.addEventListener("mouseover", (e) => this.onOverflowMouseOver(e));
		}

		return el;
	}

	/**
	 * Sets the title of a cell (or a line in a multi line cell) when its text overflows.
	 *
	 * It's measured on hover so that resizing columns is taken into account.
	 */
	private onOverflowMouseOver(e: MouseEvent) {
		const el = (e.target as HTMLElement).closest<HTMLElement>("td h3, td h4, td h5, td, th");
		if (!el || !this.el.contains(el)) {
			return;
		}

		// leave titles alone that were set by a renderer
		if (el.title && !el.dataset.overflowTitle) {
			return;
		}

		const text = el.innerText.trim();
		if (text && el.scrollWidth > el.clientWidth) {
			el.title = text;
			el.dataset.overflowTitle = "1";
		} else if (el.dataset.overflowTitle) {
			el.removeAttribute("title");
			delete el.dataset.overflowTitle;
		}
	}

	private initColumns() {

		if (!this.columnsInitialized) {

			this.initState();

			this.columns.forEach(c => {
				this._columns[c.id] = c;

				if (c.init) {
					c.init.call(c, this);
				}

				if(!c.width || c.initialAutoWidth) {
					this.hasAutoSizeCol = true;
				}
			})

			this.columnsInitialized = true;

			if(this.hasAutoSizeCol && !this.headers) {
				this.fit = true;
			}
		}
	}

	protected buildState(): ComponentState {
		const cols: any = {};

		for(const id in this._columns) {
			cols[id] = {
				initialAutoWidth: this._columns[id].initialAutoWidth,
				autoWidth: this._columns[id].autoWidth,
				width: this._columns[id].width,
				hidden: this._columns[id].hidden
			}
		}

		return {
			autoColumnWidthDisabled: this.autoColumnWidthDisabled,
			sort: this.store.sort,
			columns: cols,
			columnSort: this.columnSort,
			// null so an unfrozen state overrides a configured frozenColumn
			frozenColumn: this.frozenColumn ?? null
		}
	}

	protected restoreState(state: ComponentState) {

		if (state.sort) {
			this.store.sort = state.sort;
		}

		if (state.columns) {
			for (let id in state.columns) {
				let col = this.findColumnById(id);
				if (col) {
					Object.assign(col, state.columns[id]);
				}
			}
		}

		if(state.columnSort) {
			this.columnSort = state.columnSort;
		}

		if(state.frozenColumn !== undefined) {
			this.frozenColumn = state.frozenColumn ?? undefined;
		}

		this.autoColumnWidthDisabled = state.autoColumnWidthDisabled ?? false;

	}

	/**
	 * Find column by "property" property.
	 *
	 * It's the property path of the data linked to the column
	 *
	 * @param id
	 */
	public findColumnById(id: string) {
		return this._columns[id] ?? undefined;
	}

	/**
	 * Scroll a column into view
	 *
	 * Note: If you use sticky columns it might be necessary to use:
	 *
	 * ```
	 * style: {
	 * 	scrollPaddingRight: "8rem" // fix for scrollIntoView and sticky column
	 * },
	 * ```
	 * @param id
	 * @param opts
	 */
	public scrollToColumn(id: string, opts?: boolean | ScrollIntoViewOptions) {
		if(!this.headersRow) {
			return false;
		}
		const index = this.getColumnSort().indexOf(id)

		if(index === -1) {
			return false;
		}

		const header = this.headersRow.childNodes.item(index) as HTMLElement
		header.scrollIntoView(opts);

		return true;
	}



	protected columnSort: string[]|undefined;

	private getColumnSort() {
		if(this.columnSort) {
			if(this.columnSort.length != this.columns.length) {
				// add missing id's
				for(const id in this._columns) {
					if(!this._columns[id].hidden && this.columnSort!.indexOf(id) === -1) {
						this.columnSort!.push(id);
					}
				}
			}
			return this.columnSort.filter(id => id in this._columns);
		} else {
			return this.columns.filter(c => !c.hidden).map(c => c.id);
		}
	}

	protected renderBody() {

		if (this.headers) {
			this.renderHeaders();
		} else {
			this.renderColGroup();
		}

		super.renderBody();

		this.renderFooter();
	}

	private columnMenu: Menu | undefined;

	/**
	 * The buttons of {@link initVisibleColumnButton} with their own icon and text, for when the rows aren't compact
	 */
	private columnButtons: {button: Button, icon: Button["icon"], text: string}[] = [];

	/**
	 * Generates and returns a button component with a menu for toggling the visibility of columns.
	 * The button contains an icon and a nested menu for column-related actions.
	 *
	 * In compact rows, which have no columns, it's a sort button instead. See {@link getVisibleColumnMenu}.
	 *
	 * @return A button component with an associated menu for column visibility options.
	 */
	public getVisibleColumnButton(cfg?:Config<Button>) {
		return this.initVisibleColumnButton(btn({
			icon: "view_column",
			text: t("View columns"),
			...cfg
		}));
	}

	/**
	 * Gives a button the menu of {@link getVisibleColumnMenu}, and makes it a sort button with a sort icon and "Sort" as
	 * text in compact rows. A button without text keeps it without. Use it for a button that exists before the table,
	 * otherwise use {@link getVisibleColumnButton}.
	 *
	 * @param button
	 */
	public initVisibleColumnButton(button: Button) {
		button.menu = this.getVisibleColumnMenu();
		// kept on the button, for when a new table gets it while it's a sort button
		button.dataSet.visibleColumnButton ??= {icon: button.icon, text: button.text};
		this.columnButtons.push({button, ...button.dataSet.visibleColumnButton});
		this.updateColumnButtons();
		return button;
	}

	private updateColumnButtons() {
		for (const {button, icon, text} of this.columnButtons) {
			button.icon = this.compactActive ? "sort" : icon;
			if (text) {
				button.text = this.compactActive ? t("Sort") : text;
			} else {
				button.title = this.compactActive ? t("Sort") : t("View columns");
			}
		}
	}

	/**
	 * Retrieves the column menu containing options to toggle the visibility of columns.
	 * to show or hide the corresponding column by modifying its `hidden` property,
	 * saving the state, and triggering a rerender.
	 *
	 * In compact rows, which have no columns, it has the sortable columns instead: one sorts by it, again reverses the
	 * order. The items are made each time the menu opens.
	 *
	 * @return The column menu with toggle options for visible columns.
	 */
	public getVisibleColumnMenu() {

		this.initColumns()

		if (!this.columnMenu) {
			this.columnMenu = menu({
				isDropdown: true,
				removeOnClose: false,
				isolateFormFields: true,
				listeners: {
					beforeshow: ({target}) => {
						target.items.clear();
						if (this.compactActive) {
							this.addSortItems(target);
						} else {
							this.addColumnItems(target);
						}
					}
				}
			});
		}

		return this.columnMenu;
	}

	private addColumnItems(m: Menu) {
		const sortedKeys = Object.keys(this._columns).sort((a, b) =>
			(this._columns[a].header ?? "").localeCompare(this._columns[b].header ?? "")
		);

		for (let id of sortedKeys) {
			const c = this._columns[id];

			if (c.header && c.hidable) {
				m.items.add(
					checkbox({
						label: c.header,
						value: !c.hidden,
						listeners: {
							change: ({target}) => {
								c.hidden = !target.value;
								this.saveState();
								this.rerender();
							}
						}
					})
				);
			}
		}
	}

	private addSortItems(m: Menu) {
		const s = this.store.sort, current = s[Math.max(0, s.length - 1)];

		for (const c of this.columns) {
			if (!c.sortable || !c.property || !c.header) {
				continue;
			}
			const sorted = current && current.property == c.id,
				ascending = !current || current.isAscending || current.isAscending === undefined;

			m.items.add(btn({
				// the arrow shows the order of the current column, the others keep their text aligned
				icon: sorted ? (ascending ? "arrow_upward" : "arrow_downward") : "",
				text: c.header,
				cls: sorted ? "pressed" : "",
				handler: () => this.sort(c.id)
			}));
		}
	}

	private createColumnSplitter(h: TableColumn, header: HTMLTableCellElement, colIndex: number) {

		if (h.resizable) {
			const splitter = draggable({
				tagName: "hr",
				setPosition: false
			});

			splitter.parent = this;

			splitter.on("dragstart", ({dragData}) => {
				if (!this.colsAreFixed) {
					this.fixColumnWidths();
				}

				dragData.data.startWidth = header.offsetWidth;
				splitter.dragConstrainTo(this.headersRow!, {
					left: Component.remToPx(this.calcTableWidth(colIndex) + h.minWidth),
					right: -10000
				});
			});

			splitter.on("drag", ( {dragData}) => {
				const w = Math.max(Table.pxToRem(dragData.data.startWidth + dragData.x - dragData.startX), h.minWidth);
				header.style.width = (w / 10 ) + "rem"
				h.width = w;
				this.el!.style.width = this.calcTableWidth() / 10 + "rem";
			});

			splitter.on("drop", () => {
				h.autoWidth = false;

				this.autoColumnWidthDisabled = true;
				this.containerIsBigger = this.el.offsetWidth < this.getContainerWidth();
				this.saveState();

				const sort = this.getColumnSort();
				if(this.isSticky(h, colIndex, this.getFrozenIndex(sort))) {
					// the offsets of the other sticky columns depend on this width
					this.rerender();
				}
			});

			return splitter;

		} else {
			return comp({tagName: "hr"});
		}
	}

	private renderColGroup() {

		const colGroup = document.createElement("colgroup");

		const containerWidth = this.getContainerWidth();

		let index = -1;
		for (let id of this.getColumnSort()) {
			const h = this._columns[id];
			index++;
			if (h.hidden) {
				continue;
			}
			const col = document.createElement("col");

			if(!h.width || h.initialAutoWidth) {
				h.autoWidth = true;
			}

			if (!h.width && !this.fit) {
				h.width = Math.max(this.autoColumnWidth(containerWidth), h.minWidth);
			}

			if(h.width) {
				col.style.width = h.width / 10 + "rem";
			}

			if (h.align) {
				col.style.textAlign = h.align;
			}

			if (h.cls) {
				col.classList.add(...h.getClasses());
			}

			h.headerEl = col;

			colGroup.appendChild(col);
		}

		this.el!.appendChild(colGroup);

		return colGroup;
	}

	private footerRecord: any;
	private footerEl : HTMLTableSectionElement | undefined ;

	/**
	 * Set record to be used as footer row
	 *
	 * @see TableColumn.footerRenderer
	 * @param record
	 */
	public setFooter(record:any) {
		this.footerRecord = record;
		this.renderFooter();
	}

	private renderFooter() {
		if(!this.footerRecord) {
			return;
		}
		if(!this.footerEl) {
			this.footerEl = document.createElement('tfoot');
		} else {
			this.footerEl.innerHTML = "";
		}
		const footRow = document.createElement("tr");
		this.footerEl.append(footRow);
		this.el!.appendChild(this.footerEl);

		this.renderer(this.footerRecord, footRow, this, -1);
	}

	private autoColumnWidth(containerWidth:number|undefined) {

		if(!containerWidth) {
			console.warn("Could not determine auto column width for table. Probably rendering it hidden. Will auto size when I'm visible.", this)
			this.autoSizeWhenVisible();
			return 6;
		}

		let autoColumnCount = 0, reservedWith = 0;
		this.columns.forEach(c => {
			if(!c.hidden) {
				if(!c.width || c.autoWidth) {
					autoColumnCount++;
				} else {
					// the browser renders at least the min width
					reservedWith += Math.max(c.width, c.minWidth ?? 0);
				}
			}
		})

		if(!autoColumnCount) {
			return 6;
		}

		return Math.max((Component.pxToRem(containerWidth) - reservedWith) / autoColumnCount, 6);
	}

	/**
	 * The width available for the table in px. This is the content width of the parent element, so it excludes
	 * its padding, border and vertical scrollbar. Using offsetWidth makes the table slightly bigger than its container.
	 */
	private getContainerWidth() {
		const parent = this.el.parentElement;
		if(!parent || !parent.clientWidth) {
			return 0;
		}
		const style = window.getComputedStyle(parent);
		return parent.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
	}

	private autoSizeWhenVisible() {
		const mo = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						const containerWidth = this.getContainerWidth();
						if(containerWidth) {
							console.warn("Auto sizing because i'm visible")
							this.doAutoSizeColumns(containerWidth)
							mo.disconnect();
						}
					}
				}
			},
			{ threshold: 0.01 } // fires as soon as even 1% is visible
		);

		mo.observe(this.el);

		this.on("detach", () => {
			mo.disconnect();
		})

	}
	private renderHeaders() {

		const thead = document.createElement('thead');
		this.headersRow = document.createElement("tr");

		const containerWidth = this.getContainerWidth();

		const sort = this.getColumnSort(), frozenIndex = this.getFrozenIndex(sort);
		let index = -1, left = 0,  stickyLeft = true, tableWidth = 0;
		for (let id of sort) {
			const h = this._columns[id];
			index++;
			if (h.hidden) {
				continue;
			}
			const header = document.createElement("th");
			const sticky = this.isSticky(h, index, frozenIndex);

			if(sticky && !h.width && !this.fit) {
				// sticky columns need a width to calculate the offsets of the other sticky columns
				h.width = Math.max(this.autoColumnWidth(containerWidth), h.minWidth);
			}

			if (h.headerRenderer) {
				const r = h.headerRenderer(h, header, this);
				if (typeof r === "string") {
					header.innerHTML = r;
				} else if (r instanceof Component) {
					r.render(header);
				}
			} else {
				header.innerHTML = h.header || "";
			}

			if (!h.width) {
				// when fit is enabled we let the CSS do all the work
				if(!this.fit) {
					tableWidth += Math.max(this.autoColumnWidth(containerWidth), h.minWidth);
					h.autoWidth = h.initialAutoWidth = true;
				}
			} else {
				tableWidth += Math.max(h.width, h.minWidth);
				header.style.width = (h.width / 10) + "rem";
			}

			if(h.minWidth) {
				header.style.minWidth = (h.minWidth / 10) + "rem";
			}

			if (h.align) {
				header.style.textAlign = h.align;
			}

			if (h.cls) {
				header.classList.add(...h.getClasses());
			}

			if(sticky) {
				header.classList.add("sticky-col");

				if(stickyLeft) {
					header.style.left = (left / 10) + "rem";
					if(h.width)
						left += h.width;
					if(index == frozenIndex) {
						header.classList.add("sticky-last");
						// :after is used by the sort arrow
						header.append(Object.assign(document.createElement("span"), {className: "sticky-shadow"}));
					}
				}else{
					header.style.right = (this.calcStickyRight(index) / 10) + "rem";
				}

			} else {
				stickyLeft = false;

				if(this.reorderColumns) {
					header.draggable = true;
				}
			}

			h.headerEl = header;

			if(this.freezeColumns && !this.fit && !h.sticky) {
				header.addEventListener("contextmenu", (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					menu({isDropdown: true, removeOnClose: true},
						btn({text: t("Freeze up to here"), handler: () => this.freezeUpTo(h.id)}),
						btn({text: t("Unfreeze columns"), disabled: !this.frozenColumn, handler: () => this.freezeUpTo(undefined)})
					).showAt(ev);
				});
			}

			if (h.resizable) {
				const splitter = this.createColumnSplitter(h, header, index);
				splitter.render(header);
			} else {
				comp({tagName: "hr"}).render(header);
			}

			if (h.sortable && h.property) {
				header.addEventListener("click", () => {
					this.sort(h.id);
				});
				const sort = this.store.sort;
				if (sort.length) {
					sort.forEach((comparator) => {
						if (h.id == comparator.property) {
							header.classList.add("sorted");
							header.classList.add(comparator.isAscending || comparator.isAscending === undefined ? "asc" : "desc");
						}
					})
				}
			}
			this.headersRow.appendChild(header);
		}

		thead.appendChild(this.headersRow);
		this.el!.appendChild(thead);

		if(!this.fit) {
			this.el.style.width = (tableWidth / 10) + "rem";
		}

		return this.headersRow
	}


	/**
	 * Keeps the visible width of the container in the CSS variable --goui-table-visible-width. The empty state uses it to
	 * stay in the centre of the visible area when the table is wider than its container and scrolls horizontally.
	 *
	 * Also sets the class "overflow-x" when the table is wider than its container. The rows then have square corners,
	 * because one end of a row is out of view.
	 */
	private observeVisibleWidth() {
		let ro: ResizeObserver | undefined;

		this.on("attach", () => {
			const parent = this.el.parentElement;
			if(ro || !parent) {
				return;
			}

			ro = new ResizeObserver(() => {
				const width = this.getContainerWidth();
				if(width) {
					this.el.style.setProperty("--goui-table-visible-width", width + "px");
					// 1px margin for rounding of fractional widths
					const overflow = this.el.offsetWidth > width + 1;
					this.el.classList.toggle("overflow-x", overflow);
					// a swipe would block scrolling horizontally
					if(this.swipeActions) {
						this.swipeActions.disabled = overflow;
					}
				}
			});
			ro.observe(parent);
			// the table changes width without its container when a column is resized, hidden or shown
			ro.observe(this.el);
		}).on("detach", () => {
			ro?.disconnect();
			ro = undefined;
		});
	}

	private observeContainer() {

		let ro:ResizeObserver|undefined;

		this.on("attach", () => {

			if(!this.hasAutoSizeCol || this.fit) {
				return;
			}

			// we don't want to save more than once per sec
			const bufferedSaveState = FunctionUtil.buffer(1000, () => {this.saveState()});

			// start with the current width so a change between rendering and the first observer callback (eg. a
			// vertical scrollbar that appeared when the rows rendered) is not ignored
			let prevWidth:number|undefined = this.getContainerWidth() || undefined;
			ro = new ResizeObserver(
				(entries) => {

					const width = this.getContainerWidth();
					if(!width) {
						// hidden?
						return;
					}

					if(!prevWidth) {
						// observer always fires a first time. We want to ignore that and keep the width to check for width change later
						prevWidth = width;
						return;
					}

					if(prevWidth == width) {
						//height change not relevant
						return;
					}

					prevWidth = width;

					this.doAutoSizeColumns(prevWidth);

					void bufferedSaveState();
				}
			);

			// observe the content box so a vertical scrollbar appearing also triggers a resize
			ro.observe(this.el.parentElement!);
		}).on("detach", () => {
			if(ro) {
				ro.disconnect();
				ro = undefined;
			}
		})
	}

	private doAutoSizeColumns(containerWidth:number) {
		const sort = this.getColumnSort(), frozenIndex = this.getFrozenIndex(sort),
			isSticky = (c: TableColumn) => this.isSticky(c, sort.indexOf(c.id), frozenIndex);

		// When a user resizes an auto sizing column it will stick to that width until the user makes the container smaller
		// or bigger than the table. Then we will start auto sizing it again.
		if (this.autoColumnWidthDisabled) {
			const tableWidth = this.el.offsetWidth;

			const containerIsBigger = containerWidth > tableWidth;
			if (this.containerIsBigger != containerIsBigger) {
				this.containerIsBigger = containerIsBigger;
				this.autoColumnWidthDisabled = true;
				this.columns.forEach(c => {
					if(!isSticky(c)) {
						c.autoWidth = c.initialAutoWidth;
					}
				})
			}
		}

		const autoColWidth = this.autoColumnWidth(containerWidth);

		this.columns.forEach(c => {
			// sticky columns keep their width, otherwise the offsets of the other sticky columns are wrong
			if (!c.hidden && c.autoWidth && !isSticky(c)) {
				c.width = Math.max(autoColWidth, c.minWidth);
				c.headerEl!.style.width = (c.width / 10) + "rem";
			}
		})

		this.el!.style.width = this.calcTableWidth() / 10 + "rem";
	}

	private headerSortable: Sortable<this>|undefined;
	protected getHeaderSortable() {

		if(!this.headerSortable) {
			const headerSorter = new Sortable(this, 'th');
			headerSorter.dropOn = false;
			headerSorter.dropBetween = true;
			headerSorter.horizontal = true;
			headerSorter.group = "header-sortable-" + Component.uniqueID();

			headerSorter.on("sort", ({toIndex, fromIndex}) => {
				this.columnSort = ArrayUtil.move(this.getColumnSort(), fromIndex, toIndex);
				this.saveState();
				this.rerender();

			});

			headerSorter.on("dropallowed", ({toIndex}) => {
				const sort = this.getColumnSort(), frozenIndex = this.getFrozenIndex(sort),
					visible = sort.filter(id => !this._columns[id].hidden);

				const c = this._columns[visible[toIndex]];
				if (!c) {
					return false;
				} else {
					return !this.isSticky(c, sort.indexOf(c.id), frozenIndex);
				}
			})

			this.headerSortable = headerSorter;
		}

		return this.headerSortable;
	}

	/**
	 * Sort by a column, like a click on its header: reverses the order when the table is sorted by it already. With more
	 * sorts, like when grouping, it changes the last one. The table reloads the store and saves its state.
	 *
	 * @param columnId The id of the column
	 * @param isAscending The order. Leave out to keep it, or to reverse it when the table is sorted by this column.
	 */
	public sort(columnId: string, isAscending?: boolean) {
		this.fire("sort", {property: columnId});

		const s = this.store.sort;

		let sortIndex = Math.max(0, s.length - 1); // when multiple sorts are given we edit the last. Useful when groupBy is used.

		if (s[sortIndex]) {
			if (s[sortIndex].property == columnId) {
				s[sortIndex].isAscending = isAscending ?? !s[sortIndex].isAscending;
			} else {
				s[sortIndex].property = columnId;
				if (isAscending !== undefined) {
					s[sortIndex].isAscending = isAscending;
				}
			}
		} else {
			s[sortIndex] = {
				isAscending: isAscending ?? true,
				property: columnId
			}
		}

		for (const c of this.columns) {
			const th = c.headerEl;
			if (!th || th.tagName != "TH") {
				continue;
			}
			const sorted = c.id == columnId;
			th.classList.toggle("sorted", sorted);
			th.classList.toggle("asc", sorted && s[sortIndex].isAscending !== false);
			th.classList.toggle("desc", sorted && s[sortIndex].isAscending === false);
		}

		this.store.reload().catch((reason) => {
			Notifier.error(reason);
		});

		this.saveState();
	}

	private colsAreFixed = false;

	/**
	 * When resizing columns we must calculate absolute pixel widths
	 *
	 * @private
	 */
	private fixColumnWidths() {
		this.colsAreFixed = true;
		for (let id of this.getColumnSort()) {
			const col = this._columns[id];
			if (!col.hidden) {
				col.width = Table.pxToRem(col.headerEl!.offsetWidth);
				col.headerEl!.style.width = col.width / 10 + "rem";
			}
		}

		this.el!.style.minWidth = "";
		this.el!.style.width = this.calcTableWidth() / 10 + "rem";
	}

	/**
	 * Returns the sum of column widths in rem units
	 *
	 * @param untilColumnIndex Calc width until this column
	 */
	private calcTableWidth(untilColumnIndex: number = -1) {

		return this.columns.reduce((previousValue: number, nextValue: TableColumn, currentIndex: number) => {
			if (nextValue.hidden || (untilColumnIndex > -1 && currentIndex >= untilColumnIndex)) {
				return previousValue;
			}
			return previousValue + Math.max(nextValue.width!, nextValue.minWidth ?? 0);

		}, 0);
	}

	protected groupSelector = "tbody";

	protected renderSkeleton(count: number): HTMLElement {
		const tbody = document.createElement("tbody"),
			columns = this.compactActive ? [this.columns[0]] : this.columns.filter(c => !c.hidden);

		for(let i = 0; i < count; i++) {
			const tr = document.createElement("tr");
			for(let c = 0; c < columns.length; c++) {
				const td = document.createElement("td");
				td.append(E("div").cls("bar"));
				tr.append(td);
			}
			tbody.append(tr);
		}
		return tbody;
	}

	protected renderGroup(record: any): HTMLElement {

		if (!this.groupBy) {
			this.lastGroup = JSON.stringify("");
			return document.createElement('tbody');
		}

		const tr = document.createElement("tr");
		tr.classList.add("group");

		const th = document.createElement("th");
		th.colSpan = this.columns.length;

		this.renderGroupToEl(record, th);
		tr.append(th);

		const groupEl = document.createElement('tbody');
		if(th.innerHTML != "") {
			groupEl.append(tr);
		}
		return groupEl;
	}


	focusRow(index: number): boolean {
		if(this.rowSelection) {
			this.rowSelection.lastIndex = index;
		}
		return super.focusRow(index);
	}

	private calcStickyRight(index: number) {
		let r = 0;

		const sort = this.getColumnSort();

		for(let i = index + 1, l = sort.length; i < l; i++) {
			const c = this._columns[sort[i]];
			if(!c.hidden && c.width) {
				r += c.width;
			}
		}
		return r;
	}

	/**
	 * Get the index in the column sort of the last frozen column. -1 if none.
	 */
	private getFrozenIndex(sort: string[]) {
		return this.frozenColumn ? sort.indexOf(this.frozenColumn) : -1;
	}

	private isSticky(c: TableColumn, index: number, frozenIndex: number) {
		return !!c.sticky || (index > -1 && index <= frozenIndex);
	}

	/**
	 * Freeze all columns up to and including the given column so they stick to the left when scrolling horizontally.
	 *
	 * Frozen columns get a fixed width because the offsets of the sticky columns are calculated from them.
	 *
	 * @param id The column id or undefined to unfreeze
	 */
	public freezeUpTo(id: string | undefined) {
		const sort = this.getColumnSort(),
			prevFrozenIndex = this.getFrozenIndex(sort),
			frozenIndex = id ? sort.indexOf(id) : -1;

		const containerWidth = this.getContainerWidth();
		if(containerWidth) {
			let frozenWidth = 0;
			sort.forEach((colId, index) => {
				const c = this._columns[colId];
				if (!c.hidden && (c.sticky || index <= frozenIndex)) {
					frozenWidth += c.headerEl ? Table.pxToRem(c.headerEl.offsetWidth) : (c.width ?? 0);
				}
			});

			// leave room to scroll the other columns
			if (frozenWidth > Table.pxToRem(containerWidth) * 0.75) {
				Notifier.warning(t("The frozen columns are too wide for the available space"));
				return;
			}
		}

		sort.forEach((colId, index) => {
			const c = this._columns[colId];
			if (c.hidden || c.sticky) {
				return;
			}

			if (index <= frozenIndex) {
				if (c.autoWidth && c.headerEl) {
					c.width = Math.max(Table.pxToRem(c.headerEl.offsetWidth), c.minWidth);
				}
				c.autoWidth = false;
			} else if (index <= prevFrozenIndex && c.initialAutoWidth) {
				// no longer frozen so it may auto size again
				c.autoWidth = true;
			}
		});

		this.frozenColumn = id;
		this.saveState();
		this.rerender();
	}




	private checkboxColumnListenerEnabled = false;
	public enableCheckboxColumnListeners() {
		if(this.checkboxColumnListenerEnabled) {
			return;
		}
		this.checkboxColumnListenerEnabled = true;

		const onKeyDown = (e:any) => {
			if(e.key != " ") {
				return;
			}

			// look for checkbox components
			const checkboxes = (e.target as HTMLElement).querySelectorAll<HTMLElement>(".goui-form-field.check");
			checkboxes.forEach((cbEl) => {
				const checkbox = Component.registry.get(cbEl) as CheckboxField | undefined;
				if(checkbox) {
					checkbox.value = !checkbox.value;
				}
			})
		};

		this.el.addEventListener("keydown", onKeyDown);
	}



	private checkboxSelectColumnListenerEnabled = false;
	public enableCheckboxSelectColumnListeners() {
		if(this.checkboxSelectColumnListenerEnabled) {
			return;
		}
		this.checkboxSelectColumnListenerEnabled = true;


		const onSelectionChange = (ev:any) => {

			if(this.headersRow) {
				const cbs = this.headersRow.querySelectorAll<HTMLElement>(".header-checkbox");
				cbs.forEach((cbEl) => {
					const checkbox = Component.registry.get(cbEl) as CheckboxField | undefined;
					if(checkbox) {
						checkbox.value = ev.selected.length == this.store.count();
					}
				})
			}

			const checkboxes = this.el.querySelectorAll<HTMLElement>(".rowselect-checkbox");
			checkboxes.forEach((cbEl) => {
				const checkbox = Component.registry.get(cbEl) as CheckboxField | undefined;
				if(checkbox) {
					// checkbox.dataSet.record is set in the CheckboxColumn.renderer
					checkbox.value = this.rowSelection!.isSelected(checkbox.dataSet.record);
				}
			})


		};
		this.rowSelection!.on("selectionchange", onSelectionChange);


	}

}

export type TableConfig<TableType extends Table = Table> = Omit<Config<TableType, "store" | "columns">, "rowSelection" | "swipeActions">

/**
 * Shorthand function to create {@link Table}
 *
 * @param config
 */
export const table = <StoreType extends Store = Store>

	(config: TableConfig<Table<StoreType>>) => {
		const tbl = new Table<StoreType>(config.store, config.columns);

		const cfg:any = config;
		delete cfg.columns;
		delete cfg.store;

		return createComponent(tbl, cfg, []);
	};