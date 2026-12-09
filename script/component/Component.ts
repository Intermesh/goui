/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */


import {Config, InferComponentEventMap, ListenersConfig, Observable, ObservableEventMap} from "./Observable.js";
import {State} from "../State.js";
import {browser, Collection} from "../util/index.js";
import {MaterialIcon} from "./MaterialIcon";

/**
 * A component identifier by id, itemId, Component instance or custom function
 */
export type FindComponentPredicate = string | number | Component | ((comp: Component) => boolean | void);

export type Length = number | "auto" | "fit-content" | "min-content" | "max-content" | "100%" | string;

/**
 * Gets the class type of an instance and allows abstract constructors. Opposite of the InstanceOf<>
 */
export type ClassTypeOf<T> = abstract new (...args: any[]) => T;

export interface Constraints {
	/**
	 * Left in px
	 */
	left: number,
	/**
	 * Right in px
	 */
	right: number,

	/**
	 * Bottom in px
	 */
	bottom: number,

	/**
	 * Top in px
	 */
	top: number
}

/**
 * A mapping of component events
 *
 * The key is the event name and the describes the listener argument that gets passed to it. This event object always
 * gets an extra property "target" which contains the component emitting the event.
 */
export interface ComponentEventMap extends ObservableEventMap {
	/**
	 * Fires when the component renders and is added to the DOM
	 *
	 * @see Component.render()
	 */
	render: {}

	/**
	 * Fires just before rendering
	 *
	 * @see Component.render()
	 */
	beforerender: {}

	/**
	 * Fires before the element is removed. You can cancel the remove by returning false.
	 *
	 * @see Component.remove()
	 */
	beforeremove: {}

	/**
	 * Fires after the component has been removed
	 *
	 * @see Component.remove()
	 */
	remove: {}

	/**
	 * Fires before show. You can cancel the show by returning false
	 *
	 * @see Component.show()

	 */
	beforeshow: {}

	/**
	 * Fires after showing the component
	 *
	 * @see Component.show()

	 */
	show: {}

	/**
	 * Fires before hide. You can cancel the hide by returning false.
	 *
	 * @see Component.hide()

	 */
	beforehide: {}

	/**
	 * Fires after hiding the component
	 *
	 * @see Component.show()

	 */
	hide: {},

	/**
	 * Fires on focus
	 */
	focus: {options?: FocusOptions}

	/**
	 * Fires when this component is added to a parent but before rendering
	 *
	 * @param me
	 * @param index the index in the parents' items
	 */
	added: {
		/**
		 * Represents the index of an element in the parents' item collection.
		 * The value is zero-based, meaning an index of 0 indicates the first element.
		 */
		index: number,
		/**
		 * Represents the parent component in a hierarchical structure.
		 * This property holds a reference to the parent `Component`,
		 * allowing for relationships and communication between
		 * components in the system.
		 *
		 * It is commonly used to establish and manage component
		 * dependencies and to maintain the structural hierarchy.
		 */
		parent: Component
	}

	/**
	 * Fires after the component has attached to the DOM.
	 *
	 * This is different from added because it can also be attached because a parent component was added to the dom with
	 * child components
	 */
	attach: {}

	/**
	 * Fires after the component was detached from the DOM.
	 *
	 * This is different from added because it can also be detached because a parent component was removed
	 * child components
	 */
	detach: {}

	/**
	 * Fires when the component is disabled
	 *

	 */
	disable: {}

	/**
	 * Fires when the component is enabled
	 *

	 */
	enable: {}
}


/**
 * State object for saving and restoring state of component in browser storage for example
 */
export type ComponentState = Record<string, any>;


/**
 * Component
 *
 * A component in its simplest form.
 *
 * @example
 *
 * ```typescript
 * comp({
 *   tagName: "hr",
 *   cls: "special"
 * })
 * ```
 *
 * @link https://goui.io/#component Examples
 */
export class Component<EventMapType extends ComponentEventMap = ComponentEventMap, ElementType extends HTMLElement = HTMLElement> extends Observable<EventMapType> {

	protected _cls?: string;
	private maskTimeout?: any;


	/**
	 * Holds weak references from DOM elemenet to GOUI Component.
	 *
	 * Useful with event handlers that need to loopup components from DOM elements
	 */
	public static registry : WeakMap<HTMLElement, Component> = new WeakMap()


	/**
	 * Component constructor
	 *
	 * @param tagName The tag name used for the root HTMLElement of this component
	 */
	constructor(private tagName: keyof HTMLElementTagNameMap = "div") {
		super();
	}

	private _el: ElementType | undefined;

	get el() {
		if(!this._el) {
			this._el = this.initEl(this.tagName);
		}

		Component.registry.set(this._el, this);

		return this._el;
	}

	protected initEl(tagName: keyof HTMLElementTagNameMap) :ElementType {
		return document.createElement(tagName) as ElementType
	}

	/**
	 * A base class not configurable. cls can be used to add extra classes leaving this class alone
	 *
	 * @protected
	 */
	protected baseCls: string = "";

	/**
	 * True when added to the DOM tree
	 *
	 * @private
	 */
	private _rendered = false;

