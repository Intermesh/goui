/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */

import {Component, ComponentEventMap, createComponent} from "./Component.js";
import {menu, Menu} from "./menu";
import {Config} from "./Observable.js";
import {MaterialIcon} from "./MaterialIcon.js";
import {router} from "../Router.js";

type ButtonType = "button" | "submit" | "reset";

interface ButtonMenuEvent {
	/**
	 * The button's menu
	 */
	menu: Menu
}

/**
 * @inheritDoc
 */
export interface ButtonEventMap extends ComponentEventMap {
	/**
	 * Fires before showing the button menu. Return false to abort.
	 *
	 * @param container
	 * @param item
	 * @param index
	 */
	beforeshowmenu: ButtonMenuEvent

	/**
	 * Fires when the button menu is shown
	 *
	 * @param button
	 * @param menu
	 * @param ev
	 */
	showmenu: ButtonMenuEvent

	/**
	 * Fires when the button is clicked.
	 *
	 * You can also pass a handler function to the button config
	 *
	 * @see ButtonConfig.handler
	 */
	click: {
		/**
		 * The original browser MouseEvent object
		 *
		 * @link https://developer.mozilla.org/en-US/docs/Web/API/MouseEvents
		 */
		ev: MouseEvent
	}
}


/**
 * Button component
 *
 * By default a button is flat: it only shows a background on hover. Change the style with these classes in "cls":
 *
 * - "filled": with a background
 * - "outlined": with a border
 * - "primary": in the primary color. Combine it with "filled" or "outlined", like "filled primary" for the main
 *   action of a form or dialog.
 * - "accent": in the accent color, also combined with "filled" or "outlined"
 *
 * A button with type "submit" is styled as "filled primary". Put several buttons in a {@link tbar} with the main action
 * on the right, after "->".
 *
 * @link https://goui.io/#buttons Examples
 *
 * @example
 *
 * ```typescript
 * btn({
 *   icon: "star",
 *   text: "Test 1",
 *   handler: (e) => alert("Hi!")
 * });
 *
 * tbar({},
 *   btn({text: "Delete", handler: () => {}}),
 *   "->",
 *   btn({cls: "filled primary", text: "Send", handler: () => {}})
 * );
 * ```
 *
 */
export class Button<EventMap extends ButtonEventMap= ButtonEventMap> extends Component<EventMap, HTMLButtonElement> {

	private _iconEl?: HTMLElement;
	private _textEl?: HTMLElement;

	protected baseCls = "goui-button";

	/**
	 * If set a handler will be generated with router.goto(this.route);
	 */
	public route?: string;

	/**
	 * Function to be executed on click (added to el.onclick)
	 *
	 * The handler only fires on the primary mouse button and when the button is duoble clicked it will
	 * only fire once!
	 */
	public handler?: (button: Button, ev?: MouseEvent) => any;

	private _menu?: Menu;

	private _icon?: MaterialIcon | "";

	private _text?: string;

	/**
	 * Turn on if you want this button to be clickable fast.
	 * We disable this by default because some users tend to double click on all buttons and we don't
	 * want to double submit.
	 */
	public allowFastClick = false;

	constructor() {
		super("button");
		this.type = "button";

		let added = false;
		this.on("added", (ev) => {
			if(!added && ev.parent instanceof Menu) {
				this.el.addEventListener("mouseenter", this.onMenuMouseEnter.bind(this));
				added = true;
			}
		})
	}


	/**
	 * Button type. "button" or "submit", defaults to "button".
	 */
	set type(type: ButtonType) {
		this.el.type = type;
	}

	get type() {
		return this.el.type as ButtonType;
	}


	protected internalRender() {

		const el = super.internalRender();

		if (this.route != undefined) {
			if (this.handler) {
				throw "You can't set both handler and route on a button";
			}

			this.handler = () => {
				router.goto(this.route!);
			}
		}

		// The first menu of a button will expand on click, sub menus will show on hover and are hidden with css.
		// Before I made this without JS with the :focus-within selector but that didn't work in Safari because it
		// doesn't focus buttons on click.
		// First menu is rendered directly in body so it's positioned absolute on the page and there's no need for overflow
		// visible in windows. Sub menu's are rendered inside the parent menu button.
		if (this.menu) {
			this.menu.hide();
		}

		el.addEventListener("click", (ev) => {

			// toggle menu if present
			if(this._menu ) {
				if(!this._menu.parentMenu || !this._menu.parentMenu.hidden) {
					this._menu.hidden = !this._menu.hidden;
				}
			}
			// check detail for being the first click. We don't want double clicks to call the handler twice.
			// the detail property contains the click count. When spacebar is used it will be 0
			// Michael had problems with e.detail < 2 but we don't remember why. Discuss when we run into this.
			if (this.handler && ev.button == 0 && (this.allowFastClick || ev.detail < 2)) {
				this.handler.call(this, this, ev);
			}

			this.fire("click", {ev});
		});

		return el;
	}


