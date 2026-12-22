/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */

import {comp, Component, createComponent} from "./Component.js";
import {tbar, Toolbar} from "./Toolbar.js";
import {btn} from "./Button.js";
import {DragData, draggable, DraggableComponent, DraggableComponentEventMap} from "./DraggableComponent.js";
import {Config} from "./Observable.js";
import {root} from "./Root.js";
import {FunctionUtil} from "../util/FunctionUtil.js";
import {fieldset} from "./form/Fieldset.js";
import {textfield, TextFieldType} from "./form/TextField.js";
import {t} from "../Translate.js";
import {browser, DateTime} from "../util/index.js";
import {form} from "./form/index.js";


interface PromptConfig {
	/**
	 * The input label
	 */
	inputLabel: string,

	/**
	 * An optional default value for the input field
	 */
	defaultValue?: string
	/**
	 * The title for the dialog. Defaults to "Please enter".
	 */
	title?: string
	/**
	 * A text to inform the user that will be placed above the input field
	 */
	text?: string

	/**
	 * The input field type
	 */
	fieldType?: TextFieldType
}

/**
 * @inheritDoc
 */
export interface WindowEventMap extends DraggableComponentEventMap {
	/**
	 * Fires when the window is closed
	 */
	close: {
		/**
		 * Indicates whether an action or event is performed or initiated by a user.
		 * This boolean variable is typically set to `true` if the user is responsible for the action,
		 * otherwise it is set to `false`.
		 */
		byUser: boolean
	}

	/**
	 * Fires before closing window
	 * return false to cancel close
	 */
	beforeclose: {
		/**
		 * Indicates whether an action or event is performed or initiated by a user.
		 * This boolean variable is typically set to `true` if the user is responsible for the action,
		 * otherwise it is set to `false`.
		 */
		byUser: boolean
	}

	/**
	 * Fires when the window is maximized
	 */
	maximize: {}

	/**
	 * Fires when the window is restored after being maximized
	 */
	unmaximize: {}
}

/**
 * Represents a configurable and interactive window component. The `Window` class extends `DraggableComponent` and
 * provides functionalities such as maximizing, resizing, collapsing, and modal behavior.
 *
 * @template EventMap Type used for the event map for this class.
 *
 * @link https://goui.io/#window Example
 */
export class Window<EventMap extends WindowEventMap = WindowEventMap> extends DraggableComponent<EventMap> {

	constructor() {
		super();
		this.width = 400;
		this.hidden = true;
	}

	protected baseCls = "goui-window"

	/**
	 * Maximize the window
	 */
	public maximized = browser.isMobile()

	/**
	 * On a small device, like a phone, show the window as a sheet at the bottom of the screen instead of full screen. For
	 * short dialogs, like {@link confirm} and {@link alert}: the buttons are within reach of the thumb. A tap next to the
	 * sheet closes it, like on a phone. On a larger screen it is an ordinary window.
	 */
	public sheet = false;

	/**
	 * Enable tool to maximize window
	 */
	public maximizable = false

	/**
	 * Enable resizing on window edges and corners
	 */
	public resizable = false;

	/**
	 * Enable tool to close window
	 */
	public closable = true

	/**
	 * Enable tool to collapse window
	 */
	public collapsible = false

	/**
	 * Make the window modal so the user can only interact with this window.
	 */
	public modal = false;

	/**
	 * Render a header with title and controls
	 */
	public header = true;

	private titleCmp!: Component;
	private headerCmp!: Toolbar;
	private modalOverlay: Component | undefined;

	/**
	 * Return focus to element focussed before opening it when closing the window
	 * @private
	 */
	private focussedBeforeOpen?: Element;

	private _itemContainerEl?: HTMLElement;

	protected get itemContainerEl() {
		if(!this._itemContainerEl) {
			this._itemContainerEl = document.createElement("div");
			this._itemContainerEl.classList.add("item-container");
		}
		return this._itemContainerEl;
	}

	// /**
	//  * Focus first item if possible.
	//  * @param o
	//  */
	// public focus(o?: FocusOptions) {
	//
	// 	const first = this.items.first();
	// 	if(first) {
	// 		return first.focus(o);
	// 	} else {
	// 		return super.focus(o);
	// 	}
	// }

