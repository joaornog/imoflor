export const PersistedStateKey = {
	TenantTableSorting: 'tenant-table:sorting',
	TenantTableColumnPinning: 'tenant-table:column-pinning',
};

/** Prefixes for the column settings saved by each `DataTable`. */
export const PersistedTableKey = {
	Tenant: 'tenant-table',
} as const;

export type PersistedTableKeyValue = (typeof PersistedTableKey)[keyof typeof PersistedTableKey];

type PersistedStateKeyValue = (typeof PersistedStateKey)[keyof typeof PersistedStateKey];

export function persistedState<T>(key: PersistedStateKeyValue, initial: T) {
	function read(): T {
		try {
			const item = localStorage.getItem(key);
			return item !== null ? (JSON.parse(item) as T) : initial;
		} catch {
			return initial;
		}
	}

	let value = $state<T>(read());

	return {
		get current() {
			return value;
		},
		// Only saved when set, so that `initial` applies until the user changes something.
		set current(v: T) {
			value = v;
			localStorage.setItem(key, JSON.stringify(v));
		},
		reset() {
			value = initial;
			localStorage.removeItem(key);
		},
	};
}