	/**
	 * Component item ID that can be used to lookup the Component inside a Component with Component.findItem() and
	 * Component.findItemIndex();
	 *
	 * if stateId is given it will also be used as itemId
	 */

	private _itemId: string|number = "";

	/**
	 * ID used for storing state of the component in the State storage.
	 *
	 * If stateId is given it will also be used as itemId
	 *
	 * If not set then the component won't store it's state.
	 */
	public stateId?: string;

	/**
	 * When this item is added to a Component this is set to the parent Component
	 */
	public parent?: Component<ComponentEventMap, any>;

	/**
	 * Normally components are rendered to its parent component's element. But in some cases like menu's it's desired
	 * to render them to the root and position them absolute.
	 */
	public renderTo?: HTMLElement;

	/**
	 * Stop forms from cascading into this component to find form fields.
	 * Useful for components that uses form fields for its own logic. For example
	 * the {@link Table.getVisibleColumnMenu()}
	 */
	public isolateFormFields = false;

	private _items?: Collection<Component<ComponentEventMap, any>>;

	private _mask: Mask | undefined;


	/**
	 * Set arbitrary data on a component.
	 *
	 * Should be used with caution as this data is not typed.
	 */
	public readonly dataSet : Record<string, any> = {};

	/**
	 * Component item ID that can be used to lookup the Component inside a Component with Component.findItem() and
	 * Component.findItemIndex();
	 *
	 * if stateId is given it will also be used as itemId
	 */
	get itemId() {
		if(this._itemId !== undefined) {
			return this._itemId;
		}

		if(this.stateId !== undefined) {
			return this.stateId;
		}

		return this.el.id || "";
	}

	set itemId(itemId: string|number) {
		this._itemId = itemId;
	}

	private initItems() {

		this.items.on("add", e => {

			// check if moved from another parent
			if(e.item.parent) {
				e.item.detach();
			}

			e.item.parent = this;
			//@ts-ignore hack for ext comps. They have a supr() method
			if(!e.item.supr) {
				e.item.onAdded(e.index);
				// see static patch method
				if(!e.item.patched) {
					e.item._patch();
					e.item.patched = true;
				}
			}

			if (this.rendered) {
				this.renderItem(e.item);
			}

		});

		this.items.on("remove", (e) => {
			if (e.item.parent) {
				e.item.parent = undefined;
				// Should we destroy on remove?
				if((e.item as any).supr) {

					// compat with extjs components
					(e.item as any).onRemoved();

				} else {
					e.item.remove();
				}
			}
		});
	}

	/**
	 * Called when this component is added to a parent. Useful to override in an extend or with a module:
	 *
	 * @link https://github.com/Intermesh/goui-docs/blob/main/script/OverrideTest.ts
	 *
	 * @param index
	 */
	public onAdded(index:number) {

		this.initState();
		// fires before render! Menu uses this to modify item.parent
		this.fire("added", {index: index, parent: this.parent!});
	}

	protected getState() {
		return State.get().getItem(this.stateId!);
	}

	protected hasState() {
		return this.stateId && State.get().hasItem(this.stateId);
	}

	/**
	 * Restore state of the component in this function.
	 *
	 * We can't call this in the constructor. So it's called once and attempted in:
	 *
	 * - creator func
	 * - when it's added
	 * - on render
	 *
	 * @see saveState();
	 * @param state
	 *
	 * @protected
	 */
	protected restoreState(state: ComponentState) {
		if(state && "hidden" in state) {
			this.hidden = state.hidden;
		}
	}


	private stateInitialized = false;

	/**
	 * Loads the state
	 *
	 * We can't call this in the constructor. So it's called once and attempted in:
	 *
	 * - creator func
	 * - when it's added
	 * - on render
	 *
	 * You can also call it manually if you need it sooner.
	 */
	public initState() {
		if(this.stateInitialized || !this.stateId) {
			return;
		}

		this.stateInitialized = true;

		this.restoreState(this.getState())
	}

	/**
	 * Call save start when something relevant to the state changes.
	 * Implement buildState() to save relevant state properties and restore it in restoreState()
	 *
	 * stateId must be set on components to be stateful
	 *
	 * @protected
	 */
	public saveState() {
		if (this.stateId) {
			State.get().setItem(this.stateId, this.buildState());
		}
	}

	/**
	 * Build state for the component
	 *
	 * By default the hidden property is the only stateful property
	 *
	 * @see saveState();
	 * @protected
	 */
	protected buildState(): ComponentState {
		return {hidden: this.hidden};
	}

	/**
	 * Title of the dom element
	 */
	set title(title: string) {
		this.el.title = title;
	}

	get title() {
		return this.el.title;
	}

	/**
	 * Check if the component has been rendered and added to the DOM tree
	 */
	public get rendered() {
		return this._rendered;
	}


	/**
	 * Class name to add to element
	 *
	 * Some common classes to add for layout:
	 *
	 * - hbox: Set's flex layout to horizontal boxes. Use flex: n to stretch columns
	 * - vbox: As above but vertical
	 * - fit: Fit the parent's size
	 * - scroll: Set's autoscroll: true
	 * - pad: Set common padding on the element
	 * - border-(top|bottom|left|right) to add a border
	 *
	 * Other:
	 *
	 * - goui-fade-in: The component will fade in when show() is used.
	 * - goui-fade-out: The component will fade out when hide is used.
	 *
	 */
	set cls(cls: string) {

		//remove previously set
		if(this._cls) {
			this.el.classList.remove(...this._cls.split(/\s+/));
		}

		this._cls = cls ? cls.trim() : undefined;
		this.initClassName();
		if(this._cls) {
			this.el.classList.add(...this._cls.split(/\s+/));
		}
	}

