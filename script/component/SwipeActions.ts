/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2026 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */

import {List} from "./List.js";
import {Button, btn} from "./Button.js";
import type {Menu} from "./menu/Menu.js";
import {MaterialIcon} from "./MaterialIcon.js";
import {E} from "../util";
import {browser} from "../util/Browser.js";

/**
 * A button that a swipe on a row reveals
 */
export interface SwipeAction<RecordType = any> {
	/**
	 * Label of the button. Also the tooltip when {@link icon} is set.
	 */
	text: string;

	/**
	 * Icon of the button
	 */
	icon?: MaterialIcon;

	/**
	 * Extra CSS classes of the button, like "primary", "filled" or "danger" for a red text
	 */
	cls?: string;

	/**
	 * Called when the button is clicked. The row closes first.
	 *
	 * @param record The record of the row
	 * @param storeIndex The index of the record in the store
	 * @param list The list
	 */
	handler?(record: RecordType, storeIndex: number, list: List): void;

	/**
	 * Opens a menu instead of calling the handler. "row" opens the row menu of the list, like the menu of a
	 * {@link menucolumn}, so the menu of a row is defined once. Like a menucolumn, the menu gets the list in
	 * `dataSet.table` and the index of the row in `dataSet.rowIndex`. The row stays open until the menu closes.
	 */
	menu?: Menu | "row";
}

/**
 * The buttons of one side, or a function that returns them for a record. A function can leave out actions the user
 * may not use on that record, or return an empty array to disable swiping to that side.
 */
export type SwipeActionList<RecordType = any> = SwipeAction<RecordType>[] | {
	// a method, so a list of a specific record type is assignable to a list of any record
	bivariant(record: RecordType, storeIndex: number): SwipeAction<RecordType>[]
}["bivariant"];

/**
 * Configuration of {@link List.swipeActionsConfig}
 */
export interface SwipeActionsConfig<RecordType = any> {
	/**
	 * Revealed at the start of the row (left in left-to-right text) when swiping towards the end
	 */
	start?: SwipeActionList<RecordType>;

	/**
	 * Revealed at the end of the row (right in left-to-right text) when swiping towards the start
	 */
	end?: SwipeActionList<RecordType>;

	/**
	 * Allow swiping with the mouse too. By default only touch and pen swipe, so the mouse can still select text and drag
	 * rows.
	 */
	mouse?: boolean;

	/**
	 * Swipe further than the buttons to run the outermost one: the last button at the end or the first at the start. It
	 * grows while the row moves and runs when the swipe ends past {@link SwipeActions.fullSwipeRatio} of the row. An
	 * action with a menu doesn't run by a full swipe. On by default.
	 */
	fullSwipe?: boolean;

	/**
	 * Swipe with a horizontal scroll too, like one finger on a Magic Mouse or two fingers on a trackpad. The scroll goes
	 * on after the fingers lift: that part doesn't move the row, so it can't run a button by a full swipe. On by default.
	 */
	wheel?: boolean;
}

type Side = "start" | "end";

interface Gesture {
	pointerId: number;
	row: HTMLElement;
	startX: number;
	startY: number;
	/** offset of the row when the gesture started, the row may be open already */
	startOffset: number;
	lastX: number;
	lastTime: number;
	/** px per ms, positive is to the right */
	velocity: number;
	/** undefined while the movement is too small to tell a swipe from a scroll */
	swiping?: boolean;
}

/**
 * A swipe by horizontal scrolling. The browser doesn't tell when it ends, so it ends when no wheel event came for
 * {@link SwipeActions.wheelEndDelay}.
 */
interface WheelGesture {
	row?: HTMLElement;
	/** offset of the row when the gesture started, the row may be open already */
	startOffset: number;
	/** movement of the row in px since the start, positive is to the right */
	dx: number;
	dy: number;
	/** undefined while the movement is too small to tell a swipe from a scroll, false for a scroll */
	swiping?: boolean;
	timeout?: ReturnType<typeof setTimeout>;
	/** horizontal movement of the last event in px */
	last: number;
	/** number of events that moved less than the one before, without one that moved more */
	drops: number;
	/** direction of a fast scroll that went on after the fingers lifted: 1 is to the right, 0 is none */
	flick: number;
}

