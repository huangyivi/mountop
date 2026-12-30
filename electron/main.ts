import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { join } from 'node:path';
import type { Candidate, Role } from '../server/types.js';
import { appRoot, Office } from './office.js';
import {installExecution} from './execution.js';

const root = appRoot();
const office = new Office(join(root, 'data', 'mounttop.db'), process.env, (state) => {
  for (const win of BrowserWindow.getAllWindows())
    if (!win.webContents.isDestroyed()) win.webContents.send('office:activity', state);
});

const executing=installExecution(office,join(root,'data','runs'));
function createWindow(): void {
  const window = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    title: 'mountop · 高峰',
    backgroundColor: '#c8b79a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',event=>event.preventDefault());
  if (process.env.MOUNTOP_DEV === '1') {
    void window.loadURL('http://127.0.0.1:5179');
  } else void window.loadFile(join(root, 'dist-web', 'index.html'));
}

function asError(error: unknown): string {
  return error instanceof Error ? error.message : '高峰这边出错了';
}

ipcMain.handle('employees:list', () => office.employees());
ipcMain.handle('employees:identity', (_event, id, settings) => office.editIdentity(id, settings));
ipcMain.handle('studio:get', () => office.studio());
ipcMain.handle('office:activity', () => office.activity);
ipcMain.handle('agents:settings', () => office.agents.get());
ipcMain.handle('agents:detect', () => office.agents.detect());
ipcMain.handle('agents:save', (_, input) => office.agents.save(input));
ipcMain.handle('agents:pick', async () => {
  const result = await dialog.showOpenDialog({ properties:['openFile'], title:'选择已安装的 Agent CLI' });
  return result.canceled ? null : result.filePaths[0] ?? null;
});
ipcMain.handle('employees:hire', (_event, candidate: Candidate, role: Role) => office.hire(candidate, role));
ipcMain.handle('employees:hire-all', (_event, candidates: Candidate[], role: Role) =>
  office.hireAll(candidates, role),
);
ipcMain.handle('employees:fire', (_event, id: string) => {if(executing())throw Error('请等待本地执行结束');return office.fire(id) ?? null;});
ipcMain.handle('candidates:roll', (_event, role: Role) => office.rollCandidates(role));
ipcMain.handle('folders:pick', async () => {
  const window = BrowserWindow.getFocusedWindow();
  const result = await (window
    ? dialog.showOpenDialog(window, { properties: ['openDirectory'] })
    : dialog.showOpenDialog({ properties: ['openDirectory'] }));
  return result.canceled ? null : (result.filePaths[0] ?? null);
});
ipcMain.handle('projects:list', () => office.projects());
ipcMain.handle('projects:create', (_event, name: string, folder: string) =>
  office.createProject(name, folder),
);
ipcMain.handle('messages:list', (_event, projectId: string) => office.messages(projectId));
ipcMain.handle(
  'messages:send',
  async (event, input: { projectId: string; body: string; channel: string }) => {
    const send = (payload: unknown) => {
      if (!event.sender.isDestroyed()) event.sender.send(input.channel, payload);
    };
    try {
      if(executing())throw Error('请等待本地执行结束');
      const result = await office.send(input.projectId, input.body, (employeeId, text) => {
        send({ type: 'delta', employeeId, text });
      });
      return {
        type: 'done',
        message: result.message,
        peakGain: result.peakGain,
        peak: result.peak,
      };
    } catch (error) {
      return { type: 'error', message: asError(error) };
    }
  },
);

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