	private initMaximizeTool() {
		const maximizeBtn = btn({
			icon: "fullscreen",
			title: t("Maximize"),
			handler: () => {
				this.isMaximized() ? this.unmaximize() : this.maximize();
			}
		});


		this.on('maximize', () => {
			maximizeBtn.icon = "fullscreen_exit";
			maximizeBtn.title = t("Restore");
		});

		this.on('unmaximize', () => {
			maximizeBtn.icon = "fullscreen";
			maximizeBtn.title = t("Maximize");
		});

		return maximizeBtn;

	}

	private _title!:string
	set title(title: string) {
		if(this.titleCmp) {
			this.titleCmp.text = title;
		}
		this._title = title;
	}

	get title() {
		return this._title;
	}

	protected getDragHandle() {
		return this.getHeader().el;
	}

	public getHeader() {
		if (!this.headerCmp) {
			this.headerCmp = this.createHeader();
		}

		this.headerCmp.parent = this;

		return this.headerCmp;
	}

	protected createHeader() {
		const header = tbar({
				cls: "header"
			},

			this.titleCmp = comp({
				tagName: "h3",
				text: this.title ?? ""
			}),

			'->'
		);

		if (this.collapsible && !browser.isMobile()) {
			header.items.add(btn({
				cls: "collapse-btn",
				icon: "", // set empty so 'collapsed class can set it class can set it
				handler: () => {
					this.collapsed = !this.collapsed;
				}
			}));
		}

		if (this.maximizable && !browser.isMobile()) {
			header.items.add(this.initMaximizeTool());
		}

		if (this.closable) {
			header.items.add(btn({
				icon: "close",
				handler: () => {
					this.internalClose(true);
				}
			}));
		}
		return header;
	}

	public set collapsed(collapsed) {
		this.el.classList.toggle("collapsed", collapsed);
	}

	public get collapsed() {
		return this.el.classList.contains("collapsed");
	}

	private resizeHandlePadder?: HTMLDivElement;

	protected internalRender() {


		// we need a wrapper el that has padding so the handles can be outside the window. The inner el needs overflow
		// hidden to have a border radius.
		this.resizeHandlePadder = document.createElement("div");
		this.resizeHandlePadder.classList.add("resize-handle-padder");
		this.el.appendChild(this.resizeHandlePadder);

		// header does not belong to the items and is rendered first.
		if(this.header) {
			const header = this.getHeader();
			header.render(this.resizeHandlePadder);
		}

		this.resizeHandlePadder.appendChild(this.itemContainerEl);

		// a sheet takes the bottom of a small screen instead
		if (this.maximized && !this.sheet) {
			this.maximize();
		}

		const el = super.internalRender();

		if (this.sheet) {
			el.classList.add("sheet");
		}

		this.on("drop", () => {
			this.saveState();
		});

		el.setAttribute('tabindex', "-1");

		if(this.closable) {
			//remove window on escape
			this.el!.addEventListener('keydown', (e: KeyboardEvent) => {
				if (e.key == "Escape") {
					this.internalClose(true);
				}
			});
		}

		if (this.resizable) {
			this.initResizable();
		}

		if (this.modal) {
			el.classList.add("modal");
		}

		return el;
	}

	private resizeWidth(dragData:DragData,  invert = false) {
		const offset = (dragData.x - dragData.startX) * (invert ? -1 : 1);

		this.width = dragData.data.startWidth + Window.pxToRem(offset);

		if(invert) {
			this.el.style.left = (dragData.data.startLeft - offset) + "px";
		}
	}

	private resizeHeight(dragData:DragData, invert = false) {
		const offset = (dragData.y - dragData.startY) * (invert ? -1 : 1);
		this.height = dragData.data.startHeight + Window.pxToRem(offset);
		if(invert) {
			this.el.style.top = (dragData.data.startTop - offset) + "px";
		}
	}

