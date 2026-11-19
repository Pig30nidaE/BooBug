const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  clipboard,
  Menu,
} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { DebugSession } = require('../src/session.cjs');
const { analyze } = require('../src/analyze.cjs');
const { compile } = require('../src/build.cjs');
const { checkLeaks } = require('../src/leaks.cjs');
app.setName('BooBug');
const root = path.join(__dirname, '..');
const samples = {
  lantern: 'examples/lantern.c',
  haunted: 'examples/haunted_dungeon/haunted_dungeon.c',
};
let win,
  doc,
  session,
  scan,
  dirty = false,
  closing = false;
const send = (msg) => {
  if (win && !win.isDestroyed()) win.webContents.send('debug:event', msg);
};
async function selectFile(which) {
  let file;
  if (Object.hasOwn(samples, which)) {
    file = path.join(root, samples[which]);
    if (app.isPackaged) {
      const copy = path.join(app.getPath('userData'), samples[which]);
      await fs.mkdir(path.dirname(copy), { recursive: true });
      try {
        await fs.copyFile(
          file,
          copy,
          require('node:fs').constants.COPYFILE_EXCL,
        );
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      file = copy;
    }
  } else if (which === 'open') {
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: 'C source', extensions: ['c'] }],
    });
    if (r.canceled) return;
    file = r.filePaths[0];
  } else if (which === 'new') {
    const r = await dialog.showSaveDialog(win, {
      title: 'Create C source',
      defaultPath: 'main.c',
      filters: [{ name: 'C source', extensions: ['c'] }],
    });
    if (r.canceled) return;
    file = r.filePath;
  } else return;
  if (
    dirty &&
    (
      await dialog.showMessageBox(win, {
        message: 'Discard unsaved edits?',
        buttons: ['Keep editing', 'Discard'],
        defaultId: 0,
        cancelId: 0,
      })
    ).response !== 1
  )
    return;
  if (which === 'new')
    await fs.writeFile(file, 'int main(void) {\n    return 0;\n}\n', {
      flag: 'wx',
    });
  const text = await fs.readFile(file, 'utf8');
  if (scan) {
    scan.abort();
    await scan.done?.catch(() => {});
  }
  if (session && !session.ended) await session.finish('ended', 'File closed');
  doc = { file, text };
  dirty = false;
  return doc;
}
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 920,
    minHeight: 640,
    title: 'BooBug',
    backgroundColor: '#181818',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  );
  ipcMain.handle('ide', async (e, operation, p = {}) => {
    if (
      e.sender !== win.webContents ||
      e.senderFrame !== win.webContents.mainFrame
    )
      throw Error('Unknown IDE window');
    switch (operation) {
      case 'open':
        return selectFile(p.which);
      case 'dirty':
        dirty = p.value;
        return;
      case 'save': {
        if (!doc || doc.file !== p.file) throw Error('File has changed.');
        if ((await fs.readFile(doc.file, 'utf8')) !== doc.text)
          throw Error('File changed on disk. Reopen it before saving.');
        await fs.writeFile(doc.file, p.text);
        doc.text = p.text;
        dirty = false;
        return;
      }
      case 'parse':
        return analyze(p.text);
      case 'atlas':
        return {
          atlas: require('../media/lantern-crypt.atlas.json'),
          sheet:
            'data:image/png;base64,' +
            (
              await fs.readFile(path.join(root, 'media', 'lantern-crypt.png'))
            ).toString('base64'),
        };
      case 'copy':
        clipboard.writeText(p.text);
        return;
      case 'build': {
        const build = await compile(p.text, doc.file);
        await build.clean();
        return;
      }
      case 'leaks': {
        if (scan || (session && !session.ended))
          throw Error('Stop the active run first.');
        if (!doc || doc.file !== p.file) throw Error('File has changed.');
        const controller = (scan = new AbortController());
        try {
          controller.done = checkLeaks(
            p.text,
            doc.file,
            p.rev,
            send,
            controller.signal,
          );
          await controller.done;
        } finally {
          scan = null;
        }
        return;
      }
      case 'start': {
        if (scan) throw Error('Wait for the memory check to finish.');
        if (!doc || p.file !== doc.file) throw Error('File has changed.');
        if (session && !session.ended)
          await session.finish('ended', 'Restarted');
        session = new DebugSession(p.text, doc.file, p.rev, send);
        await session.start(p.lines);
        return;
      }
      case 'stop':
        if (scan) {
          scan.abort();
          return;
        }
        return session?.finish('ended', 'Stopped');
      case 'breaks':
      case 'control':
      case 'inspect':
      case 'children': {
        if (!session || session.ended || session.id !== p.id)
          throw Error('Session expired.');
        if (operation === 'breaks') return session.breakpoints(p.lines);
        if (operation === 'control') return session.command(p.name);
        if (operation === 'children') return session.children(p.ref, p.epoch);
        return session.inspect(p.thread, p.frame);
      }
    }
  });
  win.on('close', async (e) => {
    if (closing) return;
    e.preventDefault();
    if (
      dirty &&
      (
        await dialog.showMessageBox(win, {
          message: 'Close without saving?',
          buttons: ['Keep editing', 'Discard edits'],
          cancelId: 0,
        })
      ).response !== 1
    )
      return;
    closing = true;
    if (scan) {
      scan.abort();
      await scan.done?.catch(() => {});
    }
    if (session && !session.ended) await session.finish('ended', 'Closed');
    win.destroy();
  });
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
