import { addCalendarMonthsMinusDay, bakuDate, safeCalendarDate, shiftCalendarDays } from './payment-order-lifecycle.mjs';
import { warrantyText } from './public/product-plan-utils.mjs';

function calendarDate(value) {
 if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return safeCalendarDate(value);
 return value && Number.isFinite(new Date(value).getTime()) ? bakuDate(value) : '';
}

export function orderWarrantyEnd(plan, deliveredAt, startAt) {
 if (plan.warrantyMode === 'none') return null;
 const configured = plan.warrantyMode === 'guaranteed' && Number.isSafeInteger(plan.warrantyDuration) && plan.warrantyDuration > 0;
 const match = configured ? null : /^(\d+)\s*(gün|ay)\s*zəmanət/iu.exec(warrantyText(plan));
 const count = configured ? plan.warrantyDuration : Number(match?.[1]);
 if (!Number.isSafeInteger(count) || count < 1 || count > 3650) return null;
 const start = calendarDate(startAt ?? plan.warrantyStartsOn ?? deliveredAt);
 if (!start) return null;
 const days = configured ? plan.warrantyUnit === 'day' : match[2].toLowerCase() === 'gün';
 return (days ? shiftCalendarDays(start, count - 1) : addCalendarMonthsMinusDay(start, count)) || null;
}