interface Revealed {
	row: HTMLElement;
	side: Side;
	layer: HTMLElement;
	buttons: Button[];
	/** width of the buttons in px */
	width: number;
	/** current offset of the row in px, positive is to the right */
	offset: number;
	bar: HTMLElement;
	actions: SwipeAction[];
	/** index of the action a full swipe runs, undefined when a full swipe isn't possible */
	fullIndex?: number;
	/** distance in px from which a swipe runs the action at {@link fullIndex} */
	fullDistance: number;
	/** true while the row is past {@link fullDistance}: releasing it runs the action */
	full: boolean;
}

/**
 * Swipe a row of a {@link List} or {@link Table} to reveal buttons, like delete
 *
 * Create it with the `swipeActionsConfig` config of the list. Swiping is a shortcut for touch screens: put the same
 * actions in a row menu too, so they work with the mouse and keyboard.
 *
 * The buttons are in a layer behind the row, which moves aside. The layer is a sibling of the rows, so it doesn't
 * change the markup of a row.
 *
 * A horizontal scroll swipes too, like one finger on a Magic Mouse or two fingers on a trackpad. See
 * {@link SwipeActionsConfig.wheel}.
 *
 * Vertical scrolling stays native: the list gets `touch-action: pan-y pinch-zoom`. This disables horizontal panning
 * on the list, so a table that is wider than the screen can't scroll horizontally by touch.
 *
 * @example
 * ```
 * list({
 * 	store: noteStore,
 * 	renderer: r => [comp({text: r.name})],
 * 	swipeActionsConfig: {
 * 		end: [{
 * 			icon: "delete",
 * 			text: t("Delete"),
 * 			cls: "primary",
 * 			handler: (record) => jmapds("Note").confirmDestroy([record.id])
 * 		}]
 * 	}
 * })
 * ```
 */
export class SwipeActions {

	/**
	 * Movement in px before a gesture counts as a swipe or a scroll
	 */
	public static threshold = 10;

	/**
	 * Width in px of a button when it can't be measured, like in tests
	 */
	public static fallbackActionWidth = 72;

	/**
	 * Part of the row width a swipe must pass to run the outermost button, see {@link SwipeActionsConfig.fullSwipe}
	 */
	public static fullSwipeRatio = .6;

	/**
	 * Distance in px past the buttons a swipe must at least move to run the outermost button, for narrow rows and rows
	 * that can't be measured
	 */
	public static fullSwipeMinDistance = 48;

	/**
	 * Time in ms without wheel events after which a swipe by scrolling ends
	 */
	public static wheelEndDelay = 120;

	/**
	 * Number of wheel events in a row that each move less than the one before, from which the scroll counts as going on
	 * by itself after the fingers lifted. The browser doesn't tell, but that scroll slows down steadily and fingers
	 * don't. It doesn't move the row until an event moves more again or the direction turns.
	 */
	public static wheelMomentumEvents = 4;

	/**
	 * Movement in px of a wheel event from which a scroll that goes on by itself is a flick, which opens or closes the
	 * row like a flick of a finger does
	 */
	public static wheelFlickDelta = 4;

	private gesture?: Gesture;
	private wheelGesture?: WheelGesture;
	private revealed?: Revealed;
	private closeTimeout?: ReturnType<typeof setTimeout>;

	public start?: SwipeActionList;
	public end?: SwipeActionList;
	public mouse = false;
	public fullSwipe = true;
	public wheel = true;

	/**
	 * The menu of a swipe action while it shows. It closes itself on a click outside it.
	 */
	private openMenu?: Menu;

	private readonly onDocPointerDown = (ev: PointerEvent) => {
		const target = ev.target as Node;
		if(this.revealed && !this.openMenu && !this.revealed.layer.contains(target) && !this.list.el.contains(target)) {
			this.close();
			// a tap next to the open row only closes it, like on a phone. A mouse click still clicks.
			if(ev.pointerType != "mouse") {
				this.suppressClick();
			}
		}
	}

