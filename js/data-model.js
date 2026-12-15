/* Shared validation and time accounting. A tag describes the interval ENDING at its record. */
(function (root) {
  'use strict';
  const CATEGORIES = ['good', 'neutral', 'bad', 'non'];
  const COLLECTIONS = ['activities', 'notes', 'settings'];
  // Fixed local calendar date. Earlier gaps must stay empty on every later read.
  const AUTO_SLEEP_FROM = '2026-12-14';
  // A user-confirmed starting point is an endpoint, never a duration.
  const START_ID = 'time-start-v1';
  function trackingStart(timestamp) {
    return activity({timestamp,activity:'Inizio tracciamento',tag:'Non tracciato'});
  }
  function isStart(item) {
    return item?.id===START_ID && item.activity==='Inizio tracciamento' && item.tag==='Non tracciato';
  }
  const isClock = value => typeof value==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const safeKey = key => typeof key === 'string' && key.length > 0 && key.length <= 100 && !['__proto__', 'prototype', 'constructor'].includes(key);
  function text(value, max, label, empty = false) {
    if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new Error(label + ' non valido');
    return value;
  }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return y >= 1970 && y <= 9999 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }
  function validTimestamp(value) {
    if (typeof value !== 'string') return false;
    const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{3})?)?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)?$/.exec(value);
    return !!match && validDate(match[1]) && Number.isFinite(new Date(value).getTime());
  }
  function localTimestamp(value) {
    if (!validTimestamp(value)) throw new Error('Data/ora non valida');
    if (!/(Z|[+-]\d\d:\d\d)$/.test(value)) return value.slice(0, 19).padEnd(19, ':00');
    const date = new Date(value), pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }
  function activity(data) {
    if (!object(data)) throw new Error('Attività non valida');
    const result = {
      activity: text(data.activity, 500, 'Attività').trim(),
      tag: text(data.tag, 50, 'Tag').trim(),
      timestamp: localTimestamp(data.timestamp)
    };
    if (data.direction != null) {
      if (!['in', 'out'].includes(data.direction)) throw new Error('Direzione non valida');
      result.direction = data.direction;
    }
    if (data.location != null) result.location = text(data.location, 80, 'Luogo').trim();
    return result;
  }
  function settings(data) {
    if (!object(data)) throw new Error('Impostazioni non valide');
    const result = {};
    if (own(data, 'tags')) {
      if (!object(data.tags) || !Array.isArray(data.tags.custom) || data.tags.custom.length > 100 || typeof data.tags.showDefaults !== 'boolean') throw new Error('Elenco tag non valido');
      const seen = new Set();
      result.tags = { showDefaults: data.tags.showDefaults, custom: data.tags.custom.map(tag => {
        if (!object(tag) || !CATEGORIES.includes(tag.category)) throw new Error('Categoria tag non valida');
        const name = text(tag.name, 50, 'Nome tag').trim();
        if (!safeKey(name) || seen.has(name.toLowerCase())) throw new Error('Tag duplicato o riservato');
        seen.add(name.toLowerCase());
        return {name, category: tag.category};
      }) };
    }
    if (own(data, 'tagMappings')) {
      if (!object(data.tagMappings) || Object.keys(data.tagMappings).length > 100) throw new Error('Mappatura tag non valida');
      result.tagMappings = {};
      for (const [name, category] of Object.entries(data.tagMappings)) {
        if (!safeKey(name) || name.length > 50 || !CATEGORIES.includes(category)) throw new Error('Mappatura tag non valida');
        result.tagMappings[name] = category;
      }
    }
    if (own(data, 'templates')) {
      if (data.templates !== null && (!Array.isArray(data.templates) || data.templates.length > 100)) throw new Error('Template non validi');
      const seen = new Set();
      result.templates = data.templates === null ? null : data.templates.map(tpl => {
        if (!object(tpl)) throw new Error('Template non valido');
        const id = text(tpl.id, 100, 'ID template');
        if (!/^[\w-]+$/.test(id) || seen.has(id)) throw new Error('ID template non valido o duplicato');
        seen.add(id);
        const direction = tpl.direction ?? null;
        if (direction !== null && !['in', 'out'].includes(direction)) throw new Error('Direzione template non valida');
        return {id, emoji: text(tpl.emoji || '📌', 32, 'Emoji'), name: text(tpl.name, 500, 'Nome template').trim(), tag: text(tpl.tag, 50, 'Tag template').trim(), direction, location: tpl.location == null ? null : text(tpl.location, 80, 'Luogo').trim()};
      });
    }
    if (own(data, 'bedtime')) {
      if (data.bedtime !== null && !isClock(data.bedtime)) throw new Error('Orario di sonno non valido');
      result.bedtime = data.bedtime;
    }
    if (own(data, 'theme')) {
      if (!['light', 'dark', 'system'].includes(data.theme)) throw new Error('Tema non valido');
      result.theme = data.theme;
    }
    if (own(data, 'language')) {
      if (!['it', 'en'].includes(data.language)) throw new Error('Lingua non valida');
      result.language = data.language;
    }
    if (own(data, 'version')) {
      if (!Number.isInteger(data.version) || data.version < 1 || data.version > 100) throw new Error('Versione impostazioni non valida');
      result.version = data.version;
    }
    if (own(data, 'updatedAt')) {
      if (!validTimestamp(data.updatedAt)) throw new Error('Data aggiornamento non valida');
      result.updatedAt = data.updatedAt;
    }
    return result;
  }
  function note(data, id) {
    if (!object(data) || !validDate(id) || !validTimestamp(data.updatedAt)) throw new Error('Nota non valida');
    return {content: text(data.content, 5000, 'Nota', true), updatedAt: data.updatedAt};
  }
  function extraNon(data) {
    if (!object(data) || Object.keys(data).length > 10000) throw new Error('Intervalli locali non validi');
    const result = {};
    for (const [date, intervals] of Object.entries(data)) {
      if (!validDate(date) || !Array.isArray(intervals) || intervals.length > 100) throw new Error('Intervalli locali non validi');
      result[date] = intervals.map(item => {
        if (!object(item) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.to)) throw new Error('Orario intervallo non valido');
        return {from: item.from, to: item.to, label: text(item.label || '', 200, 'Etichetta', true)};
      });
    }
    return result;
  }
  // Calendar arithmetic on date labels must not depend on the offset at midnight.
  function shiftDate(ymd, days) {
    const date = new Date(ymd + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }
  // Only the Home countdown uses the bedtime. Local calendar boundaries stay unchanged.
  function timeRemaining(now, bedtime, lastWake = null) {
    const target=new Date(now);
    const configured=isClock(bedtime);
    if (!configured) {
      target.setHours(24,0,0,0);
    } else {
      const [hour,minute]=bedtime.split(':').map(Number);
      // The evening and the hours after midnight belong to the same bedtime goal.
      const offset=Number(hour<6)-Number(now.getHours()<6);
      target.setDate(target.getDate()+offset);
      target.setHours(hour,minute,0,0);
      if (lastWake!=null && lastWake>=target.getTime() && lastWake<=now.getTime()) {
        target.setDate(target.getDate()+1);
        target.setHours(hour,minute,0,0);
      }
    }
    const start=new Date(target);
    start.setDate(start.getDate()-1);
    const delta=target-now;
    const minutes=delta>=0?Math.ceil(delta/60000):Math.floor(-delta/60000);
    const percent=Math.max(0,Math.min(100,Math.round((now-start)/(target-start)*100)));
    return {minutes,percent,target:target.getTime(),late:delta<0,configured};
  }
  function daySegments(items, ymd, asOf = Date.now()) {
    if (!validDate(ymd)) return [];
    const tomorrow = shiftDate(ymd, 1);
    const midnight = new Date(ymd + 'T00:00:00').getTime();
    const end = new Date(tomorrow + 'T00:00:00').getTime();
    const today = [];
    let next = null;
    for (const item of items) {
      const stamp = item.timestamp;
      if (typeof stamp !== 'string' || (!stamp.startsWith(ymd) && !stamp.startsWith(tomorrow))) continue;
      if (!validTimestamp(stamp)) continue;
      const time = new Date(stamp).getTime();
      if (time >= midnight && time < end) today.push({item, time});
      else if (stamp.startsWith(tomorrow) && time >= end && (!next || time < next.time)) next = {item, time};
    }
    // Midnight is virtual. A closing tag owns everything since the last event,
    // including the part on the previous date. Never bridge a missing day.
    today.sort((a, b) => a.time - b.time);
    const segments = [];
    let start = midnight;
    for (const {item, time} of today) {
      if (time > start && !isStart(item)) segments.push({...item, start, end:time, automatic:false});
      start = time;
    }
    if (isStart(next)) return segments;
    if (today.length && next) {
      segments.push({...next.item, start, end, closesNextDay:true, automatic:false});
    } else if (ymd >= AUTO_SLEEP_FROM && end <= asOf && !isStart(today.at(-1)?.item) &&
        (today.length || !(end<=Date.parse(root.auth?.currentUser?.metadata?.creationTime)))) {
      // Only a completed day can have an unrecorded tail, possibly a whole day.
      segments.push({activity:'Sleep', tag:'Sleep', start, end, automatic:true});
    }
    return segments;
  }
  // One explicit closing marker = one session, even when two consecutive tags match.
  // Only the immediately preceding date can supply an overnight start.
  function activitySessions(items) {
    const markers = items.filter(item => !item.automatic && validTimestamp(item.timestamp))
      .map(item => ({item, day:localTimestamp(item.timestamp).slice(0,10), end:Date.parse(item.timestamp)}))
      .sort((a,b) => a.end - b.end);
    const sessions = [];
    for (const [index, marker] of markers.entries()) {
      const {item, day, end} = marker;
      const previous = markers[index-1];
      const midnight = new Date(day + 'T00:00:00').getTime();
      const linked = previous && (previous.day === day || previous.day === shiftDate(day,-1));
      const start = linked ? previous.end : midnight;
      if (end <= start || isStart(item)) continue;
      const parts = [];
      if (start < midnight) parts.push({day:previous.day, start, end:midnight});
      if (end > midnight) parts.push({day, start:Math.max(midnight,start), end});
      sessions.push({id:item.id, tag:item.tag, activity:item.activity, day, start, end, parts, fromMidnight:!linked});
    }
    return sessions;
  }

  // Filter by closing date for full sessions, by intersection for calendar days.
  function sessionRows(sessions, tag, first, last, byDay, automatic = []) {
    const rows = new Map();
    const inRange = date => date >= first && date <= last;
    for (const session of sessions) {
      if (session.tag !== tag) continue;
      if (!byDay) {
        if (inRange(session.day)) rows.set(session.end, {
          day:session.day, parts:session.parts, session, ms:session.end-session.start
        });
        continue;
      }
      for (const part of session.parts) {
        if (!inRange(part.day)) continue;
        if (!rows.has(part.day)) rows.set(part.day,{day:part.day, parts:[], ms:0});
        const row = rows.get(part.day);
        row.parts.push({...part, session});
        row.ms += part.end - part.start;
      }
    }
    if (byDay && tag === 'Sleep') {
      for (const part of automatic) {
        if (!part.automatic || part.day < AUTO_SLEEP_FROM || !inRange(part.day)) continue;
        if (!rows.has(part.day)) rows.set(part.day,{day:part.day, parts:[], ms:0});
        const row = rows.get(part.day);
        row.parts.push(part);
        row.ms += part.end - part.start;
      }
    }
    return [...rows.values()].sort((a,b)=>b.parts.at(-1).end-a.parts.at(-1).end);
  }

  function summarizeDay(items, ymd, category, extra = [], asOf = Date.now()) {
    const start = new Date(ymd + 'T00:00:00'), end = new Date(start);
    end.setDate(end.getDate() + 1);
    const dayMinutes = (end - start) / 60000;
    const extraRanges = [];
    for (const interval of extra) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(interval.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(interval.to)) continue;
      const from = new Date(ymd + 'T' + interval.from).getTime();
      let to = new Date(ymd + 'T' + interval.to).getTime();
      if (to < from) to = end.getTime();
      if (to > from) extraRanges.push([from, to]);
    }
    extraRanges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const range of extraRanges) {
      const last = merged[merged.length - 1];
      if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
      else merged.push(range.slice());
    }
    const perTag = Object.create(null);
    let non = merged.reduce((sum, range) => sum + (range[1] - range[0]) / 60000, 0), good = 0, neutral = 0, bad = 0, entertainment = 0;
    const segments = daySegments(items, ymd, asOf);
    const automaticParts = [];
    let coverage = 0, automaticSleep = 0;
    for (const block of segments) {
      const span = (block.end - block.start) / 60000;
      coverage += span;
      const overlap = merged.reduce((sum, range) => sum + Math.max(0, Math.min(block.end, range[1]) - Math.max(block.start, range[0])) / 60000, 0);
      const minutes = span - overlap;
      if (block.automatic) {
        automaticSleep += minutes;
        let cursor = block.start;
        for (const [from,to] of merged) {
          if (to <= cursor) continue;
          if (from > cursor) automaticParts.push({day:ymd, start:cursor, end:from, automatic:true});
          cursor = to;
        }
        if (cursor < block.end) automaticParts.push({day:ymd, start:cursor, end:block.end, automatic:true});
      }
      const tag = typeof block.tag === 'string' ? block.tag : '';
      perTag[tag] = (perTag[tag] || 0) + minutes;
      const cat = category(tag);
      if (cat === 'non') non += minutes;
      else if (cat === 'good') good += minutes;
      else if (cat === 'bad') bad += minutes;
      else if (tag === 'Entertainment') entertainment += minutes;
      else neutral += minutes;
    }
    const first=items.filter(item=>item.timestamp?.startsWith(ymd) && validTimestamp(item.timestamp))
      .sort((a,b)=>a.timestamp.localeCompare(b.timestamp))[0];
    const skipped=isStart(first)?(Date.parse(first.timestamp)-start.getTime())/60000:0;
    const avail = Math.max(0, dayMinutes - skipped - non);
    const tolerated = Math.min(entertainment, Math.round(avail * 0.2));
    neutral += tolerated;
    bad += entertainment - tolerated;
    const total = good + neutral + bad + non;
    return {perTag, good, neutral, bad, non, avail, total, coverage, automaticSleep, automaticParts, dayMinutes, health: total > 0 ? (good > bad ? 'good' : bad > good ? 'bad' : 'neutral') : null};
  }
  function backup(input, scope = 'user') {
    if (!object(input)) throw new Error('Backup non valido');
    let docs;
    if (input.meta?.scope === 'legacy') docs = input.docs;
    else if (typeof input.meta?.scope === 'string' && input.meta.scope.startsWith('user:')) docs = input.docs;
    else if (scope === 'legacy') docs = input.legacy;
    else docs = input.user?.docs;
    if (!object(docs)) throw new Error('Sezione del backup assente');
    const result = [], seen = new Set();
    for (const [collection, entries] of Object.entries(docs)) {
      if (!Array.isArray(entries)) throw new Error('Backup incompleto: ' + collection);
      if (!COLLECTIONS.includes(collection)) {
        if (!entries.length && ['entries', 'tags'].includes(collection)) continue;
        throw new Error('Collezione non supportata: ' + collection);
      }
      for (const entry of entries) {
        if (result.length >= 10000) throw new Error('Backup troppo grande (massimo 10000 documenti)');
        if (!object(entry) || typeof entry.id !== 'string' || !entry.id || ['.', '..'].includes(entry.id) || entry.id.includes('/') || /^__.*__$/.test(entry.id) || new TextEncoder().encode(entry.id).length > 1500) throw new Error('ID documento non valido');
        if (collection === 'settings' && entry.id !== 'preferences') throw new Error('Documento impostazioni non supportato');
        const key = collection + '/' + entry.id;
        if (seen.has(key)) throw new Error('Documento duplicato nel backup');
        seen.add(key);
        const data = collection === 'activities' ? activity(entry.data) : collection === 'notes' ? note(entry.data, entry.id) : settings(entry.data);
        result.push({collection, id: entry.id, data});
      }
    }
    const local = {};
    if (input.local?.extraNon) local.extraNon = extraNon(input.local.extraNon);
    return {documents: result, local};
  }
  root.TimeData = {CATEGORIES, COLLECTIONS, START_ID, trackingStart, isStart, safeKey, validDate, validTimestamp, localTimestamp, activity, settings, note, extraNon, shiftDate, timeRemaining, daySegments, activitySessions, sessionRows, summarizeDay, backup};
  if (typeof module !== 'undefined') module.exports = root.TimeData;
})(typeof window !== 'undefined' ? window : globalThis);
