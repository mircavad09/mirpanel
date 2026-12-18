import {databasePool,closeDatabasePool} from '../mirpanel-admin/database-pool.mjs';
import {backfillEpointIdentifiers} from '../mirpanel-admin/epoint-identifiers-backfill.mjs';
const pool=databasePool();
if(!pool)throw Error('DATABASE_CONNECTION_REQUIRED');
try{console.log(JSON.stringify(await backfillEpointIdentifiers(pool,{retryMissing:process.argv.includes('--retry-missing')})));}finally{await closeDatabasePool();}
