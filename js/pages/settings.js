/* ===== DOM Elements ===== */
const authRequired = $('#authRequired');
const settingsContent = $('#settingsContent');
const tagList = $('#tagList');
const newTagName = $('#newTagName');
const newTagCategory = $('#newTagCategory');
const addTagBtn = $('#addTagBtn');
const showDefaultsCheckbox = $('#showDefaults');
const languageSelect = $('#languageSelect');

let currentUid = null;
const hideUnmanaged=$('#hideUnmanaged');
const quickHints=$('#quickHints');
const homeOptions=['showFocus','dailyInsights','lineIcons','homeMotion','confirmQuickTime'];
for(const name of homeOptions){
  const control=$('#'+name);
  control.onchange=()=>{
    if(currentUid&&auth.currentUser?.uid===currentUid)UserStorage.set(name,currentUid,control.checked);
  };
}
function loadHomeOptions() {
  for(const name of homeOptions)$('#'+name).checked=!!currentUid && UserStorage.get(name,currentUid,true)!==false;
  hideUnmanaged.checked=!!currentUid && UserStorage.get('hideUnmanaged',currentUid,false)===true;
  quickHints.checked=!!currentUid && UserStorage.get('quickHints',currentUid,true)!==false;
  $('#filterStorage').textContent=$('#hintStorage').textContent=UserStorage.trusted()?'Preferenza su questo dispositivo fino al logout.':'Preferenza valida per questa sessione.';
}
hideUnmanaged.onchange=()=>{
  if(currentUid && auth.currentUser?.uid===currentUid)UserStorage.set('hideUnmanaged',currentUid,hideUnmanaged.checked);
};
quickHints.onchange=()=>{
  if(currentUid && auth.currentUser?.uid===currentUid)UserStorage.set('quickHints',currentUid,quickHints.checked);
};
window.addEventListener('pageshow',loadHomeOptions);
window.addEventListener('storage',e=>{if([...homeOptions,'hideUnmanaged','quickHints'].some(k=>e.key?.endsWith(':'+k)))loadHomeOptions();});

// Initialize network detection (online/offline indicator)
initNetworkDetection();

const bedtimeInput=$('#bedtimeInput');
function renderBedtime() {
  window.dispatchEvent(new Event('time-preferences'));
  const {value,localOnly}=SettingsService.getBedtime();
  bedtimeInput.value=value || '23:00';
  $('#clearBedtime').hidden=!value && !localOnly;
  if (localOnly) {
    const where=UserStorage.trusted()?'su questo dispositivo':'in questa sessione';
    $('#bedtimeStatus').textContent='Orario attivo solo '+where+'. Sincronizzazione non riuscita. Riprova con “'+(value?'Salva':'Usa mezzanotte')+'”.';
    return;
  }
  $('#bedtimeStatus').textContent=value ?
    'Obiettivo attivo alle '+value+'. Se lo superi, vedi il ritardo fino al risveglio o alle 06:00.' :
    'La Home mostra il tempo fino a mezzanotte. Salva per attivare il tuo orario.';
}
async function saveBedtime(value) {
  const uid=currentUid;
  if(!uid || (value!==null && !bedtimeInput.reportValidity())) return;
  $('#saveBedtime').disabled=$('#clearBedtime').disabled=true;
  try {
    await SettingsService.setBedtime(uid,value);
    if(uid!==currentUid) return;
    renderBedtime();
    showToast(SettingsService.getBedtime().localOnly?'Orario non sincronizzato':'Orario aggiornato');
  } catch(error) {
    if(uid===currentUid) $('#bedtimeStatus').textContent='Orario non salvato. Controlla la connessione e riprova.';
  } finally {
    $('#saveBedtime').disabled=$('#clearBedtime').disabled=false;
  }
}
$('#saveBedtime').onclick=()=>saveBedtime(bedtimeInput.value);
$('#clearBedtime').onclick=()=>saveBedtime(null);

/* ===== Category Helpers ===== */
const categoryNames = {
  good: 'Produttivo',
  neutral: 'Neutro',
  bad: 'Spreco',
  non: 'Non gestibile'
};

const categoryClasses = {
  good: 'category-good',
  neutral: 'category-neutral',
  bad: 'category-bad',
  non: 'category-non'
};

