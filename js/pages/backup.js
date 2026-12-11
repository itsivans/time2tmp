'use strict';
const backupStatus = $('#status');
let backupBusy = false;
const current = uid => auth.currentUser?.uid === uid;
function downloadBackup(value, name, type) {
  const url = URL.createObjectURL(new Blob([value], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportBackup(format) {
  if (backupBusy) return;
  const uid = auth.currentUser?.uid;
  if (!uid) { backupStatus.textContent = 'Accedi dalla pagina principale.'; return; }
  backupBusy = true;
  $('#exportJSON').disabled = $('#exportCSV').disabled = true;
  backupStatus.textContent = 'Esportazione in corso…';
  try {
    const extra = UserStorage.get('extra_non', uid, {});
    const backup = await BackupService.exportUser(db, uid, current, extra);
    if (!current(uid)) throw new Error('Sessione cambiata');
    const json = format === 'json';
    downloadBackup(json ? JSON.stringify(backup, null, 2) : BackupService.csv(backup), 'time-backup-' + new Date().toISOString().slice(0,10) + '.' + format, json ? 'application/json' : 'text/csv;charset=utf-8');
    backupStatus.textContent = json ? 'Backup completo esportato: attività, note, impostazioni e intervalli locali.' : 'CSV delle attività esportato.';
  } catch (error) { backupStatus.textContent = 'Esportazione non completata: ' + error.message; }
  finally {
    backupBusy = false;
    $('#exportJSON').disabled = $('#exportCSV').disabled = !auth.currentUser;
  }
}
auth.onAuthStateChanged(async user => {
  await window.firebaseReady;
  $('#userInfo').textContent = user ? (user.email || user.uid) : 'Non autenticato';
  $('#exportJSON').disabled = $('#exportCSV').disabled = !user || backupBusy;
});
$('#exportJSON').addEventListener('click', () => exportBackup('json'));
$('#exportCSV').addEventListener('click', () => exportBackup('csv'));
