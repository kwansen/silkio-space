// 同步服务：账号密码登录后用 Bearer 令牌推送本地队列；CloudBase 凭证由后端管理。
// 对齐桌面端 migrations/0001.sql 队列模型与后端同步协议 v2：
// - sync_queue 只存活实体全量 upsert（触发器入队，推送成功即删行，失败保留重发）
// - tombstone 存物理删除墓碑（推送成功即删行）
// - 幂等不靠 changeId：服务端按 updatedAt 做 LWW，重发同一条会被判 stale，客户端据此安全删行
import { fetch } from "@tauri-apps/plugin-http";
import { error as logError, info as logInfo } from "@tauri-apps/plugin-log";
import type { Database } from "@/infrastructure/db";
import { extractImageFileNames } from "@/utils/imageRef";
import { ensureImagesUploaded } from "@/services/imageSync";

export const SYNC_CONFIG_KEY = "silkio-space-sync-config";
export const SYNC_BATCH_SIZE = 200;

// 构建期注入，不作为用户设置；默认指向生产 API。
const API_ROOT = (import.meta.env.VITE_SYNC_API_BASE_URL || "https://space.silkio.cn")
  .replace(/\/+$/, "")
  .replace(/\/api$/, "");
const apiUrl = (path: string) => `${API_ROOT}/api${path}`;

// 统一打点：经 tauri plugin-log 输出到终端 Stdout 与 Webview 控制台。
async function syncLog(
  level: "info" | "error",
  message: string,
): Promise<void> {
  try {
    if (level === "error") await logError(`[sync] ${message}`);
    else await logInfo(`[sync] ${message}`);
  } catch {
    // 非 Tauri 环境（如单元测试）忽略
  }
}

export interface SyncConfig {
  // 同一设备保持不变，LWW 时间相同时用于决胜
  deviceId: string;
  // 后端 /auth/login 签发的会话令牌
  token: string;
  uid: string;
}

export interface LoginResult {
  uid: string;
  expiresAt: number;
}

export interface Entitlement {
  plan?: string;
  syncEnabled?: boolean;
  expiresAt?: number | null;
}

