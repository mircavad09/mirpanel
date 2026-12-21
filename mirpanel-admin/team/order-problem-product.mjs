import {orderLines} from '../order-lines.mjs';

export function problemProducts(order){
 const snapshot=order.checkout_snapshot;
 const lines=orderLines(snapshot);
 if(!lines.length&&Array.isArray(snapshot?.items))lines.push(...snapshot.items);
 const items=lines.length?lines:[{title:order.product_title||order.productTitle,planName:order.plan_name,quantity:order.quantity||snapshot?.quantity||1}];
 return items.flatMap((line,index)=>line?.title?
  Array.from({length:Math.min(20,Math.max(1,Number(line.quantity)||1))},(_,unit)=>({
   id:order.id+':'+index+':'+unit,index,unit,title:line.title,plan:line.planName,image:snapshot?.items?.[index]?.image||snapshot?.image||''
  })):[]);
}

export function selectProblemProduct(order,id){
 const products=problemProducts(order);
 if(id==null&&products.length===1)return products[0];
 const selected=products.find(product=>product.id===id);
 if(!selected)throw Object.assign(Error('Bu sifarişdən məhsul seçin.'),{status:400});
 return selected;
}

export function recordedProblemProduct(order,id){
 return id==null?null:problemProducts(order).find(product=>product.id===id)??null;
}
