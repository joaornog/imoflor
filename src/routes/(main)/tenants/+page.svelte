<script lang="ts">
	import TenantForm from '@/tenant/components/tenant-form.svelte';
	import TenantBulkDeleteDialog from '@/tenant/components/tenant-bulk-delete-dialog.svelte';
	import { columns } from '@/tenant/components/tenant-columns';
	import { DataTable } from '@/shared/components/data-table';
	import { PersistedTableKey } from '@/shared/persisted-state.svelte';
	import PageSubtitle from '@/shared/components/page-subtitle.svelte';
	import PageTitle from '@/shared/components/page-title.svelte';
	import { Button } from '@/shared/components/ui/button';
	import { Separator } from '@/shared/components/ui/separator';
	import { CirclePlus, Trash2 } from 'lucide-svelte';
	import { getTenants } from '@/tenant/tenant.remote';
	import Spinner from '@/shared/components/ui/spinner/spinner.svelte';

	let openForm = $state(false);
	let openBulkDelete = $state(false);
</script>

<div class="flex flex-col gap-y-6 px-4 py-6 lg:px-8">
	<div class="flex flex-row items-start justify-between">
		<div>
			<PageTitle
				>Tenants
				{#if getTenants().ready}
					({getTenants().current?.length})
				{/if}
			</PageTitle>
			<PageSubtitle>Manage your tenants and Lorem Ipsum</PageSubtitle>
		</div>
		<Button onclick={() => (openForm = true)}>
			<CirclePlus class="mr-2 h-4 w-4" />
			Add Tenant
		</Button>
	</div>
	<Separator />
	<svelte:boundary>
		{@const tenants = await getTenants()}

		<DataTable data={tenants} {columns} storageKey={PersistedTableKey.Tenant}>
			{#snippet toolbarActions({ selectedRows, clearSelection })}
				{#if selectedRows.length}
					<Button variant="destructive" size="sm" onclick={() => (openBulkDelete = true)}>
						<Trash2 class="mr-2 h-4 w-4" />
						Delete ({selectedRows.length})
					</Button>
				{/if}
				<TenantBulkDeleteDialog
					bind:open={openBulkDelete}
					tenantIds={selectedRows.map((tenant) => tenant.id)}
					onSuccess={clearSelection}
				/>
			{/snippet}
		</DataTable>

		{#snippet pending()}
			<div class="flex items-center justify-center">
				<Spinner class="size-6" />
			</div>
		{/snippet}

		{#snippet failed(_, reset)}
			<div class="flex flex-col items-center gap-y-4">
				<p class="text-sm text-destructive">Failed to load tenants.</p>
				<Button variant="outline" class="w-fit" onclick={reset}>Retry</Button>
			</div>
		{/snippet}
	</svelte:boundary>
</div>

<TenantForm bind:open={openForm} />