// 带会话令牌的 JSON 请求（图片直传接口等服务复用）
export async function authorizedRequest(
  path: string,
  method: "GET" | "POST" = "GET",
): Promise<Record<string, unknown>> {  const config = loadSyncConfig();
  if (!config.token) throw new Error("请先登录后再操作");
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      ...(method !== "GET" ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${config.token}`,
    },
    body: method !== "GET" ? JSON.stringify({}) : undefined,
  });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    await syncLog(
      "error",
      `${method} ${path} -> HTTP ${response.status} 非 JSON 响应：${text.slice(0, 200)}`,
    );
    throw new Error(`服务返回了非 JSON 响应（HTTP ${response.status}）`);
  }
  if (!response.ok || data.ok === false) {
    const error = data.error as { message?: string; code?: string } | undefined;
    await syncLog(
      "error",
      `${method} ${path} -> HTTP ${response.status} ${error?.code ?? ""} ${error?.message ?? ""}`,
    );
    throw new Error(error?.message || `请求失败（HTTP ${response.status}）`);
  }
  await syncLog("info", `${method} ${path} -> HTTP ${response.status} OK`);
  return data;
}

// 查询当前账号的同步权限状态
export async function getEntitlement(): Promise<Entitlement | null> {
  const data = await authorizedRequest("/me");
  return (data.entitlement as Entitlement) ?? null;
}

const emptyConfig: SyncConfig = {
  deviceId: "",
  token: "",
  uid: "",
};

const genDeviceId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function saveSyncConfig(config: SyncConfig): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
}

export function loadSyncConfig(): SyncConfig {
  if (typeof localStorage === "undefined") {
    return { ...emptyConfig, deviceId: genDeviceId() };
  }
  try {
    const config = {
      ...emptyConfig,
      ...JSON.parse(localStorage.getItem(SYNC_CONFIG_KEY) ?? "{}"),
    } as SyncConfig;
    if (!config.deviceId) {
      config.deviceId = genDeviceId();
      saveSyncConfig(config);
    }
    return config;
  } catch {
    const config = { ...emptyConfig, deviceId: genDeviceId() };
    saveSyncConfig(config);
    return config;
  }
}

export function isLoggedIn(): boolean {
  return Boolean(loadSyncConfig().token);
}

export function logout(): void {
  const config = loadSyncConfig();
  config.token = "";
  config.uid = "";
  saveSyncConfig(config);
}

export async function login(
  account: string,
  password: string,
): Promise<LoginResult> {
  if (!account.trim() || !password) throw new Error("请输入账号和密码");
  const response = await fetch(apiUrl("/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ account: account.trim(), password }),
  });

  const text = await response.text();
  let data: {
    ok?: boolean;
    token?: string;
    uid?: string;
    expiresAt?: number;
    error?: { message?: string };
  } = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`登录服务返回了非 JSON 响应（HTTP ${response.status}）`);
  }
  if (!response.ok || data.ok === false || !data.token || !data.uid) {
    const error = data.error as { message?: string; code?: string } | undefined;
    await syncLog(
      "error",
      `POST /auth/login -> HTTP ${response.status} ${error?.code ?? ""} ${error?.message ?? ""}`,
    );
    throw new Error(data.error?.message || `登录失败（HTTP ${response.status}）`);
  }

  const config = loadSyncConfig();
  config.token = data.token;
  config.uid = data.uid;
  saveSyncConfig(config);
  return { uid: data.uid, expiresAt: data.expiresAt ?? 0 };
}

type EntityType = "document" | "folder" | "folderDocument";

interface SyncQueueRow {
  rowid: number;
  entity_type: EntityType;
  entity_id: string;
  updated_at: number;
  payload: string;
}

interface TombstoneRow {
  entity_type: EntityType;
  entity_id: string;
  deleted_at: number;
}

interface PushUpsert {
  entityType: EntityType;
  entityId: string;
  updatedAt: number;
  payload: Record<string, unknown>;
}

interface PushTombstone {
  entityType: EntityType;
  entityId: string;
  deletedAt: number;
}

interface PushResponse {
  ok?: boolean;
  applied?: { entityType: EntityType; entityId: string; op?: string }[];
  stale?: { entityType: EntityType; entityId: string }[];
  latestSeq?: number;
  serverTime?: number;
  error?: { code?: string; message?: string };
}

export interface PushSummary {
  // 服务端新应用的条数
  applied: number;
  // 服务端已有同时间或更新数据而被判 stale 的条数（本地可安全删行）
  stale: number;
  // 成功清行（applied + stale）的条数
  synced: number;
  // 推送失败保留待重试的条数
  failed: number;
  remaining: number;
  // 推送完成后服务端最新 seq，全量同步用它推进 pull 游标
  latestSeq: number;
}

// 服务端变更日志条目（GET /sync/pull 返回）
export interface PullChange {
  seq: number;
  entityType: EntityType;
  entityId: string;
  // upsert：payload 为全量快照（payload.deletedAt 非 null 表示软删除）；
  // delete：本地应物理删除对应行，payload 为空
  op: "upsert" | "delete";
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  payload: Record<string, unknown>;
}

export interface PullPage {
  changes: PullChange[];
  nextCursor: number;
  hasMore: boolean;
  serverTime: number;
}

let pushing = false;

// 待同步条数 = 待推送 upsert 队列 + 待推送墓碑
export function getPendingCount(db: Database): Promise<number> {
  return db
    .select<{ queue: number; tombstone: number }[]>(
      `SELECT
         (SELECT COUNT(*) FROM sync_queue) AS queue,
         (SELECT COUNT(*) FROM tombstone) AS tombstone`,
    )
    .then((rows) => (rows[0]?.queue ?? 0) + (rows[0]?.tombstone ?? 0));
}

// 按 rowid（本地写入顺序）分批读取待推送 upsert
function getPendingRows(db: Database, limit: number): Promise<SyncQueueRow[]> {
  return db.select<SyncQueueRow[]>(
    `SELECT rowid, entity_type, entity_id, updated_at, payload
     FROM sync_queue
     ORDER BY rowid ASC
     LIMIT $1`,
    [limit],
  );
}

function getTombstoneRows(db: Database, limit: number): Promise<TombstoneRow[]> {
  return db.select<TombstoneRow[]>(
    `SELECT entity_type, entity_id, deleted_at
     FROM tombstone
     ORDER BY deleted_at ASC, entity_id ASC
     LIMIT $1`,
    [limit],
  );
}

function toUpsert(row: SyncQueueRow): PushUpsert {
  const payload: unknown = JSON.parse(row.payload);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`entityId=${row.entity_id} 的 payload 不是对象`);
  }
  return {
    entityType: row.entity_type,
    entityId: row.entity_id,
    updatedAt: row.updated_at,
    payload: payload as Record<string, unknown>,
  };
}

async function postChanges(
  config: SyncConfig,
  upserts: PushUpsert[],
  tombstones: PushTombstone[],
): Promise<PushResponse> {
  if (!config.token) throw new Error("请先登录后再同步");
  const response = await fetch(apiUrl("/sync/push"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.token}`,
    },
    body: JSON.stringify({
      deviceId: config.deviceId || genDeviceId(),
      upserts,
      tombstones,
    }),
  });

  const text = await response.text();
  let data: PushResponse = {};
  try {
    data = text ? (JSON.parse(text) as PushResponse) : {};
  } catch {
    throw new Error(`同步服务返回了非 JSON 响应（HTTP ${response.status}）`);
  }
  if (!response.ok || data.ok === false) {
    const error = data.error as { message?: string; code?: string } | undefined;
    await syncLog(
      "error",
      `POST /sync/push -> HTTP ${response.status} ${error?.code ?? ""} ${error?.message ?? ""}`,
    );
    throw new Error(data.error?.message || `同步服务请求失败（HTTP ${response.status}）`);
  }
  return data;
}