	get cls() {
		return this._cls ?? "";
	}

	protected initClassName() {
		if (this.el.classList.contains("goui")) {
			return;
		}
		this.el.classList.add("goui");
		if (this.baseCls) {
			this.el.classList.add(...this.baseCls.trim().split(/\s+/));
		}
	}

	/**
	 * Renders the component and it's children
	 */
	protected internalRender() {
		this.initClassName();
		this.renderItems();

		this.initState();

		return this.el;
	}

	/**
	 * The tabindex attribute specifies the tab order of an element (when the "tab" button is used for navigating).
	 */
	set tabIndex(tabIndex: number) {
		this.el.tabIndex = tabIndex;
	}

	get tabIndex() {
		return this.el.tabIndex;
	}

	/**
	 * CSS flex value
	 */
	set flex(flex: number | string) {
		this.el.style.flex = flex + "";
	}

	/**
	 * CSS flex value
	 */
	get flex() {
		return this.el.style.flex;
	}

	/**
	 * Toggle the draggable state
	 *
	 * @param draggable
	 */
	set draggable(draggable: boolean) {
		this.el.draggable = draggable;
	}

	get draggable() {
		return this.el.draggable;
	}

	/**
	 * Render the component
	 *
	 * For overriding from another module see:
	 * @link https://github.com/Intermesh/goui-docs/blob/main/script/OverrideTest.ts
	 *
	 * @param parentEl The element this componennt will render into
	 * @param insertBefore If given, the element will be inserted before this child
	 */
	public render(parentEl?: Node, insertBefore?: Node) {

		if (this._rendered) {
			//throw new Error("Already rendered");

			//move to new parent
			this.addToDom(parentEl, insertBefore);

			// re attaching so we cascade the attach event. When the component is not rendered yet the internalRender function
			// will cascade through the items as well.
			this.fireAttach();
			this.cascade(comp =>  {
				// in some cases (Button menu, cardcontainer) items might not be rendered yet.
				if(comp.rendered) {
					comp.fireAttach()
				}
			});

			return this.el;
		}

		this.fire("beforerender", {});
		this.addToDom(parentEl, insertBefore);

		// It actually makes more sense to me to render before inserting to the DOM. Perhaps
		// that also performs better but there is a problem with rendering ExtJS components inside GOUI
		// components if we do that. ExtJS relies on the elements alread being in the DOM tree.
		// For now we have to do it afterwards.
		this.internalRender();

		// because we render after adding to dom we want to delay the attach even until a component is rendered together with
		// it's children.
		if(!this.parent || this.parent.rendered) {
			this.fireAttach();
			this.cascade(comp =>  {
				// in some cases (Button menu, cardcontainer) items might not be rendered yet.
				if(comp.rendered) {
					comp.fireAttach()
				}
			});
		}

		this._rendered = true;

		this.fire("render", {});

		return this.el;
	}

	private addToDom(parentEl: Node | undefined, insertBefore: Node | undefined) {

		// If parent is already rendered then we must determine the DOM index of this child item
		// if parent is rendering then we can simply add it
		if (!parentEl) {

			if (this.renderTo) {
				parentEl = this.renderTo;
			} else {

				if (!this.parent) {
					throw new Error("No parent set for " + (typeof this));
				}
				parentEl = this.parent.itemContainerEl;
				insertBefore = this.getInsertBefore();
			}
		}

		if (!insertBefore) {
			parentEl!.appendChild(this.el);
		} else {
			parentEl!.insertBefore(this.el, insertBefore);
		}

		// this.fireAttach();

	}

	private attachCount:number = 0;

	protected fireAttach() {

		++this.attachCount;

		if(this.attachCount>1) {
			debugger;
		}

		this.fire("attach", {});
	}

	/**
	 * Finds the DOM node in the parent's children to insert before when rendering a child component
	 *
	 * @protected
	 */
	protected getInsertBefore() {
		if (!this.parent!.rendered) {
			return undefined;
		}

		const index = this.parent!.items.indexOf(this);

		let refItem: Node | undefined = undefined;
		//find nearest rendered item
		for (let i = index + 1, l = this.parent!.items.count(); i < l; i++) {
			const beforeItem = this.parent!.items.get(i)!;
			if (beforeItem.rendered) {
				refItem = beforeItem.el;
				break;
			}
		}

		return refItem;
	}

	/**
	 * Check if this component was remvoed / destroyed
	 */
	public get removed(){
		return this._removed;
	}

	private _removed = false;

	/**
	 * Removes the component from the component tree.
	 *
	 * The children will stay present in the component. It will not be destroyed but can be reused until garbage collected.
	 */
	public remove() {
		if (!this.fire("beforeremove", {})) {
			return false;
		}

		this.internalRemove();
		this.fire("remove", {});
		this._removed = true;

		return true;
	}

