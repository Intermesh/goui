import {Config, Observable, ObservableEventMap} from "./Observable.js";
import {comp, Component, createComponent} from "./Component.js";
import {root} from "./Root.js";

type SortableDragEvent = DragEvent & {
	target: HTMLElement,

	/**
	 * Set drag component to show instead of a translucent clone of the draggable
	 *
	 * ```
	 * ev.setDragComponent(comp({cls: "card pad", html: this.rowSelect.selected.length + " selected rows"}))
	 * ```
	 *
	 * @link https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/setDragImage
	 * @param comp
	 */
	setDragComponent: (comp:Component) => void
};

export interface SortableEventMap extends ObservableEventMap {

	/**
	 * Fires when the items are sorted.
	 */
	sort: {
		/** The original index of the moved item. */
		fromIndex: number,
		/** The new index of the moved item. */
		toIndex: number,
		/** Whether the item was dropped on the toIndex or moved to this index. */
		droppedOn: boolean,
		/** The component the element was dragged from, if "group" is used to drop to other components. */
		source: Component,
		/** Arbitrary data set to dragData in the dragstart event. */
		dragDataSet: Record<string, any>
	},

	/**
	 * Fires when the items are dragged over this sortable.
	 *
	 * Return false to disallow dropping.
	 *
	 */
	dropallowed: {
		/** The original index of the moved item. */
		fromIndex: number,
		/** The new index of the moved item. */
		toIndex: number,
		/** Whether the item was dropped on the toIndex or moved to this index. */
		droppedOn: boolean,
		/** The component the element was dragged from, if "group" is used to drop to other components. */
		source: Component,
		/** Arbitrary data set to dragData in the dragstart event. */
		dragDataSet: Record<string, any>
	},

	/**
	 * Fires when dragging starts.
	 *
	 * You can set a component to show instead of a copy of the drag source:
	 * `ev.setDragComponent(comp({cls: "card pad", html: this.rowSelect.selected.length + " selected rows"}))`
	 */
	dragstart: {
		/** The sortable drag event object. */
		ev: SortableDragEvent,
		/** The data associated with the drag operation. */
		dragData: DragData
	},

	/**
	 * Fires when dragging ends.
	 */
	dragend: {
		/** The native drag event object. */
		ev: DragEvent,
		/** The data associated with the drag operation. */
		dragData: DragData
	}
}



type DROP_POSITION = "before" | "after" | "on";


type DragData = {
	dragSrc:HTMLElement|undefined
	pos:DROP_POSITION
	overEl: HTMLElement|undefined,
	fromIndex: number,
	toIndex: number,
	group: string,
	sourceComponent: Component
	dataSet: Record<string, any>
}


/**
 * Enables sorting of child elements inside a container
 *
 * This class is used by lists, tables and trees but can also be used in custom components
 *
 * @link https://goui.io/#draganddrop Examples
 */
export class Sortable<Type extends Component> extends Observable<SortableEventMap> {
	
	public static dragData: DragData | undefined;

	/**
	 * Only allow drag and drop to Sortable's from the same group
	 */
	public group:string | undefined;

	/**
	 * Allow dropping on child nodes
	 */
	public dropOn = false;

	/**
	 * Allow sorting
	 */
	public dropBetween = true;

	/**
	 * Set to true when items are stacked horizontally
	 */
	public horizontal = false;

	/**
	 * Move the DOM nodes. Often GOUI components have underlying data stores that need to be updated. The components update
	 * the UI already when the data in their store changes.
	 *
	 * When you are moving items within a parent component. You might want to handle this by sorting its items instead:
	 *
	 * ```
	 * listeners: {
	 * 				sort: ({fromIndex, toIndex}) =>
	 * 				{
	 * 					this.menu.items.move(fromIndex, toIndex);
	 * 				}
	 * }
	 * ```
	 */
	public updateDom = false;

	private _gap: number|undefined;

	private static _dropPin: Component | undefined;

	private static getDropPin() {

		if(Sortable._dropPin == undefined) {
			Sortable._dropPin = comp({
				cls: "drop-pin",
				hidden: true
			})

			root.items.add(Sortable._dropPin);
		}

		return Sortable._dropPin;
	}

	/**
	 * The element that the dragged item will be dropped on. It has the classes "drag-over" and "on".
	 */
	private static dropOnEl: HTMLElement | undefined;