/* ===== Render Tag List ===== */
function renderTagList() {
  const tags = SettingsService.getAllTags();
  const settings = SettingsService.getCachedSettings();

  if (tags.length === 0) {
    tagList.innerHTML = '<div class="empty-state">Nessun tag configurato</div>';
    return;
  }

  // Separate custom and default tags
  const customTags = tags.filter(t => !t.isDefault);
  const defaultTags = tags.filter(t => t.isDefault);

  let html = '';

  // Custom tags first
  if (customTags.length > 0) {
    customTags.forEach(tag => {
      html += renderTagItem(tag);
    });
  }

  // Then default tags
  if (defaultTags.length > 0 && settings?.tags?.showDefaults !== false) {
    defaultTags.forEach(tag => {
      html += renderTagItem(tag);
    });
  }

  tagList.innerHTML = html || '<div class="empty-state">Nessun tag configurato</div>';

  // Bind event listeners
  bindTagEvents();
}

function renderTagItem(tag) {
  const defaultBadge = tag.isDefault ? '<span class="tag-badge">default</span>' : '';

  return `
    <div class="tag-item" data-name="${escapeHtml(tag.name)}" data-default="${tag.isDefault}">
      <span class="tag-name ${categoryClasses[tag.category]}">
        ${escapeHtml(tag.name)}
        ${defaultBadge}
      </span>
      <select class="category-select" data-tag="${escapeHtml(tag.name)}">
        <option value="good" ${tag.category === 'good' ? 'selected' : ''}>Produttivo</option>
        <option value="neutral" ${tag.category === 'neutral' ? 'selected' : ''}>Neutro</option>
        <option value="bad" ${tag.category === 'bad' ? 'selected' : ''}>Spreco</option>
        <option value="non" ${tag.category === 'non' ? 'selected' : ''}>Non gestibile</option>
      </select>
      ${tag.isDefault
        ? `<button class="btn-icon btn-ghost reset-btn" data-tag="${escapeHtml(tag.name)}" title="Ripristina default">↺</button>`
        : `<button class="btn-icon btn-danger delete-btn" data-tag="${escapeHtml(tag.name)}" title="Elimina">🗑️</button>`
      }
    </div>
  `;
}

function bindTagEvents() {
  // Category change
  tagList.querySelectorAll('.category-select').forEach(select => {
    select.addEventListener('change', async (e) => {
      const tagName = e.target.dataset.tag;
      const newCategory = e.target.value;
      const item = e.target.closest('.tag-item');
      const isDefault = item.dataset.default === 'true';

      try {
        await SettingsService.updateTag(currentUid, tagName, newCategory, isDefault);
        showToast('✅ Categoria aggiornata');
        renderTagList();
      } catch (err) {
        showToast('❌ Errore: ' + err.message);
      }
    });
  });

  // Delete custom tag
  tagList.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const tagName = e.target.dataset.tag;
      if (!confirm(`Eliminare il tag "${tagName}"?`)) return;

      try {
        await SettingsService.deleteCustomTag(currentUid, tagName);
        showToast('✅ Tag eliminato');
        renderTagList();
      } catch (err) {
        showToast('❌ Errore: ' + err.message);
      }
    });
  });

  // Reset default tag
  tagList.querySelectorAll('.reset-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const tagName = e.target.dataset.tag;

      try {
        await SettingsService.resetTagMapping(currentUid, tagName);
        showToast('✅ Tag ripristinato');
        renderTagList();
      } catch (err) {
        showToast('❌ Errore: ' + err.message);
      }
    });
  });
}

/* ===== Add New Tag ===== */
addTagBtn.addEventListener('click', async () => {
  const name = newTagName.value.trim();
  const category = newTagCategory.value;

  if (!name) {
    showToast('⚠️ Inserisci un nome per il tag');
    newTagName.focus();
    return;
  }

  try {
    await SettingsService.addCustomTag(currentUid, name, category);
    showToast('✅ Tag aggiunto');
    newTagName.value = '';
    renderTagList();
  } catch (err) {
    showToast('❌ ' + err.message);
  }
});

newTagName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addTagBtn.click();
});

/* ===== Show Defaults Toggle ===== */
showDefaultsCheckbox.addEventListener('change', async (e) => {
  try {
    await SettingsService.setShowDefaults(currentUid, e.target.checked);
    showToast('✅ Impostazione salvata');
    renderTagList();
  } catch (err) {
    showToast('❌ Errore: ' + err.message);
  }
});