	protected internalRemove() {

		if (this.maskTimeout) {
			clearTimeout(this.maskTimeout);
			this.maskTimeout = undefined;
		}

		// this.items.clear();

		this.detach();
	}

	/**
	 * Remove it from the component hierarchy but keep the component intact for re-adding it to another.
	 */
	protected detach() {
		// remove this item from parent the Component
		if (this.parent) {

			// detach from parent here so parent won't call this.remove() again
			const p = this.parent;
			this.parent = undefined;

			p.items.remove(this);
		}

		//remove it from the DOM
		if (this.el) {
			this.el.remove();
		}

		// fire detach in the component hierarchy
		this.fireDetach();

		this.cascade(comp => comp.fireDetach());
	}

	protected fireDetach() {
		--this.attachCount
		// console.log("detach", this.attachCount, this);
		this.fire("detach", {});
	}

	/**
	 * Hide element
	 */
	set hidden(hidden: boolean) {

		if (this.el.hidden == hidden) {
			return;
		}

		const eventName = hidden ? "hide" : "show";

		// noinspection PointlessBooleanExpressionJS
		if (this.fire("before" + eventName as keyof EventMapType, {} as any) === false) {
			return;
		}

		this.internalSetHidden(hidden);

		this.fire(eventName, {});

	}

	/**
	 * Overridable method so that the (before)show/hide event fire before and after.
	 *
	 * @param hidden
	 * @protected
	 */
	protected internalSetHidden(hidden: boolean) {
		this.el.hidden = hidden;
	}

	get hidden() {
		return !!this.el.hidden;
	}

	/**
	 * Hide this component
	 *
	 * This sets the "hidden" attribute on the DOM element which set's CSS display:none.
	 * You can change this to fade with css class "goui-fade-in" and "goui-fade-out"
	 *
	 * If you want to override this function, please override internalSetHidden instead so the beforeshow and show event
	 * fire at the right time.
	 */
	public hide() {
		this.hidden = true;

		return this.hidden;
	}

	/**
	 * Show the component
	 *
	 * If you want to override this function, please override internalSetHidden instead so the beforeshow and show event
	 * fire at the right time.
	 */
	public show() {
		this.hidden = false;

		return !this.hidden;
	}

	/**
	 * Disable component
	 */
	set disabled(disabled: boolean) {
		if (!disabled) {
			this.el.removeAttribute("disabled");
			this.fire("enable", {});
		} else {
			this.el.setAttribute("disabled", "");
			this.fire("disable", {});
		}
	}

	get disabled() {
		return this.el.hasAttribute('disabled');
	}

	/**
	 * Set the HTML contents of the component (innerHTML)
	 */
	set html(html: string) {
		this.el.innerHTML = html;
	}

	get html() {
		return this.el.innerHTML;
	}

	/**
	 * Set the innerText
	 */
	set text(text: string) {
		this.el.innerText = text;
	}

	get text() {
		return this.el.innerText;
	}

	/**
	 * Set the width in scalable pixels
	 *
	 * The width is applied in rem units divided by 10. Because the font-size of the html
	 * element has a font-size of 62.5% this is equals the amount of pixels, but it can be
	 * scaled easily for different themes.
	 *
	 */
	set width(width: Length) {
		if(typeof width != "string") {
			width = (width / 10) + "rem";
		}

		this.el.style.width = width;
	}

	get width() :number   {
		const px = this.el.offsetWidth;
		if(px) {
			return Component.pxToRem(px);
		}

		const styleWidth = this.el.style.width;
		if(styleWidth.substring(styleWidth.length - 3) == "rem") {
			return parseFloat(styleWidth) * 10;
		} else if(styleWidth.substring(styleWidth.length - 2) == "px") {
			return Component.pxToRem(parseFloat(styleWidth));
		}
		return 0;
	}

	/**
	 * Set the minimum width in scalable pixels
	 *
	 * The width is applied in rem units divided by 10. Because the font-size of the html
	 * element has a font-size of 62.5% this is equals the amount of pixels, but it can be
	 * scaled easily for different themes.
	 *
	 */
	set minWidth(width: Length) {
		if(typeof width != "string") {
			width = (width / 10) + "rem";
		}
		this.el.style.minWidth = width;

	}

	get minWidth() :number {
		const w = this.el.style.minWidth;
		if(w.substring(w.length - 3) == "rem") {
			return parseFloat(w) * 10;
		} else if(w.substring(w.length - 2) == "px") {
			return Component.pxToRem(parseFloat(w));
		}
		return 0;
	}


	/**
	 * Set the minimum height in scalable pixels
	 *
	 * The width is applied in rem units divided by 10. Because the font-size of the html
	 * element has a font-size of 62.5% this is equals the amount of pixels, but it can be
	 * scaled easily for different themes.
	 *
	 */
	set minHeight(height: Length) {
		if(typeof height != "string") {
			height = (height / 10) + "rem";
		}
		this.el.style.minHeight = height;
	}

	get minHeight() :number  {
		const h = this.el.style.minHeight;
		if(h.substring(h.length - 3) == "rem") {
			return parseFloat(h) * 10;
		} else if(h.substring(h.length - 2) == "px") {
			return Component.pxToRem(parseFloat(h));
		}
		return 0;
	}

