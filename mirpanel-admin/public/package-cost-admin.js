(() => {
  'use strict';
  const rows=new Map(),drafts=new Map(),saving=new Set(),messages=new Map(),conflicts=new Set();
  const key=(product,id)=>JSON.stringify([String(product),String(id)]);
  const pending=new Map(),lastLoaded=new Map(),followups=new Map(),timers=new Map();
  let revision=0,loaded=false;
  function preview(host){const row=rows.get(host.dataset.packageCost),draft=drafts.get(host.dataset.packageCost),body=host.closest('.packageBody');const panel=body?.querySelector('[data-package-profit]');if(panel)window.MirpanelPackageProfit?.paint(panel,body.querySelector('[data-field="price"]').value,draft?draft.value:row?.costAmount,{estimated:!!row?.costEvidence,draft:!!draft});}
  function accept(result,{merge=false,bump=true}={}){
    if(!merge)rows.clear();for(const row of result.rows||[])rows.set(key(row.productId,row.planId),row);
    loaded=true;if(bump)revision++;
  }
  async function load(force=false,automatic=false){
    const productId=document.querySelector('#plans')?.dataset.productId;
    if(!productId)return;
    if(pending.has(productId))return pending.get(productId);
    if(!force&&Date.now()-(lastLoaded.get(productId)||0)<30000)return;
    if(!automatic)followups.set(productId,0);
    clearTimeout(timers.get(productId));timers.delete(productId);
    const generation=revision;
    const flight=api('/api/admin/payment-costs?productId='+encodeURIComponent(productId)).then(result=>{
      if(generation!==revision)return;
      accept(result,{merge:true,bump:false});lastLoaded.set(productId,Date.now());
      const deferred=(result.rows||[]).some(r=>r.costEvidence?.reason==='Qiymət növbəti yoxlamada yenilənəcək.');
      if(deferred&&(followups.get(productId)||0)<4){
        followups.set(productId,(followups.get(productId)||0)+1);
        timers.set(productId,setTimeout(()=>{timers.delete(productId);if(document.querySelector('#plans')?.dataset.productId!==productId)return;void load(true,true).then(paint).catch(error=>{for(const host of document.querySelectorAll('[data-package-cost]'))if(host.dataset.product===productId)messages.set(host.dataset.packageCost,error.message||'Maya yüklənmədi. Yenidən cəhd edin.');paint();});},1200));
      }
    }).finally(()=>{pending.delete(productId);});
    pending.set(productId,flight);return flight;
  }
  function paint(){
    for(const host of document.querySelectorAll('[data-package-cost]')){
      const id=host.dataset.packageCost,row=rows.get(id),draft=drafts.get(id),input=host.querySelector('input'),button=host.querySelector('[data-cost-save]'),status=host.querySelector('[role=status]');
      const supplier=host.dataset.supplier==='true'||!!row?.costEvidence;
      const parsed=window.MirpanelPackageProfit.parse(draft?draft.value:row?.costAmount);
      input.disabled=!row||supplier||saving.has(id);
      if(document.activeElement!==input)input.value=draft?.value??parsed.input;
      input.setAttribute('aria-invalid',String(parsed.state==='invalid'||!!row?.costError));
      button.disabled=!row||supplier||!draft||saving.has(id)||conflicts.has(id)||parsed.state==='invalid';
      button.textContent=saving.has(id)?'Saxlanılır…':'Mayanı saxla';
      host.querySelector('[data-cost-reload]').hidden=!supplier&&!messages.has(id)&&!conflicts.has(id);
      status.textContent=messages.get(id)||(supplier?`Təchizatçı mayası · ${row?.costAmount??'məlum deyil'} AZN. Əl ilə dəyişdirilmir.`:!loaded?'Maya yüklənir…':!row?'Yeni paketin mayasını yazmaq üçün əvvəl məhsulu yayımlayın.':draft?'Maya dəyişib; hələ serverdə saxlanmayıb.':'Serverdə saxlanmış maya · AZN. Boş: qeyd edilməyib.');
      const summary=host.closest('.planRow').querySelector('[data-package-estimate]');if(summary)summary.textContent=parsed.state==='valid'?'Maya ≈ '+parsed.decimal.replace('.',',')+' ₼':parsed.state==='invalid'||row?.costError?'Maya formatı yanlışdır':supplier?'Maya yoxlanmayıb':'';
      if(supplier){
        const e=row?.costEvidence||{reason:lastLoaded.has(host.dataset.product)?'Paketin maya məlumatı cavabda yoxdur. Yenidən yoxlayın.':'Epinby mayası yüklənir…'},money=(v,precision=4)=>{const s=typeof v==='number'&&Number.isFinite(v)?v.toString():typeof v==='string'?v.trim().replace(',','.'):'';return /^\d+(?:\.\d{1,16})?$/.test(s)&&Number.isFinite(Number(s))?Number(s).toLocaleString('az-AZ',{minimumFractionDigits:2,maximumFractionDigits:precision}):'məlum deyil';},time=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('az-AZ',{timeZone:'Asia/Baku',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Yoxlanmayıb';
        host.classList.add('supplierEstimate');host.querySelector('label').hidden=true;button.hidden=true;
        host.querySelector('[data-cost-reload]').textContent='Yenilə';
        host.querySelector('[data-supplier-cost]').hidden=false;
        host.querySelector('[data-supplier-cost-value]').textContent=e.azn!=null&&e.amount!=null?'Epinby mayası: '+money(e.amount)+' '+e.currency+' ≈ '+money(row.costAmount??e.azn,2)+' ₼':'Epinby mayası: yoxlanmayıb';
        host.querySelector('[data-supplier-updated]').textContent='Qiymət: '+time(e.checkedAt)+(e.exchangeRate?' · 1 '+e.currency+' = '+money(e.exchangeRate)+' ₼ · Server məzənnəsi yoxlanıb: '+time(e.rateCheckedAt||e.checkedAt):'');
        const stock=e.stock;host.querySelector('[data-supplier-stock]').textContent='Mənbə: Epinby · '+(stock?.status==='available'?'Mövcuddur':stock?.status==='out'?'Bitib':'Yoxlanmayıb')+(Number.isSafeInteger(stock?.count)?' · '+stock.count+' ədəd':'');
        status.textContent=messages.get(id)||e.reason||e.persistenceReason||'';status.title='Cari təxmini maya. Faktiki alış xərci sifarişdə ayrıca saxlanılır. Server məzənnə qaydası; qiymət keşi 2 dəqiqədir.';
        host.querySelector('[data-cost-help]').hidden=true;
        const spec=host.closest('.packageBody').querySelector('[data-supplier-spec]'),d=e.descriptor;
        if(spec){spec.querySelector('[data-supplier-quantity]').value=d?.nominal??d?.title??spec.dataset.label;const currency=spec.querySelector('[data-supplier-currency]'),country=spec.querySelector('[data-supplier-country]');currency.value=d?.nominalCurrency||'Mənbədə qeyd edilməyib';country.value=d?.country||'Mənbədə qeyd edilməyib';}
      }
      if(parsed.state==='invalid'||row?.costError)status.textContent=parsed.error||row.costError;
      preview(host);
    }
  }
  function render(product){
    for(const [index,plan] of (product.plans||[]).entries()){
      const body=document.querySelector(`#plans [data-package="${index}"] .packageBody`);if(!body||body.querySelector('[data-package-cost]'))continue;
      const id=key(product.id,plan.id??index),host=document.createElement('div');host.className='packageCost';host.dataset.packageCost=id;
      host.innerHTML='<label>Maya qiyməti — AZN<span class="planPrice"><input type="text" inputmode="decimal" autocomplete="off" placeholder="Qeyd edilməyib" aria-label="Maya qiyməti — AZN"><span aria-hidden="true">₼</span></span></label><div data-supplier-cost hidden><strong data-supplier-cost-value></strong><small data-supplier-updated></small><small data-supplier-stock></small></div><div class="packageCostActions"><button type="button" class="btn compact" data-cost-save>Mayanı saxla</button><button type="button" class="btn compact" data-cost-reload hidden>Son dəyəri yüklə</button></div><small role="status"></small><small data-cost-help>Bu maya serverdə ayrıca saxlanır; məhsulun qaralaması və “Yayımla” düyməsi ilə dəyişmir.</small>';
      body.querySelector('[data-field="regularPrice"]').closest('label').after(host);
      const prices=document.createElement('div');prices.className='packagePrices';host.before(prices);
      prices.append(body.querySelector('[data-field="price"]').closest('label'),body.querySelector('[data-field="regularPrice"]').closest('label'),host);
      const previewPanel=document.createElement('div');previewPanel.className='packageProfitPreview';previewPanel.dataset.packageProfit='';previewPanel.setAttribute('role','status');previewPanel.setAttribute('aria-live','polite');prices.append(previewPanel);
      body.querySelector('[data-field="price"]').addEventListener('input',()=>preview(host));
      const binding=plan.supplier||product.supplier;
      host.dataset.supplier=String(binding?.provider==='epinby');host.dataset.product=String(product.id);
      if(binding?.provider==='epinby'&&plan.packageKind!=='subscription'&&['TOPUP','VOUCHER'].includes(binding.type)){
        const spec=document.createElement('div');spec.className='supplierPackageSpec';spec.dataset.supplierSpec='';spec.dataset.label=plan.label||'';
        spec.innerHTML='<label>'+ (binding.type==='VOUCHER'?'Nominal':'Miqdar və vahid')+'<input data-supplier-quantity readonly></label><label '+(binding.type!=='VOUCHER'?'hidden':'')+'>Nominal valyutası<input data-supplier-currency readonly></label><label '+(binding.type!=='VOUCHER'?'hidden':'')+'>Ölkə<input data-supplier-country readonly></label><small>SKU: '+Number(binding.productId)+' · '+binding.type+'</small>';
        spec.querySelector('[data-supplier-quantity]').value=plan.label||'';body.querySelector('[data-field="label"]').closest('label').after(spec);body.querySelector('.packageStock').hidden=true;
      }
      if(binding?.provider==='epinby')body.querySelector('.packageStock').hidden=true;
      const input=host.querySelector('input');
      input.addEventListener('input',()=>{const row=rows.get(id);if(!row)return;const old=drafts.get(id);drafts.set(id,{value:input.value,expectedUpdatedAt:old?old.expectedUpdatedAt:row.updatedAt});messages.delete(id);paint();});
      host.querySelector('[data-cost-save]').onclick=async()=>{
        const draft=drafts.get(id),row=rows.get(id);if(!draft||!row||saving.has(id)||conflicts.has(id))return;
        const parsed=window.MirpanelPackageProfit.parse(draft.value);
        if(parsed.state==='invalid'){messages.set(id,parsed.error);paint();return;}
        const value=parsed.decimal;
        saving.add(id);messages.delete(id);paint();revision++;
        try{
          const result=await api('/api/admin/payment-costs',{method:'POST',body:JSON.stringify({items:[{productId:row.productId,planId:row.planId,cost:value||null,expectedUpdatedAt:draft.expectedUpdatedAt}]})});
          accept(result);drafts.delete(id);messages.set(id,'Maya saxlanıldı. '+Number(result.reconciliation?.updatedOrders||0)+' sifarişin boş mayası tamamlandı.'+(result.reconciliation?.unmatched?.length?' Paket uyğunsuzluğu: '+result.reconciliation.unmatched.map(x=>x.orderCode+' / '+(x.planId??'ID yoxdur')).join(', '):''));window.dispatchEvent(new CustomEvent('mirpanel:costs-saved',{detail:result}));
        }catch(error){messages.set(id,error.message||'Maya saxlanmadı. Yenidən cəhd edin.');if(error.status===409)conflicts.add(id);}
        finally{saving.delete(id);paint();}
      };
      host.querySelector('[data-cost-reload]').onclick=async()=>{try{await load(true);drafts.delete(id);conflicts.delete(id);messages.delete(id);}catch(error){messages.set(id,error.message||'Maya yüklənmədi.');}paint();};
    }
    paint();
    void load().then(paint).catch(error=>{for(const host of document.querySelectorAll('[data-package-cost]'))messages.set(host.dataset.packageCost,error.message||'Maya yüklənmədi. Yenidən cəhd edin.');paint();});
  }
  window.addEventListener('mirpanel:costs-saved',event=>{accept(event.detail);paint();});
  document.addEventListener('click',event=>{if(event.target.closest('.navBtn[data-view="products"]'))void load().then(paint).catch(()=>{});});
  window.addEventListener('mirpanel:admin-logout',()=>{for(const timer of timers.values())clearTimeout(timer);timers.clear();lastLoaded.clear();followups.clear();rows.clear();drafts.clear();messages.clear();conflicts.clear();loaded=false;revision++;paint();});
  window.MirpanelPackageCosts={render};
})();