/* ===== Theme Options ===== */
document.querySelectorAll('.theme-option').forEach(option => {
  option.addEventListener('click', async () => {
    const theme = option.dataset.theme;

    // Update UI
    document.querySelectorAll('.theme-option').forEach(o => o.classList.remove('active'));
    option.classList.add('active');

    // Apply theme
    if (theme === 'system') {
      const prefDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.setAttribute('data-theme', prefDark ? 'dark' : 'light');
      removeLocal('tt_theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
      setLocal('tt_theme', theme);
    }

    // Save to Firestore
    try {
      await SettingsService.saveTheme(currentUid, theme);
      showToast('✅ Tema salvato');
    } catch (err) {
      showToast('❌ Errore: ' + err.message);
    }
  });
});

/* ===== Language Select ===== */
languageSelect.addEventListener('change', async (e) => {
  try {
    await SettingsService.saveLanguage(currentUid, e.target.value);
    showToast('✅ Lingua salvata');
  } catch (err) {
    showToast('❌ Errore: ' + err.message);
  }
});

/* ===== Init Theme Options UI ===== */
function initThemeUI(theme) {
  document.querySelectorAll('.theme-option').forEach(o => {
    o.classList.toggle('active', o.dataset.theme === theme);
  });
}

/* ===== Template Management ===== */
const templateList = $('#templateList');
const newTplEmoji = $('#newTplEmoji');
const newTplName = $('#newTplName');
const newTplTag = $('#newTplTag');
const addTplBtn = $('#addTplBtn');
const resetTplBtn = $('#resetTplBtn');
const emojiPicker = $('#emojiPicker');

let currentEmojiTarget = null;

function populateTemplateTagSelect() {
  const tags = SettingsService.getAllTags();
  const selected=newTplTag.value;
  newTplTag.innerHTML = '<option value="">--Seleziona Tag--</option>';
  tags.forEach(tag => {
    const opt = document.createElement('option');
    opt.value = tag.name;
    opt.textContent = tag.name;
    newTplTag.appendChild(opt);
  });
  if(tags.some(tag=>tag.name===selected)) newTplTag.value=selected;
}

function renderPairs(templates) {
  const {pairs,unpaired}=SettingsService.templatePairs(templates);
  const list=$('#templatePairs');
  list.replaceChildren();
  for(const pair of pairs) {
    const row=document.createElement('div');
    row.className='pair-row';
    const info=document.createElement('div');
    const place=document.createElement('strong');
    place.textContent=pair.in.location;
    info.append(place);
    for (const direction of ['in','out']) {
      const tpl=pair[direction];
      const line=document.createElement('small');
      line.className='tpl-'+direction;
      line.textContent=direction.toUpperCase()+' · '+tpl.name+' · '+tpl.tag;
      info.append(line);
    }
    const unlink=document.createElement('button');
    unlink.type='button';
    unlink.textContent='Separa';
    unlink.setAttribute('aria-label','Separa i pulsanti di '+pair.in.location);
    unlink.onclick=async ()=>{
      const uid=currentUid;
      unlink.disabled=true;
      try {
        await SettingsService.unpairTemplates(uid,pair.in.id,pair.out.id);
        if(uid!==currentUid) return;
        renderTemplateList();
        $('#pairFeedback').textContent='Pulsanti separati. I tag sono rimasti invariati.';
      } catch(error) {
        if(uid===currentUid) $('#pairFeedback').textContent=error.message;
      } finally {unlink.disabled=false;}
    };
    row.append(info,unlink);
    list.append(row);
  }
  $('#pairChoice').hidden=unpaired.length<2;
  $('#pairEmpty').hidden=unpaired.length>=2;
  for(const select of [$('#pairIn'),$('#pairOut')]) {
    const selected=select.value;
    select.replaceChildren(new Option('Scegli pulsante',''),...unpaired.map(t=>new Option(t.name+' · '+t.tag,t.id)));
    if(unpaired.some(t=>t.id===selected)) select.value=selected;
  }
}

$('#pairChoice').addEventListener('input',()=>{ $('#pairFeedback').textContent=''; });
$('#pairSave').onclick=async () => {
  const uid=currentUid;
  const place=$('#pairPlace'),entry=$('#pairIn'),exit=$('#pairOut');
  if(![place,entry,exit].every(input=>input.reportValidity())) return;
  $('#pairSave').disabled=true;
  try {
    await SettingsService.pairTemplates(uid,entry.value,exit.value,place.value);
    if(currentUid!==uid) return;
    place.value='';
    $('#pairEditor').open=false;
    $('#pairFeedback').textContent='Coppia pronta. Troverai IN e OUT nella Home.';
    renderTemplateList();
  } catch(error) {
    if(currentUid===uid) $('#pairFeedback').textContent=error.message;
  } finally {$('#pairSave').disabled=false;}
};

function renderTemplateList() {
  const templates = SettingsService.getTemplates();
  const tags = SettingsService.getAllTags();
  renderPairs(templates);

  if (templates.length === 0) {
    templateList.innerHTML = '<div class="empty-state">Nessun template configurato</div>';
    return;
  }

  let html = '';
  templates.forEach(tpl => {
    html += `
      <div class="template-item" data-id="${escapeHtml(tpl.id)}">
        <button class="emoji-btn" data-id="${escapeHtml(tpl.id)}" title="Cambia emoji">${escapeHtml(tpl.emoji || '📌')}</button>
        <div class="fields">
          <input type="text" class="tpl-name-input" data-id="${escapeHtml(tpl.id)}" value="${escapeHtml(tpl.name)}" placeholder="Nome...">
          <select class="tpl-tag-select" data-id="${escapeHtml(tpl.id)}">
            ${tags.some(t=>t.name===tpl.tag)?'':`<option selected value="${escapeHtml(tpl.tag)}">${escapeHtml(tpl.tag)}</option>`}
            ${tags.map(t => `<option value="${escapeHtml(t.name)}" ${t.name === tpl.tag ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}
          </select>
        </div>
        <button class="delete-tpl-btn" data-id="${escapeHtml(tpl.id)}" title="Elimina">🗑️</button>
      </div>
    `;
  });

  templateList.innerHTML = html;
  bindTemplateEvents();
}

function bindTemplateEvents() {
  // Emoji buttons
  templateList.querySelectorAll('.emoji-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      currentEmojiTarget = e.target.dataset.id;
      const rect = e.target.getBoundingClientRect();
      emojiPicker.style.top = (rect.bottom + window.scrollY + 8) + 'px';
      emojiPicker.style.left = Math.max(10, rect.left - 100) + 'px';
      emojiPicker.classList.add('show');
    });
  });

  // Name input blur
  templateList.querySelectorAll('.tpl-name-input').forEach(input => {
    input.addEventListener('blur', async (e) => {
      const id = e.target.dataset.id;
      const name = e.target.value.trim();
      if (!name || name===e.target.defaultValue) return;

      try {
        await SettingsService.updateTemplate(currentUid, id, { name });
      } catch (err) {
        showToast('❌ ' + err.message);
      }
    });
  });

  // Tag select change
  templateList.querySelectorAll('.tpl-tag-select').forEach(select => {
    select.addEventListener('change', async (e) => {
      const id = e.target.dataset.id;
      const tag = e.target.value;

      try {
        await SettingsService.updateTemplate(currentUid, id, { tag });
        showToast('✅ Template aggiornato');
      } catch (err) {
        showToast('❌ ' + err.message);
      }
    });
  });

  // Delete buttons
  templateList.querySelectorAll('.delete-tpl-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const id = e.target.dataset.id;
      if (!confirm('Eliminare questo template?')) return;

      try {
        await SettingsService.deleteTemplate(currentUid, id);
        showToast('✅ Template eliminato');
        renderTemplateList();
      } catch (err) {
        showToast('❌ ' + err.message);
      }
    });
  });
}

// Emoji picker clicks
emojiPicker.querySelectorAll('span').forEach(span => {
  span.addEventListener('click', async () => {
    const emoji = span.textContent;
    emojiPicker.classList.remove('show');

    if (currentEmojiTarget === 'new') {
      newTplEmoji.value = emoji;
    } else if (currentEmojiTarget) {
      try {
        await SettingsService.updateTemplate(currentUid, currentEmojiTarget, { emoji });
        renderTemplateList();
      } catch (err) {
        showToast('❌ ' + err.message);
      }
    }
    currentEmojiTarget = null;
  });
});

// Close emoji picker on outside click
document.addEventListener('click', (e) => {
  if (!emojiPicker.contains(e.target) && !e.target.classList.contains('emoji-btn') && e.target.id !== 'newTplEmoji') {
    emojiPicker.classList.remove('show');
  }
});

// New template emoji input click
newTplEmoji.addEventListener('click', (e) => {
  currentEmojiTarget = 'new';
  const rect = e.target.getBoundingClientRect();
  emojiPicker.style.top = (rect.bottom + window.scrollY + 8) + 'px';
  emojiPicker.style.left = Math.max(10, rect.left) + 'px';
  emojiPicker.classList.add('show');
});

// Add new template
addTplBtn.addEventListener('click', async () => {
  const emoji = newTplEmoji.value.trim() || '📌';
  const name = newTplName.value.trim();
  const tag = newTplTag.value;

  if (!name) {
    showToast('⚠️ Inserisci un nome');
    newTplName.focus();
    return;
  }
  if (!tag) {
    showToast('⚠️ Seleziona un tag');
    newTplTag.focus();
    return;
  }

  try {
    await SettingsService.addTemplate(currentUid, { emoji, name, tag });
    showToast('✅ Template aggiunto');
    newTplEmoji.value = '';
    newTplName.value = '';
    newTplTag.value = '';
    renderTemplateList();
  } catch (err) {
    showToast('❌ ' + err.message);
  }
});

newTplName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addTplBtn.click();
});

// Reset templates
resetTplBtn.addEventListener('click', async () => {
  if (!confirm('Ripristinare i template predefiniti? I template personalizzati verranno eliminati.')) return;

  try {
    await SettingsService.resetTemplates(currentUid);
    showToast('✅ Template ripristinati');
    renderTemplateList();
  } catch (err) {
    showToast('❌ ' + err.message);
  }
});

/* ===== Auth State ===== */
auth.onAuthStateChanged(async (user) => {
  await window.firebaseReady;
  if (auth.currentUser?.uid !== user?.uid) return;
  SettingsService.cleanupSettings();
  $('#templatePairs').replaceChildren();
  $('#pairPlace').value=$('#pairFeedback').textContent='';
  $('#pairIn').replaceChildren();
  $('#pairOut').replaceChildren();
  $('#pairEditor').open=false;
  $('#guida').open=false;
  renderBedtime();
  if (user) {
    currentUid = user.uid;
    loadHomeOptions();
    $('#userLabel').textContent = user.email || user.uid;

    // Load settings
    try {
      const settings = await SettingsService.loadSettings(user.uid, (updated) => {
        // Real-time update callback
        if (document.activeElement!==bedtimeInput) renderBedtime();
        renderTagList();
        populateTemplateTagSelect();
        renderTemplateList();
        showDefaultsCheckbox.checked = updated.tags?.showDefaults !== false;
        initThemeUI(updated.theme || 'system');
        languageSelect.value = updated.language || 'it';
      });
      if (auth.currentUser?.uid !== user.uid) return;

      // Initial render
      renderBedtime();
      renderTagList();
      populateTemplateTagSelect();
      renderTemplateList();
      showDefaultsCheckbox.checked = settings.tags?.showDefaults !== false;
      initThemeUI(settings.theme || 'system');
      languageSelect.value = settings.language || 'it';

      authRequired.classList.add('hidden');
      settingsContent.classList.remove('hidden');

      const section=location.hash.slice(1);
      if (['templates','guida','tags','bedtime','notifiche','giornata'].includes(section)) {
        if (section==='guida') $('#guida').open=true;
        if (section==='notifiche' && $('#nrOptions').hidden) $('#nrFold').click();
        requestAnimationFrame(()=>document.getElementById(section).scrollIntoView());
      }
    } catch (err) {
      showToast('❌ Errore caricamento: ' + err.message);
    }

  } else {
    currentUid = null;
    loadHomeOptions();
    tagList.replaceChildren();
    templateList.replaceChildren();
    settingsContent.classList.add('hidden');
    authRequired.classList.remove('hidden');
  }

  document.body.classList.remove('preauth');
});

// Initialize UI enhancements
  initUIEnhancements({
    onRefresh: async () => {
      if (currentUid) {
        const uid=currentUid;
        await SettingsService.loadSettings(uid);
        if(uid!==currentUid || auth.currentUser?.uid!==uid) return;
        renderBedtime();
        renderTagList();
        populateTemplateTagSelect();
        renderTemplateList();
        showToast('✅ Aggiornato');
      }
    }
  });
