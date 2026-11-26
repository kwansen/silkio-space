import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { info, error } from "@tauri-apps/plugin-log";

export interface UpdateProgress {
  /** 已下载字节数 */
  received: number;
  /** 总字节数 */
  total: number | null;
}

let pendingUpdate: Update | null = null;

/**
 * 检查更新。返回 null 表示已是最新版本。
 */
export async function checkForUpdate(): Promise<Update | null> {
  try {
    const update = await check();
    pendingUpdate = update;
    if (update) {
      info(`发现新版本: ${update.version} (当前 ${update.currentVersion})`);
    }
    return update;
  } catch (e) {
    error(`检查更新失败: ${e}`);
    throw e;
  }
}

/**
 * 下载并安装更新，完成后自动重启应用。
 * onProgress 用于展示下载进度。
 */
export async function downloadAndInstall(
  onProgress?: (progress: UpdateProgress) => void
): Promise<void> {
  if (!pendingUpdate) {
    pendingUpdate = await checkForUpdate();
    if (!pendingUpdate) return;
  }
  let received = 0;
  let total: number | null = null;
  try {
    await pendingUpdate.downloadAndInstall((event) => {
      switch (event.event) {
        case "Started":
          total = event.data.contentLength ?? null;
          break;
        case "Progress":
          received += event.data.chunkLength;
          onProgress?.({ received, total });
          break;
        case "Finished":
          onProgress?.({ received, total: total ?? received });
          break;
      }
    });
    // 安装完成，重启应用
    await relaunch();
  } catch (e) {
    error(`下载/安装更新失败: ${e}`);
    throw e;
  }
}
