$('#trustedDevice').checked = UserStorage.trusted();
/* ===== Page-Specific Code (uses external utils.js, config.js, theme.js) ===== */

    // DOM elements
    const authBox    = $('#authBox');
    const appBox     = $('#appBox');
    const statuschip = $('#statuschip');
    const whoEl      = $('#who');
    const msg        = $('#msg');
    const nickPop    = $('#nickPop');
    const nickInput  = $('#nickInput');
    const lastEl     = $('#lastRecord');


    // Rate limiter for add button (prevent spam)
    const addRateLimiter = createRateLimiter(1000);

    // Initialize network detection
    initNetworkDetection();

    let customTime = false;
    $('#dateTime').addEventListener('input', () => { customTime = !!$('#dateTime').value; });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) updateTimeRemaining();
    });

    function renderClock() {
      const {value:bedtime}=SettingsService.getBedtime();
      const {minutes,percent,configured,late}=TimeData.timeRemaining(new Date(),bedtime,HomeDay.lastWake());
      const hours=Math.floor(minutes/60);
      $('#timeLabel').textContent=late && minutes>0?'In ritardo':'Rimangono';
      $('#clockTarget').textContent=configured?'Letto · '+bedtime:'A mezzanotte';
      const duration=[hours?hours+'h':'',minutes%60 || !hours?minutes%60+'m':''].filter(Boolean).join(' ');
      $('#timeLeft').textContent=configured && !minutes?'È ora':duration;
      $('#clockCard').classList.toggle('late',late && minutes>0);
      $('#progressFill').style.width=percent+'%';
      $('#clockHint').textContent=configured?'Modifica l’orario di sonno':'Imposta l’orario di sonno';
    }
    function updateTimeRemaining() {
      HomeDay.refreshDay();
      HomeDial.tick();
      HomeWeek.refresh();
      QuickHints.refresh();
      quickTime.refresh();
      if (!customTime && document.activeElement !== $('#dateTime')) $('#dateTime').value = getLocalISODateTimeNow();
      renderClock();
    }

    const manualToggle = $('#toggleManual');
    function showManual(open) {
      if(open) quickTime.close();
      manualToggle.setAttribute('aria-expanded',String(open));
      manualToggle.textContent = open ? '− Chiudi inserimento' : '＋ Altra attività';
      if(open) $('#activity').focus();
    }
    manualToggle.onclick = () => showManual(manualToggle.getAttribute('aria-expanded')!=='true');

    // Initialize keyboard shortcuts
    initKeyboardShortcuts({
      'ctrl+k': () => !$('.composer').inert && !$('dialog[open]') && showManual(true),
      'ctrl+enter': () => !$('dialog[open]') && $('#addBtn').offsetWidth && $('#addBtn').click()
    });

    /* ===== Helpers ===== */
    function setMsg(t){ msg.textContent = t || ''; }

    $('#dismissGuide').onclick=()=>{
      const uid=auth.currentUser?.uid;
      if(uid) UserStorage.set('guideDismissed',uid,true);
      $('#firstSteps').hidden=true;
    };

    function refreshPreferences() {
      populateTagDropdown();
      renderTemplates();
      HomeDay.refreshCategories();
      HomeWeek.refresh();
      renderClock();
    }
    function applyHomeOptions() {
      const uid=auth.currentUser?.uid;
      document.body.classList.toggle('home-still',!!uid && UserStorage.get('homeMotion',uid,true)===false);
      HomeStart.syncMotion();
    }
    window.addEventListener('pageshow',applyHomeOptions);
    window.addEventListener('storage',e=>{
      if(e.key?.endsWith(':homeMotion'))applyHomeOptions();
      if(e.key?.endsWith(':lineIcons')&&auth.currentUser&&SettingsService.getCachedSettings())renderTemplates();
    });

    function updateWho(user){
      const nick = loadNick().trim();
      whoEl.textContent = nick || nameFromEmail(user.email) || 'utente';
    }

    function toggleNickPop(show){
      if (show) {
        const user = auth.currentUser;
        const current = (loadNick().trim()) || (user ? nameFromEmail(user.email) : '');
        nickInput.value = current;
        nickPop.classList.add('show');
      } else {
        nickPop.classList.remove('show');
      }
    }

    /* ===== Activity Autocomplete ===== */
    const activityCounts = new Map(); // activity -> count
    const MIN_COUNT = 2; // Only show activities used at least this many times

    function updateActivitySuggestions(uid,docs) {
      activityCounts.clear();
      QuickHints.history(uid,docs);
      for(const doc of docs){
        const row=doc.data();
        if(TimeData.isStart({...row,id:doc.id})||typeof row.activity!=='string')continue;
        const name=row.activity.trim();
        if(name)activityCounts.set(name,(activityCounts.get(name)||0)+1);
      }
      updateSuggestionsDatalist();
    }

    function updateSuggestionsDatalist() {
      const datalist = $('#activitySuggestions');
      datalist.innerHTML = '';

      // Filter: only activities used at least MIN_COUNT times
      // Sort: by frequency (most used first)
      const frequent = Array.from(activityCounts.entries())
        .filter(([_, count]) => count >= MIN_COUNT)
        .sort((a, b) => b[1] - a[1]) // Sort by count descending
        .map(([activity]) => activity);

      frequent.forEach(activity => {
        const option = document.createElement('option');
        option.value = activity;
        datalist.appendChild(option);
      });
    }

    /* ===== Tag Dropdown (from SettingsService) ===== */
    function populateTagDropdown() {
      const select = $('#tag');
      const tags = SettingsService.getAllTags();

      // Keep placeholder, clear rest
      const selected = select.value;
      select.innerHTML = '<option value="">Tag</option>';

      // Add tags from settings
      tags.forEach(tag => {
        const option = document.createElement('option');
        option.value = tag.name;
        option.textContent = tag.name;
        select.appendChild(option);
      });
      if (tags.some(tag => tag.name === selected)) select.value = selected;
    }

    /* ===== Quick Templates ===== */
    const iconsByName=new Map([
      ['cinese','book-open'],['chinese','book-open'],['trading','chart-no-axes-combined'],
      ['crypto','chart-no-axes-combined'],['gaming','gamepad-2'],['palestra','dumbbell'],
      ['lavoro','briefcase-business'],['food','utensils'],['cena','utensils'],['casa','house']
    ]);
    const iconsBySlot=new Map([['home','house'],['leave','house'],['in','briefcase-business'],
      ['out','briefcase-business'],['gym','dumbbell'],['gymEnd','dumbbell'],['wake','moon-star']]);
    function quickIcon(tpl) {
      // Only presentation changes. Keep unrecognized custom symbols as entered.
      const icon=iconsByName.get(tpl.name.trim().toLowerCase())||iconsBySlot.get(Routines.slot(tpl));
      if(icon && UserStorage.get('lineIcons',auth.currentUser.uid,true)!==false)
        return '<svg class="quick-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="assets/icons/sessions.svg#'+icon+'"/></svg>';
      return '<span class="emoji">'+escapeHtml(tpl.emoji||'📌')+'</span>';
    }

    function makeTemplateChip(tpl, type) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.setAttribute('aria-label', [tpl.name, tpl.direction?.toUpperCase(), tpl.tag].filter(Boolean).join(' · '));
      chip.className = `template-chip ${type}`;
      chip.dataset.id = tpl.id;
      chip.title = `Tag: ${tpl.tag}`;

      const dotHtml = (type !== 'solo')
        ? `<span class="tpl-dot"></span>`
        : '';

      chip.innerHTML = `
        ${dotHtml}
        ${quickIcon(tpl)}
        <span class="tpl-name">${escapeHtml(tpl.name)}</span>
      `;
      chip.onclick = () => quickTime.choose(chip, tpl);
      return chip;
    }

    function renderTemplates() {
      const pairsGrid   = $('#tplPairsGrid');
      const unpairedRow = $('#tplUnpairedRow');
      const colHeaders  = $('#tplColHeaders');
      const templates   = SettingsService.getTemplates();

      pairsGrid.innerHTML   = '';
      unpairedRow.innerHTML = '';

      const { pairs, unpaired } = QuickOrder.layout(templates);

      // Paired rows
      if (pairs.length > 0) {
        colHeaders.classList.remove('hidden');
        pairs.forEach(pair => {
          const row = document.createElement('div');
          row.className = 'tpl-pair-row';
          row.appendChild(makeTemplateChip(pair.in,  'in'));
          row.appendChild(makeTemplateChip(pair.out, 'out'));
          pairsGrid.appendChild(row);
        });
      } else {
        colHeaders.classList.add('hidden');
      }

      // Unpaired / solo chips
      if (unpaired.length > 0) {
        unpairedRow.classList.remove('hidden');
        unpaired.forEach(tpl => {
          unpairedRow.appendChild(makeTemplateChip(tpl, 'solo'));
        });
      } else {
        unpairedRow.classList.add('hidden');
      }

      // "+ Aggiungi" button always in unpaired row
      unpairedRow.classList.remove('hidden');
      const addBtn = document.createElement('a');
      addBtn.href = 'pages/settings.html#templates';
      addBtn.className = 'template-add';
      addBtn.innerHTML = '<span>+</span> Aggiungi';
      unpairedRow.appendChild(addBtn);
      quickTime.rebind(templates);
      HomeFeedback.syncChip();
      QuickHints.refresh();
    }

    // Keep the draft in the Home view only. Both modes use the same event writer.
    const quickTime = (() => {
      const form=$('#quickTimeForm'), input=$('#quickTime'), save=$('#quickSave'), error=$('#quickTimeError');
      let draft=null;
      const enabled=uid=>UserStorage.get('confirmQuickTime',uid,true)!==false;

      function close(restoreFocus=false) {
        const chip=draft?.chip;
        draft=null;
        chip?.removeAttribute('aria-pressed');
        form.hidden=true;
        input.value=error.textContent='';
        input.removeAttribute('aria-label');
        input.removeAttribute('aria-invalid');
        if(restoreFocus)chip?.focus({preventScroll:true});
      }

      function refresh() {
        if(!draft)return;
        const now=getLocalISODateTimeNow();
        if(draft.uid!==auth.currentUser?.uid || !enabled(draft.uid)) {
          close();
          return;
        }
        if(!now.startsWith(draft.date)) {
          close();
          showToast('È cambiato il giorno. Scegli di nuovo l’attività.');
          return;
        }
        const value=input.value, stamp=draft.date+'T'+value;
        const complete=value.length===5;
        let problem='';
        if(complete) {
          const date=new Date(stamp);
          if(!TimeData.validTimestamp(stamp) || date.getHours()!==Number(value.slice(0,2)))problem='Ora non valida.';
          else if(stamp>now)problem='Scegli un orario entro le '+now.slice(11)+'.';
          else if(HomeDay.hasMinute(stamp))problem='C’è già un’attività a quest’ora.';
        }
        error.textContent=problem;
        input.setAttribute('aria-invalid',String(!!problem));
        save.disabled=!complete || !!problem;
        if(!save.disabled)return stamp;
      }

      function commit({uid,chip,template},timestamp) {
        if(!timestamp || uid!==auth.currentUser?.uid)return;
        let record;
        try {
          record=TimeData.activity({activity:template.name,tag:template.tag,timestamp,
            direction:template.direction,location:template.location});
        } catch(e) {return showToast(e.message);}
        if(!addRateLimiter.canProceed())return showToast('⏱️ Attendi un momento');
        close(true);
        return saveHomeEvent(uid,record,chip);
      }

      function choose(chip,template) {
        const uid=auth.currentUser?.uid;
        if(!uid)return;
        const now=getLocalISODateTimeNow(), date=now.slice(0,10);
        const next={uid,chip,template,date};
        if(!enabled(uid))return commit(next,now);
        showManual(false);
        // Switching buttons should keep the time just typed.
        if(!draft || draft.date!==date || draft.uid!==uid)input.value=now.slice(11);
        draft?.chip.removeAttribute('aria-pressed');
        draft=next;
        chip.setAttribute('aria-pressed','true');
        input.setAttribute('aria-label','Ora di fine · '+chip.getAttribute('aria-label'));
        form.hidden=false;
        refresh();
        input.focus();
        input.select();
      }

      // Preferences can arrive again while the user is typing.
      function rebind(templates) {
        if(!draft)return;
        const t=draft.template;
        const same=templates.some(item=>['id','name','tag','direction','location'].every(k=>item[k]===t[k]));
        const chip=Array.from(document.querySelectorAll('#templatesSection .template-chip')).find(b=>b.dataset.id===t.id);
        if(!same || !chip)return close();
        draft.chip=chip;
        chip.setAttribute('aria-pressed','true');
      }

      input.onfocus=()=>input.select();
      input.onclick=()=>input.select();
      input.oninput=()=>{
        let digits=input.value.replace(/\D/g,'').slice(0,4);
        if(digits.length===3 && Number(digits[0])>2)digits='0'+digits;
        const value=digits.length>2?digits.slice(0,2)+':'+digits.slice(2):digits;
        if(input.value!==value)input.value=value;
        refresh();
      };
      form.onsubmit=e=>{
        e.preventDefault();
        const stamp=refresh();
        if(stamp)commit(draft,stamp);
      };
      form.onkeydown=e=>{
        if(e.key==='Escape'){e.preventDefault();close(true);}
      };
      $('#quickCancel').onclick=()=>close(true);
      window.addEventListener('pageshow',refresh);
      window.addEventListener('storage',e=>{if(e.key?.endsWith(':confirmQuickTime'))refresh();});
      return {choose,close,refresh,rebind};
    })();

    updateTimeRemaining();
    setInterval(updateTimeRemaining, 60000);

    async function saveHomeEvent(uid,record,chip=null) {
      const request=HomeFeedback.request(uid);
      const ref=await safeFirebaseCall(()=>Guide.save(uid,record),'Errore nel salvataggio');
      if(!ref || !request.active())return ref;
      HomeFeedback.saved(request,ref,record,chip,()=>addRateLimiter.reset());
      return ref;
    }

    /* ===== Last Record Display (with sanitization) ===== */
    function setLast(rec){
      if(!rec){ lastEl.textContent=''; return; }
      const {activity, tag, timestamp} = rec;
      lastEl.textContent = `Ultimo inserito: «${activity || ''}» — ${tag || '-'} • ${formatTimestamp(timestamp || '')}${rec.direction ? ' • ' + rec.direction.toUpperCase() : ''}`;
    }

    function saveLast(rec, uid = auth.currentUser?.uid){ if(uid) UserStorage.set('last_record', uid, rec); }
    function loadLast(uid){ return UserStorage.get('last_record', uid, null); }

    /* ===== Auth State ===== */
    auth.onAuthStateChanged(async user => {
      if (auth.currentUser?.uid !== user?.uid) return;
      applyHomeOptions();
      appBox.inert=true;
      appBox.classList.add('pending-preferences');
      $('.composer').inert=true;
      $('.composer').setAttribute('aria-busy','true');
      quickTime.close();
      HomeFeedback.reset();
      HomeWeek.reset();
      QuickHints.reset(user?.uid);
      addRateLimiter.reset();
      Guide.stop();
      QuickOrder.reset();
      DayRecovery.reset();
      await window.firebaseReady;
      if (auth.currentUser?.uid !== user?.uid) return;
      HomeDay.stop();
      $('#firstSteps').hidden=true;
      showManual(false);
      SettingsService.cleanupSettings();
      renderClock();
      activityCounts.clear();
      updateSuggestionsDatalist();
      $('#activity').value = $('#nickInput').value = '';
      $('#addBtn').disabled = false;
      $('#tplPairsGrid').replaceChildren();
      $('#tplUnpairedRow').replaceChildren();
      $('#tag').replaceChildren();
      $('#who').textContent = '';
      toggleNickPop(false);
      customTime = false;
      $('#dateTime').value = getLocalISODateTimeNow();
      document.title = user ? 'Oggi · Tempus' : 'Tempus · Accesso';
      setMsg('');
      if (window.privacyCacheBlocked) setMsg('Chiudi le altre schede del sito e riapri per cancellare la precedente cache offline.');
      if (user) {
        authBox.classList.add('hidden');
        appBox.classList.remove('hidden');
        statuschip.classList.add('show');
        updateWho(user);
        appBox.inert=false;
        HomeStart.reveal();
        Guide.attach(user.uid);

        const dt = $('#dateTime');

        const act = $('#activity');
        act.onkeydown = (e) => { if (e.key === 'Enter') $('#addBtn').click(); };
        act.onfocus   = () => { if (!dt.value) dt.value = getLocalISODateTimeNow(); };

        // Show last record (local first, then from DB)
        setLast(loadLast(user.uid));
        HomeDay.start(user.uid, record => {
          Guide.observe(user.uid,record);
          setLast(record);
          saveLast(record, user.uid);
          $('#firstSteps').hidden=!!record || UserStorage.get('guideDismissed',user.uid,false);
        },renderClock);
        if (auth.currentUser?.uid !== user.uid) return;

        // History is optional. Never hold the quick buttons behind its 200-row query.
        const preferences=SettingsService.loadSettings(user.uid, refreshPreferences);
        HomeWeek.start(user.uid,docs=>updateActivitySuggestions(user.uid,docs));
        await preferences;
        if (auth.currentUser?.uid !== user.uid) return;
        refreshPreferences();
        Guide.loaded(user.uid);
        DayRecovery.start(user.uid);
        appBox.classList.remove('pending-preferences');
        $('.composer').inert=false;
        $('.composer').setAttribute('aria-busy','false');
        if(location.hash==='#riordina' && !$('dialog[open]')) {
          window.history.replaceState(null,'',location.pathname+location.search);
          QuickOrder.open();
        }

        // Migrate localStorage settings (one-time)
        const migrated = await SettingsService.migrateLocalStorageSettings(user.uid);
        if (migrated) {
          showToast('✅ Impostazioni tag sincronizzate nel cloud');
        }

      } else {
        appBox.classList.add('hidden');
        authBox.classList.remove('hidden');
        HomeStart.reveal();
        if(location.hash==='#prova-guida') Guide.openPreview();
        statuschip.classList.remove('show');
        setLast(null);
        $('#pass').value = '';
      }

    });

    /* ===== Auth Actions ===== */
    $('#loginBtn').onclick = async () => {
      const email = $('#email').value.trim();
      const pass  = $('#pass').value;
      if (!email || !pass) return setMsg('Inserisci email e password.');

      await window.firebaseReady;
      await auth.setPersistence($('#trustedDevice').checked ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION);
      setLocal('tt_trusted_device', String($('#trustedDevice').checked));

      showLoading('Accesso in corso...');
      const result = await safeFirebaseCall(
        async () => await auth.signInWithEmailAndPassword(email, pass),
        'Errore di accesso'
      );
      hideLoading();

      if (result) {
        $('#pass').value = '';
        if (/^#wrapped(?:\/\d{4}-\d{2})?$/.test(location.hash)) location.replace('pages/statistics.html'+location.hash);
        else if ($('#trustedDevice').checked !== UserStorage.trustedAtStartup) location.reload();
        else setMsg('Accesso eseguito.');
      }
    };

    $('#signupBtn').onclick = async () => {
      const email = $('#email').value.trim();
      const pass  = $('#pass').value;
      if (!email || !pass) return setMsg('Inserisci email e password.');

      await window.firebaseReady;
      await auth.setPersistence($('#trustedDevice').checked ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION);
      setLocal('tt_trusted_device', String($('#trustedDevice').checked));

      showLoading('Registrazione in corso...');
      const result = await safeFirebaseCall(
        async () => {
          const {user}=await auth.createUserWithEmailAndPassword(email, pass);
          Guide.requested(user.uid);
          await user.sendEmailVerification();
          return true;
        },
        'Errore di registrazione'
      );
      hideLoading();

      if (result) {
        $('#pass').value = '';
        setMsg('Registrazione ok. Verifica la tua email.');
        if ($('#trustedDevice').checked !== UserStorage.trustedAtStartup) location.reload();
      }
    };

    $('#logoutBtn').onclick = async () => {
      if (!confirm('Sei sicuro di voler uscire?')) return;
      try { await signOutSafely(); } catch (error) { showToast('❌ Uscita non completata: ' + error.message); }
    };

    $('#resetPasswordBtn').onclick = async () => {
      const email = $('#email').value.trim();
      if (!email) return setMsg('Inserisci la tua email per recuperare la password.');
      await window.firebaseReady;
      const sent = await safeFirebaseCall(async () => {
        await auth.sendPasswordResetEmail(email);
        return true;
      }, 'Recupero password non riuscito');
      if (sent) setMsg('Se l’indirizzo è registrato, riceverai le istruzioni per recuperare la password.');
    };

    /* ===== Nickname (solo locale) ===== */
    whoEl.onclick = () => toggleNickPop(true);
    $('#cancelNickBtn').onclick = () => toggleNickPop(false);
    $('#saveNickBtn').onclick = () => {
      saveNick(nickInput.value.trim());
      toggleNickPop(false);
      if (auth.currentUser) updateWho(auth.currentUser);
      showToast('✅ Nickname aggiornato');
    };
    $('#clearNickBtn').onclick = () => {
      clearNick();
      toggleNickPop(false);
      if (auth.currentUser) updateWho(auth.currentUser);
      showToast('ℹ️ Nickname rimosso');
    };
    document.addEventListener('click', (e)=>{
      if (!nickPop.classList.contains('show')) return;
      const withinPop = nickPop.contains(e.target);
      const clickedWho = whoEl.contains(e.target);
      if (!withinPop && !clickedWho) toggleNickPop(false);
    });

    /* ===== Add Activity (with rate limiting & validation) ===== */
    $('#addBtn').onclick = async () => {
      const user = auth.currentUser;
      if (!user) return setMsg('Devi essere loggato.');

      // Rate limiting
      if (!addRateLimiter.canProceed()) {
        showToast('⏱️ Attendi un momento prima di aggiungere un\'altra attività');
        return;
      }

      const activity = $('#activity').value.trim();
      const tag      = $('#tag').value;
      const dateTime = customTime && $('#dateTime').value || getLocalISODateTimeNow();

      if (!activity || !tag) return setMsg('Inserisci attività e tag!');
      if (activity.length > 500) return setMsg('Attività troppo lunga (max 500 caratteri)');

      let record;
      try { record = TimeData.activity({ activity, tag, timestamp: dateTime }); }
      catch (error) { return setMsg(error.message); }

      $('#addBtn').disabled = true;
      setMsg('Salvataggio in corso…');
      const result = await saveHomeEvent(user.uid,record);
      if (auth.currentUser?.uid !== user.uid) return;
      $('#addBtn').disabled = false;
      if (result===false) return setMsg('');
      if (!result) return setMsg('Salvataggio non riuscito. Riprova.');
      if ($('#activity').value.trim() === activity && $('#tag').value === tag && (!customTime || $('#dateTime').value === dateTime)) {
        customTime = false;
        $('#activity').value = ''; $('#dateTime').value = getLocalISODateTimeNow(); $('#tag').value = '';
        showManual(false);
      }
      setMsg('');
    };

    /* ===== Service Worker ===== */
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('service-worker.js')
        .then(()=>console.log('✅ Service Worker registrato'))
        .catch(err=>console.warn('❌ SW errore:', err));
    }

// Initialize UI enhancements with pull-to-refresh
    initUIEnhancements({
      scrollAnimations: false,
      onRefresh: async () => {
        const user = auth.currentUser;
        if (user) {
          HomeDay.refreshDay(true);
          updateTimeRemaining();
          showToast('Aggiornamento in corso…');
        }
      }
    });
