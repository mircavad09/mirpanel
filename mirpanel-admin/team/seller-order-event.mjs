const listeners = new WeakMap();

export function subscribeSellerOrders(pool, listener) {
  listeners.set(pool, listener);
}

// Call only after the payment transaction commits and releases its connection.
export async function sellerOrderCommitted(pool, reference) {
  try {
    await listeners.get(pool)?.(reference);
  } catch {
    console.warn('SELLER_NOTIFICATION_ENQUEUE_FAILED', 'order');
  }
}
