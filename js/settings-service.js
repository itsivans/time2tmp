/**
 * Settings Service
 * Handles user settings CRUD with Firestore sync
 */
(function() {
'use strict';

/* ===== Default Templates ===== */
const DEFAULT_TEMPLATES = [
  { id: 't1', emoji: '🏠', name: 'Casa',     location: 'casa',    direction: 'in',  tag: 'Survive'  },
  { id: 't2', emoji: '🏠', name: 'Casa',     location: 'casa',    direction: 'out', tag: 'Survive'  },
  { id: 't3', emoji: '💼', name: 'Ufficio',  location: 'ufficio', direction: 'in',  tag: 'Survive'  },
  { id: 't4', emoji: '💼', name: 'Ufficio',  location: 'ufficio', direction: 'out', tag: 'Work'     },
  { id: 't5', emoji: '🏋️', name: 'Palestra', location: null,      direction: null,  tag: 'Exercise' },
  { id: 't6', emoji: '🌅', name: 'Sveglia',  location: null,      direction: null,  tag: 'Sleep'    }
];

/* ===== Default Tags ===== */
const DEFAULT_TAGS = [
  { name: "Sleep", category: "non" },
  { name: "Food", category: "non" },
  { name: "Survive", category: "non" },
  { name: "Work", category: "non" },
  { name: "Study", category: "good" },
  { name: "Exercise", category: "good" },
  { name: "Entertainment", category: "neutral" }
];

const DEFAULT_SETTINGS = {
  tags: { custom: [], showDefaults: true },
  tagMappings: {},
  templates: null, // null = use defaults, array = custom templates
  bedtime: null,
  theme: 'system',
  language: 'it',
  version: 1
};

/* ===== Local Cache ===== */
let cachedSettings = null;
let settingsUnsubscribe = null;
let activeUid = null;
function parseSettings(data) {
  try { return { ...structuredClone(DEFAULT_SETTINGS), ...TimeData.settings(data) }; }
  catch (error) {
    console.warn('Impostazioni non valide:', error.message);
    return structuredClone(DEFAULT_SETTINGS);
  }
}

/* ===== Firestore Reference ===== */
function getSettingsRef(uid) {
  return db.collection('users').doc(uid).collection('settings').doc('preferences');
}

/* ===== Load Settings ===== */
/**
 * Load settings from Firestore with optional real-time updates
 * @param {string} uid - User ID
 * @param {Function} onUpdate - Optional callback for real-time updates
 * @returns {Promise<Object>} Settings object
 */
async function loadSettings(uid, onUpdate = null) {
  cleanupSettings();
  activeUid = uid;
  const ref = getSettingsRef(uid);

  try {
    const snap = await ref.get();
    if (activeUid !== uid || auth.currentUser?.uid !== uid) return structuredClone(DEFAULT_SETTINGS);
    cachedSettings = snap.exists
      ? parseSettings(snap.data())
      : structuredClone(DEFAULT_SETTINGS);

    // Set up real-time listener if callback provided
    if (onUpdate) {
      // Firestore normally echoes the read above. Avoid rebuilding controls
      // and querying all charts a second time for that identical first snapshot.
      let firstRead = cachedSettings;
      settingsUnsubscribe = ref.onSnapshot((doc) => {
        if (activeUid !== uid || auth.currentUser?.uid !== uid) return;
        const next = doc.exists
          ? parseSettings(doc.data())
          : structuredClone(DEFAULT_SETTINGS);
        const same = firstRead && firstRead === cachedSettings &&
          JSON.stringify(firstRead) === JSON.stringify(next);
        firstRead = null;
        if (same) return;
        cachedSettings = next;
        onUpdate(cachedSettings);
      }, error => console.warn('Sincronizzazione impostazioni:', error.code));
    }

    return cachedSettings;
  } catch (error) {
    if (activeUid !== uid) return structuredClone(DEFAULT_SETTINGS);
    console.error('Error loading settings:', error);
    cachedSettings = structuredClone(DEFAULT_SETTINGS);
    return cachedSettings;
  }
}

/* ===== Save Settings ===== */
/**
 * Save settings to Firestore
 * @param {string} uid - User ID
 * @param {Object} updates - Settings to update (merged)
 * @returns {Promise<Object>} Updated settings
 */
async function saveSettings(uid, updates) {
  if (auth.currentUser?.uid !== uid) throw new Error('Sessione cambiata. Accedi nuovamente.');
  const ref = getSettingsRef(uid);
  const data = TimeData.settings({ ...updates, updatedAt: new Date().toISOString() });

  // Merge at the top level, replacing maps such as tagMappings when reset.
  await ref.set(data, { mergeFields: Object.keys(data) });
  if (activeUid !== uid || auth.currentUser?.uid !== uid) throw new Error('Sessione cambiata');
  cachedSettings = { ...cachedSettings, ...data };
  return cachedSettings;
}

// Keep a local goal separate from cloud settings until the user retries Save.
function getBedtime() {
  if (!activeUid || activeUid!==auth.currentUser?.uid) return {value:null};
  const cloud=cachedSettings?.bedtime ?? null;
  const local=UserStorage.get('localBedtime',activeUid);
  if (local && local.previous===cloud && local.value!==cloud) {
    try {
      const {bedtime}=TimeData.settings({bedtime:local.value});
      return {value:bedtime,localOnly:true};
    } catch { /* Ignore malformed device preferences. */ }
  }
  return {value:cloud};
}

async function setBedtime(uid,value) {
  if (!uid || uid!==activeUid || auth.currentUser?.uid!==uid) throw new Error('Sessione cambiata');
  const previous=cachedSettings?.bedtime ?? null;
  try {
    await saveSettings(uid,{bedtime:value});
  } catch (error) {
    if (error.code!=='permission-denied' || uid!==activeUid || auth.currentUser?.uid!==uid) throw error;
    UserStorage.set('localBedtime',uid,previous===value ? null : {previous,value});
    return;
  }
  UserStorage.set('localBedtime',uid,null);
}

/* ===== Tag Functions ===== */

/**
 * Get all tags (defaults + custom) with categories
 * @param {Object} settings - Settings object (uses cache if not provided)
 * @returns {Array} Array of tag objects
 */
function getAllTags(settings = cachedSettings) {
  if (!settings) return DEFAULT_TAGS.map(t => ({ ...t, isDefault: true }));

  const result = [];

  // Add defaults if enabled
  if (settings.tags?.showDefaults !== false) {
    DEFAULT_TAGS.forEach(tag => {
      const override = settings.tagMappings?.[tag.name];
      result.push({
        name: tag.name,
        category: override || tag.category,
        isDefault: true
      });
    });
  }

  // Add custom tags
  (settings.tags?.custom || []).forEach(tag => {
    result.push({ ...tag, category:getTagCategory(tag.name,settings), isDefault: false });
  });

  return result;
}

/**
 * Get tag names only (for dropdown)
 * @returns {Array<string>} Array of tag names
 */
function getTagNames() {
  return getAllTags().map(t => t.name);
}

/**
 * Get tag category (for statistics calculations)
 * @param {string} tagName - Tag name
 * @param {Object} settings - Settings object (uses cache if not provided)
 * @returns {string} Category: 'good', 'neutral', 'bad', 'non'
 */
function getTagCategory(tagName, settings = cachedSettings) {
  const t = String(tagName || '').trim();
  if (!t) return 'neutral';

  // Check custom mappings first
  if (Object.hasOwn(settings?.tagMappings || {}, t)) {
    return settings.tagMappings[t];
  }

  // Check custom tags
  const customTag = settings?.tags?.custom?.find(tag => tag.name === t);
  if (customTag) return customTag.category;

  // Check defaults
  const defaultTag = DEFAULT_TAGS.find(tag => tag.name === t);
  if (defaultTag) return defaultTag.category;

  // Fallback
  return 'neutral';
}

/**
 * Add a custom tag
 * @param {string} uid - User ID
 * @param {string} name - Tag name
 * @param {string} category - Tag category
 * @returns {Promise<Object>} Updated settings
 */
async function addCustomTag(uid, name, category) {
  const trimmedName = (name || '').trim();
  if (!trimmedName) throw new Error('Nome tag richiesto');
  if (!TimeData.safeKey(trimmedName) || trimmedName.length > 50) throw new Error('Nome tag non valido (massimo 50 caratteri)');
  if (!TimeData.CATEGORIES.includes(category)) throw new Error('Categoria non valida');

  const current = cachedSettings?.tags?.custom || [];

  // Check for duplicates (including defaults)
  const allTags = getAllTags();
  if (allTags.some(t => t.name.toLowerCase() === trimmedName.toLowerCase())) {
    throw new Error('Tag già esistente');
  }

  const updated = [...current, { name: trimmedName, category: category || 'neutral' }];
  return saveSettings(uid, {
    tags: { ...cachedSettings.tags, custom: updated }
  });
}

/**
 * Update tag category
 * @param {string} uid - User ID
 * @param {string} name - Tag name
 * @param {string} category - New category
 * @param {boolean} isDefault - Whether it's a default tag
 * @returns {Promise<Object>} Updated settings
 */
async function updateTag(uid, name, category, isDefault) {
  if (isDefault) {
    // Update mapping for default tag
    const mappings = { ...cachedSettings.tagMappings, [name]: category };
    return saveSettings(uid, { tagMappings: mappings });
  } else {
    // Update custom tag
    const custom = (cachedSettings.tags?.custom || []).map(t =>
      t.name === name ? { ...t, category } : t
    );
    const updates = { tags: { ...cachedSettings.tags, custom } };
    // Drop a legacy override that would mask the category just selected.
    if (Object.hasOwn(cachedSettings.tagMappings || {}, name)) {
      updates.tagMappings = { ...cachedSettings.tagMappings };
      delete updates.tagMappings[name];
    }
    return saveSettings(uid, updates);
  }
}

/**
 * Delete a custom tag
 * @param {string} uid - User ID
 * @param {string} name - Tag name
 * @returns {Promise<Object>} Updated settings
 */
async function deleteCustomTag(uid, name) {
  const custom = (cachedSettings.tags?.custom || []).filter(t => t.name !== name);
  return saveSettings(uid, { tags: { ...cachedSettings.tags, custom } });
}

/**
 * Reset a default tag to its original category
 * @param {string} uid - User ID
 * @param {string} name - Tag name
 * @returns {Promise<Object>} Updated settings
 */
async function resetTagMapping(uid, name) {
  const mappings = { ...cachedSettings.tagMappings };
  delete mappings[name];
  return saveSettings(uid, { tagMappings: mappings });
}

/**
 * Toggle showing default tags
 * @param {string} uid - User ID
 * @param {boolean} show - Whether to show defaults
 * @returns {Promise<Object>} Updated settings
 */
async function setShowDefaults(uid, show) {
  return saveSettings(uid, {
    tags: { ...cachedSettings.tags, showDefaults: show }
  });
}

/* ===== Template Functions ===== */

/**
 * Get all templates (defaults or custom)
 * @param {Object} settings - Settings object (uses cache if not provided)
 * @returns {Array} Array of template objects
 */
function getTemplates(settings = cachedSettings) {
  // If user has custom templates, return those; otherwise return defaults
  if (settings?.templates && Array.isArray(settings.templates)) {
    return settings.templates;
  }
  return [...DEFAULT_TEMPLATES];
}

// Add the selected shortcuts together. Re-read inside the transaction so a
// concurrent settings edit on another phone cannot be replaced by a stale list.
async function addGuideTemplates(uid, entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length>2) throw Error('Scegli uno o due pulsanti.');
  const additions=entries.map(({name,tag,emoji})=>({
    id:crypto.randomUUID(),name:name.trim(),tag,emoji:emoji||'📌',direction:null,location:null
  }));
  const current=()=>uid && uid===activeUid && uid===auth.currentUser?.uid;
  if (!current()) throw Error('Sessione cambiata.');
  const ref=getSettingsRef(uid);
  const templates=await db.runTransaction(async tx=>{
    const snapshot=await tx.get(ref);
    if (!current()) throw Error('Sessione cambiata.');
    const raw=snapshot.exists?snapshot.data():{};
    const latest=TimeData.settings(raw);
    const existing=getTemplates(latest);
    const names=new Set(existing.map(t=>t.name.trim().toLowerCase()));
    const tags=getAllTags(latest).map(t=>t.name);
    for (const t of additions) {
      if (!t.name || !tags.includes(t.tag)) throw Error('Inserisci un nome e scegli un tag disponibile.');
      if (names.has(t.name.toLowerCase())) throw Error('Nome già presente. Scegline uno diverso.');
      names.add(t.name.toLowerCase());
    }
    if (existing.length+additions.length>100) throw Error('Hai raggiunto il limite di 100 pulsanti.');
    const templates=[...(raw.templates ?? DEFAULT_TEMPLATES),...additions];
    TimeData.settings({templates});
    tx.set(ref,{templates,updatedAt:new Date().toISOString()},{merge:true});
    return templates;
  });
  if (current()) cachedSettings={...cachedSettings,templates};
}

const placeKey = place => (place || '').trim().toLowerCase();

function templatePairs(templates=getTemplates()) {
  const locations=new Map();
  for (const tpl of templates) {
    const place=placeKey(tpl.location);
    if (!place || !['in','out'].includes(tpl.direction)) continue;
    if (!locations.has(place)) locations.set(place,{});
    const pair=locations.get(place);
    // Leave additional templates visible even if an old location has duplicate directions.
    pair[tpl.direction] ??= tpl;
  }
  const pairs=[...locations.values()].filter(pair=>pair.in && pair.out);
  const paired=new Set(pairs.flatMap(pair=>[pair.in.id,pair.out.id]));
  return {pairs,unpaired:templates.filter(t=>!paired.has(t.id))};
}

async function pairTemplates(uid, inId, outId, location) {
  const place=location.trim();
  const templates=getTemplates();
  const {unpaired}=templatePairs(templates);
  if (!place || place.length>80) throw new Error('Inserisci il luogo della coppia.');
  if (inId===outId || ![inId,outId].every(id=>unpaired.some(t=>t.id===id))) {
    throw new Error('Scegli due pulsanti diversi e liberi.');
  }
  if (templates.some(t=>t.id!==inId && t.id!==outId && t.direction && placeKey(t.location)===placeKey(place))) {
    throw new Error('Luogo già utilizzato. Scegli un altro nome o separa la coppia esistente.');
  }
  return saveSettings(uid,{templates:templates.map(t=>{
    if (t.id!==inId && t.id!==outId) return t;
    return {...t,direction:t.id===inId?'in':'out',location:place};
  })});
}

async function unpairTemplates(uid, inId, outId) {
  const templates=getTemplates();
  const {pairs}=templatePairs(templates);
  if (!pairs.some(p=>p.in.id===inId && p.out.id===outId)) throw new Error('La coppia è cambiata.');
  return saveSettings(uid,{templates:templates.map(t=>t.id===inId || t.id===outId?
    {...t,direction:null,location:null}:t)});
}

/**
 * Add a new template
 * @param {string} uid - User ID
 * @param {Object} template - Template object { emoji, name, tag }
 * @returns {Promise<Object>} Updated settings
 */
async function addTemplate(uid, template) {
  const { emoji, name, tag, direction = null, location = null } = template;
  if (!name?.trim()) throw new Error('Nome template richiesto');
  if (!tag?.trim()) throw new Error('Tag richiesto');

  const current = getTemplates();
  const newTemplate = {
    id: 't' + crypto.randomUUID(),
    emoji: emoji || '📌',
    name: name.trim(),
    tag: tag.trim(),
    direction: direction || null,   // 'in' | 'out' | null
    location: location?.trim() || null // e.g. 'casa', 'ufficio' — used for pairing
  };

  const updated = [...current, newTemplate];
  return saveSettings(uid, { templates: updated });
}

/**
 * Update an existing template
 * @param {string} uid - User ID
 * @param {string} templateId - Template ID
 * @param {Object} updates - { emoji?, name?, tag? }
 * @returns {Promise<Object>} Updated settings
 */
async function updateTemplate(uid, templateId, updates) {
  const current = getTemplates();
  const updated = current.map(t =>
    t.id === templateId ? { ...t, ...updates } : t
  );
  return saveSettings(uid, { templates: updated });
}

/**
 * Delete a template
 * @param {string} uid - User ID
 * @param {string} templateId - Template ID
 * @returns {Promise<Object>} Updated settings
 */
async function deleteTemplate(uid, templateId) {
  const current = getTemplates();
  const updated = current.filter(t => t.id !== templateId);
  return saveSettings(uid, { templates: updated });
}

/**
 * Reorder templates
 * @param {string} uid - User ID
 * @param {Array} templateIds - Array of template IDs in new order
 * @returns {Promise<Object>} Updated settings
 */
async function reorderTemplates(uid, templateIds) {
  const current = getTemplates();
  const templateMap = new Map(current.map(t => [t.id, t]));
  const reordered = templateIds
    .map(id => templateMap.get(id))
    .filter(Boolean);
  return saveSettings(uid, { templates: reordered });
}

/**
 * Reset templates to defaults
 * @param {string} uid - User ID
 * @returns {Promise<Object>} Updated settings
 */
async function resetTemplates(uid) {
  return saveSettings(uid, { templates: null });
}

/* ===== Theme Functions ===== */

/**
 * Save theme preference
 * @param {string} uid - User ID
 * @param {string} theme - 'light', 'dark', or 'system'
 * @returns {Promise<Object>} Updated settings
 */
async function saveTheme(uid, theme) {
  return saveSettings(uid, { theme });
}

/**
 * Get theme preference
 * @returns {string} Theme: 'light', 'dark', or 'system'
 */
function getTheme() {
  return cachedSettings?.theme || 'system';
}

/* ===== Language Functions ===== */

/**
 * Save language preference
 * @param {string} uid - User ID
 * @param {string} language - Language code (e.g., 'it', 'en')
 * @returns {Promise<Object>} Updated settings
 */
async function saveLanguage(uid, language) {
  return saveSettings(uid, { language });
}

/**
 * Get language preference
 * @returns {string} Language code
 */
function getLanguage() {
  return cachedSettings?.language || 'it';
}

/* ===== Migration ===== */

/**
 * Migrate localStorage tag mappings to Firestore (one-time)
 * @param {string} uid - User ID
 * @returns {Promise<boolean>} Whether migration occurred
 */
async function migrateLocalStorageSettings(uid) {
  const LS_KEY = 'tt_custom_tag_map';

  try {
    const localMapStr = localStorage.getItem(LS_KEY);
    if (!localMapStr) return false;

    // This historical key has no owner. Never copy it into whichever account
    // happens to log in next. Existing cloud preferences remain authoritative.
    localStorage.removeItem(LS_KEY);
    return false;
  } catch (error) {
    console.error('Migration error:', error);
    return false;
  }
}

/* ===== Cleanup ===== */

/**
 * Cleanup on logout (stop listeners, clear cache)
 */
function cleanupSettings() {
  activeUid = null;
  if (settingsUnsubscribe) {
    settingsUnsubscribe();
    settingsUnsubscribe = null;
  }
  cachedSettings = null;
}

/* ===== Export to Window ===== */
window.SettingsService = {
  // Constants
  DEFAULT_TAGS,
  DEFAULT_TEMPLATES,
  DEFAULT_SETTINGS,

  // Core functions
  loadSettings,
  saveSettings,
  getBedtime,
  setBedtime,
  getCachedSettings: () => cachedSettings,

  // Tag functions
  getAllTags,
  getTagNames,
  getTagCategory,
  addCustomTag,
  updateTag,
  deleteCustomTag,
  resetTagMapping,
  setShowDefaults,

  // Template functions
  getTemplates,
  addGuideTemplates,
  templatePairs,
  pairTemplates,
  unpairTemplates,
  addTemplate,
  updateTemplate,
  deleteTemplate,
  reorderTemplates,
  resetTemplates,

  // Theme functions
  saveTheme,
  getTheme,

  // Language functions
  saveLanguage,
  getLanguage,

  // Migration
  migrateLocalStorageSettings,

  // Cleanup
  cleanupSettings
};
})();