	/**
	 * Set inline style
	 */
	set style(style: Partial<CSSStyleDeclaration>) {
		Object.assign(this.el.style, style);
	}

	get style() {
		return this.el.style;
	}

	public computeZIndex(): number {
		const z = parseInt(window.getComputedStyle(this.el).getPropertyValue('z-index'));
		if (!z) {
			return this.parent ? this.parent.computeZIndex() : 0;
		} else {
			return z;
		}
	};


	/**
	 * The height in scalable pixels
	 *
	 * @see width
	 */
	set height(height: Length) {
		if(typeof height != "string") {
			height = (height / 10) + "rem";
		}
		this.el.style.height = height;
	}

	get height() : number {
		const px = this.el.offsetHeight;
		if(px) {
			return Component.pxToRem(px);
		}

		const styleHeight = this.el.style.height;
		if(styleHeight.substring(styleHeight.length - 3) == "rem") {
			return parseFloat(styleHeight) * 10;
		} else if(styleHeight.substring(styleHeight.length - 2) == "px") {
			return Component.pxToRem(parseFloat(styleHeight));
		}
		return 0;
	}

	/**
	 * Convert pixels to rem units
	 *
	 * See also the width property
	 * @param px
	 */
	public static pxToRem(px:number) :number {
		return (px / Component.remUnitSize()) * 10;
	}

	private static _remUnitSize:number | undefined;

	/**
	 * Calculates and retrieves the size of one rem unit based on the root HTML element's font size.
	 * If the value is already computed, it will return the cached value.
	 *
	 * @return The size of one rem unit in pixels.
	 */
	private static remUnitSize() {
		if(!Component._remUnitSize) {
			const html = document.querySelector('html')!;
			Component._remUnitSize = parseFloat(window.getComputedStyle(html).fontSize);
		}
		return Component._remUnitSize;
	}

	/**
	 * Convert rem units to pixels
	 *
	 * See also the width property
	 *
	 * @param rem
	 */
	public static remToPx(rem:number) :number {
		return (rem * Component.remUnitSize()) / 10;
	}

	/**
	 * Element ID
	 */
	set id(id: string) {
		this.el.id = id;
	}

	get id() {
		return this.el.id;
	}


	/**
	 * Focus the component
	 *
	 * @param o
	 */
	public focus(o?: FocusOptions) {
		// setTimeout needed for chrome :(
		// setTimeout(() => {
			this.el.focus(o);
			this.fire("focus", {options: o});
		// });
	}


	public isFocusable() {
		return this.el && !this.hidden && (this.el.tagName == "BUTTON" ||
			this.el.tagName == "INPUT" ||
			this.el.tagName == "A" ||
			this.el.tagName == "AREA" ||
			this.el.tabIndex > -1);
	}

	/**
	 * Get the component that's next to this one
	 */
	public nextSibling() {

		if (!this.parent) {
			return undefined;
		}
		const index = this.parent.items.indexOf(this);

		if (index == -1) {
			return undefined;
		}

		return this.parent.items.get(index + 1);
	}

	/**
	 * Get the component that's previous to this one
	 */
	public previousSibling() {

		if (!this.parent) {
			return undefined;
		}
		const index = this.parent.items.indexOf(this);

		if (index < 1) {
			return undefined;
		}

		return this.parent.items.get(index - 1);
	}

	/**
	 * Find ancestor
	 *
	 * The method traverses the Component's ancestors (heading toward the document root) until it finds
	 * one where the given function returns true.
	 *
	 * @param fn When the function returns true the item will be returned. Otherwise it will move up to the next parent.
	 */
	public findAncestor(fn: (cmp: Component) => void | boolean): Component | undefined {
		let p = this.parent;
		while (p != undefined) {
			if (fn(p)) {
				return p;
			} else {
				p = p.parent;
			}
		}

		return undefined;
	}

	/**
	 * Find parent by instance type of the parent
	 *
	 * @example
	 * ```
	 * const form = textField.findAncestorByType(Form);
	 * ```
	 * @param cls
	 */
	public findAncestorByType<T extends Component>(cls: ClassTypeOf<T>): T | undefined {
		const p = this.findAncestor(cmp => cmp instanceof cls);
		if (p) {
			return p as T;
		} else {
			return undefined;
		}
	}


	/**
	 * The child components of this component
	 */
	get items() {
		if (!this._items) {
			this._items = new Collection<Component<ComponentEventMap, any>>();
			this.initItems();
		}
		return this._items;
	}

	protected renderItems() {
		if (this._items) {
			this._items.forEach((item) => {
				this.renderItem(item);
			});
		}
	}

	protected get itemContainerEl() : HTMLElement {
		return this.el;
	}

	/**
	 * Can be overridden to wrap the component
	 *
	 * @param item
	 * @protected
	 */
	protected renderItem(item: Component) {

		//@ts-ignore Support extjs components in GOUI
		if(item.supr) {
			item.render(this.itemContainerEl, undefined);
			//@ts-ignore Support extjs components in GOUI
			if(item.doLayout) {
				//@ts-ignore Support extjs components in GOUI
				item.doLayout();
			}
		} else {
			item.render(this.itemContainerEl, item.getInsertBefore());
		}
	}

