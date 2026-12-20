// pg-pool can resolve end() after removing idle clients from its list,
// before their actual sockets have closed. Wait for the public remove event
// before a test drops its temporary database.
export function trackFixturePool(pool){
 const closing=new Map();
 pool.on('connect',client=>{
  let resolve;
  const closed=new Promise(done=>{resolve=done;});
  closing.set(client,{closed,resolve});
 });
 pool.on('remove',client=>{
  closing.get(client)?.resolve();
  closing.delete(client);
 });
 return async()=>{
  await pool.end();
  await Promise.all([...closing.values()].map(item=>item.closed));
 };
}