	private readonly onDocScroll = (ev: Event) => {
		// a scroll inside the layer, like focusing a button, doesn't count
		if(this.revealed && !this.openMenu && !this.gesture?.swiping && !this.revealed.layer.contains(ev.target as Node)) {
			this.close();
		}
	}

	private readonly onDocKeyDown = (ev: KeyboardEvent) => {
		if(ev.key == "Escape" && this.revealed) {
			this.close();
		}
	}

	private readonly onStoreChange = () => {
		this.close(false);
	}

	constructor(readonly list: List, config: SwipeActionsConfig = {}) {
		Object.assign(this, config);

		const el = list.el;
		el.classList.add("swipe-actions");

		el.addEventListener("pointerdown", ev => this.onPointerDown(ev));
		el.addEventListener("pointermove", ev => this.onPointerMove(ev));
		el.addEventListener("pointerup", ev => this.onPointerUp(ev));
		el.addEventListener("pointercancel", ev => this.onPointerCancel(ev));
		// Safari on iOS ignores preventDefault() on pointer events. Without this a swipe to the right is the back gesture
		// of the browser, which cancels the swipe.
		el.addEventListener("touchmove", ev => this.onTouchMove(ev), {passive: false});
		// not passive: a horizontal scroll is the back gesture of the browser on a Mac too
		el.addEventListener("wheel", this.onWheel, {passive: false});

		list.store.on("beforeload", this.onStoreChange);
		list.store.on("add", this.onStoreChange);
		list.store.on("remove", this.onStoreChange);
		list.on("renderrows", this.onStoreChange);

		list.on("remove", () => {
			this.close(false);
			clearTimeout(this.wheelGesture?.timeout);
			this.wheelGesture = undefined;
			this.stopSuppressClick();
			list.store.un("beforeload", this.onStoreChange);
			list.store.un("add", this.onStoreChange);
			list.store.un("remove", this.onStoreChange);
		});
	}

	private _disabled = false;

	/**
	 * Turn swiping off, like {@link Table} does when it is wider than its container: the browser may then scroll it
	 * horizontally.
	 */
	public set disabled(disabled: boolean) {
		if(this._disabled == disabled) {
			return;
		}
		this._disabled = disabled;
		this.list.el.classList.toggle("swipe-actions", !disabled);
		if(disabled) {
			this.close(false);
		}
	}

	public get disabled() {
		return this._disabled;
	}

	/**
	 * True when a row shows its buttons
	 */
	public isOpen() {
		return this.revealed !== undefined;
	}

	/**
	 * The row element that shows its buttons
	 */
	public getOpenRow() {
		return this.revealed?.row;
	}

	/**
	 * Show the buttons of a row, like a swipe does
	 *
	 * @param storeIndex The index of the record in the store
	 * @param side The side with the buttons
	 * @return false when the row isn't rendered or has no actions on that side
	 */
	public open(storeIndex: number, side: Side = "end") {
		const row = this.getRows()[storeIndex];
		if(!row || this._disabled || this.inSelectMode()) {
			return false;
		}
		this.finishClose();
		if(this.revealed && this.revealed.row != row) {
			this.close(false);
		}
		this.rtl = getComputedStyle(this.list.el).direction == "rtl";
		const r = this.reveal(row, side);
		if(!r) {
			return false;
		}
		this.moveTo(r, this.openOffset(r), true);
		this.listenToDocument(true);
		return true;
	}

	/**
	 * Hide the buttons of the open row
	 *
	 * @param animate Slide the row back. Without it the row jumps back at once.
	 */
	public close(animate = true) {
		const r = this.revealed;
		if(!r) {
			return;
		}
		this.revealed = undefined;
		this.gesture = undefined;
		if(this.wheelGesture) {
			// the scroll may go on after the row closed, like after a click on a button
			this.wheelGesture.swiping = false;
		}
		this.listenToDocument(false);

		if(this.openMenu) {
			const m = this.openMenu;
			this.openMenu = undefined;
			m.close();
		}
		this.list.el.classList.remove("swiping");

		if(!animate || !r.row.isConnected) {
			this.cleanup(r);
			return;
		}

		this.moveTo(r, 0, true);
		this.finishClose = () => {
			clearTimeout(this.closeTimeout);
			this.finishClose = () => {};
			this.cleanup(r);
		};
		// matches the transition in the stylesheet. A timeout and not transitionend, which may not fire.
		this.closeTimeout = setTimeout(() => this.finishClose(), 250);
	}

