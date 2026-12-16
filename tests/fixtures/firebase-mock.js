/* Local browser fixtures only. No Firebase backend is contacted. */
const fixtureUid = 'test-user';
const fixtureTag = '<img src=x onerror=alert(1)>';
window.fixtureStore = new Map([
  ['users/test-user/activities/a', {activity:'Alpha',tag:'Study',timestamp:'2026-12-11T08:00:00'}],
  ['users/test-user/activities/b', {activity:'Beta',tag:'Study',timestamp:'2026-12-11T09:40:00'}],
  ['users/test-user/activities/c', {activity:'zzmovie',tag:fixtureTag,timestamp:'2026-12-11T11:10:00',id:'"><img src=x onerror=alert(1)>'}],
  ['users/test-user/activities/d', {activity:'Fine',tag:'Work',timestamp:'2026-12-11T12:30:00'}],
  ['users/test-user/notes/2026-12-11', {content:'Nota iniziale',updatedAt:'2026-12-11T12:30:00.000Z'}],
  ['users/test-user/settings/preferences', {theme:'light',language:'it',tags:{showDefaults:true,custom:[]},tagMappings:{[fixtureTag]:'bad'},version:1}]
]);
const fixtureAuthListeners = new Set(), fixtureQueryListeners = new Set();
window.fixtureWriteFailures = new Set();
window.fixtureDelayedReads = new Set();
window.fixtureReadResolvers = new Map();
function fixtureNotify() { for (const listener of fixtureQueryListeners) queueMicrotask(listener); }
function fixtureDoc(path) {
  return {id:path.split('/').pop(),path,exists:fixtureStore.has(path),data:()=>structuredClone(fixtureStore.get(path)),
    collection:name=>fixtureQuery(path+'/'+name),get:async()=>{
      if(fixtureDelayedReads.has(path))return new Promise(resolve=>fixtureReadResolvers.set(path,()=>resolve(fixtureDoc(path))));
      return fixtureDoc(path);
    },
    async set(data, options){if(fixtureWriteFailures.has(path))throw new Error('Simulated write failure');fixtureStore.set(path, options ? {...fixtureStore.get(path),...structuredClone(data)} : structuredClone(data));fixtureNotify();},
    async update(data){fixtureStore.set(path,{...fixtureStore.get(path),...structuredClone(data)});fixtureNotify();},
    async delete(){fixtureStore.delete(path);fixtureNotify();},
    onSnapshot(callback){const notify=()=>callback(fixtureDoc(path));fixtureQueryListeners.add(notify);queueMicrotask(notify);return()=>fixtureQueryListeners.delete(notify);}
  };
}
function fixtureQuery(path, filters=[], sort=null, count=Infinity, cursor=null) {
  const query = {
    doc:id=>fixtureDoc(path+'/'+id),
    collection:name=>fixtureQuery(path+'/'+name),
    where:(field,operator,value)=>fixtureQuery(path,[...filters,[typeof field==='string'?field:'__name__',operator,value]],sort,count,cursor),
    orderBy:(field,direction='asc')=>fixtureQuery(path,filters,[field,direction],count,cursor),
    limit:value=>fixtureQuery(path,filters,sort,value,cursor),
    startAfter:value=>fixtureQuery(path,filters,sort,count,value.id),
    async add(data){const ref=fixtureDoc(path+'/'+crypto.randomUUID());await ref.set(data);return ref;},
    async get(){
      let docs=[...fixtureStore.keys()].filter(key=>key.startsWith(path+'/') && key.split('/').length===path.split('/').length+1).map(fixtureDoc);
      for(const [field,operator,value] of filters) docs=docs.filter(doc=>{const actual=field==='__name__'?doc.id:doc.data()[field];return operator==='>='?actual>=value:operator==='<'?actual<value:operator==='<='?actual<=value:actual===value;});
      if(sort)docs.sort((a,b)=>{const first=sort[0]==='__name__'?a.id:a.data()[sort[0]], second=sort[0]==='__name__'?b.id:b.data()[sort[0]];return(first<second?-1:first>second?1:0)*(sort[1]==='desc'?-1:1);});
      if(cursor)docs=docs.slice(docs.findIndex(doc=>doc.id===cursor)+1);
      docs=docs.slice(0,count);return{docs,empty:!docs.length,size:docs.length,forEach:callback=>docs.forEach(callback)};
    },
    onSnapshot(options, callback){const listener=typeof options==="function"?options:callback; const notify=async()=>listener(await query.get());fixtureQueryListeners.add(notify);queueMicrotask(notify);return()=>fixtureQueryListeners.delete(notify);}
  };return query;
}
window.auth = {currentUser:{uid:fixtureUid,email:'test@example.invalid'},
  onAuthStateChanged(callback){fixtureAuthListeners.add(callback);queueMicrotask(()=>callback(auth.currentUser));return()=>fixtureAuthListeners.delete(callback);},
  async setPersistence(){},async signOut(){window.fixtureSwitchUser(null);}
};
window.fixtureSwitchUser = uid => {auth.currentUser=uid?{uid,email:uid+'@example.invalid'}:null;for(const listener of fixtureAuthListeners)queueMicrotask(()=>listener(auth.currentUser));};
window.db = {collection:fixtureQuery,waitForPendingWrites:async()=>{},async runTransaction(callback){
  const changes=[];
  const result=await callback({get:ref=>ref.get(),set:(ref,data,options)=>changes.push([ref,data,options]),delete:ref=>changes.push([ref,null])});
  for(const [ref,data,options]of changes) {
    if(data===null) await ref.delete();
    else await ref.set(data,options);
  }
  return result;
}};
window.firebaseReady = Promise.resolve();
window.signOutSafely = () => auth.signOut();
const auth = window.auth;
const db = window.db;
