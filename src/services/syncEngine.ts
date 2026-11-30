// 全量比对同步引擎：按「同步的设计.md」实现
// 流程：压缩待推送队列（墓碑消除）→ 拉取云端变更并按 LWW 合并到本地 → 推送剩余变更 → 推进游标
// 新库（migrations/0001.sql）没有 sync_state / sync_control 表：
// - 游标与全量同步时间存 localStorage（按账号隔离；丢失游标只会全量重拉，LWW 会忽略旧变更）
// - 拉取合并写入触发的入队行（回声）在每条变更应用后精确清除，避免云端数据被回推
import { getDb } from "@/infrastructure/db";
import {
  isLoggedIn,
  loadSyncConfig,
  pullChanges,
  pushPendingChanges,
  type PullChange,
  type PushSummary,
  type SyncConfig,
} from "@/infrastructure/api/sync";
import { useSearchApi } from "@/infrastructure/api/search";
import { extractImageFileNames } from "@/utils/imageRef";
import { ensureImagesDownloaded } from "@/services/imageSync";

// localStorage 键名前缀（按 uid 隔离）
const CURSOR_KEY_PREFIX = "silkio-sync-pull-cursor";
const LAST_FULL_SYNC_PREFIX = "silkio-sync-last-full-sync-at";
const LAST_FULL_SYNC_DAY_PREFIX = "silkio-sync-last-full-sync-day";

// 每页拉取条数（与服务端 limit 上限一致）
const PULL_PAGE_SIZE = 200;

interface LocalEntityRow {
  updated_at: number;
}

function storageKey(prefix: string): string {
  const uid = loadSyncConfig().uid || "anonymous";
  return `${prefix}:${uid}`;
}

function getLocalValue(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(key);
}

function setLocalValue(key: string, value: string): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(key, value);
}

export async function getPullCursor(): Promise<number> {
  return Number(getLocalValue(storageKey(CURSOR_KEY_PREFIX)) ?? 0) || 0;
}

export async function getLastFullSyncAt(): Promise<number> {
  return Number(getLocalValue(storageKey(LAST_FULL_SYNC_PREFIX)) ?? 0) || 0;
}

async function setPullCursor(value: number): Promise<void> {
  setLocalValue(storageKey(CURSOR_KEY_PREFIX), String(Math.max(0, Math.floor(value))));
}

//#region 墓碑消除：压缩待推送队列
// 同一实体可能积累了多条待推送行（创建后又改又删）。队列每条都是全量状态快照，
// 只保留 rowid 最大（最近一次写入）的一条，其余物理删除，
// 等价于设计文档中「删除推送任务和创建/更新任务一致的 id」。
export async function compactPendingQueue(): Promise<number> {
  const result = await getDb().execute(
    `DELETE FROM sync_queue
     WHERE rowid NOT IN (
       SELECT MAX(rowid) FROM sync_queue GROUP BY entity_type, entity_id
     )`,
  );
  return result.rowsAffected ?? 0;
}
//#endregion

//#region 拉取合并：把云端变更按 LWW 应用到本地
async function getLocalUpdatedAt(
  entityType: PullChange["entityType"],
  entityId: string,
): Promise<number | null> {
  const db = getDb();
  if (entityType === "document") {
    const rows = await db.select<LocalEntityRow[]>(
      "SELECT updated_at FROM documents WHERE id = $1",
      [entityId],
    );
    return rows[0]?.updated_at ?? null;
  }
  if (entityType === "folder") {
    const rows = await db.select<LocalEntityRow[]>(
      "SELECT updated_at FROM folders WHERE id = $1",
      [entityId],
    );
    return rows[0]?.updated_at ?? null;
  }
  // folderDocument 的实体 id 形如 "<folderId>:<documentId>"
  const [folderId, documentId] = entityId.split(":");
  if (!folderId || !documentId) return null;
  const rows = await db.select<LocalEntityRow[]>(
    "SELECT updated_at FROM folder_document WHERE folder_id = $1 AND document_id = $2",
    [folderId, documentId],
  );
  return rows[0]?.updated_at ?? null;
}

function toNullableNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== undefined ? n : null;
}

async function applyDocumentChange(change: PullChange): Promise<void> {
  const p = change.payload;
  const db = getDb();
  await db.execute(
    `INSERT INTO documents (id, title, content, plain_text, doc_type, word_count,
                            viewed_at, created_at, updated_at, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT(id) DO UPDATE SET
       title = $2, content = $3, plain_text = $4, doc_type = $5, word_count = $6,
       viewed_at = $7, created_at = $8, updated_at = $9, deleted_at = $10`,
    [
      change.entityId,
      String(p.title ?? ""),
      String(p.content ?? ""),
      String(p.plainText ?? ""),
      String(p.docType ?? "richText"),
      Number(p.wordCount) || 0,
      Number(p.viewedAt) || change.updatedAt,
      Number(p.createdAt) || change.updatedAt,
      change.updatedAt,
      toNullableNumber(p.deletedAt),
    ],
  );
}