	/**
	 * Removes the layer of a row that is sliding back right away
	 */
	private finishClose = () => {};

	private cleanup(r: Revealed) {
		r.row.classList.remove("swipe-row", "swipe-animate");
		r.row.style.transform = "";
		r.buttons.forEach(b => b.remove());
		r.layer.remove();
	}

	private showMenu(menu: Menu | "row", button: Button, index: number) {
		const m = menu == "row" ? this.list.getRowMenu() : menu;
		if(!m) {
			console.warn("A swipe action opens the row menu, but the list has none");
			this.close();
			return;
		}

		m.isDropdown = true;
		m.removeOnClose = false;
		m.dataSet.table = this.list;
		m.dataSet.rowIndex = index;
		m.alignTo = button.el;

		this.openMenu = m;
		m.on("hide", () => {
			// closed by the menu, like after a click on an item or outside it
			if(this.openMenu === m) {
				this.openMenu = undefined;
				this.close();
			}
		}, {once: true});
		m.show();
	}

	private getRows() {
		return Array.from(this.list.el.getElementsByClassName("data")) as HTMLElement[];
	}

	/**
	 * Right-to-left text, read once per gesture
	 */
	private rtl = false;

	/**
	 * The side whose buttons an offset reveals. Moving the row to the right reveals the left side, which is the start in
	 * left-to-right text.
	 */
	private sideOf(offset: number): Side {
		const toRight = offset > 0;
		return toRight != this.rtl ? "start" : "end";
	}

	private openOffset(r: Revealed) {
		return this.sideOf(1) == r.side ? r.width : -r.width;
	}

	private getActions(side: Side, row: HTMLElement) {
		const index = this.getRows().indexOf(row);
		return this.getRecordActions(side, this.list.store.get(index), index);
	}

	private getRecordActions(side: Side, record: any, storeIndex: number) {
		const list = side == "start" ? this.start : this.end;
		if(!list) {
			return [];
		}
		return Array.isArray(list) ? list : list(record, storeIndex);
	}

	/**
	 * True when the user can swipe here: it's not disabled, and the device has a touch screen or {@link mouse} is on
	 */
	public isUsable() {
		if(this._disabled) {
			return false;
		}
		return this.mouse || browser.hasTouchScreen();
	}

	/**
	 * True when a swipe action of the record opens the row menu, so the row doesn't need a menu button. See
	 * {@link SwipeAction.menu}.
	 *
	 * @param record
	 * @param storeIndex
	 */
	public opensRowMenu(record: any, storeIndex: number) {
		if(!this.isUsable()) {
			return false;
		}
		const rowMenu = this.list.getRowMenu();
		return (["start", "end"] as Side[]).some(side =>
			this.getRecordActions(side, record, storeIndex).some(a => a.menu == "row" || (rowMenu && a.menu === rowMenu)));
	}