// 结果按 "entityType:entityId" 匹配（服务端逐条返回 applied/stale）
const itemKey = (entityType: EntityType, entityId: string) =>
  `${entityType}:${entityId}`;

export async function pushPendingChanges(
  db: Database,
  config: SyncConfig,
): Promise<PushSummary> {
  if (pushing) throw new Error("已有同步任务正在执行");
  pushing = true;

  const summary: PushSummary = {
    applied: 0,
    stale: 0,
    synced: 0,
    failed: 0,
    remaining: 0,
    latestSeq: 0,
  };

  try {
    while (true) {
      const rows = await getPendingRows(db, SYNC_BATCH_SIZE);
      const tombstoneCapacity = SYNC_BATCH_SIZE - rows.length;
      const tombstones =
        tombstoneCapacity > 0
          ? await getTombstoneRows(db, tombstoneCapacity)
          : [];
      if (rows.length === 0 && tombstones.length === 0) break;

      let upserts: PushUpsert[];
      try {
        upserts = rows.map(toUpsert);
      } catch (error) {
        // payload 损坏无法修复（触发器生成，正常不会发生）：删行避免死循环
        const message = error instanceof Error ? error.message : String(error);
        await syncLog("error", `丢弃损坏的待推送行：${message}`);
        for (const row of rows) {
          await db.execute("DELETE FROM sync_queue WHERE rowid = $1", [row.rowid]);
        }
        summary.failed += rows.length;
        continue;
      }

      // 图片预传：本批文档引用的图片先直传远端；直传失败的文档本批暂缓（队列保留，下轮重试），
      // 避免文档行被清除后图片永远缺失。本地文件缺失的图片（拉取后未下载完等）无法预传，
      // 相关文档照常推送，由渲染占位与后续轮次兜底。
      // 图片网关整体不可用（接口异常/未配置）时降级为直接推送，不阻塞文字同步。
      const entries = rows.map((row, index) => ({ row, upsert: upserts[index] }));
      let pushableEntries = entries;
      const imageFiles = new Set<string>();
      for (const { upsert } of entries) {
        if (upsert.entityType !== "document") continue;
        for (const name of extractImageFileNames(upsert.payload.content)) {
          imageFiles.add(name);
        }
      }
      if (imageFiles.size > 0) {
        try {
          const failed = await ensureImagesUploaded(imageFiles);
          if (failed.size > 0) {
            const deferredKeys = new Set(
              entries
                .filter(
                  ({ upsert }) =>
                    upsert.entityType === "document" &&
                    [...extractImageFileNames(upsert.payload.content)].some(
                      (name) => failed.has(name),
                    ),
                )
                .map(({ row }) => itemKey(row.entity_type, row.entity_id)),
            );
            pushableEntries = entries.filter(
              ({ row }) => !deferredKeys.has(itemKey(row.entity_type, row.entity_id)),
            );
            if (pushableEntries.length < entries.length) {
              await syncLog(
                "info",
                `${entries.length - pushableEntries.length} 个文档因图片直传失败本批暂缓`,
              );
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await syncLog("error", `图片预传检查失败，降级直接推送：${message}`);
        }
      }
      if (pushableEntries.length === 0) break;

      const pushUpserts = pushableEntries.map(({ upsert }) => upsert);
      const pushTombstones: PushTombstone[] = tombstones.map((row) => ({
        entityType: row.entity_type,
        entityId: row.entity_id,
        deletedAt: row.deleted_at,
      }));

      let result: PushResponse;
      try {
        result = await postChanges(config, pushUpserts, pushTombstones);
      } catch (error) {
        // 网络失败 / 未开通权限：保留所有行，等下一轮重试
        const message = error instanceof Error ? error.message : String(error);
        await syncLog("error", `推送失败保留队列：${message}`);
        throw error;
      }

      const appliedKeys = new Set(
        (result.applied ?? []).map((item) => itemKey(item.entityType, item.entityId)),
      );
      const staleKeys = new Set(
        (result.stale ?? []).map((item) => itemKey(item.entityType, item.entityId)),
      );
      summary.applied += appliedKeys.size;
      summary.stale += staleKeys.size;
      summary.latestSeq = Math.max(summary.latestSeq, result.latestSeq ?? 0);

      // applied 与 stale 都视为已达成推送目的：删行（墓碑按主键删，队列按 rowid 删）
      let cleared = 0;
      for (const row of rows) {
        const key = itemKey(row.entity_type, row.entity_id);
        if (!appliedKeys.has(key) && !staleKeys.has(key)) {
          summary.failed += 1;
          continue;
        }
        await db.execute("DELETE FROM sync_queue WHERE rowid = $1", [row.rowid]);
        cleared += 1;
      }
      for (const row of tombstones) {
        const key = itemKey(row.entity_type, row.entity_id);
        if (!appliedKeys.has(key) && !staleKeys.has(key)) {
          summary.failed += 1;
          continue;
        }
        await db.execute(
          "DELETE FROM tombstone WHERE entity_type = $1 AND entity_id = $2",
          [row.entity_type, row.entity_id],
        );
        cleared += 1;
      }
      summary.synced += cleared;

      // 服务端逐条返回结果，正常不会出现整批无匹配；防御性中断避免死循环
      if (cleared === 0) {
        throw new Error("服务端未返回任何推送结果，已中断本轮推送");
      }
    }

    summary.remaining = await getPendingCount(db);
    return summary;
  } finally {
    pushing = false;
  }
}

// 拉取服务端变更日志：从游标起分页取，直到没有更多；调用方自行保存 nextCursor
export async function pullChanges(
  config: SyncConfig,
  cursor: number,
  limit: number = SYNC_BATCH_SIZE,
): Promise<PullPage> {
  if (!config.token) throw new Error("请先登录后再同步");
  const response = await fetch(
    apiUrl(`/sync/pull?cursor=${encodeURIComponent(String(cursor))}&limit=${limit}`),
    { headers: { Authorization: `Bearer ${config.token}` } },
  );
  const text = await response.text();
  let data: PullPage & { ok?: boolean; error?: { code?: string; message?: string } };
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`同步服务返回了非 JSON 响应（HTTP ${response.status}）`);
  }
  if (!response.ok || data.ok === false) {
    const error = data.error as { message?: string; code?: string } | undefined;
    await syncLog(
      "error",
      `GET /sync/pull -> HTTP ${response.status} ${error?.code ?? ""} ${error?.message ?? ""}`,
    );
    throw new Error(data.error?.message || `拉取变更失败（HTTP ${response.status}）`);
  }
  await syncLog(
    "info",
    `GET /sync/pull -> HTTP ${response.status} OK（${data.changes?.length ?? 0} 条，cursor=${data.nextCursor}）`,
  );
  return {
    changes: Array.isArray(data.changes) ? data.changes : [],
    nextCursor: Number(data.nextCursor) || cursor,
    hasMore: data.hasMore === true,
    serverTime: Number(data.serverTime) || Date.now(),
  };
}
