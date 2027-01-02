<script lang="ts" generics="TData">
	import type { Column } from '@tanstack/table-core';
	import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-svelte';
	import { getColumnLabel } from './columns';

	interface Props {
		column: Column<TData, unknown>;
	}

	let { column }: Props = $props();

	const sorted = $derived(column.getIsSorted());
</script>

<div class="flex items-center gap-1.5 select-none">
	<span class="truncate">{getColumnLabel(column)}</span>
	{#if sorted === 'asc'}
		<ArrowUpNarrowWide class="h-3.5 w-3.5 shrink-0" />
	{:else if sorted === 'desc'}
		<ArrowDownWideNarrow class="h-3.5 w-3.5 shrink-0" />
	{/if}
</div>
