const listeners = new WeakMap();
const spotifyListeners = new WeakMap();

export function subscribeSellerOrders(pool, listener) {
  listeners.set(pool, listener);
}
export const subscribeSpotifyChanges=(pool,listener)=>spotifyListeners.set(pool,listener);
export async function spotifyOrdersChanged(pool,ids){
 if(!ids.length)return;
 try{await spotifyListeners.get(pool)?.(ids);}catch{console.warn('SPOTIFY_NOTIFICATION_WAKE_FAILED');}
}

// Call only after the payment transaction commits and releases its connection.
export async function sellerOrderCommitted(pool, reference) {
  try {
    await listeners.get(pool)?.(reference);
  } catch {
    console.warn('SELLER_NOTIFICATION_ENQUEUE_FAILED', 'order');
  }
}