	/**
	 * Creates the layer with the buttons behind a row
	 */
	private reveal(row: HTMLElement, side: Side): Revealed | undefined {
		if(this.revealed && this.revealed.row == row && this.revealed.side == side) {
			return this.revealed;
		}

		const actions = this.getActions(side, row);
		if(!actions.length) {
			return undefined;
		}

		if(this.revealed) {
			// the user swiped the row to the other side
			this.revealed.buttons.forEach(b => b.remove());
			this.revealed.layer.remove();
		}

		const layer = E("div").cls("swipe-actions-layer " + side);
		// the bar with the buttons sets how far the row moves
		const bar = E("div").cls("swipe-actions-bar");
		bar.setAttribute("role", "toolbar");
		layer.append(bar);

		const buttons = actions.map(action => {
			const b = btn({
				icon: action.icon,
				text: action.text,
				title: action.text,
				cls: "swipe-action " + (action.cls ?? ""),
				handler: (button) => this.run(action, button, row)
			});
			b.render(bar);
			return b;
		});

		// before the rows in the DOM, so the moved row, which has a transform, paints on top of it
		const container = this.list.el.tagName == "TABLE" ? this.list.el.parentElement! : this.list.el;
		container.prepend(layer);
		if(container != this.list.el) {
			// the buttons of a table are outside the element with the wheel listener
			layer.addEventListener("wheel", this.onWheel, {passive: false});
		}
		this.positionLayer(layer, row);

		const width = bar.offsetWidth || buttons.length * SwipeActions.fallbackActionWidth;

		// the button at the outer edge of the row
		let fullIndex: number | undefined = side == "start" ? 0 : actions.length - 1;
		if(!this.fullSwipe || actions[fullIndex].menu) {
			fullIndex = undefined;
		} else {
			buttons[fullIndex].el.classList.add("swipe-action-full");
		}
		const fullDistance = Math.max(row.getBoundingClientRect().width * SwipeActions.fullSwipeRatio, width + SwipeActions.fullSwipeMinDistance);

		row.classList.add("swipe-row");

		this.revealed = {
			row, side, layer, bar, buttons, actions, width, fullIndex, fullDistance,
			full: false,
			offset: this.revealed?.row == row ? this.revealed.offset : 0
		};
		return this.revealed;
	}

	/**
	 * Runs an action of the open row, after a click on its button or a full swipe
	 */
	private run(action: SwipeAction, button: Button, row: HTMLElement) {
		if(this.revealed?.row !== row) {
			// closing, like by the tap that closed the menu of this button
			return;
		}
		// the row may have moved in the store since it opened
		const index = this.getRows().indexOf(row),
			record = this.list.store.get(index);
		if(record && action.menu) {
			this.showMenu(action.menu, button, index);
			return;
		}
		this.close();
		if(record && action.handler) {
			action.handler(record, index, this.list);
		}
	}

	/**
	 * Puts the layer exactly behind the row
	 */
	private positionLayer(layer: HTMLElement, row: HTMLElement) {
		// Measure where 0,0 is instead of using offsetParent: the containing block may be the page, and the list or its
		// parent may scroll
		layer.style.top = "0px";
		layer.style.left = "0px";
		const origin = layer.getBoundingClientRect(),
			rect = row.getBoundingClientRect();

		layer.style.top = (rect.top - origin.top) + "px";
		layer.style.left = (rect.left - origin.left) + "px";
		layer.style.width = rect.width + "px";
		layer.style.height = rect.height + "px";
	}

	private moveTo(r: Revealed, offset: number, animate: boolean) {
		r.offset = offset;
		r.row.classList.toggle("swipe-animate", animate);
		r.row.style.transform = `translateX(${offset}px)`;
		this.stretch(r, offset, animate);
	}

	/**
	 * Widens the buttons when the row moves further than they are wide. The outermost button takes the extra space and
	 * covers the others past the full swipe distance.
	 */
	private stretch(r: Revealed, offset: number, animate: boolean) {
		const abs = Math.abs(offset);
		r.layer.classList.toggle("swipe-animate", animate);
		r.bar.style.width = r.fullIndex !== undefined && abs > r.width ? abs + "px" : "";

		const full = r.fullIndex !== undefined && abs >= r.fullDistance;
		if(full != r.full) {
			r.full = full;
			r.layer.classList.toggle("full", full);
			if(full && !animate && navigator.vibrate) {
				// a tick, like the phone does when a full swipe will run the action
				try {
					navigator.vibrate(10);
				} catch(e) {
					// not allowed
				}
			}
		}
	}

