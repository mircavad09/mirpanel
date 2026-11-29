import fs from 'node:fs';import {ensureSchema} from './schema-setup.mjs';
export async function ensureCompletedCheckpoint(pool){await ensureSchema(pool,'completed-counter-owner-14390',fs.readFileSync(new URL('./completed-checkpoint.sql',import.meta.url),'utf8'));}
export async function completedCheckpointTotal(pool){const {rows:[r]}=await pool.query(`select total::int total,pre_site::int pre_site,installed_at,
 (select count(*)::int from mirpanel_community.completed_counter_seen where not baseline) added,
 (select count(*)::int from mirpanel_community.completed_counter_seen where baseline) baseline_orders
 from mirpanel_community.completed_counter_checkpoint where id`);if(!r)throw Error('Completed checkpoint unavailable');return r.total+r.added;}
