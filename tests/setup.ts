/**
 * Browser globals that jsdom has but jsdom-global doesn't expose
 */
for (const name of ["Option", "Window"]) {
	(globalThis as any)[name] ??= (window as any)[name];
}

/**
 * jsdom has no localStorage on about:blank (an opaque origin), so give the tests an in-memory one
 */
if (!("localStorage" in globalThis)) {
	const items = new Map<string, string>();
	(globalThis as any).localStorage = {
		get length() { return items.size; },
		key: (i: number) => [...items.keys()][i] ?? null,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => { items.set(key, String(value)); },
		removeItem: (key: string) => { items.delete(key); },
		clear: () => { items.clear(); }
	} satisfies Storage;
}

/**
 * jsdom has no layout, so a ResizeObserver that never reports a change
 */
(globalThis as any).ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
};