	/**
	 * Find the item by element ID, itemId property, Component instance or custom function
	 */
	public findItemIndex(predicate: FindComponentPredicate): number {
		let fn = this.createFindPredicateFunction(predicate);
		return this.items.findIndex(fn);
	}

	/**
	 * Find the item by element ID, itemId property, Component instance or custom function.
	 *
	 * If you want to search the component tree hierarchy use {@link findChild()}
	 *
	 */
	public findItem(predicate: FindComponentPredicate): Component | undefined {
		let fn = this.createFindPredicateFunction(predicate);
		return this.items.find(fn);
	}

	/**
	 * Cascade down the component hierarchy
	 *
	 * @param fn When the function returns false then the cascading will not go into that component. The current Component will be finished!
	 */
	public cascade(fn: (comp: Component) => boolean | void) {

		if (this.items) {
			for (let cmp of this.items) {
				if(cmp.cascade && fn(cmp) !== false) {
					cmp.cascade(fn);
				}
			}
		}
	}

	private createFindPredicateFunction(predicate: FindComponentPredicate): (comp: Component) => boolean | void {
		if (predicate instanceof Function) {
			return predicate;
		} else {
			return (item: Component) => {
				return item === predicate || item.itemId === predicate || item.id === predicate;
			}
		}
	}

	/**
	 * Find a child at any level by element ID, itemId property, Component instance or custom function.
	 *
	 * It cascades down the component hierarchy. See also {@link findChildByType}
	 *
	 */
	public findChild(predicate: FindComponentPredicate): Component | undefined {
		let fn = this.createFindPredicateFunction(predicate);

		let child;
		this.cascade((item: any) => {
			if (fn(item)) {
				child = item;
				return false;
			}
		});

		return child;
	}

	/**
	 * Find children at any level by element ID, itemId property, Component instance or custom function.
	 *
	 * It cascades down the component hierarchy. See also {@link findChildByType}
	 *
	 */
	public findChildren(predicate: FindComponentPredicate): Component[] {
		let fn = this.createFindPredicateFunction(predicate);

		const children:Component[] = [];
		this.cascade((item: any) => {
			if (fn(item)) {
				children.push(item);
			}
		});

		return children;
	}

	/**
	 * Find child by instance type of the parent
	 *
	 * @example
	 * ```
	 * const form = textField.findAncestorByType(Form);
	 * ```
	 * @param cls
	 */
	public findChildByType<T extends Component>(cls: ClassTypeOf<T>): T | undefined {
		const p = this.findChild(cmp => cmp instanceof cls);
		if (p) {
			return p as T;
		} else {
			return undefined;
		}
	}

	/**
	 * Find children by instance type of the parent
	 *
	 * @example
	 * ```
	 * const form = textField.findAncestorByType(Form);
	 * ```
	 * @param cls
	 */
	public findChildrenByType<T extends Component>(cls: ClassTypeOf<T>): T[] {
		return this.findChildren(Component => Component instanceof cls) as T[];
	}

	/**
	 * Set attributes of the DOM element
	 *
	 * @param attr
	 */
	set attr(attr:Record<string, string>) {
		for(let name in attr) {
			this.el.setAttribute(name, attr[name]);
		}
	}


	/**
	 * Mask the component to disable user interaction
	 * It creates an absolute positioned Mask
	 * component. This component should have a non-static position style for this to work.
	 */
	public mask<T extends Promise<any>>(promise:T|undefined = undefined, delay: number = 300) {

		if(promise) {
			promise.finally(() => {
				this.unmask()
			})
		}

		if(this.maskTimeout || (this._mask && !this._mask.hidden)) {
			return promise;
		}

		this.maskTimeout = setTimeout(() => {
			if (!this._mask) {
				this._mask = mask({spinner: true});
				this.items.add(this._mask);
			}
			this.el.classList.add("masked");
			this._mask.show();
			this.maskTimeout = undefined;
		}, delay);

		return promise;
	}

	/**
	 * Unmask the body
	 */
	public unmask() {
		if(this.maskTimeout) {
			clearTimeout(this.maskTimeout);
			this.maskTimeout = undefined;
		}
		if (this._mask) {
			this._mask.hide();
		}
		this.el.classList.remove("masked");
	}

	private static _uniqueID = 0;

	public static uniqueID() {
		return "goui-" + (++Component._uniqueID)
	}


