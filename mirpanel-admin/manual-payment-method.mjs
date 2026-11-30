// Provider identity comes from saved payment metadata, never the generic
// "wallet" type (also used for MirPanel balance and other digital methods).
export function manualPaymentMethod(bank){return String(bank||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='m10'?'m10':'card-to-card';}
