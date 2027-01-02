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
	import {
		ArrowDownWideNarrow,
		ArrowLeftToLine,
		ArrowRightToLine,
		ArrowUpDown,
		ArrowUpNarrowWide,
		Columns3Cog,
		GripVertical,
		Pin,
		RotateCcw,
		Trash2,
	} from 'lucide-svelte';
	import { persistedState, PersistedStateKey } from '@/shared/persisted-state.svelte';
	import { cn } from '@/shared/utils';
	import type { Tenant } from '../types';
	import { columns } from './tenant-columns';
	import TenantBulkDeleteDialog from './tenant-bulk-delete-dialog.svelte';

	interface Props {
		tenants: Tenant[];
	}

	let { tenants }: Props = $props();

	/**
	 * Columns that always stay at the edges (checkbox first, actions last):
	 * not draggable, resizable or hideable, and never stretched to fill space.
	 */
	const FIXED_START = ['select'];
	const FIXED_END = ['actions'];
	const FIXED = new Set([...FIXED_START, ...FIXED_END]);

	const COLUMN_LABELS: Record<string, string> = {
		name: 'Name',
		email: 'Email',
		phone: 'Phone',
	};

	// Icon-only submenu trigger: hides the built-in chevron.
	const SUB_ICON_CLASS = 'size-7 justify-center p-0 [&>svg:last-child]:hidden';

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
		defaultColumn: { size: 200, minSize: 80 },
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
			const next =
				typeof updater === 'function' ? updater(withFixedPinning(columnPinning.current)) : updater;
			columnPinning.current = withoutFixedPinning(next);
		},
		onColumnVisibilityChange: (updater) => {
			columnVisibility.current =
				typeof updater === 'function' ? updater(columnVisibility.current) : updater;
		},
		onColumnOrderChange: (updater) => {
			columnOrder.current = typeof updater === 'function' ? updater(columnOrder.current) : updater;
		},
		onColumnSizingChange: (updater) => {
			const next = typeof updater === 'function' ? updater(columnSizing.current) : updater;
			columnSizing.current = limitPinnedSizing(next);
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
				return withFixedPinning(columnPinning.current);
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

	// --- Pinning: keep checkbox first and actions last ---

	// The checkbox and actions columns are always pinned, outside any user-pinned columns,
	// so the rest of the table scrolls under them. Only user-pinned columns are persisted.
	function withFixedPinning(pinning: ColumnPinningState): ColumnPinningState {
		return {
			left: [...FIXED_START, ...(pinning.left ?? [])],
			right: [...(pinning.right ?? []), ...FIXED_END],
		};
	}

	function withoutFixedPinning(pinning: ColumnPinningState): ColumnPinningState {
		return {
			left: (pinning.left ?? []).filter((id) => !FIXED.has(id)),
			right: (pinning.right ?? []).filter((id) => !FIXED.has(id)),
		};
	}

	// --- Widths: columns always fill the available horizontal space ---

	let containerWidth = $state(0);

	// All spare space goes to a single "fill" column: the last unpinned data column
	// (or the last data column, if every one is pinned). Every other column renders
	// at exactly its size, so resize handles follow the mouse.
	const fillColumnId = $derived.by(() => {
		const isData = (c: Column<Tenant>) => !FIXED.has(c.id);
		return (
			table.getCenterVisibleLeafColumns().findLast(isData)?.id ??
			table.getVisibleLeafColumns().findLast(isData)?.id
		);
	});

	// Space always left for the unpinned columns, so pinned ones can't cover them.
	const MIN_SCROLL_WIDTH = 160;

	// The most the pinned columns may take up together.
	const maxPinnedWidth = $derived(
		containerWidth && table.getCenterVisibleLeafColumns().length
			? containerWidth - MIN_SCROLL_WIDTH
			: Infinity
	);

	const columnWidths = $derived.by(() => {
		const visible = table.getVisibleLeafColumns();
		const widths: Record<string, number> = {};
		for (const c of visible) widths[c.id] = c.getSize();

		// If the window got narrower or a column was just pinned, shrink user-pinned
		// columns (down to their min width) until the unpinned ones have room.
		const pinned = visible.filter((c) => c.getIsPinned());
		let excess = pinned.reduce((sum, c) => sum + widths[c.id], 0) - maxPinnedWidth;
		for (const c of pinned.filter((c) => !FIXED.has(c.id)).reverse()) {
			const cut = Math.max(0, Math.min(excess, widths[c.id] - (c.columnDef.minSize ?? 0)));
			widths[c.id] -= cut;
			excess -= cut;
		}

		const total = Object.values(widths).reduce((sum, w) => sum + w, 0);
		if (fillColumnId) widths[fillColumnId] += Math.max(0, containerWidth - total);
		return widths;
	});

	// Stops a pinned column from being resized into the unpinned columns' space.
	function limitPinnedSizing(sizing: ColumnSizingState): ColumnSizingState {
		const pinned = table.getVisibleLeafColumns().filter((c) => c.getIsPinned());
		const limited = { ...sizing };
		for (const column of pinned) {
			const size = sizing[column.id];
			if (size === undefined || size === columnSizing.current[column.id]) continue;
			const others = pinned
				.filter((c) => c.id !== column.id)
				.reduce((sum, c) => sum + columnWidths[c.id], 0);
			limited[column.id] = Math.max(
				column.columnDef.minSize ?? 0,
				Math.min(size, maxPinnedWidth - others)
			);
		}
		return limited;
	}

	// Some columns render wider (fill) or narrower (pinned) than their size. Before
	// resizing one, store its rendered width so the drag starts from its real edge.
	function startResize(event: Event, header: Header<Tenant, unknown>) {
		const { id } = header.column;
		if (columnWidths[id] !== header.column.getSize()) {
			columnSizing.current = { ...columnSizing.current, [id]: Math.round(columnWidths[id]) };
		}
		header.getResizeHandler()(event);
	}

	const tableWidth = $derived(Object.values(columnWidths).reduce((sum, w) => sum + w, 0));

	// Sticky offsets computed from the rendered widths, not TanStack's raw sizes.
	const stickyOffsets = $derived.by(() => {
		const offsets: Record<string, number> = {};
		let left = 0;
		for (const c of table.getLeftVisibleLeafColumns()) {
			offsets[c.id] = left;
			left += columnWidths[c.id] ?? c.getSize();
		}
		let right = 0;
		for (const c of [...table.getRightVisibleLeafColumns()].reverse()) {
			offsets[c.id] = right;
			right += columnWidths[c.id] ?? c.getSize();
		}
		return offsets;
	});

	function getColumnStyle(column: Column<Tenant>) {
		const parts = [`width: ${columnWidths[column.id] ?? column.getSize()}px`];
		const pinned = column.getIsPinned();
		const offset = stickyOffsets[column.id] ?? 0;
		if (pinned === 'left') {
			parts.push(`position: sticky; left: ${offset}px; z-index: 20`);
		} else if (pinned === 'right') {
			parts.push(`position: sticky; right: ${offset}px; z-index: 20`);
		}
		return parts.join('; ');
	}

	function getPinnedClass(column: Column<Tenant>) {
		const pinned = column.getIsPinned();
		if (!pinned) return '';
		return cn(
			'bg-background/60 backdrop-blur-sm',
			pinned === 'left' && column.getIsLastColumn('left') && 'border-r',
			pinned === 'right' && column.getIsFirstColumn('right') && 'border-l'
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
</script>

{#snippet pinAndSortRow(column: Column<Tenant>)}
	{@const label = COLUMN_LABELS[column.id] ?? column.id}
	{@const pinned = column.getIsPinned()}
	{@const sorted = column.getIsSorted()}
	<div class="flex items-center gap-1 py-0.5 pl-2">
		<span class="min-w-0 flex-1 truncate text-sm">{label}</span>
		<DropdownMenu.Sub>
			<DropdownMenu.SubTrigger aria-label="Pin {label}" class={SUB_ICON_CLASS}>
				{#if pinned === 'left'}
					<ArrowLeftToLine />
				{:else if pinned === 'right'}
					<ArrowRightToLine />
				{:else}
					<Pin class="text-muted-foreground" />
				{/if}
			</DropdownMenu.SubTrigger>
			<DropdownMenu.SubContent side="bottom" align="end">
				<DropdownMenu.RadioGroup
					bind:value={
						() => pinned || 'none', (v) => column.pin(v === 'left' || v === 'right' ? v : false)
					}
				>
					<DropdownMenu.RadioItem value="left" closeOnSelect={false}>
						Pin to left
					</DropdownMenu.RadioItem>
					<DropdownMenu.RadioItem value="right" closeOnSelect={false}>
						Pin to right
					</DropdownMenu.RadioItem>
					<DropdownMenu.RadioItem value="none" closeOnSelect={false}>
						Not pinned
					</DropdownMenu.RadioItem>
				</DropdownMenu.RadioGroup>
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
		<DropdownMenu.Sub>
			<DropdownMenu.SubTrigger aria-label="Sort {label}" class={SUB_ICON_CLASS}>
				{#if sorted === 'asc'}
					<ArrowUpNarrowWide />
				{:else if sorted === 'desc'}
					<ArrowDownWideNarrow />
				{:else}
					<ArrowUpDown class="text-muted-foreground" />
				{/if}
			</DropdownMenu.SubTrigger>
			<DropdownMenu.SubContent side="bottom" align="end">
				<DropdownMenu.RadioGroup
					bind:value={
						() => sorted || 'none',
						(v) => (v === 'none' ? column.clearSorting() : column.toggleSorting(v === 'desc'))
					}
				>
					<DropdownMenu.RadioItem value="asc" closeOnSelect={false}>
						Ascending
					</DropdownMenu.RadioItem>
					<DropdownMenu.RadioItem value="desc" closeOnSelect={false}>
						Descending
					</DropdownMenu.RadioItem>
					<DropdownMenu.RadioItem value="none" closeOnSelect={false}>
						Not sorted
					</DropdownMenu.RadioItem>
				</DropdownMenu.RadioGroup>
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
	</div>
{/snippet}

{#snippet headerCell(header: Header<Tenant, unknown>)}
	{@const column = header.column}
	{@const isDropTarget = dropTarget?.id === column.id}
	<Table.Head
		style={getColumnStyle(column)}
		class={cn(
			'relative border-r border-b last:border-r-0',
			getPinnedClass(column),
			// Equal padding, so the checkbox and menu button sit in the middle.
			FIXED.has(column.id) && 'px-0 text-center',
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
					class="-ml-1 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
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
				onmousedown={(e) => startResize(e, header)}
				ontouchstart={(e) => startResize(e, header)}
				ondblclick={() => column.resetSize()}
			></div>
		{/if}
	</Table.Head>
{/snippet}

{#snippet bodyCell(cell: Cell<Tenant, unknown>)}
	<Table.Cell
		style={getColumnStyle(cell.column)}
		class={cn(
			'overflow-hidden border-b text-ellipsis group-last/row:border-b-0',
			getPinnedClass(cell.column),
			// Pinned cells have their own background, so they repeat the row's hover and selected colors.
			cell.column.getIsPinned() &&
				'transition-colors group-hover/row:bg-muted/40 group-data-[state=selected]/row:bg-muted/60',
			FIXED.has(cell.column.id) && 'px-0 text-center'
		)}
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
							<ArrowUpDown class="mr-2 h-4 w-4" />
							Pin & sort
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="w-52">
					<DropdownMenu.Label>Pin and sort columns</DropdownMenu.Label>
					<DropdownMenu.Separator />
					{#each table
						.getAllLeafColumns()
						.filter((c) => !FIXED.has(c.id) && c.getIsVisible()) as column (column.id)}
						{@render pinAndSortRow(column)}
					{/each}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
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
	<div class="overflow-hidden rounded-md border" bind:clientWidth={containerWidth}>
		<Table.Root
			style="table-layout: fixed; width: {tableWidth}px"
			class={cn(
				// Separate borders, so each cell keeps its dividers while pinned.
				'border-separate border-spacing-0',
				table.getState().columnSizingInfo.isResizingColumn && 'select-none'
			)}
		>
			<Table.Header>
				{#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
					<Table.Row class="hover:bg-transparent">
						{#each headerGroup.headers as header (header.id)}
							{@render headerCell(header)}
						{/each}
					</Table.Row>
				{/each}
			</Table.Header>
			<Table.Body>
				{#each table.getRowModel().rows as row (row.id)}
					<Table.Row class="group/row" data-state={row.getIsSelected() && 'selected'}>
						{#each row.getVisibleCells() as cell (cell.id)}
							{@render bodyCell(cell)}
						{/each}
					</Table.Row>
				{:else}
					<Table.Row>
						<Table.Cell colspan={table.getVisibleLeafColumns().length} class="h-24 text-center">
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
