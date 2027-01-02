import { actionsColumn, dataColumn, selectColumn } from '@/shared/components/data-table';
import { renderComponent } from '@/shared/components/ui/data-table';
import type { ColumnDef } from '@tanstack/table-core';
import type { Tenant } from '../types';
import TenantActions from './tenant-actions.svelte';
import TenantEmailCell from './tenant-email-cell.svelte';
import TenantPhoneCell from './tenant-phone-cell.svelte';

export const columns: ColumnDef<Tenant>[] = [
	selectColumn(),
	dataColumn('name', 'Name'),
	dataColumn('email', 'Email', {
		cell: ({ row }) => renderComponent(TenantEmailCell, { email: row.original.email }),
	}),
	dataColumn('phone', 'Phone', {
		cell: ({ row }) => renderComponent(TenantPhoneCell, { phone: row.original.phone }),
	}),
	actionsColumn(({ row }) => renderComponent(TenantActions, { tenant: row.original })),
];
