<script lang="ts">
	import type { Column } from '@tanstack/table-core';
	import type { Tenant } from '../types';
	import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-svelte';

	interface Props {
		label: string;
		column: Column<Tenant, unknown>;
	}

	let { label, column }: Props = $props();

	const sorted = $derived(column.getIsSorted());
</script>

<div class="flex items-center gap-1.5 select-none">
	<span class="truncate">{label}</span>
	{#if sorted === 'asc'}
		<ArrowUpNarrowWide class="h-3.5 w-3.5 shrink-0" />
	{:else if sorted === 'desc'}
		<ArrowDownWideNarrow class="h-3.5 w-3.5 shrink-0" />
	{/if}
</div>
