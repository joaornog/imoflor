import { renderComponent } from '@/shared/components/ui/data-table';
import DataTableCheckbox from '@/shared/components/ui/data-table/data-table-checkbox.svelte';
import type { CellContext, Column, ColumnDef, RowData } from '@tanstack/table-core';
import DataTableColumnHeader from './data-table-column-header.svelte';

declare module '@tanstack/table-core' {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	interface ColumnMeta<TData extends RowData, TValue> {
		/** Name shown in the column header and in the column menus. */
		label?: string;
	}
}

export const SELECT_COLUMN_ID = 'select';
export const ACTIONS_COLUMN_ID = 'actions';

// Their own minimum too, or the table's default minimum would widen them.
const EDGE_COLUMN_WIDTH = 48;

export function getColumnLabel<TData>(column: Column<TData, unknown>) {
	return column.columnDef.meta?.label ?? column.id;
}

/** A data column with the standard header. `size` is its starting width in pixels; without it, it fits its content. */
export function dataColumn<TData>(
	accessorKey: keyof TData & string,
	label: string,
	{ cell, size }: { cell?: (context: CellContext<TData, unknown>) => unknown; size?: number } = {}
): ColumnDef<TData> {
	return {
		accessorKey,
		meta: { label },
		header: ({ column }) => renderComponent(DataTableColumnHeader<TData>, { column }),
		...(cell && { cell }),
		...(size && { size }),
	};
}

/** The row selection checkboxes. */
export function selectColumn<TData>(): ColumnDef<TData> {
	return {
		id: SELECT_COLUMN_ID,
		size: EDGE_COLUMN_WIDTH,
		minSize: EDGE_COLUMN_WIDTH,
		header: ({ table }) =>
			renderComponent(DataTableCheckbox, {
				checked: table.getIsAllPageRowsSelected(),
				indeterminate: table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected(),
				onCheckedChange: (value) => table.toggleAllPageRowsSelected(!!value),
				'aria-label': 'Select all',
			}),
		cell: ({ row }) =>
			renderComponent(DataTableCheckbox, {
				checked: row.getIsSelected(),
				onCheckedChange: (value) => row.toggleSelected(!!value),
				'aria-label': 'Select row',
			}),
		enableSorting: false,
		enableHiding: false,
	};
}

/** The per-row actions menu. */
export function actionsColumn<TData>(
	cell: (context: CellContext<TData, unknown>) => unknown
): ColumnDef<TData> {
	return {
		id: ACTIONS_COLUMN_ID,
		size: EDGE_COLUMN_WIDTH,
		minSize: EDGE_COLUMN_WIDTH,
		header: '',
		cell,
	};
}