	/**
	 * Marks the element that the dragged item will be dropped on, and unmarks the previous one
	 *
	 * @param el The element, or undefined when the item won't be dropped on an element
	 */
	private static markDropOn(el: HTMLElement | undefined) {
		if(Sortable.dropOnEl === el) {
			return;
		}
		Sortable.dropOnEl?.classList.remove("drag-over", "on");
		Sortable.dropOnEl = el;
		el?.classList.add("drag-over", "on");
	}

	private static _dragImg: Component | undefined;

	private static getDragImg() {

		if(Sortable._dragImg == undefined) {
			Sortable._dragImg = comp({
				cls: "drag-img"
			})

			root.items.add(Sortable._dragImg);
		}
		return Sortable._dragImg;
	}

	/**
	 * Find the index of the item in the list of sortables
	 *
	 * @param sortableItem
	 * @private
	 */
	private findIndex(sortableItem:HTMLElement) {
		return this.findSortables().indexOf(sortableItem);
	}

	private _isConnected: boolean = false;

	/**
	 * Constructor
	 *
	 * @param component The container component where the sortables are inside
	 * @param sortableChildSelector CSS selector to find the sortables. For example a css class ".sortable-item". It has to be found inside the container, but also from any child element up using child.closest() Therefore you can't use something like ":scope > *"
	 */
	constructor(readonly component: Type, private sortableChildSelector:string) {
		super();
	}

	/**
	 * Connects the sortable to the component
	 */
	public connect() {
		if(!this._isConnected) {
			this._isConnected = true;

			this.component.el.addEventListener("dragstart", this.onDragStart)
			this.component.el.addEventListener("drop", this.onDrop)
			this.component.el.addEventListener("dragend", this.onDragEnd)
			this.component.el.addEventListener("dragover", this.onDragOver)
			this.component.el.addEventListener("dragleave", this.onDragLeave)
		}
	}

	/**
	 * Disconnect the sortable
	 */
	public disconnect() {
		if(this._isConnected) {
			this._isConnected = false;
			this.component.el.removeEventListener("dragstart", this.onDragStart)
			this.component.el.removeEventListener("drop", this.onDrop)
			this.component.el.removeEventListener("dragend", this.onDragEnd)
			this.component.el.removeEventListener("dragover", this.onDragOver)
			this.component.el.removeEventListener("dragleave", this.onDragLeave)
		}
	}

	/**
	 * Check if the sortable is connected to the component
	 */
	public isConnected() {
		return this._isConnected;
	}

	private onDragStart = (e:  DragEvent)=> {

		if(!this.group) {
			this.group = "sortable-" + Component.uniqueID();
		}
		const target = e.target as HTMLElement;

		// does this item belong to us? Not sure if this is efficient. Perhaps two sortables on the same el is madness.
		if(this.findSortables().indexOf(target) === -1) {
			console.warn("Sortable item not part of our sortables");
			return;
		}

		// had to add this class because otherwise dragleave fires immediately on child nodes: https://stackoverflow.com/questions/7110353/html5-dragleave-fired-when-hovering-a-child-element
		root.el.cls("+dragging");

		Sortable.dragData = {
			dragSrc: undefined,
			pos: "before",
			overEl: undefined,
			fromIndex: -1,
			toIndex: -1,
			group:"",
			sourceComponent: root,
			dataSet: {}
		}

		Sortable.dragData.group = this.group;
		Sortable.dragData.dragSrc = target;
		Sortable.dragData.sourceComponent = this.component;

		Sortable.dragData.fromIndex = this.findIndex(target);

		e.dataTransfer!.setData('text/plain', 'goui');
		e.dataTransfer!.effectAllowed = "copyMove";
		target.classList.add("drag-src");
		(e as SortableDragEvent).setDragComponent = function(this:DragEvent,comp:Component)  {
			Sortable.getDragImg().items.replace(comp);
			this.dataTransfer!.setDragImage(comp.el, 0, 0)
		}.bind(e);

		this.fire("dragstart", {ev: e as SortableDragEvent, dragData: Sortable.dragData});
	}

	private onDrop = (e:  DragEvent)=> {
		e.preventDefault();
		this.endDrag(e, true);
	}

