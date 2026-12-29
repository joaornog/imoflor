<script lang="ts">
	// TEMPORARY: new version of the tenants table (column visibility, resizing, reordering).
	// Will replace `tenant-table.svelte` once validated.
	import { createSvelteTable, FlexRender } from '@/shared/components/ui/data-table';
	import { Button } from '@/shared/components/ui/button';
	import { Input } from '@/shared/components/ui/input';
	import * as DropdownMenu from '@/shared/components/ui/dropdown-menu';
	import * as Table from '@/shared/components/ui/table';
	import {
		getCoreRowModel,
		getFilteredRowModel,
		getSortedRowModel,
		type Cell,
		type Column,
		type ColumnDef,
		type ColumnOrderState,
		type ColumnPinningState,
		type ColumnSizingState,
		type Header,
		type SortingState,
		type VisibilityState,
	} from '@tanstack/table-core';
	import { Columns3Cog, GripVertical, RotateCcw, Trash2 } from 'lucide-svelte';
	import { persistedState, PersistedStateKey } from '@/shared/persisted-state.svelte';
	import { cn } from '@/shared/utils';
	import type { Tenant } from '../types';
	import { columns } from './tenant-columns';
	import TenantBulkDeleteDialog from './tenant-bulk-delete-dialog.svelte';

	interface Props {
		tenants: Tenant[];
	}

	let { tenants }: Props = $props();

	/** Columns that always stay at the edges: not draggable, resizable or hideable. */
	const FIXED_START = ['select'];
	const FIXED_END = ['actions'];
	const FIXED = new Set([...FIXED_START, ...FIXED_END]);

	const COLUMN_LABELS: Record<string, string> = {
		name: 'Name',
		email: 'Email',
		phone: 'Phone',
	};

	const tableColumns: ColumnDef<Tenant>[] = columns.map((col) => {
		const id = col.id ?? ('accessorKey' in col ? String(col.accessorKey) : undefined);
		return id && FIXED.has(id) ? { ...col, enableResizing: false, enableHiding: false } : col;
	});

	let globalFilter = $state<string>('');
	let rowSelection = $state<Record<string, boolean>>({});
	let openBulkDelete = $state(false);

	const sorting = persistedState<SortingState>(PersistedStateKey.TenantTableSorting, []);
	const columnPinning = persistedState<ColumnPinningState>(
		PersistedStateKey.TenantTableColumnPinning,
		{}
	);
	const columnVisibility = persistedState<VisibilityState>(
		PersistedStateKey.TenantTableColumnVisibility,
		{}
	);
	const columnOrder = persistedState<ColumnOrderState>(
		PersistedStateKey.TenantTableColumnOrder,
		[]
	);
	const columnSizing = persistedState<ColumnSizingState>(
		PersistedStateKey.TenantTableColumnSizing,
		{}
	);

	const table = createSvelteTable({
		get data() {
			return tenants;
		},
		columns: tableColumns,
		defaultColumn: { size: 200, minSize: 80, maxSize: 600 },
		columnResizeMode: 'onChange',
		enableColumnResizing: true,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		onGlobalFilterChange: (value) => (globalFilter = value),
		onRowSelectionChange: (updater) => {
			rowSelection = typeof updater === 'function' ? updater(rowSelection) : updater;
		},
		onSortingChange: (updater) => {
			sorting.current = typeof updater === 'function' ? updater(sorting.current) : updater;
		},
		onColumnPinningChange: (updater) => {
			columnPinning.current =
				typeof updater === 'function' ? updater(columnPinning.current) : updater;
		},
		onColumnVisibilityChange: (updater) => {
			columnVisibility.current =
				typeof updater === 'function' ? updater(columnVisibility.current) : updater;
		},
		onColumnOrderChange: (updater) => {
			columnOrder.current = typeof updater === 'function' ? updater(columnOrder.current) : updater;
		},
		onColumnSizingChange: (updater) => {
			columnSizing.current =
				typeof updater === 'function' ? updater(columnSizing.current) : updater;
		},
		state: {
			get globalFilter() {
				return globalFilter;
			},
			get rowSelection() {
				return rowSelection;
			},
			get sorting() {
				return sorting.current;
			},
			get columnPinning() {
				return columnPinning.current;
			},
			get columnVisibility() {
				return columnVisibility.current;
			},
			get columnOrder() {
				return columnOrder.current;
			},
			get columnSizing() {
				return columnSizing.current;
			},
		},
	});

	const selectedTenantIds = $derived(
		table.getSelectedRowModel().rows.map((row) => row.original.id)
	);

	function getColumnStyle(column: Column<Tenant>) {
		const parts = [`width: ${column.getSize()}px`];
		const pinned = column.getIsPinned();
		if (pinned === 'left') {
			parts.push(`position: sticky; left: ${column.getStart('left')}px; z-index: 1`);
		} else if (pinned === 'right') {
			parts.push(`position: sticky; right: ${column.getAfter('right')}px; z-index: 1`);
		}
		return parts.join('; ');
	}

	function getPinnedClass(column: Column<Tenant>) {
		const pinned = column.getIsPinned();
		if (!pinned) return '';
		return cn(
			'bg-background',
			pinned === 'left' &&
				column.getIsLastColumn('left') &&
				'shadow-[inset_-1px_0_0_var(--border)]',
			pinned === 'right' &&
				column.getIsFirstColumn('right') &&
				'shadow-[inset_1px_0_0_var(--border)]'
		);
	}

	// --- Column reordering (native drag and drop) ---

	type DropSide = 'before' | 'after';

	let draggingId = $state<string | null>(null);
	let dropTarget = $state<{ id: string; side: DropSide } | null>(null);

	function canDrag(column: Column<Tenant>) {
		return !FIXED.has(column.id);
	}

	function canDropOn(column: Column<Tenant>) {
		if (!draggingId || draggingId === column.id || FIXED.has(column.id)) return false;
		// Only reorder within the same region (left-pinned / center / right-pinned).
		return table.getColumn(draggingId)?.getIsPinned() === column.getIsPinned();
	}

	function reorder(ids: string[], sourceId: string, targetId: string, side: DropSide) {
		const next = ids.filter((id) => id !== sourceId);
		const targetIndex = next.indexOf(targetId);
		if (targetIndex === -1) return ids;
		next.splice(side === 'after' ? targetIndex + 1 : targetIndex, 0, sourceId);
		return next;
	}

	function moveColumn(sourceId: string, targetId: string, side: DropSide) {
		const region = table.getColumn(sourceId)?.getIsPinned();

		// Pinned columns are ordered by the pinning state, not by `columnOrder`.
		if (region) {
			const ids = columnPinning.current[region] ?? [];
			columnPinning.current = {
				...columnPinning.current,
				[region]: reorder(ids, sourceId, targetId, side),
			};
			return;
		}

		const allIds = table.getAllLeafColumns().map((c) => c.id);
		const movable = [
			...columnOrder.current.filter((id) => allIds.includes(id) && !FIXED.has(id)),
			...allIds.filter((id) => !columnOrder.current.includes(id) && !FIXED.has(id)),
		];
		columnOrder.current = [
			...FIXED_START,
			...reorder(movable, sourceId, targetId, side),
			...FIXED_END,
		];
	}

	function onDragStart(event: DragEvent, column: Column<Tenant>) {
		draggingId = column.id;
		if (!event.dataTransfer) return;
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', column.id);
		const th = (event.currentTarget as HTMLElement).closest('th');
		if (th) event.dataTransfer.setDragImage(th, 16, th.offsetHeight / 2);
	}

	function onDragOver(event: DragEvent, column: Column<Tenant>) {
		if (!canDropOn(column)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const side: DropSide = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
		if (dropTarget?.id !== column.id || dropTarget.side !== side) {
			dropTarget = { id: column.id, side };
		}
	}

	function onDrop(event: DragEvent, column: Column<Tenant>) {
		event.preventDefault();
		if (draggingId && dropTarget?.id === column.id) {
			moveColumn(draggingId, column.id, dropTarget.side);
		}
		onDragEnd();
	}

	function onDragEnd() {
		draggingId = null;
		dropTarget = null;
	}

	function resetColumns() {
		columnOrder.current = [];
		columnSizing.current = {};
		columnVisibility.current = {};
		columnPinning.current = {};
	}

	// Headers/cells are split so an empty filler column sits between the
	// unpinned and the right-pinned columns, absorbing any spare width.
	function splitRight<T extends { column: Column<Tenant> }>(items: T[]) {
		return {
			main: items.filter((i) => i.column.getIsPinned() !== 'right'),
			right: items.filter((i) => i.column.getIsPinned() === 'right'),
		};
	}
</script>

{#snippet headerCell(header: Header<Tenant, unknown>)}
	{@const column = header.column}
	{@const isDropTarget = dropTarget?.id === column.id}
	<Table.Head
		style={getColumnStyle(column)}
		class={cn(
			'group relative border-r',
			!FIXED.has(column.id) && 'cursor-pointer transition-colors hover:bg-muted/50',
			getPinnedClass(column),
			draggingId === column.id && 'opacity-50',
			isDropTarget && dropTarget?.side === 'before' && 'shadow-[inset_2px_0_0_var(--primary)]',
			isDropTarget && dropTarget?.side === 'after' && 'shadow-[inset_-2px_0_0_var(--primary)]'
		)}
		ondragover={(e) => onDragOver(e, column)}
		ondragleave={() => {
			if (dropTarget?.id === column.id) dropTarget = null;
		}}
		ondrop={(e) => onDrop(e, column)}
	>
		<div class="flex items-center gap-1 overflow-hidden">
			{#if canDrag(column)}
				<span
					role="button"
					tabindex="-1"
					aria-label="Drag to reorder column"
					draggable="true"
					class="-ml-1 shrink-0 cursor-grab text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
					ondragstart={(e) => onDragStart(e, column)}
					ondragend={onDragEnd}
				>
					<GripVertical class="h-4 w-4" />
				</span>
			{/if}
			{#if !header.isPlaceholder}
				<div class="min-w-0 flex-1 truncate">
					<FlexRender content={column.columnDef.header} context={header.getContext()} />
				</div>
			{/if}
		</div>
		{#if column.getCanResize()}
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div
				role="separator"
				aria-orientation="vertical"
				aria-label="Resize column"
				class={cn(
					'absolute top-0 -right-[3px] z-10 h-full w-[6px] cursor-col-resize touch-none select-none',
					'after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:transition-colors',
					'hover:after:bg-primary',
					column.getIsResizing() && 'after:bg-primary'
				)}
				onmousedown={header.getResizeHandler()}
				ontouchstart={header.getResizeHandler()}
				ondblclick={() => column.resetSize()}
			></div>
		{/if}
	</Table.Head>
{/snippet}

{#snippet bodyCell(cell: Cell<Tenant, unknown>)}
	<Table.Cell
		style={getColumnStyle(cell.column)}
		class={cn('overflow-hidden text-ellipsis', getPinnedClass(cell.column))}
	>
		<FlexRender content={cell.column.columnDef.cell} context={cell.getContext()} />
	</Table.Cell>
{/snippet}

<div class="flex flex-col gap-y-4">
	<div class="flex flex-row items-center justify-between gap-2">
		<Input placeholder="Search..." bind:value={globalFilter} class="w-[150px] lg:w-[250px]" />
		<div class="flex items-center gap-2">
			{#if selectedTenantIds.length}
				<Button variant="destructive" size="sm" onclick={() => (openBulkDelete = true)}>
					<Trash2 class="mr-2 h-4 w-4" />
					Delete ({selectedTenantIds.length})
				</Button>
			{/if}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="outline" size="sm">
							<Columns3Cog class="mr-2 h-4 w-4" />
							Columns
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="w-44">
					<DropdownMenu.Label>Toggle columns</DropdownMenu.Label>
					<DropdownMenu.Separator />
					{#each table.getAllLeafColumns().filter((c) => c.getCanHide()) as column (column.id)}
						<DropdownMenu.CheckboxItem
							closeOnSelect={false}
							bind:checked={() => column.getIsVisible(), (v) => column.toggleVisibility(!!v)}
						>
							{COLUMN_LABELS[column.id] ?? column.id}
						</DropdownMenu.CheckboxItem>
					{/each}
					<DropdownMenu.Separator />
					<DropdownMenu.Item onclick={resetColumns}>
						<RotateCcw class="mr-2 h-4 w-4" />
						Reset columns
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	</div>
	<div class="overflow-hidden rounded-md border">
		<Table.Root
			style="table-layout: fixed; width: max(100%, {table.getTotalSize()}px)"
			class={cn(table.getState().columnSizingInfo.isResizingColumn && 'select-none')}
		>
			<Table.Header>
				{#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
					{@const headers = splitRight(headerGroup.headers)}
					<Table.Row class="hover:bg-transparent">
						{#each headers.main as header (header.id)}
							{@render headerCell(header)}
						{/each}
						<Table.Head class="p-0" aria-hidden="true" />
						{#each headers.right as header (header.id)}
							{@render headerCell(header)}
						{/each}
					</Table.Row>
				{/each}
			</Table.Header>
			<Table.Body>
				{#each table.getRowModel().rows as row (row.id)}
					{@const cells = splitRight(row.getVisibleCells())}
					<Table.Row data-state={row.getIsSelected() && 'selected'}>
						{#each cells.main as cell (cell.id)}
							{@render bodyCell(cell)}
						{/each}
						<Table.Cell class="p-0" aria-hidden="true" />
						{#each cells.right as cell (cell.id)}
							{@render bodyCell(cell)}
						{/each}
					</Table.Row>
				{:else}
					<Table.Row>
						<Table.Cell colspan={table.getVisibleLeafColumns().length + 1} class="h-24 text-center">
							No results.
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</div>
</div>

<TenantBulkDeleteDialog
	bind:open={openBulkDelete}
	tenantIds={selectedTenantIds}
	onSuccess={() => table.toggleAllPageRowsSelected(false)}
/>