	private initResizable() {

		const drop =  FunctionUtil.buffer(200, () => {
				void this.saveState();
		}),
		dragstart = ({dragData}:{dragData:DragData}) => {
			dragData.data.startWidth = this.width;
			dragData.data.startHeight = this.height;
			dragData.data.startLeft = parseFloat(this.el.style.left);
			dragData.data.startTop = parseFloat(this.el.style.top);
		},
		dragHandles = {
			right: ({dragData}: { dragData: DragData }) => this.resizeWidth(dragData),
			left: ({dragData}: { dragData: DragData }) => this.resizeWidth(dragData, true),
			bottom: ( {dragData}: { dragData: DragData }) => this.resizeHeight(dragData),
			top: ({dragData}: { dragData: DragData }) => this.resizeHeight(dragData, true),
			bottomright: ( {dragData}: { dragData: DragData }) => {
				this.resizeWidth(dragData);
				this.resizeHeight(dragData);
			},
			bottomleft: ({dragData}: { dragData: DragData }) => {
				this.resizeWidth(dragData, true);
				this.resizeHeight(dragData);
			},
			topright: ({dragData}: { dragData: DragData }) => {
				this.resizeWidth(dragData);
				this.resizeHeight(dragData, true);
			},
			topleft: ( {dragData}: { dragData: DragData }) => {
				this.resizeWidth(dragData, true);
				this.resizeHeight(dragData, true);
			}
		};


		for(const name in dragHandles) {
			draggable({
				cls: "resizer " + name,
				setPosition: false,
				listeners: {
					dragstart,
					drag: dragHandles[name as keyof typeof dragHandles],drop}
			}).render(this.el);
		}
	}

	protected buildState() {
		if (this.isMaximized()) {
			const s = this.getState();
			s.maximized = true;
			return s;
		} else {
			return {
				width: this.width,
				height: this.height,
				left: this.el.offsetLeft,
				top: this.el.offsetTop
			};
		}
	}

	protected restoreState(s: Record<string, any>) {
		if (s.width)
			this.width = s.width;
		if (s.height)
			this.height = s.height;

		if (s.top != undefined) {
			this.el.style.top = s.top + "px";

			if (s.left != undefined) {
				this.el.style.left = s.left + "px";
			}
		} else {
			this.center();
		}

		if (s.maximized) {
			this.maximized = true;
		}
	}

	/**
	 * Open the window by rendering it into the DOM body element
	 * Use show()
	 * @deprecated
	 */
	public open() {
		return this.show();
	}

	protected internalSetHidden(hidden: boolean) {

		// has to be shown before center() otherwise it can't calculate it's width and height
		super.internalSetHidden(hidden);

		if(!hidden) {

			this.focussedBeforeOpen = document.activeElement || undefined;

			if (!this.rendered) {

				root.items.add(this);

				if (this.modal) {
					this.modalOverlay = this.createModalOverlay();
					this.disableBodyScroll();
					this.modalOverlay.show();
				}

				if (!this.hasState()) {
					this.shrinkToFit();
					this.center();
				}
				// debugger;
				this.constrainTo(window);
			}
			this.focus();
		} else {
			if(this.modalOverlay) {
				this.modalOverlay.hide();
			}
		}
	}

	protected createModalOverlayCls() {
		return "goui-window-modal-overlay goui-fade-in goui-fade-out";
	}
	/**
	 * Creates the modal overlay behind the window to prevent user interaction
	 *
	 * @protected
	 */
	protected createModalOverlay() {
		const modalOverlay = comp({
			cls: this.createModalOverlayCls(),
			hidden: true
		});

		modalOverlay.el.style.zIndex = (parseInt(getComputedStyle(this.el).zIndex)).toString()

		root.items.insert(-1, modalOverlay);

		modalOverlay.el.addEventListener("click", () => {
			if (this.isSheet()) {
				// like on a phone, a tap next to the sheet closes it
				this.internalClose(true);
			} else {
				this.focus();
			}
		});

		return modalOverlay;
	}

	protected internalRemove() {
		if (this.focussedBeforeOpen instanceof HTMLElement) {
			this.focussedBeforeOpen.focus();
		}

		if (this.modalOverlay) {
			this.enableBodyScroll();
			this.modalOverlay.remove();
		}
		this.headerCmp.remove();

		super.internalRemove();
	}

