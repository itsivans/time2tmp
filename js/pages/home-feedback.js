/* Home confirmations are short lived and scoped to the current sign-in. */
const HomeFeedback=(()=>{
  const receipt=$('#savedEvent'), undo=$('#undoEvent'), last=$('#lastRecord');
  const list=$('#timeline'), chart=$('#dayChart');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const metrics=['#productiveTime','#wastedTime','#scopeLabel'];
  const lifetime=8000;
  receipt.querySelector('.saved-logo').append(document.querySelector('.launch-logo .ora-mark').cloneNode(true));
  let generation=0, sequence=0, current=null, timer;

  function motion(node,frames,duration,delay=0) {
    if(reduced.matches || document.body.classList.contains('home-still') || document.hidden || !node?.animate)return;
    return node.animate(frames,{duration,delay,fill:'backwards',easing:'cubic-bezier(.18,.8,.24,1)'});
  }
  function hide() {
    clearTimeout(timer);
    receipt.getAnimations?.().forEach(a=>a.cancel());
    current?.chip?.classList.remove('just-saved');
    current=null;
    receipt.hidden=true;
    receipt.classList.remove('floating');
    if(receipt.parentElement!==last.parentElement)last.before(receipt);
    $('#savedName').textContent=$('#savedTime').textContent=$('#savedDetail').textContent=$('#savedDuration').textContent='';
    undo.disabled=false;
  }
  function confirmationMotion(closing) {
    const compact={opacity:0,transform:'translateY(-4px)'};
    const full={opacity:1,transform:'none'};
    if(!receipt.classList.contains('floating')) {
      Object.assign(compact,{height:'0px',marginTop:'0px'});
      Object.assign(full,{height:receipt.offsetHeight+'px',marginTop:'8px'});
    }
    return motion(receipt,closing?[full,compact]:[compact,full],closing?155:190);
  }
  function finish() {
    const entry=current;
    undo.disabled=true;
    const animation=confirmationMotion(true);
    if(!animation)return hide();
    animation.onfinish=()=>{if(current===entry)hide();};
  }
  function reset() {
    generation++;
    hide();
  }
  function request(uid) {
    const session=generation, number=++sequence;
    hide();
    return {uid,number,active:()=>session===generation && uid===auth.currentUser?.uid};
  }
  // The settings listener can replace the buttons while the write is pending.
  function syncChip() {
    if(!current?.chip || !current.req.active())return;
    if(!current.chip.isConnected) {
      const id=current.chip.dataset.id;
      current.chip=Array.from(document.querySelectorAll('#templatesSection .template-chip'))
        .find(node=>node.dataset.id===id && node.querySelector('.tpl-name').textContent===current.record.activity);
    }
    current.chip?.classList.add('just-saved');
  }
  function saved(req,ref,record,chip,onUndo) {
    if(!req.active() || req.number!==sequence || !ref?.id || ref.id===TimeData.START_ID ||
       ref.path!=='users/'+req.uid+'/activities/'+ref.id)return;
    const entry=current={req,ref,record,chip,onUndo,until:Date.now()+lifetime};
    const name=record.activity+(record.direction?' · '+record.direction.toUpperCase():'');
    const end=record.timestamp.slice(11,16), interval=HomeDay.interval(ref.id);
    receipt.classList.toggle('quick',!!chip);
    $('#savedName').textContent=chip?record.activity:name;
    $('#savedTime').hidden=$('#savedDetail').hidden=!chip;
    if(chip) {
      $('#savedTime').textContent=end;
      const detail=$('#savedDetail');
      detail.textContent=[record.tag,record.direction?.toUpperCase()].filter(Boolean).join(' · ');
      if(interval) {
        const range=document.createElement('span');
        range.textContent=' · '+interval.from+' – '+end;
        detail.append(range);
      }
    }
    $('#savedDuration').textContent=interval?.elapsed || (chip?'':end);
    undo.setAttribute('aria-label','Annulla inserimento di '+name);
    receipt.hidden=false;
    syncChip();
    timer=setTimeout(finish,lifetime);
    requestAnimationFrame(()=>{
      if(current!==entry)return;
      const rect=receipt.getBoundingClientRect();
      if(rect.top<0 || rect.bottom>(window.visualViewport?.height || innerHeight)-6) {
        document.body.append(receipt);
        receipt.classList.add('floating');
      }
      confirmationMotion(false);
      motion(entry.chip,[{transform:'scale(.96)'},{transform:'scale(1.035)',offset:.55},{transform:'scale(1)'}],240);
    });
  }

  undo.onclick=async()=>{
    const entry=current;
    if(!entry || !entry.req.active() || undo.disabled)return;
    if(Date.now()>=entry.until){hide();return;}
    const {ref,record,req}=entry;
    clearTimeout(timer);
    undo.disabled=true;
    try {
      // Only remove this exact write. A subsequent edit, even from another
      // device, must not be discarded by an old confirmation button.
      const removed=await db.runTransaction(async tx=>{
        const doc=await tx.get(ref);
        if(current!==entry || !req.active() || !doc.exists)return false;
        const data=doc.data();
        if(Object.keys(data).length!==Object.keys(record).length ||
          Object.keys(record).some(k=>data[k]!==record[k]))return false;
        tx.delete(ref);
        return true;
      });
      if(!req.active())return;
      if(removed)entry.onUndo();
      if(current!==entry)return;
      finish();
      showToast(removed?'Inserimento annullato':'Voce modificata o già rimossa. Nessuna modifica.',2400);
    } catch {
      if(current!==entry || !req.active())return;
      const remaining=entry.until-Date.now();
      if(remaining>0){
        undo.disabled=false;
        timer=setTimeout(hide,remaining);
      }else hide();
      showToast('Annullamento non riuscito. Controlla la connessione.',3000);
    }
  };
  window.addEventListener('pageshow',()=>{
    if(current && Date.now()>=current.until)hide();
  });

  // Capture the positions before a data change. Ignore the first load,
  // metadata-only snapshots and ordinary redraws of the same view.
  function capture() {
    if(list.hidden || reduced.matches || document.body.classList.contains('home-still') || document.hidden || !list.animate)return null;
    const positions=new Map();
    for(const node of list.querySelectorAll('li')) {
      positions.set(node.dataset.eventId,{node,top:node.offsetTop});
    }
    const bars=new Map(Array.from(chart.children,node=>[node.dataset.eventId,node]));
    return {positions,bars,values:metrics.map(selector=>$(selector).textContent)};
  }
  function play(before) {
    if(!before || reduced.matches || document.hidden)return;
    metrics.forEach((selector,i)=>{
      const node=$(selector);
      if(node.textContent!==before.values[i])motion(node,[
        {opacity:.35,transform:'translateY(4px) scale(.97)'},
        {opacity:1,transform:'scale(1.045)',offset:.55},
        {transform:'none'}
      ],280);
    });
    const moves=Array.from(list.children,node=>({node,top:node.offsetTop}));
    for(const {node,top} of moves) {
      const id=node.dataset.eventId, old=before.positions.get(id);
      if(!old)motion(node,[{opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],260,35);
      else if(old.top!==top)motion(node,[{transform:'translateY('+(old.top-top)+'px)'},{transform:'none'}],260);
      before.positions.delete(id);
    }
    for(const {node,top} of before.positions.values()) {
      const event=node.querySelector('.t-event');
      event.classList.add('departing');
      event.inert=true;
      event.setAttribute('aria-hidden','true');
      event.style.top=top+'px';
      list.append(event);
      const fade=motion(event,[{opacity:.8},{opacity:0,transform:'translateX(10px)'}],140);
      if(fade)fade.onfinish=fade.oncancel=()=>event.remove();
      else event.remove();
    }
    if(!before.bars.size && chart.childElementCount) {
      motion(chart,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],300);
      return;
    }
    const bars=Array.from(chart.children);
    for(const node of bars) {
      const old=before.bars.get(node.dataset.eventId);
      const from=old?.style.flexGrow || '0',to=node.style.flexGrow;
      if(from!==to)motion(node,[{flexGrow:from},{flexGrow:to}],330);
      before.bars.delete(node.dataset.eventId);
    }
    // Keep a disappearing segment in the flex calculation until its neighbours expand.
    if(bars.length)for(const node of before.bars.values()) {
      const next=bars.find(b=>b.dataset.stamp>node.dataset.stamp);
      chart.insertBefore(node,next || null);
      const shrink=motion(node,[{flexGrow:node.style.flexGrow},{flexGrow:0,opacity:0}],300);
      if(shrink)shrink.onfinish=shrink.oncancel=()=>node.remove();
      else node.remove();
    }
  }
  return {request,saved,reset,capture,play,syncChip};
})();
