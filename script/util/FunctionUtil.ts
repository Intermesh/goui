/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */
type Func = ((...args: any[]) => any);

/**
 * Buffer or delay a function
 * @category Utility
 *
 */
export class BufferedFunction<F extends (...args: any) => any> {
	private id: any;

	/**
	 * Constructor
	 * @param delay Delay to execute function
	 * @param fn Function to buffer
	 */
	constructor(readonly delay: number, readonly fn: F) {
		this.delay = delay;
		this.fn = fn;
	}

	/**
	 * Bugger the function with the delay set on this class
	 *
	 * @param args
	 * @param scope
	 */
	buffer(args: any[] = [], scope:any) : Promise<ReturnType<F>> {
		return new Promise(resolve => {
			this.cancel();
			this.id = setTimeout(() => {
				this.cancel();
				resolve(this.fn.apply(scope, args));
			}, this.delay);
		})
	}

	/**
	 * Cancel the function call
	 */
	cancel() {
		if (this.id) {
			clearTimeout(this.id);
			this.id = undefined;
		}
	}

	/**
	 * Check if it's still pending for execution
	 */
	pending() {
		return this.id !== undefined;
	}
}

/**
 * Function returned by {@link FunctionUtil.throttle}
 *
 * @category Utility
 */
export interface ThrottledFunction<F extends Func> {
	(...args: Parameters<F>): void;

	/**
	 * Run the pending call now, if there is one
	 */
	flush(): void;

	/**
	 * Drop the pending call
	 */
	cancel(): void;

	/**
	 * Check if a call is waiting to run
	 */
	pending(): boolean;
}

/**
 * Function utilities
 *
 * @category Utility
 */
export class FunctionUtil {

	/**
	 * Buffer the function with this number of milliseconds.
	 * When the function is called multiple times within the delay period only the last call will execute.
	 *
	 * @param delay
	 * @param fn
	 */
	public static buffer<F extends (...args: any) => any>(delay: number, fn: F) {
		const bf = new BufferedFunction<F>(delay, fn);
		return function(this:any, ...args: Parameters<F>) {
			return bf.buffer(args, this);
		};
	}

	/**
	 * Run the function after calls stop for `delay` milliseconds, but at least once every `maxWait` milliseconds
	 * while calls keep coming.
	 *
	 * Unlike {@link buffer()}, a stream of calls without a pause, like typing, still runs the function regularly.
	 * The function runs with the arguments of the last call.
	 *
	 * @example
	 * ```
	 * const save = FunctionUtil.throttle(1000, 5000, () => saveDraft());
	 * el.addEventListener("input", () => save());
	 * window.addEventListener("pagehide", () => save.flush());
	 * ```
	 *
	 * @param delay Milliseconds without calls before the function runs
	 * @param maxWait Maximum milliseconds between the first call and the run
	 * @param fn Function to throttle
	 */
	public static throttle<F extends Func>(delay: number, maxWait: number, fn: F): ThrottledFunction<F> {
		let timer: ReturnType<typeof setTimeout> | undefined,
			maxTimer: ReturnType<typeof setTimeout> | undefined,
			lastArgs: Parameters<F> | undefined,
			lastScope: any;

		const clear = () => {
			clearTimeout(timer);
			clearTimeout(maxTimer);
			timer = maxTimer = undefined;
		};

		const run = () => {
			clear();
			if (!lastArgs) {
				return;
			}
			const args = lastArgs, scope = lastScope;
			lastArgs = lastScope = undefined;
			fn.apply(scope, args);
		};

		const throttled = function (this: any, ...args: Parameters<F>) {
			lastArgs = args;
			lastScope = this;
			clearTimeout(timer);
			timer = setTimeout(run, delay);
			if (maxTimer === undefined) {
				maxTimer = setTimeout(run, maxWait);
			}
		} as ThrottledFunction<F>;

		throttled.flush = run;
		throttled.cancel = () => {
			lastArgs = lastScope = undefined;
			clear();
		};
		throttled.pending = () => lastArgs !== undefined;

		return throttled;
	}

	/**
	 *
	 * Delay function execution
	 *
	 * @param delay
	 * @param fn
	 */
	public static delay<F extends (...args: any) => any>(delay: number, fn: F) {
		return function(this:any, ...args: any[]) {
			const bf = new BufferedFunction<F>(delay, fn);
			return bf.buffer(args, this);
		};
	}

	/**
	 * Execute on the next repaint
	 *
	 * The onRepaint method tells the browser that you wish to perform an animation and requests
	 * that the browser calls a specified function to update an animation before the next repaint.
	 *
	 * @link https://developer.mozilla.org/en-US/docs/Web/API/window/requestAnimationFrame
	 * @param fn
	 */
	public static onRepaint<F extends (...args: any) => any>(fn: F)  {

		let frame = -1;

		return function(this:any, ...args: Parameters<F>) :Promise<ReturnType<F>> {
			if (frame > -1) {
				cancelAnimationFrame(frame);
			}

			return new Promise(resolve => {
				frame = window.requestAnimationFrame(() => {
					resolve(fn.apply(this, args));
				});
			});
		}
	}


	/**
	 * Will combine the given functions into one.
	 *
	 * The newFn function will be called with the return value of origFn function + the parameters of origFn
	 * and function will return the value of newFn
	 *
	 * @param origFn
	 * @param newFn
	 *
	 * @example
	 * ```
	 * function test(a:number, b:string) : string {
	 * 	return b;
	 * }
	 *
	 * FunctionUtil.createSequence(test, function(r, a, b) {
	 * 	return r + "b";
	 * })
	 * ```
	 *
	 */
	public static createSequence<F extends Func>(origFn: F, newFn: (retVal: ReturnType<F>, ...args: Parameters<F>) => unknown): F {
		return function (this: unknown, ...args: Parameters<F>) {
			const r = origFn.apply(this, args);
			return newFn.call(this, r as ReturnType<F>, ...args);
		} as F
	}

	/**
	 * Create a combined function of an orignal and new function. The new function will be called
	 * before the original,
	 *
	 * @param origFn
	 * @param newFn
	 *
	 * @example
	 * ```
	 * export function playgroundTableOverride() {
	 * 	PlaygroundTable.prototype.render = FunctionUtil.createInterceptor(
	 * 		PlaygroundTable.prototype.render,
	 * 		function(this:PlaygroundTable) {
	 * 			this.el.classList.add("cls-added-by-override");
	 * 		}
	 * 	)
	 * }
	 * ```
	 */
	public static createInterceptor<F extends Func>(origFn: F, newFn: (...args: Parameters<F>) => unknown): F {
		return function (this: unknown, ...args: Parameters<F>) {
			newFn.apply(this, args);
			return origFn.apply(this, args);
		} as F
	}
}
