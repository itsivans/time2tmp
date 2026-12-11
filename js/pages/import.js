'use strict';
let preparedImport = null;
let importBusy = false;
let inspectVersion = 0;
const importStatus = $('#status');
const current = uid => auth.currentUser?.uid === uid;
function invalidateImport() {
  inspectVersion++;
  preparedImport = null;
  $('#importButton').disabled = true;
  $('#fileMeta').textContent = '';
}
async function inspectBackup() {
  invalidateImport();
  const version = inspectVersion;
  const file = $('#fileInput').files?.[0];
  if (!file) { importStatus.textContent = 'Seleziona un backup JSON.'; return; }
  if (file.size > BackupService.MAX_BYTES) { importStatus.textContent = 'File troppo grande (massimo 10 MB).'; return; }
  try {
    const input = JSON.parse(await file.text());
    const prepared = TimeData.backup(input, $('#backupScope').value);
    if (version !== inspectVersion) return;
    preparedImport = prepared;
    const counts = TimeData.COLLECTIONS.map(name => `${name}: ${prepared.documents.filter(item => item.collection === name).length}`).join(' · ');
    $('#fileMeta').textContent = counts;
    $('#importButton').disabled = !auth.currentUser || importBusy;
    importStatus.textContent = 'Backup validato. La destinazione sarà esclusivamente il tuo account attuale.';
  } catch (error) { importStatus.textContent = 'Backup rifiutato: ' + error.message; }
}
async function importBackup() {
  if (importBusy || !preparedImport) return;
  const uid = auth.currentUser?.uid;
  if (!uid) { importStatus.textContent = 'Accedi dalla pagina principale.'; return; }
  const overwrite = $('#overwrite').checked;
  if (!confirm(overwrite ? 'Sostituire i documenti con lo stesso ID? Quelli assenti dal backup non saranno eliminati.' : 'Importare nel tuo account mantenendo i documenti già esistenti?')) return;
  const prepared = preparedImport;
  importBusy = true;
  $('#importButton').disabled = $('#inspectButton').disabled = $('#fileInput').disabled = $('#backupScope').disabled = true;
  let committed = 0;
  try {
    const result = await BackupService.restore(db, uid, prepared, {isCurrent:current, overwrite, onProgress: progress => {
      committed = progress.written;
      importStatus.textContent = `${progress.processed}/${progress.total}: ${progress.written} salvati, ${progress.skipped} mantenuti.`;
    }});
    if (prepared.local.extraNon) {
      const existing = UserStorage.get('extra_non', uid, {});
      UserStorage.set('extra_non', uid, overwrite ? {...existing, ...prepared.local.extraNon} : {...prepared.local.extraNon, ...existing});
    }
    importStatus.textContent = `Importazione completata: ${result.written} documenti salvati, ${result.skipped} già esistenti mantenuti.`;
  } catch (error) { importStatus.textContent = `Importazione interrotta (${committed} documenti già salvati): ${error.message}`; }
  finally {
    importBusy = false;
    $('#importButton').disabled = !auth.currentUser || !preparedImport;
    $('#inspectButton').disabled = $('#fileInput').disabled = $('#backupScope').disabled = false;
  }
}
auth.onAuthStateChanged(async user => {
  await window.firebaseReady;
  invalidateImport();
  $('#userInfo').textContent = user ? (user.email || user.uid) : 'Non autenticato';
});
$('#fileInput').addEventListener('change', invalidateImport);
$('#backupScope').addEventListener('change', invalidateImport);
$('#inspectButton').addEventListener('click', inspectBackup);
$('#importButton').addEventListener('click', importBackup);