	private onDragEnd = (e:  DragEvent)=> {
		e.preventDefault();
		// A drop fires first and clears the drag data. So when it's still there the drag was cancelled, with escape or by
		// releasing it where it can't be dropped.
		this.endDrag(e, false);
	}

	private onDragLeave = (e: DragEvent) => {
		// leaving the component, not moving to one of its children
		if(!e.relatedTarget || !this.component.el.contains(e.relatedTarget as Node)) {
			Sortable.markDropOn(undefined);
		}
	}

	private onDragOver = (e:  DragEvent) => {

		if(!Sortable.dragData || Sortable.dragData.group != this.group) {
			return;
		}

		if(!this.dropOn && !this.dropBetween) {
			return;
		}

		const target = e.target as HTMLElement;
		Sortable.dragData.overEl = target.closest(this.sortableChildSelector) as HTMLElement;

		this.setIndex(e);

		if(!this.dropAllowed()) {
			Sortable.markDropOn(undefined);
			return;
		}

		const dropPin = Sortable.getDropPin();

		let rect;
		if(Sortable.dragData.overEl) {
			rect = Sortable.dragData.overEl.getBoundingClientRect();
			Sortable.dragData.pos = this.getDragPos(rect, e);
		} else {
			rect = this.component.el.getBoundingClientRect();
		}

		switch(Sortable.dragData.pos) {
			case "before":
				e.preventDefault();
				e.stopPropagation();
				e.dataTransfer!.dropEffect = "move";
				dropPin.hidden = false;
				Sortable.markDropOn(undefined);

				if(this.horizontal) {
					dropPin.el.style.top = rect.y + "px";
					dropPin.el.style.left = (rect.x - this.gap()) + "px";
					dropPin.el.style.height = rect.height + "px";
				} else {
					dropPin.el.style.top = (rect.y - this.gap()) + "px";
					dropPin.el.style.left = rect.x + "px";
					dropPin.el.style.width = rect.width + "px";
				}
				break;

			case "on":
				if(!this.dropOn) {
					Sortable.markDropOn(undefined);
					return;
				}
				e.dataTransfer!.dropEffect = "copy";
				dropPin.hidden = true;
				Sortable.markDropOn(Sortable.dragData.overEl);

				e.preventDefault();
				e.stopPropagation();

				break;

			case "after":
				e.preventDefault();
				e.stopPropagation();
				e.dataTransfer!.dropEffect = "move";
				dropPin.hidden = false;
				Sortable.markDropOn(undefined);

				if(this.horizontal) {
					dropPin.el.style.top = rect.y + "px";
					dropPin.el.style.left = (rect.x + rect.width + this.gap()) + "px";
					dropPin.el.style.height = rect.height + "px";
					dropPin.el.style.width = "";
				} else {
					dropPin.el.style.top = (rect.y + rect.height + this.gap()) + "px";
					dropPin.el.style.left = rect.x + "px";
					dropPin.el.style.width = rect.width + "px";
					dropPin.el.style.height = "";
				}

				break;
		}
	};

	private setIndex(e:DragEvent) {

		if(Sortable.dragData!.overEl) {
			Sortable.dragData!.toIndex = this.findIndex(Sortable.dragData!.overEl);
			if (Sortable.dragData!.pos == "after") {
				Sortable.dragData!.toIndex++;
			}
		} else {
			Sortable.dragData!.toIndex = 0;

			// this happens when the user drops outside the sortable container. We'll check if it was above or beneath it.
			const listRect = this.component.el.getBoundingClientRect(), sortables =  this.findSortables();

			if((e.y <= listRect.y || e.y < (listRect.y + 20))) {
				// dropped above
				Sortable.dragData!.pos = "before";
				Sortable.dragData!.toIndex = 0;
				Sortable.dragData!.overEl = sortables[0] ?? undefined;
			} else {
				// dropped beneath
				Sortable.dragData!.pos = "after";
				Sortable.dragData!.toIndex = sortables.length;
				Sortable.dragData!.overEl = sortables[Sortable.dragData!.toIndex - 1] ?? undefined;
			}

		}
	}