	private listenToDocument(listen: boolean) {
		if(listen) {
			document.addEventListener("pointerdown", this.onDocPointerDown, {capture: true});
			document.addEventListener("scroll", this.onDocScroll, {capture: true, passive: true});
			document.addEventListener("keydown", this.onDocKeyDown);
		} else {
			document.removeEventListener("pointerdown", this.onDocPointerDown, {capture: true});
			document.removeEventListener("scroll", this.onDocScroll, {capture: true});
			document.removeEventListener("keydown", this.onDocKeyDown);
		}
	}

	/**
	 * Blocks the mouse events the browser makes after the touch ends, until the next pointerdown and at most a second. A
	 * swipe, or a tap that closes a row, must not also select or open the row or click what is under the tap. The listeners
	 * are on the document, so they also block a click next to the list, and capture, so they run before the listeners
	 * of the list and the row components. The buttons of an open row still work.
	 */
	private suppressClick() {
		this.stopSuppressClick();

		const types = ["mousedown", "click", "dblclick", "contextmenu"];
		const block = (ev: Event) => {
			if(!this.revealed?.layer.contains(ev.target as Node)) {
				ev.stopImmediatePropagation();
				ev.preventDefault();
			}
		};
		const stop = () => {
			clearTimeout(timeout);
			types.forEach(type => document.removeEventListener(type, block, {capture: true}));
			// the clicks of the previous gesture came already, don't block the clicks of a new tap
			document.removeEventListener("pointerdown", stop, {capture: true});
			this.stopSuppressClick = () => {};
		};

		types.forEach(type => document.addEventListener(type, block, {capture: true}));
		document.addEventListener("pointerdown", stop, {capture: true});
		const timeout = setTimeout(stop, 1000);
		this.stopSuppressClick = stop;
	}

	private stopSuppressClick = () => {};

	/**
	 * In select mode a tap selects the row, so it doesn't swipe. See {@link RowSelect.selectMode}.
	 */
	private inSelectMode() {
		return !!this.list.rowSelection?.selectMode;
	}

	private onPointerDown(ev: PointerEvent) {
		if(this._disabled || this.inSelectMode() || !ev.isPrimary || ev.button > 0 || (ev.pointerType == "mouse" && !this.mouse)) {
			return;
		}

		const target = ev.target as HTMLElement;
		if(this.revealed?.layer.contains(target)) {
			// a button of the open row
			return;
		}

		const row = target.closest<HTMLElement>(".data");
		if(!row || !this.list.el.contains(row)) {
			// a tap in the list next to the rows, like below the last one, only closes the open row
			if(this.revealed) {
				this.close();
				this.suppressClick();
			}
			return;
		}

		if(this.revealed && this.revealed.row != row) {
			// a tap on another row only closes the open one, like on a phone
			this.close();
			this.suppressClick();
			return;
		}

		this.finishClose();
		this.rtl = getComputedStyle(this.list.el).direction == "rtl";

		this.gesture = {
			pointerId: ev.pointerId,
			row,
			startX: ev.clientX,
			startY: ev.clientY,
			startOffset: this.revealed?.offset ?? 0,
			lastX: ev.clientX,
			lastTime: ev.timeStamp,
			velocity: 0
		};
	}

	private onPointerMove(ev: PointerEvent) {
		const g = this.gesture;
		if(!g || g.pointerId != ev.pointerId) {
			return;
		}

		const dx = ev.clientX - g.startX, dy = ev.clientY - g.startY;

		if(g.swiping === undefined) {
			if(Math.abs(dx) < SwipeActions.threshold && Math.abs(dy) < SwipeActions.threshold) {
				return;
			}
			if(!this.isSwipe(dx, dy, g.row)) {
				// a scroll, or a swipe to a side without buttons
				this.gesture = undefined;
				return;
			}
			g.swiping = true;
			this.list.el.classList.add("swiping");
			try {
				this.list.el.setPointerCapture(ev.pointerId);
			} catch(e) {
				// the pointer is gone already
			}
		}

		if(ev.timeStamp > g.lastTime) {
			g.velocity = (ev.clientX - g.lastX) / (ev.timeStamp - g.lastTime);
		}
		g.lastX = ev.clientX;
		g.lastTime = ev.timeStamp;

		let offset = g.startOffset + dx;
		const r = offset == 0 ? this.revealed : this.reveal(g.row, this.sideOf(offset));
		if(!r) {
			// no buttons on this side
			if(this.revealed) {
				this.moveTo(this.revealed, 0, false);
			}
			return;
		}

		// resist moving further than the buttons are wide, unless a full swipe can run the outermost button
		const abs = Math.abs(offset);
		if(abs > r.width && r.fullIndex === undefined) {
			offset = Math.sign(offset) * (r.width + (abs - r.width) * .3);
		}
		this.moveTo(r, offset, false);
		ev.preventDefault();
	}

