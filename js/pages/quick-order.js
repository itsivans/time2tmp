// Store only the presentation order. The original buttons and IN/OUT links stay intact.
const QuickOrder=(()=>{
  const dialog=$('#orderDialog'), groups=$('#orderGroups'), trigger=$('#orderQuick');
  const status=$('#orderStatus');
  // A downward drag inside the dialog must not trigger the Home pull-to-refresh gesture.
  dialog.addEventListener('touchstart',event=>event.stopPropagation(),{passive:true});
  let owner=null, drag=null;
  const key=t=>t.in?.id || t.id;
  const active=()=>owner && owner===auth.currentUser?.uid && dialog.open;
  function layout(templates) {
    const uid=auth.currentUser?.uid;
    const sections=SettingsService.templatePairs(templates);
    const order=uid && UserStorage.get('quickOrder',uid);
    for(const [name,items] of Object.entries(sections)) {
      if(!Array.isArray(order?.[name]))continue;
      const rank=new Map(order[name].map((id,i)=>[id,i]));
      items.sort((a,b)=>(rank.get(key(a))??Infinity)-(rank.get(key(b))??Infinity));
    }
    trigger.hidden=sections.pairs.length<2 && sections.unpaired.length<2;
    return sections;
  }
  function markEnds(list) {
    Array.from(list.children).forEach((row,index)=>{
      row.querySelector('.move-up').disabled=index===0;
      row.querySelector('.move-down').disabled=index===list.childElementCount-1;
    });
  }
  function move(row,index) {
    const list=row.parentNode;
    const target=list.children[index];
    if(!target || target===row)return;
    const down=index>Array.from(list.children).indexOf(row);
    list.insertBefore(row,down?target.nextElementSibling:target);
    markEnds(list);
    row.scrollIntoView({block:'nearest'});
    status.textContent=row.querySelector('span').textContent+' · posizione '+(index+1)+' di '+list.childElementCount;
  }
  function cancelDrag() {
    if(!drag)return;
    cancelAnimationFrame(drag.frame);
    drag.row.classList.remove('moving');
    drag.target?.classList.remove('drop-before','drop-after');
    drag=null;
  }
  function locate() {
    if(!drag)return;
    const {row,y}=drag, list=row.parentElement;
    const items=Array.from(list.children);
    const index=items.findIndex(item=>item.getBoundingClientRect().bottom>=y);
    const target=items[index<0?items.length-1:index];
    if(drag.target===target)return;
    drag.target?.classList.remove('drop-before','drop-after');
    drag.target=target;
    if(target!==row)target.classList.add(items.indexOf(target)<items.indexOf(row)?'drop-before':'drop-after');
  }
  function scrollAtEdge() {
    if(!drag)return;
    const rect=groups.getBoundingClientRect();
    const speed=drag.y<rect.top+28?-7:drag.y>rect.bottom-28?7:0;
    if(speed) {groups.scrollTop+=speed;locate();}
    drag.frame=requestAnimationFrame(scrollAtEdge);
  }
  function bindHandle(handle,row) {
    handle.onpointerdown=e=>{
      if(!active() || drag || !e.isPrimary || e.button!==0)return;
      handle.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,row,y:e.clientY,start:e.clientY};
      row.classList.add('moving');
    };
    handle.onpointermove=e=>{
      if(e.pointerId!==drag?.id || drag.row!==row)return;
      drag.y=e.clientY;
      if(!drag.frame && Math.abs(e.clientY-drag.start)>4)scrollAtEdge();
      if(drag.frame)locate();
    };
    handle.onpointerup=e=>{
      if(e.pointerId!==drag?.id || drag.row!==row)return;
      drag.y=e.clientY;
      if(drag.frame)locate();
      const target=drag.target;
      cancelDrag();
      if(target && active())move(row,Array.from(row.parentNode.children).indexOf(target));
    };
    handle.onlostpointercapture=handle.onpointercancel=cancelDrag;
  }
  function section(name,title,items) {
    if(!items.length)return;
    const heading=document.createElement('h3');
    heading.textContent=title;
    const list=document.createElement('ol');
    list.dataset.group=name;
    for(const item of items) {
      const row=document.createElement('li');
      row.dataset.id=key(item);
      const label=document.createElement('span');
      const text=item.in?(item.in.name===item.out.name?item.in.name:item.in.name+' / '+item.out.name):item.name;
      label.textContent=(item.in||item).emoji+' '+text;
      row.append(label);
      if(items.length>1) {
        const handle=document.createElement('div');
        handle.className='order-grip';
        handle.setAttribute('aria-hidden','true');
        handle.textContent='⠿';
        row.prepend(handle);
        bindHandle(handle,row);
        for(const delta of [-1,1]) {
          const btn=document.createElement('button');
          btn.type='button';
          btn.className=delta<0?'move-up':'move-down';
          btn.textContent=delta<0?'↑':'↓';
          btn.setAttribute('aria-label','Sposta '+text+(delta<0?' su':' giù'));
          btn.onclick=()=>{
            if(!active() || drag)return;
            move(row,Array.from(list.children).indexOf(row)+delta);
            (btn.disabled?row.querySelector('button:enabled'):btn).focus({preventScroll:true});
          };
          row.append(btn);
        }
      }
      list.append(row);
    }
    if(items.length>1)markEnds(list);
    groups.append(heading,list);
  }
  function open() {
    const uid=auth.currentUser?.uid;
    if(!uid || dialog.open)return;
    const {pairs,unpaired}=layout(SettingsService.getTemplates());
    if(trigger.hidden)return showToast('Servono almeno due pulsanti singoli o due coppie da riordinare.');
    owner=uid;
    groups.replaceChildren();
    status.textContent='';
    $('#orderHint').textContent='Trascina dalla maniglia o usa le frecce.'+(pairs.length?' Le coppie IN/OUT restano unite.':'')+
      (UserStorage.trusted()?' Ordine su questo dispositivo fino al logout.':' Ordine valido per questa sessione.');
    section('pairs','Coppie IN/OUT',pairs);
    section('unpaired','Pulsanti singoli',unpaired);
    dialog.showModal();
    groups.scrollTop=0;
  }
  function clear() {
    cancelDrag();
    owner=null;
    groups.replaceChildren();
    status.textContent='';
  }
  function reset() {
    dialog.close();
    clear();
    trigger.hidden=true;
  }
  $('#saveOrder').onclick=()=>{
    if(!active() || drag)return;
    const order={};
    for(const list of groups.querySelectorAll('ol')) {
      order[list.dataset.group]=Array.from(list.children,row=>row.dataset.id);
    }
    UserStorage.set('quickOrder',owner,order);
    dialog.close();
    renderTemplates();
    showToast('Ordine aggiornato');
  };
  $('#cancelOrder').onclick=()=>dialog.close();
  dialog.onclose=()=>{if(!dialog.open)clear();};
  trigger.onclick=open;
  function refresh() {
    if(auth.currentUser && SettingsService.getCachedSettings() && !dialog.open)renderTemplates();
  }
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  window.addEventListener('storage',e=>{if(e.key?.endsWith(':quickOrder'))refresh();});
  return {layout,reset,open};
})();