async function applyFolderChange(change: PullChange): Promise<void> {
  const p = change.payload;
  const db = getDb();
  await db.execute(
    `INSERT INTO folders (id, name, parent_id, sort_order, viewed_at,
                          created_at, updated_at, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT(id) DO UPDATE SET
       name = $2, parent_id = $3, sort_order = $4, viewed_at = $5,
       created_at = $6, updated_at = $7, deleted_at = $8`,
    [
      change.entityId,
      String(p.name ?? ""),
      p.parentId ? String(p.parentId) : null,
      Number(p.sortOrder) || 0,
      Number(p.viewedAt) || change.updatedAt,
      Number(p.createdAt) || change.updatedAt,
      change.updatedAt,
      toNullableNumber(p.deletedAt),
    ],
  );
}

async function applyFolderDocumentChange(change: PullChange): Promise<void> {
  const [folderId, documentId] = change.entityId.split(":");
  if (!folderId || !documentId) return;
  const p = change.payload;
  const db = getDb();
  await db.execute(
    `INSERT INTO folder_document (folder_id, document_id, sort_order,
                                  created_at, updated_at, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT(folder_id, document_id) DO UPDATE SET
       sort_order = $3, created_at = $4, updated_at = $5, deleted_at = $6`,
    [
      folderId,
      documentId,
      Number(p.sortOrder) || 0,
      Number(p.createdAt) || change.updatedAt,
      change.updatedAt,
      toNullableNumber(p.deletedAt),
    ],
  );
}

// 物理删除本地实体（云端其他设备物理删除了该行）。本地触发器会级联清理
// folder_document 关联并写墓碑，回声墓碑在 applyChange 中精确清除。
async function deleteLocalEntity(
  entityType: PullChange["entityType"],
  entityId: string,
): Promise<void> {
  const db = getDb();
  if (entityType === "document") {
    await db.execute("DELETE FROM documents WHERE id = $1", [entityId]);
  } else if (entityType === "folder") {
    await db.execute("DELETE FROM folders WHERE id = $1", [entityId]);
  } else {
    const [folderId, documentId] = entityId.split(":");
    if (!folderId || !documentId) return;
    await db.execute(
      "DELETE FROM folder_document WHERE folder_id = $1 AND document_id = $2",
      [folderId, documentId],
    );
  }
}

// 应用云端变更会触发本地入队触发器（回声）。按 entity + updated_at 精确清除该条回声，
// 避免云端数据被当作本地变更重新推送；期间用户并发编辑的时间戳不同，其队列行不受影响。
async function removeEchoRow(
  entityType: PullChange["entityType"],
  entityId: string,
  updatedAt: number,
): Promise<void> {
  await getDb().execute(
    "DELETE FROM sync_queue WHERE entity_type = $1 AND entity_id = $2 AND updated_at = $3",
    [entityType, entityId, updatedAt],
  );
}

// 应用云端删除后，清除该实体对应的回声墓碑（物理删除触发器会为本实体写墓碑）
async function removeEchoTombstone(
  entityType: PullChange["entityType"],
  entityId: string,
): Promise<void> {
  await getDb().execute(
    "DELETE FROM tombstone WHERE entity_type = $1 AND entity_id = $2",
    [entityType, entityId],
  );
}

// 单条云端变更落地。返回 true 表示本地数据被改写（需要刷新搜索索引）。
// LWW：本地更新时间更新则忽略云端；时间相同保留本地（与设计文档「后面时间覆盖前面」一致）。
async function applyChange(
  change: PullChange,
  config: SyncConfig,
  affectedDocIds: Set<string>,
): Promise<boolean> {
  // 自己设备产生的变更（推送回声）不再应用
  if (change.deviceId === config.deviceId) return false;
  // 本地不存在且是删除：无需处理（本地从未见过该实体）
  const localUpdatedAt = await getLocalUpdatedAt(change.entityType, change.entityId);
  if (localUpdatedAt === null) {
    if (change.op === "delete") return false;
  } else if (localUpdatedAt >= change.updatedAt) {
    return false;
  }

  if (change.op === "delete") {
    await deleteLocalEntity(change.entityType, change.entityId);
    await removeEchoTombstone(change.entityType, change.entityId);
  } else if (change.entityType === "document") {
    await applyDocumentChange(change);
    await removeEchoRow(change.entityType, change.entityId, change.updatedAt);
    affectedDocIds.add(change.entityId);
  } else if (change.entityType === "folder") {
    await applyFolderChange(change);
    await removeEchoRow(change.entityType, change.entityId, change.updatedAt);
  } else {
    await applyFolderDocumentChange(change);
    await removeEchoRow(change.entityType, change.entityId, change.updatedAt);
  }
  return true;
}

