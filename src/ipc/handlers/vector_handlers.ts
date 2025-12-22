import { ipcMain } from 'electron';
import { VectorStore } from '../../services/vectorStore';
import { getDyadAppPath } from '../../paths/paths';
import { db } from '../../db';
import { apps } from '../../db/schema';
import { eq } from 'drizzle-orm';

export function registerVectorHandlers() {
  ipcMain.handle('vector:reset-index', async (event, appId: number) => {
    const vectorStore = VectorStore.getInstance();
    await vectorStore.clearAppEmbeddings(appId);
    return { success: true };
  });

  ipcMain.handle('vector:force-index', async (event, appId: number) => {
    const app = await db.query.apps.findFirst({
        where: eq(apps.id, appId)
    });
    
    if (!app) throw new Error('App not found');
    
    const vectorStore = VectorStore.getInstance();
    const result = await vectorStore.indexApp(appId, getDyadAppPath(app.path));
    return result;
  });
}