	private onPointerUp(ev: PointerEvent) {
		const g = this.gesture;
		if(!g || g.pointerId != ev.pointerId) {
			return;
		}
		this.gesture = undefined;
		this.list.el.classList.remove("swiping");

		if(!g.swiping) {
			if(this.revealed) {
				// a tap on the open row closes it
				this.close();
				this.suppressClick();
			}
			return;
		}

		this.suppressClick();

		const r = this.revealed;
		if(r?.full && r.fullIndex !== undefined) {
			this.run(r.actions[r.fullIndex], r.buttons[r.fullIndex], r.row);
			return;
		}

		this.settle(g.velocity);
	}

	/**
	 * Opens or closes the row after a swipe, by a flick or else by how far the row moved
	 *
	 * @param velocity Of the pointer at the end of the swipe in px per ms, 0 when unknown
	 */
	private settle(velocity: number) {
		const r = this.revealed;
		if(!r) {
			return;
		}

		const openOffset = this.openOffset(r),
			// the direction that opens the row
			sign = Math.sign(openOffset),
			flick = Math.abs(velocity) > .5,
			open = flick ? Math.sign(velocity) == sign : Math.abs(r.offset) > r.width / 2 && Math.sign(r.offset) == sign;

		if(open) {
			this.moveTo(r, openOffset, true);
			this.listenToDocument(true);
		} else {
			this.close();
		}
	}

	private onPointerCancel(ev: PointerEvent) {
		const g = this.gesture;
		if(!g || g.pointerId != ev.pointerId) {
			return;
		}
		this.gesture = undefined;
		this.list.el.classList.remove("swiping");
		if(g.swiping) {
			// the browser took over the touch, like for a gesture of the system. The row stays where the swipe took it, open
			// when it moved far enough.
			this.settle(0);
		}
	}

	/**
	 * True when a movement from the start of a gesture is a swipe to a side with buttons, and not a scroll
	 */
	private isSwipe(dx: number, dy: number, row: HTMLElement) {
		if(Math.abs(dx) < SwipeActions.threshold && Math.abs(dy) < SwipeActions.threshold) {
			return false;
		}
		const horizontal = Math.abs(dx) > Math.abs(dy) * 1.5;
		return horizontal && this.canSwipe(dx, row);
	}

	/**
	 * True when the row is open or has buttons on the side a movement reveals
	 */
	private canSwipe(dx: number, row: HTMLElement) {
		return !!this.revealed || this.getActions(this.sideOf(dx), row).length > 0;
	}