	private shrinkToFit() {
		if (this.el.offsetHeight > window.innerHeight) {
			this.el.style.height = window.innerHeight * .9 + "px";
		}

		if (this.el.offsetWidth > window.innerWidth) {
			this.el.style.width = window.innerWidth * .9 + "px";
		}
	}

	private disableBodyScroll() {
		// When the modal is shown, we want a fixed body
		if (window.getComputedStyle(document.body).overflow != "hidden") {
			document.body.style.top = `-${window.scrollY}px`;
			document.body.style.position = 'fixed';
		}
	}

	private enableBodyScroll() {
		// When the modal is hidden...
		const scrollY = document.body.style.top, scrollTo = parseInt(scrollY || '0') * -1;

		document.body.style.position = '';
		document.body.style.top = '';
		document.documentElement.style.scrollBehavior = "auto";
		window.scrollTo({
			top: scrollTo,
			behavior: "auto"
		});
		document.documentElement.style.scrollBehavior = "";
	}
		/**
	 * Close the window by removing it
	 */
	public close() {
		this.internalClose();
	}

	protected internalClose(byUser = false) {
		if (this.fire("beforeclose", {byUser}) === false) {
			return;
		}
		this.remove();
		this.fire("close", {byUser});
	}

	/**
	 * Center the window in the screen
	 */
	public center() {
		this.el.style.top = (((window.innerHeight - this.el.offsetHeight) / 2)) + "px";
		this.el.style.left = (((window.innerWidth - this.el.offsetWidth) / 2)) + "px";

		return this;
	}

	/**
	 * True when the window shows as a sheet at the bottom of the screen: {@link sheet} is on and the device is small
	 */
	public isSheet() {
		return this.sheet && browser.isSmallDevice();
	}

	/**
	 * Returns true if the window is maximized
	 */
	public isMaximized() {
		return this.el.classList.contains("maximized");
	}

	/**
	 * Grow window to the maximum of the viewport
	 */
	public maximize() {

		this.collapsed = false;
		this.el.classList.add('maximized');

		this.fire("maximize", {});

		return this;
	}

	/**
	 * Make the window smaller than the viewport
	 */
	public unmaximize() {
		this.el.classList.remove('maximized');

		this.fire("unmaximize", {});

		return this;
	}


	/**
	 * Display an error message
	 *
	 * The message is shown as text, so it can have names and other input of users in it. Line breaks are kept.
	 *
	 * @param msg - The error message to be displayed: a text, a JavaScript error or a JMAP error
	 * @return Promise<void> - A promise that resolves when the alert window is closed
	 */
	public static error(msg:any) {

		console.error(msg);

		msg = this.prepareErrorMessage(msg);

		return Window.showMessage(t("Error") + " - " + (new DateTime).format("Y-m-d H:i:s"), "error",
			comp({tagName: "i", cls: "icon", text: "error"}),
			comp({cls: "text", text: msg})
		);
	}


	public static prepareErrorMessage(msg:any):string {
		if(typeof msg != "string") {

			if(msg.type == "invalidProperties") {
				for(const propertyName in msg.validationErrors) {
					msg = (msg.validationErrors[propertyName].description);
					break;
				}
			} else {
				// Javascript errors have message and JMAP errors have description. JMAP Request level errors have a detail prop
				msg = msg.message ?? msg.description ?? msg.detail;
			}
		}

		if(typeof msg != "string") {
			msg = t("Sorry, an unknown error occurred")
		}

		return msg;
	}

	/**
	 * Show modal alert window
	 *
	 * The message is shown as text, so it can have names and other input of users in it. Line breaks are kept.
	 *
	 * @param text - The alert message or an object with a 'message' property
	 * @param [title="Alert"] - The title of the alert window
	 * @param cls Window CSS class to add
	 * @return Promise<void> - A promise that resolves when the alert window is closed
	 */
	public static alert(text: any, title: string = t("Alert"), cls?: string): Promise<void> {

		if (text && text.message) {
			console.error(text);
			text = text.message;
		}

		return Window.showMessage(title, cls, comp({text: text === undefined || text === null ? "" : text + ""}));
	}

