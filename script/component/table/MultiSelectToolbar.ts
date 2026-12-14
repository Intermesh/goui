/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */
import {comp, Component} from "../Component.js";
import {tbarItems, Toolbar} from "../Toolbar.js";
import {Table} from "./Table.js";
import {t} from "../../Translate.js";
import {btn, Button} from "../Button.js";
import {Config} from "../Observable.js";
import {browser} from "../../util/Browser.js";

type TableRef = Table | ((mstb:MultiSelectToolbar) => Table);
/**
 * A multiselect toolbar that is placed on top over the parent toolbar when a multiselection is made in a {@link Table} component.
 * This toolbar shows the number of selected items, a clear selection button. Typically a delete button is added.
 *
 * @link https://goui.io/#table Example
 */
export class MultiSelectToolbar extends Toolbar {
	private readonly label: Component;
	private readonly backBtn: Button;
	private table?: Table

	constructor(table: TableRef) {
		super();

		this.on("render", () => {

			this.table = table instanceof Table ? table : table(this);

			const rowSelect = this.table.rowSelection!;
			rowSelect.on("selectionchange", () => this.update());
			rowSelect.on("selectmodechange", () => this.update());
			this.update();
		})

		// a handler that hides the toolbar after its action, like delete, ends the select mode
		this.on("hide", () => {
			if (this.table?.rowSelection?.selectMode) {
				this.table.rowSelection.selectMode = false;
			}
		});

		this.label = comp({tagName: "h3"});

		this.backBtn = btn({
			title: t("Back"),
			icon: "chevron_left",
			handler: () => {
				const rowSelect = this.table!.rowSelection!;
				if (rowSelect.selectMode) {
					rowSelect.selectMode = false;
				} else {
					rowSelect.clear();
				}
			}
		})

		this.items.add(this.backBtn, this.label);

		this.hidden = true;

		this.baseCls = "goui-toolbar overlay multiselect";
	}

	/**
	 * Show the toolbar when more than one row is selected, or in select mode
	 */
	private update() {
		const rowSelect = this.table!.rowSelection!, l = rowSelect.getSelected().length;

		this.hidden = l < 2 && !rowSelect.selectMode;

		if (!this.hidden) {
			this.label.text = l + " " + t("selected");
		}
	}
}

/**
 * Create a button that switches on the select mode of a {@link Table}, see {@link RowSelect.selectMode}
 *
 * On touch screens there's no shift or ctrl key to select more rows. Put this button in the toolbar above the table and
 * a {@link MultiSelectToolbar} with the actions over it. By default the button only shows on devices with a touch screen,
 * like phones and tablets; set hidden to false to show it on every device.
 *
 * @example
 * ```
 * tbar({},
 * 	selectmodebtn({table: noteGrid}),
 * 	mstbar({table: noteGrid},
 * 		"->",
 * 		btn({icon: "delete", handler: (btn) => {
 * 			noteGrid.delete();
 * 			btn.parent!.hide();
 * 		}})
 * 	)
 * );
 * ```
 *
 * @param config
 */
export const selectmodebtn = (config: Config<Button> & {table: Table | (() => Table)}) => {
	const {table, ...btnConfig} = config;
	const b = btn({
		text: t("Select"),
		hidden: !browser.hasTouchScreen(),
		...btnConfig
	});

	b.on("click", () => {
		const tbl = table instanceof Table ? table : table();
		tbl.rowSelection!.selectMode = true;
	});

	return b;
}


/**
 * Create a {@link MultiSelectToolbar} component
 *
 * A multiselect toolbar that is placed on top over the parent toolbar when a multiselection is made in a {@link Table} component.
 * This toolbar shows the number of selected items, a clear selection button. Typically a delete button is added.
 *
 * You can add this to a {@link Toolbar}
 *
 * @link https://goui.io/#table Example
 *
 * @example
 * ```
 * tbar({},
 *    mstbar({
 * 			table: usrTbl.table
 * 		},
 * 	    '->',
 * 			btn({
 * 				icon: "delete",
 * 				handler: async (btn) => {
 * 					const msTB = btn.parent as MultiSelectToolbar, ids = msTB.table.rowSelection!.getSelected().map((row) => row.id);
 * 					const result = await userDS.confirmDestroy(ids);
 * 					if (result != false) {
 * 						msTB.hide();
 * 					}
 * 				}
 * 			})
 * 		)
 * );
 *
 *
 * @param config
 * @param items
 */
export const mstbar = (config: Config<MultiSelectToolbar> & {table:TableRef}, ...items: (Component | "->" | "-")[]) => {

	const c = new MultiSelectToolbar(config.table);
	if (config) {
		Object.assign(c, config);
	}

	c.items.add(...tbarItems(items));

	return c;
}
