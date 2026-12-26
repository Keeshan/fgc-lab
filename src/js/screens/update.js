// Updating the Windows app, and sending your files to GitHub.
// ---- updating the Windows app. It looks for an update as it opens; nothing is downloaded until you say.
$('version').textContent = `Version ${window.APP_VERSION}`;
// A message that stays until you answer it.
const tell = (message, answers = [['OK', () => {}]]) => ask(message, answers);
let updating = false;
async function update() {
  const call = hosted.invoke;
  tell('Looking for an update…', []);
  const found = await call('update_check');
  if (found.waiting) return tell(`You have ${found.current}. GitHub has changes that need a new program: they come with the next release.`);
  if (!found.newer) return tell(`You have the newest version, ${found.current}.`);
  tell(`Downloading ${found.latest}…`, []);
  const tag = await call('update_get');
  const restart = () => {
    // A change still on its way to its file would be lost.
    if (unsaved()) {
      return tell('Something isn’t saved yet. Save it, then restart.', [['Restart', restart], ['Later', () => {}]]);
    }
    call('update_restart').catch((e) => tell(String(e)));
  };
  tell(`${tag} is ready. Restart to finish.`, [['Restart', restart], ['Later', () => {}]]);
}
// A change still on its way to its file.
const unsaved = () => !!draft || [...disk.values()].some((d) => ['saving', 'failed', 'ask'].includes(d.state));
async function send() {
  if (unsaved()) return tell('Something isn’t saved yet. Save it, then send.');
  tell('Gathering your changes…', []);
  const found = await hosted.invoke('send_collect');
  const count = found.files.length;
  if (!count) return tell('Nothing to send: you haven’t changed or added any file.');
  const open = async () => {
    try {
      await hosted.invoke('send_open');
      tell(`${count} ${count === 1 ? 'file is' : 'files are'} in the folder that opened. Drag its src folder onto the GitHub page, then press Commit changes. `
        + `Each file replaces the whole file on GitHub. Files you deleted stay there.${count > 100 ? ' GitHub takes 100 files at a time: drag in parts.' : ''}`);
    } catch (e) { tell(String(e)); }
  };
  const warnings = [
    found.newer && `${found.newer} is out: tap Update first.`,
    found.moved && 'GitHub has changes newer than your copy.',
    found.both && found.both.length && `Uploading would write over newer work in: ${found.both.join(', ')}.`,
    found.kept && found.kept.length && `An update kept your version of ${found.kept.join(', ')}: uploading undoes what it changed.`,
    found.unchecked && `GitHub couldn’t be checked for newer work (${found.unchecked}). Tap Update first.`,
  ].filter(Boolean);
  if (!warnings.length) return open();
  tell(`Warning. ${warnings.join(' ')}`, [['Cancel', () => {}], ['Open anyway', open]]);
}
if (hosted) {
  $('send').hidden = false;
  $('send').addEventListener('click', async () => {
    menu(false);
    if (updating) return;
    updating = true;
    try { await send(); } catch (e) { tell(String(e)); }
    updating = false;
  });
  $('update').hidden = false;
  $('update').addEventListener('click', async () => {
    menu(false);
    if (updating) return;
    updating = true;
    try { await update(); } catch (e) { tell(String(e)); }
    updating = false;
  });
}
// The app is up: an update that was just installed is kept. Then what it did is said.
async function updated() {
  const done = await hosted.invoke('update_ready');
  if (!done) return offer();
  if (done.failed) return tell(done.failed);
  tell(`Updated to ${done.version}.${done.kept.length ? ` Your own version was kept of: ${done.kept.join(', ')}.` : ''}`);
}
// Says nothing unless there is something newer: offline and copies not made by a release stay quiet.
async function offer() {
  if (window.APP_VERSION.startsWith('v0.0.0')) return;
  const found = await hosted.invoke('update_check').catch(() => null);
  if (!found || !found.newer || updating) return;
  ask(`${found.latest} is available.`, [['Update', () => $('update').click()], ['Later', () => {}]]);
}
