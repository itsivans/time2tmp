/* Read-only session views, shared by the timeline and statistics. */
const SessionView = (() => {
  'use strict';
  const panel = $('#sessionExplorer');
  const dialog = $('#sessionDialog');
  const wide = matchMedia('(min-width:861px)');
  const icons = new Map([
    ['sleep',['sleep','moon-star']], ['nap',['sleep','moon-star']],
    ['gaming',['play','gamepad-2']], ['trading',['finance','chart-no-axes-combined']],
    ['crypto',['finance','chart-no-axes-combined']], ['exercise',['gym','dumbbell']],
    ['work',['work','briefcase-business']], ['study',['gym','book-open']],
    ['survive',['food','utensils']], ['food',['food','utensils']], ['traffico',['gym','car']]
  ]);
  function style(tag) {
    const key=String(tag).toLowerCase();
    if(icons.has(key)) return icons.get(key);
    const palette=['work','sleep','finance','gym','food','play'];
    let hash=0;
    for (const char of key) hash=(hash*31+char.charCodeAt(0))>>>0;
    return [palette[hash%palette.length],'tag'];
  }
  const color = tag => 'var(--'+style(tag)[0]+')';
  const label = tag => tag==='Sleep'?'Sonno':escapeHtml(tag);
  const icon = (name,extra='') => `<svg aria-hidden="true" class="t-icon ${extra}" viewBox="0 0 24 24"><use href="${panel?'../':''}assets/icons/sessions.svg#${name}"></use></svg>`;
  const token = tag => `<span class="t-token" style="--color:${color(tag)}">${icon(style(tag)[1])}</span>`;
  const arrow = () => icon('chevron-right','t-forward');
  const clockFormat = new Intl.DateTimeFormat('it-IT',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const dateShort = new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short'});
  const dateWeek = new Intl.DateTimeFormat('it-IT',{day:'numeric',weekday:'short'});
  const dateLong = new Intl.DateTimeFormat('it-IT',{day:'numeric',weekday:'long'});
  const date = (day,fmt=dateShort) => fmt.format(new Date(day+'T12:00:00'));
  const clock = stamp => clockFormat.format(stamp);
  const span = part => part.end-part.start;
  const hours = part => clock(part.start)+' – '+clock(part.end);
  const sleepTag = 'Sleep';
  function duration(ms) {
    const m=Math.round(ms/60000);
    if (ms>0 && !m) return '&lt;1m';
    if (m<60) return m+'m';
    return Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':'');
  }
  function band(parts,max) {
    return `<span class="t-band" aria-hidden="true">${parts.map(p=>
      `<i style="width:${100*span(p)/max}%"></i>`).join('')}</span>`;
  }
  function report(action,text) {
    return `<button type="button" class="t-report" data-action="${action}">${text}${icon('arrow-right')}</button>`;
  }
  function inspectSession(s) {
    const sleep = s.tag===sleepTag;
    const split = 100*span(s.parts[0])/span(s);
    const midnight = split>=15 && split<=85 ? `<span style="left:clamp(50px,${split}%,100% - 50px)">00:00</span>` : '';
    const day = panel && s.parts[0].day>=first ? s.parts[0].day : s.day;
    const footer = s.fromMidnight ? 'Conteggio da mezzanotte. Manca un evento del giorno precedente.' :
      `${sleep?'La notte':'La sessione'} è assegnata a ${date(s.day,dateLong)}, giorno ${sleep?'del risveglio':'di fine'}.`;
    return `<div class="t-inspect" style="--color:${color(s.tag)}">
      <div class="t-flex">${token(s.tag)}<div class="t-heading"><h2>${label(s.tag)}</h2>
        <small>${escapeHtml(s.activity)} · ${date(s.day)}</small></div></div>
      <div class="t-total"><b>${duration(span(s))}</b><span>${sleep?'di sonno':'in una sessione'}</span></div>
      <div class="t-tape">${band(s.parts,span(s))}
        <div class="t-axis">${clock(s.start)}${midnight}<time>${clock(s.end)}</time></div>
      </div>
      <h3>Tempo per giorno</h3>
      ${s.parts.map((p,i)=>`<div class="t-slice">
        <i class="${s.parts.length>1&&!i?'t-faint':''}"></i>
        <span>${date(p.day,dateLong)}<small>${hours(p)}</small></span>
        <span class="t-duration">${duration(span(p))}</span>
      </div>`).join('')}
      <p class="t-foot">${footer}</p>
      ${panel?report('day','Vedi il totale di '+date(day,dateLong)):
        `<a class="t-report" href="pages/statistics.html#sessioni/${s.end}">Vedi sessioni · ${label(s.tag)} ${icon('arrow-right')}</a>`}
    </div>`;
  }
  function inspectDay(row) {
    const midnight=Date.parse(row.day+'T00:00:00');
    const end=Date.parse(TimeData.shiftDate(row.day,1)+'T00:00:00');
    const scale=100/(end-midnight);
    let cursor=midnight;
    const bars=row.parts.map(p=>{
      const gap=p.start-cursor;
      cursor=p.end;
      return `<i style="margin-left:${scale*gap}%;width:${scale*span(p)}%"></i>`;
    }).join('');
    return `<div class="t-inspect" style="--color:${color(tag)}">
      <div class="t-flex">${token(tag)}<div class="t-heading"><h2>${date(row.day,dateLong)}</h2><small>${label(tag)} · tempo nel giorno</small></div></div>
      <div class="t-total"><b>${duration(row.ms)}</b><span>su ${duration(end-midnight)}</span></div>
      <div class="t-tape"><span class="t-band" aria-hidden="true">${bars}</span>
        <div class="t-axis">00:00<span style="left:${scale*(Date.parse(row.day+'T12:00:00')-midnight)}%">12:00</span><time>24:00</time></div>
      </div>
      <h3>${row.parts.length===1?'Intervallo':'Intervalli'}</h3>
      ${row.parts.map((p,i)=>{
        const s=p.session, el=s?'button':'div';
        const info=s?`${tag===sleepTag?'Risveglio':'Fine'} ${date(s.day)} alle ${clock(s.end)}`:'Sleep automatico';
        return `<${el} class="t-slice" ${s?`data-action="whole" data-index="${i}"`:''}>
          <i class="${row.parts.length>1&&!i?'t-faint':''}"></i>
          <span>${hours(p)}<small>${info}</small></span>
          <span class="t-flex t-duration">${duration(span(p))}${s?arrow():''}</span>
        </${el}>`;
      }).join('')}
      ${report('sessions','Vedi le sessioni intere')}
    </div>`;
  }

  function show(content) {
    dialog.innerHTML=`<button type="button" class="t-square t-x" aria-label="Chiudi" data-action="close">${icon('x')}</button>${content}`;
    dialog.setAttribute('aria-label',dialog.querySelector('h2').textContent);
    if (!dialog.open) dialog.showModal();
    else dialog.querySelector('button').focus();
    dialog.scrollTop=0;
  }
  function clearDialog() {
    dialog.close();
    dialog.replaceChildren();
    dialog.removeAttribute('aria-label');
  }
  dialog.addEventListener('click',event=>{
    if(event.target.closest('[data-action="close"]')) return clearDialog();
    if(event.target!==dialog) return;
    const box=dialog.getBoundingClientRect();
    if(event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom) clearDialog();
  });

  let first, last, sessions=[], automatic=[], tags=[], tag=null, daily=false;
  let rows=[], selected=null, limit=14, cacheOnly=false, pendingEnd=null;
  function reset() {
    clearDialog();
    sessions=[]; automatic=[]; rows=[]; tags=[]; tag=null; selected=null; daily=false; limit=14;
    if (panel) {
      pendingEnd=Number(location.hash.match(/^#sessioni\/(\d{1,15})$/)?.[1]) || null;
      $('#sessionFilters').replaceChildren();
      $('#sessionResults').textContent='Caricamento…';
    }
  }

  function update(items,from,to,auto,offline) {
    first=from; last=to; automatic=auto; cacheOnly=offline;
    sessions=TimeData.activitySessions(items).filter(s=>s.day>=first && s.parts[0].day<=last);
    const available=new Set(sessions.map(s=>s.tag));
    if(automatic.length) available.add(sleepTag);
    const ordered=[sleepTag,'Gaming','Trading'].filter(t=>available.has(t));
    tags=[...new Set([...ordered,...available])];
    const linked=sessions.find(s=>s.end===pendingEnd);
    if(linked) {tag=linked.tag; selected=linked.end; daily=false;}
    pendingEnd=null;
    if(!tags.includes(tag)) tag=tags[0] || sleepTag;
    if(!sessions.length && automatic.length) daily=true;
    limit=14;
    clearDialog();
    render();
  }

  function filters() {
    const main=tags.slice(0,3);
    if(tags.length && !main.includes(tag)) main[2]=tag;
    return main.map(t=>`<button data-action="tag" data-index="${tags.indexOf(t)}" aria-pressed="${t===tag}"
      style="--color:${color(t)}" title="${escapeHtml(t)}">${icon(style(t)[1])}<span>${label(t)}</span></button>`).join('')+
      (tags.length>3?`<button class="t-more" data-action="more" aria-label="Altri tag">${icon('ellipsis')}</button>`:'');
  }

  function render() {
    const year=first.slice(0,4)!==last.slice(0,4);
    $('#sessionDates').textContent=date(first)+(year?' '+first.slice(0,4):'')+' – '+date(last)+' '+last.slice(0,4);
    $('#sessionDays').setAttribute('aria-pressed',String(daily));
    $('#sessionFull').setAttribute('aria-pressed',String(!daily));
    $('#sessionFilters').innerHTML=filters();
    const results=$('#sessionResults');
    results.style.setProperty('--color',color(tag));
    rows=TimeData.sessionRows(sessions,tag,first,last,daily,automatic);
    const index=rows.findIndex(r=>daily?r.day===selected:r.session.end===selected);
    const active=rows[Math.max(index,0)];
    selected=active ? (daily?active.day:active.session.end) : null;
    if (index>=limit) limit=index+1;
    const cache=cacheOnly?'<p class="t-note">Dati locali. Gli intervalli potrebbero essere incompleti.</p>':'';
    if (!active) {
      const empty = daily?'Nessun intervallo in questo periodo.':'Nessuna sessione conclusa in questo periodo.';
      results.innerHTML=cache+`<div class="t-box t-empty">${empty}${!daily && tag===sleepTag && automatic.length?' Lo Sleep automatico compare solo in Giorni.':''}</div>`;
      return;
    }
    const total=rows.reduce((sum,r)=>sum+r.ms,0);
    const max=rows.reduce((n,r)=>Math.max(n,r.ms),0);
    const days=(Date.parse(last)-Date.parse(first))/86400000+1;
    const nights=tag===sleepTag && new Set(rows.map(r=>r.day)).size===rows.length;
    const auto=tag===sleepTag?automatic.reduce((sum,p)=>sum+span(p),0):0;
    const note=daily ?
      `Media su ${days} ${days===1?'giorno':'giorni'}.${auto?' Incluso Sleep automatico per '+duration(auto)+'.':''}` :
      tag===sleepTag?'Solo intervalli registrati. Lo Sleep automatico è escluso.':'Ogni sessione conta una volta, nel giorno in cui finisce.';
    results.innerHTML=cache+`<div class="t-columns t-stats">
      <section class="t-box" aria-label="${label(tag)}">
        <div class="t-measures">
          <div><span>${daily?'Media al giorno':'Durata media'}</span><strong>${duration(total/(daily?days:rows.length))}</strong></div>
          <div><span>${daily?'Giorni con dati':nights?'Notti':'Sessioni'}</span><strong>${rows.length}</strong></div>
          <div><span>Tempo totale</span><strong>${duration(total)}</strong></div>
        </div>
        <div class="t-list-head"><span>${daily?'Giorno':tag===sleepTag?'Data del risveglio':'Data di fine'}</span><span>${daily?'Totale':'Durata'}</span></div>
        ${rows.slice(0,limit).map((r,i)=>{
          const caption = r.session?hours(r.session):r.parts.length>1?r.parts.length+' intervalli':
            r.parts[0].automatic?'Automatico':hours(r.parts[0]);
          return `<button class="t-data-row" data-action="row" data-index="${i}" ${wide.matches?'aria-pressed="'+(r===active)+'"':''}>
            <span class="t-date">${date(r.day,days<=7?dateWeek:dateShort)}</span><span class="t-when">${caption}</span>
            ${band(r.parts,max)}<span class="t-duration">${duration(r.ms)}</span>${arrow()}
          </button>`;
        }).join('')}
        ${rows.length>limit?'<button class="t-more-rows" data-action="load">Mostra altre righe</button>':''}
        <p class="t-foot">${note}</p>
      </section>
      ${wide.matches?`<section class="t-box" aria-live="polite">${daily?inspectDay(active):inspectSession(active.session)}</section>`:''}
    </div>`;
  }

  function choose(action,index) {
    const current=rows.find(r=>(daily?r.day:r.session.end)===selected);
    let next=null;
    if(action==='more') {
      return show(`<h2>Tutti i tag</h2><div class="t-popup-list">${tags.map((t,i)=>
        `<button data-action="tag" data-index="${i}">${token(t)}<span>${label(t)}</span>${t===tag?icon('check'):arrow()}</button>`
      ).join('')}</div>`);
    }
    if(action==='tag') {
      tag=tags[index];limit=14;selected=null;clearDialog();
    } else if(action==='row') {
      next=rows[index];
    } else if(action==='load') {
      limit+=28;
    } else if(action==='days'||action==='sessions') {
      if(daily===(action==='days')) return;
      daily=action==='days';
      selected=daily?current?.day:current?.parts.find(p=>p.session)?.session.end;
      limit=14;clearDialog();
    } else if(action==='day' && current?.session) {
      const start=current.session.parts[0].day;
      daily=true;selected=start>=first?start:current.day;
    } else if(action==='whole' && current) {
      const s=current.parts[index].session;
      if(s.day>last) {
        clearDialog();
        pendingEnd=s.end;
        $('#perEnd').value=s.day;
        $('#perApply').click();
        return;
      }
      daily=false;selected=s.end;
    } else return;
    if(next) selected=daily?next.day:next.session.end;
    render();
    if(action==='row'||action==='whole'||action==='day') {
      const active=rows.find(r=>(daily?r.day:r.session.end)===selected);
      if(!wide.matches && active) show(daily?inspectDay(active):inspectSession(active.session));
      else $('#sessionResults [aria-pressed="true"]')?.focus({preventScroll:true});
    } else if(action==='tag') {
      $('#sessionFilters [aria-pressed="true"]')?.focus({preventScroll:true});
    }
  }

  if(panel) {
    const handle=event=>{
      const button=event.target.closest('button[data-action]');
      if(button) choose(button.dataset.action,Number(button.dataset.index));
    };
    panel.addEventListener('click',handle);
    dialog.addEventListener('click',handle);
    wide.addEventListener('change',()=>{
      clearDialog();
      if(first && tags.length) render();
    });
    $('#sessionPeriod').onclick=()=>{
      const controls=$('#sessionRange');
      controls.hidden=!controls.hidden;
      $('#sessionPeriod').setAttribute('aria-expanded',String(!controls.hidden));
    };
  }
  return {token, color, reset, update, showSession:s=>show(inspectSession(s))};

})();