	/**
	 * Show modal window with an "Ok" button
	 */
	private static showMessage(title: string, cls: string | undefined, ...body: Component[]): Promise<void> {
		return new Promise((resolve) => {
			const w = win({
				cls: "alert " + (cls ?? ""),
				width: 600,
				modal: true,
				sheet: true,
				title: title,
				listeners: {
					focus: ({target}) => {
						target.findChild("ok")!.focus();
					},
					close: () => {
						resolve();
					}
				}
			},
				comp({
					flex: 1,
					cls: "body scroll"
				}, ...body),

				tbar({},
					'->',
					btn({
						itemId: "ok",
						text: t("Ok"),
						cls: "filled primary",
						handler: () => {
							w.close();
						}
					})
				)
			);
			w.show();
		});
	}


	/**
	 * Displays a prompt dialog to the user with configurable options such as title, input field type, default value, and additional text.
	 *
	 * @param {PromptConfig} cfg - The configuration object for the prompt dialog. Contains the following properties:
	 *   - `title` {string}: The title of the prompt dialog. Defaults to "Please enter".
	 *   - `text` {string}: Optional descriptive text to display above the input field, not HTML. Defaults to an empty string.
	 *   - `defaultValue` {string}: The default value for the input field. Defaults to an empty string.
	 *   - `fieldType` {string}: The type of the input field (e.g., "text", "password"). Defaults to "text".
	 *   - `inputLabel` {string}: The label for the input field.
	 *
	 * @return {Promise<string | undefined>} A promise that resolves to the user's input as a string if confirmed, or `undefined` if the dialog is closed without confirmation.
	 */
	public static prompt(cfg: PromptConfig): Promise<string | undefined> {
		cfg.title ??= t("Please enter");
		cfg.text ??= "";
		cfg.defaultValue ??= "";
		cfg.fieldType ??= "text";

		return new Promise((resolve, reject) => {
			const txt = textfield({
				label: cfg.inputLabel,
				type: cfg.fieldType,
				name: "input",
				required: true,
				value: cfg.defaultValue
			}), w = win({
				width: 600,
				modal: true,
				title: cfg.title,
				listeners: {
					focus: () => { w.items.get(0)!.focus(); },
					close: e => { if(e.byUser) resolve(undefined); }
				}
			},
				form({
					cls: "vbox fit",
					handler: () => {
						resolve(txt.value);
						w.close();
					}
				},
					fieldset({flex: 1},
						comp({tagName: "p", text: cfg.text, hidden: !cfg.text}),
						txt
					),
					tbar({},
						'->',
						btn({text: "Ok", type: "submit"})
					)
				)
			)
			w.show();
		})
	}

	/**
	 * Asks the user for confirmation.
	 *
	 * The question is shown as text, so it can have names and other input of users in it. Line breaks are kept.
	 *
	 * @param {string} text - The text to display in the confirmation dialog.
	 * @param {string} [title=t("Please confirm")] - The title of the confirmation dialog.
	 * @return {Promise<boolean>} - A promise that resolves to `true` if the user confirms, or `false` if the user cancels.
	 */
	public static confirm(text: string, title: string = t("Please confirm")): Promise<boolean> {

		return new Promise((resolve) => {

				const w = win({
						modal: true,
						title: title,
						closable: false,
						sheet: true,
						width: 600,
						listeners: {
							focus: ({target}) => {
								target.findChild("yes")!.focus();
							},
							close: ({byUser}) => {
								// a tap next to the sheet
								if(byUser) {
									resolve(false);
								}
							}
						}
					},

					comp({
						cls: "pad",
						text: text
					}),

					tbar({},
						'->',
						btn({
							itemId: "no",
							text: t("No"),
							handler: () => {
								resolve(false);
								w.close();
							}
						}),

						btn({
							itemId: "yes",
							text: t("Yes"),
							cls: "filled primary",
							handler: () => {
								resolve(true);
								w.close();
							}
						})
					)
				);

			w.show();
		});
	}

}

type WindowConfig = Omit<Config<Window>, "close" | "maximize" | "center" | "dragConstrainTo" | "constrainTo" | "calcConstrainBox">;


/**
 * Shorthand function to create {@link Window}
 *
 * @param config
 * @param items
 */
export const win = (config?: WindowConfig, ...items: Component[]) => createComponent(new Window(), config, items);