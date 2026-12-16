// Financial counterparts live in schema8 work_records; they are never physical activity.
export const isBillingOnly = row => row?.billing_only === true;
export const isPhysicalWork = row => !!row && !isBillingOnly(row);
export const physicalWorks = rows => (rows || []).filter(isPhysicalWork);
export const BILLING_LINK_FIELDS = ['billing_only','physical_work_id','billing_source_snapshot','billing_linked_at'];