	/**
	 * Print this component. Everything else will be left out.
	 */
	public print() {

		// this.el.classList.add("goui-print");
		// window.print();
		//
		// window.addEventListener("afterprint" , () => {
		// 	// document.title = oldTitle;
		// 	// this.el.classList.remove("goui-print");
		// }, {once: true});


		let paper = document.getElementById('paper');
		if(!paper) {
			paper = document.createElement("div");
			paper.id = "paper";
			document.body.appendChild(paper);
		}

		const style = window.getComputedStyle(this.el);
		paper.style.cssText = style.cssText;

		const size = this.el.getBoundingClientRect();
		paper.style.width = size.width + "px";

		paper.innerHTML = this.el.innerHTML;

		const oldTitle = document.title;
		if(this.title) {
			//replace chars not valid for filenames
			document.title = this.title.replace(':', '.').replace(/[/\\?%*|"<>]+/g, '-');
		}

		const afterPrint = () => {
			if(oldTitle) {
				document.title = oldTitle;
			}

			if(paper) {
				paper.innerHTML = "";
			}
		};

		if(!browser.isFirefox()){
			Promise.all(Array.from(document.images).filter(img => !img.complete).map(img => new Promise(resolve => { img.onload = img.onerror = resolve; }))).then(() => {

				window.addEventListener("afterprint" , afterPrint, {once: true});
				browser.isSafari() ? document.execCommand('print') : window.print();
			});
		} else {
			// this is not needed in firefox and somehow it also fails to resolve the promises above.
			window.addEventListener("afterprint" , afterPrint, {once: true});
			window.print();
		}



	}


	protected elToConstraints(el: HTMLElement | Window, pad?: Partial<Constraints>): Constraints {
		let box = {
			left: 0,
			right: 0,
			bottom: 0,
			top: 0
		};

		if (el instanceof Window) {
			//window is a special case. The page might be scrolled and we want to constrain to the viewport then.
			box.right = window.innerWidth + window.scrollX;
			box.bottom = window.innerHeight + window.scrollY;
			box.left = window.scrollX;
			box.top = window.scrollY;
		} else {
			const rect = el.getBoundingClientRect();
			box.left = rect.left;
			box.right = rect.right;
			box.bottom = rect.bottom;
			box.top = rect.top;
		}

		if (pad) {
			if (pad.left)
				box.left += pad.left;

			if (pad.right)
				box.right -= pad.right;

			if (pad.top)
				box.top += pad.top;

			if (pad.bottom)
				box.bottom -= pad.bottom;
		}

		return box;
	}

	/**
	 * Constrain the component to the given element.
	 *
	 * Note that this only works on absolute positioned elements
	 *
	 * @param el
	 * @param pad
	 */
	public constrainTo(el: HTMLElement | Window, pad?: Partial<Constraints>) {
		const constraints = this.elToConstraints(el, pad);

		const maxWidth = constraints.right - constraints.left,
			maxHeight = constraints.bottom - constraints.top;

		if (this.el.offsetWidth > maxWidth) {
			this.width = Component.pxToRem(maxWidth);
			this.el.style.left = constraints.left + "px";
		} else {
			const maxLeft = constraints.right - this.el.offsetWidth,
				minLeft = constraints.left;

			if (this.el.offsetLeft > maxLeft) {
				console.warn("Contraining to left " + maxLeft);
				this.el.style.left = maxLeft + "px";
			} else if (this.el.offsetLeft < minLeft) {
				console.warn("Contraining to left " + minLeft);
				this.el.style.left = minLeft + "px";
			}
		}

		if (this.el.offsetHeight > maxHeight) {
			this.height = Component.pxToRem(maxHeight);
			this.el.style.top = constraints.top + "px";
		} else {
			const maxTop = constraints.bottom - this.el.offsetHeight,
				minTop = constraints.top;

			if (this.el.offsetTop > maxTop) {
				console.warn("Contraining to left " + maxTop);
				this.el.style.top = maxTop + "px";
			} else if (this.el.offsetTop < minTop) {
				console.warn("Contraining to left " + minTop);
				this.el.style.top = minTop + "px";
			}
		}

	}


	private patched = false;

	private _patch() {

	}

	/**
	 * Patches the component prototype with a method that will run when it's added to the component hierarchy
	 *
	 * It's a pity it's not possible to override the constructor this way
	 * https://stackoverflow.com/questions/55230215/how-to-modify-the-constructor-of-an-es6-class
	 *
	 * We also can't use an init function
	 * https://stackoverflow.com/questions/43595943/why-are-derived-class-property-values-not-seen-in-the-base-class-constructor
	 *
	 * @example Patching a dialog
	 *
	 * ```
	 * BusinessDialog.patch( function() {
	 *
	 * 	this.addPanel(t("Debtor management", "business", "finance"), new DebtorManagementPanel());
	 * 	this.mainFs.items.add(new GO.email.SelectAccount({
	 * 		hiddenName: 'finance.salesInvoiceEmailAccountId',
	 * 		hint: t("Used for finance. Sending invoices, statements etc.", "business", "finance"),
	 * 		anchor: "100%"
	 * 	}));
	 *
	 * 	this.form.on("load", ({data}) => {
	 * 		this.findChildByType(DebtorManagementPanel)!.setBusiness(data.id)
	 * 	})
	 * });
	 * ```
	 *
	 * @param fn
	 */
	static patch<T extends Component<any, any>>(
		this: (new (...args: any[]) => T) & typeof Component<any, any>,
		fn: (this: T) => void
	) {
		const original = this.prototype._patch;
		this.prototype._patch = function (this: T) {
			original.call(this);
			fn.call(this);
		};
	}
}




/**
 * Mask element
 *
 * Shows a mask over the entire (position:relative) element it's in.
 *
 * Used in {@link Body.mask()}
 */
export class Mask extends Component {

	protected baseCls = "goui-mask";

	/**
	 * Show loading spinner
	 *
	 * The GroupOffice icon: a group of three people, of which the heads bounce one by one.
	 */
	set spinner(spinner: boolean) {
		if (spinner) {
			this.html = '<svg class="spinner" viewBox="0 0 43 43" aria-hidden="true">' +
				// frame
				'<path d="M9.73,2.93a6.81,6.81,0,0,0-6.8,6.8V33.27a6.82,6.82,0,0,0,6.8,6.81H33.27a6.82,6.82,0,0,0,6.81-6.81V9.73a6.82,6.82,0,0,0-6.81-6.8ZM33.27,43H9.73A9.74,9.74,0,0,1,0,33.27V9.73A9.75,9.75,0,0,1,9.73,0H33.27A9.74,9.74,0,0,1,43,9.73V33.27A9.73,9.73,0,0,1,33.27,43"/>' +
				// bodies
				'<rect x="9.62" y="19.33" width="5.89" height="13.21" rx="2.4"/>' +
				'<rect x="18.53" y="19.33" width="5.94" height="13.21" rx="2.4"/>' +
				'<rect x="27.49" y="19.33" width="5.95" height="13.21" rx="2.4"/>' +
				// heads
				'<circle class="head" cx="12.54" cy="14" r="3.58"/>' +
				'<circle class="head" cx="21.5" cy="14" r="3.58"/>' +
				'<circle class="head" cx="30.42" cy="14" r="3.58"/>' +
				'</svg>';
		}
	}
}

/**
 * Shorthand function to create a {@link Mask} component
 *
 * @param config
 */
export const mask = (config?: Config<Mask>) => createComponent(new Mask(), config);


/**
 * Shorthand function to create a {@link Component}
 *
 * @link https://goui.io/#component Examples
 *
 * ```typescript
 * const c = new comp({
 * 	text: "Hi!"
 * });
 * ```
 */
export const comp = <TagName extends keyof HTMLElementTagNameMap = "div">(config?: Config<Component, never, TagName>, ...items: Component[]) => createComponent(new Component<ComponentEventMap, HTMLElementTagNameMap[TagName] & HTMLElement>(config?.tagName), config, items);

export const i = (config?: Config<Component> | MaterialIcon, ...items: Component[]) => createComponent(new Component("i"), typeof config == 'string' ? {text: config, cls: "icon"} : config, items);
export const span = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("span"), typeof config == 'string' ? {text: config} : config, items);
export const p = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("p"), typeof config == 'string' ? {text: config} : config, items);
export const small = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("small"), typeof config == 'string' ? {text: config} : config, items);
export const h1 = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("h1"), typeof config == 'string' ? {text: config} : config, items);
export const h2 = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("h2"), typeof config == 'string' ? {text: config} : config, items);
export const h3 = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("h3"), typeof config == 'string' ? {text: config} : config, items);
export const h4 = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("h4"), typeof config == 'string' ? {text: config} : config, items);