	private onMenuMouseEnter() {
		// open submenu's or toolbar menu's when one menu is already opened by a click
		if(this._menu && this._menu.hidden && (this._menu.parentMenu instanceof Menu || (this._menu.parentMenu && this._menu.parentMenu.openedMenu))) {
			// this._menu!.alignTo = this.el;
			this._menu.show();
		}
		if(!this._menu && this.parent instanceof Menu) {
			this.parent.openedMenu?.close(false);
		}
	}
	/**
	 * Add menu to this button
	 */
	set menu(menu: Menu | undefined) {
		if (menu) {
			menu.parent = this;
			menu.removeOnClose = false;
			menu.isDropdown = true;
			if(!menu.alignTo) {
				menu.alignTo = this.el;
			}

			this.el.classList.add("has-menu");

			menu.on("show", ({target}) => {
				this.el.classList.add("menu-open");
			});

			menu.on("hide", ({target}) => {
				this.el.classList.remove("menu-open");
			})
		} else {
			this.el.classList.remove("has-menu");
		}

		this._menu = menu;
	}

	public get menu() {
		return this._menu;
	}

	public cascade(fn: (comp: Component) => (boolean | void)) {
		super.cascade(fn);

		if(this.menu && fn(this.menu) !== false) {
			this.menu.cascade(fn);
		}

	}

	protected internalRemove() {
		if (this.menu) {
			this.menu.remove();
		}
		super.internalRemove();
	}


	/**
	 * Button text
	 *
	 * Set's the button text and adds a "text" css class
	 *
	 * This overrides the "html" property. Use html if you want something custom.
	 */
	set text(text: string) {

		this._text = text;
		if (text) {
			this.el.classList.add("with-text");
		} else {
			this.el.classList.remove("with-text");
		}

		this.textEl!.innerText = text + "";
	}

	get text() {
		return this._text == undefined ? "" : this._text;
	}

	/**
	 * Set's the button icon and adds an "icon" css class
	 */
	set icon(icon: MaterialIcon | "" | undefined) {
		this._icon = icon;

		// "more" icons already suggest a menu, so they get no caret (see _menu.scss)
		this.el.classList.toggle("more-icon", icon === "more_vert" || icon === "more_horiz" || icon === "apps");

		if (this._icon != undefined || this._iconCls != undefined) {
			this.el.classList.add("with-icon");
			this.iconEl!.innerText = this._icon!;
		} else {
			this.el.classList.remove("with-icon");
			if(this._iconEl) {
				this._iconEl.remove();
				this._iconEl = undefined;
			}
		}
	}

	private _iconCls:string|undefined;
	get iconCls() {
		return this._iconCls;
	}

	/**
	 * Sets the button icon and adds the given css classes
	 */
	set iconCls(iconCls: string | undefined) {
		this._iconCls = iconCls;

		if (this._icon != undefined || this._iconCls != undefined) {
			this.el.classList.add("with-icon");
		} else {
			this.el.classList.remove("with-icon");
		}

		if(iconCls) {
			this.iconEl!.className = iconCls + " icon";
		} else{
			this.iconEl!.className = "icon";
		}
	}

	/**
	 * The button icon.
	 */
	get icon() {
		return this._icon;
	}


	private get iconEl() {
		if (!this._iconEl) {
			this._iconEl = document.createElement("i");
			this._iconEl.classList.add("icon");
			if (this._textEl) {
				this.el.insertBefore(this._iconEl, this._textEl);
			} else {
				this.el.appendChild(this._iconEl);
			}
		}
		return this._iconEl;
	}

	private get textEl() {
		if (!this._textEl) {
			this._textEl = document.createElement("span");
			this._textEl.classList.add("text");
			this.el.appendChild(this._textEl);
		}
		return this._textEl;
	}
}
/**
 * Shorthand function to create {@link Button}
 *
 * @link @link https://goui.io/#buttons Examples
 *
 * @param config
 */
export const btn = (config?: Config<Button>) => createComponent(new Button(), config);

/**
 * A floating action button: the main action of a view, like "New message", as a round button at the bottom right of
 * the nearest positioned container. Give the container `position: relative` (or another position) and add the button
 * as its last item. Only shown on small devices (class "for-small-device"), unless cls is given: cls replaces that
 * class, so `cls: ""` shows it everywhere.
 *
 * ```
 * comp({cls: "vbox"}, list, fab({icon: "edit", title: t("New message"), handler: () => compose()}))
 * ```
 *
 * @link https://m3.material.io/components/floating-action-button
 * @param config With an icon, and a title for screen readers and the tooltip
 */
export const fab = (config?: Config<Button>) => createComponent(new Button(), {
	...config,
	cls: "fab filled primary " + (config?.cls ?? "for-small-device")
});