	/**
	 * Swipes the row with a horizontal scroll, like one finger on a Magic Mouse or two fingers on a trackpad
	 */
	private readonly onWheel = (ev: WheelEvent) => {
		// ctrl is a pinch on a trackpad
		if(!this.wheel || this._disabled || this.gesture || ev.ctrlKey || this.inSelectMode()) {
			return;
		}

		const w = this.wheelGesture ??= this.startWheel(ev.target as HTMLElement);
		clearTimeout(w.timeout);
		w.timeout = setTimeout(() => this.endWheel(), SwipeActions.wheelEndDelay);

		if(!w.row || w.swiping === false) {
			return;
		}

		// lines instead of px, like a mouse with a tilt wheel in Firefox
		const scale = ev.deltaMode == 0 ? 1 : 16;
		// the row moves like the content of a scroll: scrolling to the right moves it to the left
		const d = -ev.deltaX * scale;
		const momentum = this.isMomentum(w, d);
		if(!momentum) {
			w.dx += d;
			w.dy -= ev.deltaY * scale;
		}

		if(w.swiping === undefined) {
			if(Math.abs(w.dx) < SwipeActions.threshold && Math.abs(w.dy) < SwipeActions.threshold) {
				// the browser decides at the first events if it navigates back
				if(Math.abs(w.dx) > Math.abs(w.dy) && this.canSwipe(w.dx, w.row)) {
					ev.preventDefault();
				}
				return;
			}
			if(!this.isSwipe(w.dx, w.dy, w.row)) {
				// a scroll, or a swipe to a side without buttons
				w.swiping = false;
				return;
			}
			w.swiping = true;
			this.list.el.classList.add("swiping");
		}

		ev.preventDefault();
		if(momentum) {
			return;
		}

		let offset = w.startOffset + w.dx;
		const r = offset == 0 ? this.revealed : this.reveal(w.row, this.sideOf(offset));
		if(!r) {
			// no buttons on this side
			offset = 0;
			if(this.revealed) {
				this.moveTo(this.revealed, 0, false);
			}
		} else {
			if(r.fullIndex === undefined) {
				// not further than the buttons, unless a full swipe can run the outermost button
				offset = Math.sign(offset) * Math.min(Math.abs(offset), r.width);
			}
			this.moveTo(r, offset, false);
		}
		// scrolling back moves the row at once
		w.dx = offset - w.startOffset;
	}

	/**
	 * True when a wheel event is of a scroll that goes on by itself after the fingers lifted, see
	 * {@link wheelMomentumEvents}
	 *
	 * @param w
	 * @param d Horizontal movement of the event in px
	 */
	private isMomentum(w: WheelGesture, d: number) {
		if(d == 0) {
			return w.drops >= SwipeActions.wheelMomentumEvents;
		}
		const abs = Math.abs(d), last = Math.abs(w.last);
		if(Math.sign(d) != Math.sign(w.last) || abs > last) {
			w.drops = 0;
			w.flick = 0;
		} else if(abs < last) {
			w.drops++;
			if(w.drops == SwipeActions.wheelMomentumEvents && abs >= SwipeActions.wheelFlickDelta) {
				w.flick = Math.sign(d);
			}
		}
		w.last = d;
		return w.drops >= SwipeActions.wheelMomentumEvents;
	}

	private startWheel(target: HTMLElement): WheelGesture {
		const w: WheelGesture = {startOffset: 0, dx: 0, dy: 0, last: 0, drops: 0, flick: 0};

		const row = this.revealed?.layer.contains(target) ? this.revealed.row : target.closest<HTMLElement>(".data");
		if(!row || !this.list.el.contains(row)) {
			return w;
		}
		if(this.revealed && this.revealed.row != row) {
			// a swipe on another row only closes the open one, like a tap does
			this.close();
			return w;
		}

		this.finishClose();
		this.rtl = getComputedStyle(this.list.el).direction == "rtl";
		w.row = row;
		w.startOffset = this.revealed?.offset ?? 0;
		return w;
	}

	private endWheel() {
		const w = this.wheelGesture;
		this.wheelGesture = undefined;
		if(!w?.swiping) {
			return;
		}
		this.list.el.classList.remove("swiping");

		const r = this.revealed;
		if(r?.full && r.fullIndex !== undefined) {
			this.run(r.actions[r.fullIndex], r.buttons[r.fullIndex], r.row);
			return;
		}
		this.settle(w.flick);
	}

	private onTouchMove(ev: TouchEvent) {
		const g = this.gesture;
		if(!g || !ev.cancelable) {
			return;
		}
		// the pointer events may come after the touch events, so also check the movement that isn't a swipe yet. Not a
		// small one: preventing the first touchmove would also stop vertical scrolling.
		const t = ev.touches[0];
		if(g.swiping || (g.swiping === undefined && t && this.isSwipe(t.clientX - g.startX, t.clientY - g.startY, g.row))) {
			ev.preventDefault();
		}
	}
}