	private getDragPos(rect: DOMRect, e:DragEvent) {
		let pos: DROP_POSITION;
		if (this.dropBetween) {
			if(this.horizontal) {
				const betweenZone = this.dropOn ? 10 : rect.width / 2;
				pos = "before";
				if (e.x > rect.x + betweenZone) {
					pos = "on";
				}

				if (e.x > rect.x + rect.width - betweenZone) {
					pos = "after";
				}
			} else {
				const betweenZone = this.dropOn ? 10 : rect.height / 2;
				pos = "before";
				if (e.y > rect.y + betweenZone) {
					pos = "on";
				}

				if (e.y > rect.y + rect.height - betweenZone) {
					pos = "after";
				}
			}
		} else {
			pos = "on";
		}

		return pos;
	}

	private dropAllowed() {
		if(!Sortable.dragData) {
			return false;
		}

		return this.fire("dropallowed", {
			toIndex: Sortable.dragData.toIndex,
			fromIndex: Sortable.dragData.fromIndex,
			droppedOn: Sortable.dragData.pos == "on",
			source: Sortable.dragData.sourceComponent,
			dragDataSet: Sortable.dragData.dataSet
		});
	}

	/**
	 * Calculates the gap between two rows to place the drop pin between them
	 *
	 * @private
	 */
	private gap() {

		if(this._gap !== undefined) {
			// console.log(this._gap);
			return this._gap;
		}

		const sortables = this.findSortables();
		if(sortables.length < 2) {
			return 0;
		}

		const item = sortables[0], item2 = sortables[1],
			r1 = item.getBoundingClientRect(),
			r2 = item2.getBoundingClientRect();

		this._gap = this.horizontal
			? (r2.x - r1.x - r1.width ) / 2
			: (r2.y - r1.y - r1.height ) / 2

		return this._gap;
	}

	/**
	 * @param ev
	 * @param dropped False when the drag was cancelled, so nothing is sorted
	 */
	private endDrag(ev:DragEvent, dropped: boolean) {

		Sortable.getDropPin().hidden = true;
		Sortable.markDropOn(undefined);

		if(!Sortable.dragData || Sortable.dragData.group != this.group) {
			// not our item
			return;
		}

		if(!Sortable.dragData.dragSrc) {
			this.fire("dragend", {ev, dragData: Sortable.dragData});
			Sortable.dragData = undefined;
			return;
		}

		Sortable.dragData.dragSrc!.classList.remove("drag-src");

		root.el.cls("-dragging");

		if(!dropped || (!this.dropOn && !this.dropBetween) || !this.dropAllowed()) {
			Sortable.dragData.dragSrc = undefined;
			this.fire("dragend", {ev, dragData: Sortable.dragData});
			Sortable.dragData = undefined;
			return;
		}

		if(Sortable.dragData.overEl) {

			Sortable.dragData.toIndex = this.findIndex(Sortable.dragData.overEl);
			if (Sortable.dragData.pos == "after") {
				Sortable.dragData.toIndex++;
			}

			if(this.updateDom) {
				switch (Sortable.dragData.pos) {
					case "before":
						Sortable.dragData.overEl.parentNode!.insertBefore(Sortable.dragData.dragSrc!, Sortable.dragData.overEl);
						break;

					case "on":
						Sortable.dragData.dragSrc!.parentNode!.removeChild(Sortable.dragData.dragSrc!);
						break;

					case "after":
						Sortable.dragData.overEl.parentNode!.insertBefore(Sortable.dragData.dragSrc!, Sortable.dragData.overEl.nextSibling);
						break;
				}
			}
		}

		Sortable.dragData.dragSrc = undefined;

		this.fire("sort", {
			toIndex: Sortable.dragData.toIndex,
			fromIndex: Sortable.dragData.fromIndex,
			droppedOn: Sortable.dragData.pos == "on",
			source: Sortable.dragData.sourceComponent,
			dragDataSet: Sortable.dragData.dataSet
		});

		this.fire("dragend", {ev, dragData: Sortable.dragData});

		Sortable.dragData = undefined;
	}

	private findSortables() {
		return Array.from(this.component.el.querySelectorAll(this.sortableChildSelector)) as HTMLElement[];
	}
}
type SortableConfig<T extends Component<any>> = Config<Sortable<T>, "component"> & {
	/**
	 * CSS selector to find the sortables. For example a css class ".sortable-item". It has to be found inside the container, but also from any child element up using child.closest() Therefore you can't use something like ":scope > *"
	 */
	sortableChildSelector: string
}
export const sortable = <T extends Component<any>>(config: SortableConfig<T>) => createComponent(new Sortable(config.component, config.sortableChildSelector), config);
