// Product integration points in the checksum-pinned VSCodium distribution.
// Only primary workbench windows use the BooBug presentation lifecycle.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

async function adapt(out, file, changes) {
  const target = path.join(out, file);
  let source = await fs.readFile(target, 'utf8');
  for (const [before, after] of changes) {
    if (source.split(before).length !== 2)
      throw Error('Review the BooBug startup adapter for ' + file + ': ' + before);
    source = source.replace(before, () => after);
  }
  await fs.writeFile(target, source);
  return createHash('sha256').update(source).digest('base64').replace(/=+$/, '');
}

export async function installWindowStartup(resources, product) {
  const out = path.join(resources, 'out');
  await adapt(out, 'mainImpl.js', [
    ['this._win=new Wn.BrowserWindow(it)',
      'this.awaitingWorkspace=!e.isSessionsWindow,this._win=new Wn.BrowserWindow(this.awaitingWorkspace?{...it,show:false,titleBarStyle:"default",titleBarOverlay:false}:it)'],
    ['(e.mode===0||e.mode===3)&&(this._win?.maximize()',
      '!this.awaitingWorkspace&&(e.mode===0||e.mode===3)&&(this._win?.maximize()'],
    ['focus(e){switch(e?.mode??0)', 'focus(e){if(this.awaitingWorkspace)return;switch(e?.mode??0)'],
    // Opening another folder can reuse this BrowserWindow with a new renderer.
    ['this._win.loadURL(r);let o=this.wasLoaded;',
      `this.wasLoaded&&!e.isSessionsWindow&&this._win.isVisible()&&(
          this.awaitingWorkspace=true,
          this.previousThrottling=this._win.webContents.getBackgroundThrottling(),
          this._win.webContents.setBackgroundThrottling(false),
          this._win.hide()
        ),this._win.loadURL(r);let o=this.wasLoaded;`],
    ['async notifyReady(e){this.codeWindowById(e)?.setReady()}',
      `async notifyReady(e){this.codeWindowById(e)?.setReady()}
       async presentWorkspace(e){
         const window=this.codeWindowById(e);
         if(!window?.awaitingWorkspace || !window.win)return;
         window.awaitingWorkspace=false;
         if(window.previousThrottling===undefined && [0,3].includes(window.windowState.mode))
           window.applyState(window.windowState);
         else window.win.show();
         if(window.previousThrottling!==undefined){
           window.win.webContents.setBackgroundThrottling(window.previousThrottling);
           window.previousThrottling=undefined;
         }
       }`],
  ]);

  const renderer = 'vs/workbench/workbench.desktop.main.js';
  product.checksums[renderer] = await adapt(out, renderer, [
    // Ask the resolved workspace configuration, including workspace overrides.
    // Keep notifyReady on its normal path: other Code-OSS services depend on it.
    ['this.lifecycleService.when(2).then(()=>this.nativeHostService.notifyReady())',
      `this.lifecycleService.when(2).then(async()=>{
        await this.nativeHostService.notifyReady();
        try {
          if(this.configurationService.getValue("boobug.layout")!=="code")
            await this.commandService.executeCommand("boobug.prepareWorkspace");
        } catch(error) {
          this.notificationService.error(error);
        } finally {
          await this.nativeHostService.presentWorkspace();
        }
      })`],
    // Let the native title bar handle dragging and window controls. Use the
    // workbench grid's own visibility decision, including on live mode changes.
    ['function M$(s,o,e){if(!QW(s))', 'function M$(s,o,e){if(s.getValue("boobug.layout")==="dungeon"||!QW(s))'],
    ['x0s=["workbench.activityBar.location"', 'x0s=["boobug.layout","workbench.activityBar.location"'],
  ]);
}