export const code = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("code"), typeof config == 'string' ? {text: config} : config, items);
export const section = (config?: Config<Component> | string, ...items: Component[]) => createComponent(new Component("section"), typeof config == 'string' ? {text: config} : config, items);
export const hr = (config?: Config<Component>) => createComponent(new Component("hr"), config);
export const br = (config?: Config<Component>) => createComponent(new Component("br"), config);
export const img = (config: Config<Component> & {src:string, alt?:string}) => {
	const img = createComponent(new Component("img"), config);
	img.attr = {
		src: config.src,
		alt: config.alt ?? ""
	}
	return img;
}

export const a = (config: Config<Component> & {href?:string, target?: string}, ...items: Component[]) => {
	const a = createComponent(new Component("a"), config, items);
	a.attr = {
		href: config.href ?? "",
		target: config.target ?? ""
	}

	if(!config.html && !config.text && config.href && !items.length) {
		a.text = config.href;
	}
	return a;
}

export const progress = (config?: Config<Component>) => createComponent(new Component("progress"), config);


/**
 * Helper function to create components by fresh instance, configuration and child components
 *
 * @param comp The component instance
 * @param config Configuration object to apply
 * @param items The child components
 */
export const createComponent = <T extends Observable, C>(comp: T, config?: C, items?: Component[]): T => {

	if (config) {
		assignComponentConfig(comp, config)
	}
	if (items && items.length) {
		(comp as any).items.add(...items);
	}
	return comp;
}


/**
 * Helper function to assign a Components  configuration object to a Components instance
 *
 * @param comp The component instance
 * @param config Configuration object to apply
 */
export function assignComponentConfig<T extends Observable>(comp: T, config: any) {
	if (config.listeners) {
		assignComponentListeners(comp, config.listeners);
		delete config.listeners;
	}
	Object.assign(comp as any, config);

	if(comp instanceof Component)
		comp.initState();
}

/**
 * Helper function to assign component listeners to a component instance
 *
 * @param comp
 * @param listeners
 */
export function assignComponentListeners<T extends Observable>(comp:T, listeners: ListenersConfig<T, InferComponentEventMap<T>>) {

	for (let key in listeners as any) {
		const eventName = key as keyof ObservableEventMap, l = listeners[eventName] as any;
		if (l.fn) {
			const fn = l.fn as never;
			delete l.fn;
			comp.on(eventName, fn, l);
		} else {
			comp.on(eventName, listeners[eventName] as never);
		}
	}
}
