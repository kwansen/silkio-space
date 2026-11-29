// 同步调度器：只在主窗口启动，承载三种同步模式
// - 增量推送：本地增删改由触发器自动入队，调度器定时把待推送条目推上去，不做拉取合并
// - WebSocket 实时通知：其他设备推送成功后 ws-sync 服务广播变更提示，
//   收到通知立刻做一次「拉取合并 + 推送」，不等轮询
// - 全量比对：每天第一次启动、网络恢复、设置面板手动触发时执行压缩 + 拉取合并 + 推送
// WebSocket 未配置或掉线时由 15 秒轮询兜底。
import { getDb } from "@/infrastructure/db";
import {
  getPendingCount,
  isLoggedIn,
  loadSyncConfig,
  pushPendingChanges,
} from "@/infrastructure/api/sync";
import { ensureSyncSocket } from "@/infrastructure/api/syncSocket";
import {
  isFullSyncDoneToday,
  isFullSyncRunning,
  isIncrementalSyncRunning,
  runFullSync,
  runIncrementalSync,
  type FullSyncSummary,
} from "./syncEngine";

// 增量推送轮询间隔（也是 WebSocket 未配置/掉线时的兜底周期）
const PUSH_INTERVAL_MS = 15_000;

let started = false;
let pushing = false;

// 静默执行全量同步：失败只记录日志，不打扰用户（网络恢复/每日启动场景）
export async function runFullSyncQuietly(): Promise<FullSyncSummary | null> {
  if (isFullSyncRunning() || !isLoggedIn()) return null;
  try {
    return await runFullSync();
  } catch (error) {
    console.warn("[sync] 全量同步失败", error);
    return null;
  }
}

// WebSocket 通知触发的静默增量同步
async function runIncrementalSyncQuietly(): Promise<void> {
  if (isIncrementalSyncRunning() || isFullSyncRunning() || !isLoggedIn()) return;
  try {
    await runIncrementalSync();
  } catch (error) {
    console.warn("[sync] 实时增量同步失败", error);
  }
}

// 按登录态维持 WebSocket 连接（幂等）；登出断开，重新登录自动重连
function ensureSocket(): void {
  ensureSyncSocket(() => {
    void runIncrementalSyncQuietly();
  });
}

// 增量推送：仅当有待推送条目时才请求
async function pushIncremental(): Promise<void> {
  if (pushing || isFullSyncRunning() || !isLoggedIn()) return;
  pushing = true;
  try {
    const pending = await getPendingCount(getDb());
    if (pending > 0) {
      await pushPendingChanges(getDb(), loadSyncConfig());
    }
  } catch (error) {
    // 未开通同步权限 / 断网 / 会话过期都会走到这里，静默等待下一轮
    console.warn("[sync] 增量推送失败", error);
  } finally {
    pushing = false;
  }
}

export function startSyncScheduler(): void {
  if (started) return;
  started = true;

  // 每天第一次启动：执行一次全量比对
  void isFullSyncDoneToday()
    .then((done) => {
      if (!done) return runFullSyncQuietly();
      return null;
    })
    .catch((error) => console.warn("[sync] 检查每日全量同步失败", error));

  // 登录后立即建立 WebSocket 通知通道
  ensureSocket();

  // 定时任务：增量推送 + WebSocket 连接巡检（覆盖登出/重连与令牌刷新）
  setInterval(() => {
    ensureSocket();
    void pushIncremental();
  }, PUSH_INTERVAL_MS);

  // 网络恢复：全量比对，补上断网期间其他设备的变更
  window.addEventListener("online", () => {
    void runFullSyncQuietly();
  });
}
