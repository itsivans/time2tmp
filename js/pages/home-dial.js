// The dial always uses local clock positions. Durations use elapsed milliseconds.
const HomeDial=(()=>{
  const wheel=$('#clockWheel'),center=$('#dialCenter'),items=$('#dialItems');
  const panel=$('#dayDial'),list=$('#timeline'),switcher=$('#daySwitch');
  const clock=t=>new Date(t).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const minute=t=>{const d=new Date(t);return d.getHours()*60+d.getMinutes()+d.getSeconds()/60;};
  const point=(m,r)=>[120+r*Math.sin(Math.PI*m/720),120-r*Math.cos(Math.PI*m/720)].map(v=>v.toFixed(2));
  function arc(a,b,r){return 'M'+point(a,r).join(' ')+' A'+r+' '+r+' 0 '+(b-a>720?1:0)+' 1 '+point(b,r).join(' ');}
  let scope=null,rows=[],index=0,mode='dial',latest=null,nextUpdate=Infinity;
  const active=()=>scope && scope.uid===auth.currentUser?.uid;
  let face='<circle cx="120" cy="120" r="96" fill="none" stroke="var(--edge)" stroke-width="14"/>';
  for(let i=0;i<96;i++){
    const [x,y]=point(i*15,115),[a,b]=point(i*15,i%4?112:108);
    face+='<line x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" stroke="var(--soft)" stroke-opacity="'+(i%4 ? .35 : .88)+'" stroke-width="'+(i%4?1:1.55)+'"/>';
  }
  for(const m of [0,360,720,1080]){
    const [x,y]=point(m,75);
    face+='<text x="'+x+'" y="'+y+'" dy=".34em" text-anchor="middle" fill="var(--soft)" font-size="15">'+String(m/60).padStart(2,'0')+'</text>';
  }
  function draw(){
    const now=minute(Date.now());
    let svg=face;
    rows.forEach((v,i)=>{
      const gap=Math.min(3,(v.b-v.a)*.16);
      svg+='<path d="'+arc(v.a+gap,v.b-gap,96)+'" fill="none" stroke="'+v.color+'" stroke-width="'+(i===index?21:14)+'" opacity="'+(i===index?1:.84)+'"/>';
    });
    const [x,y]=point(now,96);
    wheel.innerHTML=svg+'<circle cx="'+x+'" cy="'+y+'" r="7" stroke="var(--paper)" stroke-width="3" fill="var(--brand)"/>';
  }
  function select(i){
    if(!active() || !rows.length)return;
    index=(i+rows.length)%rows.length;
    const row=rows[index];
    draw();
    center.querySelector('span').textContent=row.name;
    center.querySelector('b').textContent=row.duration;
    center.querySelector('small').textContent=row.range;
    center.setAttribute('aria-label',row.name+', '+row.range+', '+row.duration+'. Apri sessione');
    center.onclick=()=>{if(active() && scope.sessions.has(row.id))SessionView.showSession(scope.sessions.get(row.id));};
    const end=Math.min(rows.length,Math.max(3,index+2));
    const visible=rows.slice(Math.max(0,end-3),end).reverse();
    const previous=document.activeElement;
    const restore=items.contains(previous)?previous.dataset.eventId:null;
    items.replaceChildren();
    for(const entry of visible){
      const line=document.createElement('div'),b=document.createElement('button');
      b.type='button';
      b.className='dial-item';
      b.dataset.eventId=entry.id;
      b.setAttribute('aria-pressed',String(row===entry));
      b.style.setProperty('--tone',entry.color);
      b.innerHTML='<i></i><strong></strong><time></time><small></small>';
      b.querySelector('time').textContent=clock(entry.end);
      b.querySelector('strong').textContent=entry.name;
      b.querySelector('small').textContent=entry.duration;
      b.onclick=()=>select(rows.indexOf(entry));
      const edit=entry.edit.cloneNode(true);
      edit.onclick=()=>entry.edit.click();
      line.append(b,edit);
      items.append(line);
      if(restore===entry.id)b.focus({preventScroll:true});
    }
  }
  function view(){
    const show=rows.length>0&&mode==='dial';
    panel.hidden=!show;
    switcher.hidden=!rows.length;
    list.hidden=show;
    $('#dayColors').hidden=show||!$('#dayLegend').children.length;
    $('#dialMode').setAttribute('aria-pressed',String(show));
    $('#listMode').setAttribute('aria-pressed',String(!show));
    $('#dayMore').textContent='Tutte le attività ('+list.querySelectorAll('li').length+')';
    if(show)select(index);
  }
  function change(next){
    if(!active())return;
    mode=next;
    UserStorage.set('dayView',scope.uid,mode);
    view();
  }
  $('#listMode').onclick=$('#dayMore').onclick=()=>change('list');
  $('#dialMode').onclick=()=>change('dial');
  $('#dialPrev').onclick=()=>select(index-1);
  $('#dialNext').onclick=()=>select(index+1);
  function move(e){
    const r=wheel.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
    if(Math.hypot(x,y)<r.width*.25)return;
    const at=(Math.atan2(x,-y)*720/Math.PI+1440)%1440;
    const id=rows.findIndex(v=>at>=v.a&&at<v.b);
    if(id>=0&&id!==index)select(id);
  }
  wheel.onpointerdown=e=>{wheel.setPointerCapture(e.pointerId);move(e);};
  wheel.onpointermove=e=>{if(wheel.hasPointerCapture(e.pointerId))move(e);};
  wheel.addEventListener('touchstart',e=>e.stopPropagation(),{passive:true});
  function reset(){
    scope=null;rows=[];latest=null;index=0;nextUpdate=Infinity;
    wheel.replaceChildren();items.replaceChildren();
    for(const el of center.children)el.textContent='';
    center.removeAttribute('aria-label');
    center.onclick=null;
    panel.hidden=switcher.hidden=true;list.hidden=false;
  }
  function render(owner,segments,edits,duration){
    const previous=rows[index]?.id;
    scope=owner;
    mode=UserStorage.get('dayView',scope.uid,'dial')==='list'?'list':'dial';
    const now=Date.now();
    nextUpdate=segments.find(v=>v.end>now)?.end??Infinity;
    rows=segments.filter(v=>edits.has(v.id)&&v.end<=now).map(v=>{
      const color=SessionView.color(v.tag);
      return {id:v.id,a:minute(v.start),b:minute(v.end),end:v.end,color,
        name:v.activity+(v.direction?' · '+v.direction.toUpperCase():''),
        duration:duration(v.end-v.start),range:clock(v.start)+'–'+clock(v.end),edit:edits.get(v.id)};
    });
    const last=rows.at(-1)?.id;
    index=last===latest?rows.findIndex(v=>v.id===previous):-1;
    if(index<0)index=Math.max(0,rows.length-1);
    latest=last;
    view();
  }
  function tick(){
    if(!active())return;
    if(Date.now()>=nextUpdate)HomeDay.refreshCategories();
    else if(!panel.hidden)draw();
  }
  return {render,reset,tick};
})();