// 拉取合并后按本地最终状态刷新受影响文档的搜索索引
async function refreshDocIndexes(affectedDocIds: Set<string>): Promise<void> {
  if (affectedDocIds.size === 0) return;
  const db = getDb();
  const searchApi = useSearchApi();
  for (const id of affectedDocIds) {
    const rows = await db.select<{
      title: string | null;
      plain_text: string | null;
      deleted_at: number | null;
    }[]>("SELECT title, plain_text, deleted_at FROM documents WHERE id = $1", [id]);
    const row = rows[0];
    if (!row || row.deleted_at !== null) {
      await searchApi.deleteIndex(id);
    } else {
      await searchApi.updateDocIndex({
        id,
        title: row.title ?? "",
        content: row.plain_text ?? "",
      });
    }
  }
}

// 拉取合并后为本批受影响文档补下缺失图片（直下签名 URL，失败只记日志由渲染占位兜底）
async function ensureImagesForDocs(affectedDocIds: Set<string>): Promise<void> {
  if (affectedDocIds.size === 0) return;
  const db = getDb();
  const ids = [...affectedDocIds];
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");
  const rows = await db.select<{ content: string | null }[]>(
    `SELECT content FROM documents WHERE id IN (${placeholders})`,
    ids,
  );
  const files = new Set<string>();
  for (const row of rows) {
    for (const name of extractImageFileNames(row.content)) files.add(name);
  }
  if (files.size === 0) return;
  await ensureImagesDownloaded(files);
}

async function pullAndMerge(
  config: SyncConfig,
): Promise<{ pulled: number; applied: number }> {
  let cursor = await getPullCursor();
  let pulled = 0;
  let applied = 0;
  const affectedDocIds = new Set<string>();

  while (true) {
    const page = await pullChanges(config, cursor, PULL_PAGE_SIZE);
    for (const change of page.changes) {
      pulled += 1;
      if (await applyChange(change, config, affectedDocIds)) applied += 1;
    }
    cursor = page.nextCursor;
    await setPullCursor(cursor);
    if (!page.hasMore || page.changes.length === 0) break;
  }

  await refreshDocIndexes(affectedDocIds);
  try {
    await ensureImagesForDocs(affectedDocIds);
  } catch {
    // 图片补下失败不阻塞同步：渲染层占位，下一轮同步或渲染时自动重试
  }
  return { pulled, applied };
}
//#endregion

export interface FullSyncSummary {
  compacted: number;
  pulled: number;
  applied: number;
  push: PushSummary;
}

let fullSyncRunning = false;

export function isFullSyncRunning(): boolean {
  return fullSyncRunning;
}

// 全量比对同步：压缩 → 拉取合并 → 推送 → 推进游标
export async function runFullSync(): Promise<FullSyncSummary> {
  if (fullSyncRunning) throw new Error("已有全量同步正在执行");
  if (!isLoggedIn()) throw new Error("请先登录后再同步");
  fullSyncRunning = true;
  try {
    const config = loadSyncConfig();
    const compacted = await compactPendingQueue();
    const { pulled, applied } = await pullAndMerge(config);
    const push = await pushPendingChanges(getDb(), config);
    // 自己推送产生的服务端变更已包含在 latestSeq 内，直接推进游标避免下次重复拉取
    if (push.latestSeq > 0) await setPullCursor(Math.max(await getPullCursor(), push.latestSeq));
    setLocalValue(storageKey(LAST_FULL_SYNC_PREFIX), String(Date.now()));
    setLocalValue(storageKey(LAST_FULL_SYNC_DAY_PREFIX), new Date().toISOString().slice(0, 10));
    return { compacted, pulled, applied, push };
  } finally {
    fullSyncRunning = false;
  }
}

// 今日是否已做过全量同步（供调度器决定「每天第一次启动」触发）
export async function isFullSyncDoneToday(): Promise<boolean> {
  const day = getLocalValue(storageKey(LAST_FULL_SYNC_DAY_PREFIX));
  return day === new Date().toISOString().slice(0, 10);
}

let incrementalSyncRunning = false;

export function isIncrementalSyncRunning(): boolean {
  return incrementalSyncRunning;
}

// WebSocket 实时通知触发的增量同步：拉取合并 + 推送 + 推进游标。
// 不做队列压缩、不写每日全量标记（那两条路径由全量比对负责）。
export async function runIncrementalSync(): Promise<{
  pulled: number;
  applied: number;
  push: PushSummary;
}> {
  if (!isLoggedIn()) throw new Error("请先登录后再同步");
  if (fullSyncRunning) throw new Error("已有全量同步正在执行");
  if (incrementalSyncRunning) throw new Error("已有增量同步正在执行");
  incrementalSyncRunning = true;
  try {
    const config = loadSyncConfig();
    const { pulled, applied } = await pullAndMerge(config);
    const push = await pushPendingChanges(getDb(), config);
    if (push.latestSeq > 0) await setPullCursor(Math.max(await getPullCursor(), push.latestSeq));
    return { pulled, applied, push };
  } finally {
    incrementalSyncRunning = false;
  }
}
