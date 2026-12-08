import { counts } from "./public-service.mjs";

import {countActive30} from "./admin-directory.mjs";

export async function adminDashboard(pool) {
  const [users, orders, wallet, active30, notificationUsers] = await Promise.all([
    counts(pool, { website: true }),
    pool.query(`select count(*)::int as total,
      count(*) filter (where status in ('reviewing','new_receipt_requested'))::int as pending
      from public.payment_orders`),
    pool.query("select coalesce(sum(cents),0)::text as cents from wallet_accounts"),
    countActive30(pool),
    pool.query(`select coalesce(n.member_number::text,u.id) as id,
      coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(btrim(u.name),''),'Ad göstərilməyib') as name
      from mirpanel_community."user" u
      left join mirpanel_community.community_member_numbers n on n.user_id=u.id
      left join mirpanel_community.community_profiles p on p.user_id=u.id
      join (select distinct t.user_id from mirpanel_community.support_push_devices d
        join mirpanel_community.support_threads t on t.id=d.thread_id and d.owner_key='u:'||t.user_id) subscribed
        on subscribed.user_id=u.id
      order by name,u.id`).then(result => result.rows, () => null)
  ]);
  return {
    users: users.members,
    online: users.online,
    active30,
    notificationUsers,
    orders: orders.rows[0].total,
    pendingOrders: orders.rows[0].pending,
    walletCents: wallet.rows[0].cents
  };
}
