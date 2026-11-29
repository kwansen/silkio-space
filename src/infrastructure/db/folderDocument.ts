import Database from "@tauri-apps/plugin-sql";
import type { Doc, DocEntry } from "@/types/doc";

// 归档-文档关联（folder_document）数据库元函数集合。
// v2 起关联移出为软删除墓碑：deleted_at 非 NULL 的关联仍保留，正常查询一律过滤。
export const useFolderDocumentDb = () => {
  // 元函数：将文档加入归档（已存在墓碑时原地恢复；活跃且顺序未变时不产生写入）
  // sort_order 追加到该容器统一排序空间末尾（子文件夹与文档共用一个序列，取两表联合最大值 +1）
  const add = async (
    db: Database,
    folderId: string,
    documentId: string,
  ): Promise<void> => {
    const rows = await db.select<{ max: number | null }[]>(
      `SELECT MAX(sort_order) AS max FROM (
         SELECT sort_order FROM folders WHERE parent_id = $1
         UNION ALL
         SELECT sort_order FROM folder_document WHERE folder_id = $1 AND deleted_at IS NULL
       )`,
      [folderId],
    );
    const sortOrder = (rows[0]?.max ?? -1) + 1;
    const now = Date.now();
    await db.execute(
      `INSERT INTO folder_document (folder_id, document_id, sort_order, created_at, updated_at, deleted_at)
       VALUES ($1, $2, $3, $4, $4, NULL)
       ON CONFLICT(folder_id, document_id) DO UPDATE SET
         sort_order = excluded.sort_order,
         deleted_at = NULL,
         updated_at = excluded.updated_at
       WHERE folder_document.deleted_at IS NOT NULL OR folder_document.sort_order <> excluded.sort_order`,
      [folderId, documentId, sortOrder, now],
    );
  };

  // 元函数：将文档移出归档（写墓碑并刷新 updated_at，供同步 LWW 使用）
  const remove = async (
    db: Database,
    folderId: string,
    documentId: string,
  ): Promise<void> => {
    const now = Date.now();
    await db.execute(
      "UPDATE folder_document SET deleted_at = $3, updated_at = $3 WHERE folder_id = $1 AND document_id = $2 AND deleted_at IS NULL",
      [folderId, documentId, now],
    );
  };

  // 元函数：批量将文档加入多个归档（逐个归档追加到其统一排序空间末尾）
  const addMany = async (
    db: Database,
    folderIds: string[],
    documentId: string,
  ): Promise<void> => {
    for (const folderId of folderIds) {
      await add(db, folderId, documentId);
    }
  };

  // 元函数：批量将文档移出多个归档（单条 UPDATE 写墓碑）
  const removeMany = async (
    db: Database,
    folderIds: string[],
    documentId: string,
  ): Promise<void> => {
    if (folderIds.length === 0) return;
    const placeholders = folderIds.map((_, i) => `$${i + 2}`).join(", ");
    await db.execute(
      `UPDATE folder_document
       SET deleted_at = $${folderIds.length + 2}, updated_at = $${folderIds.length + 2}
       WHERE document_id = $1 AND folder_id IN (${placeholders}) AND deleted_at IS NULL`,
      [documentId, ...folderIds, Date.now()],
    );
  };

  // 元函数：物理删除文档的全部归档关联（仅文档永久清除时调用；trigger 也会级联清理）
  const removeByDoc = async (
    db: Database,
    documentId: string,
  ): Promise<void> => {
    await db.execute("DELETE FROM folder_document WHERE document_id = $1", [
      documentId,
    ]);
  };

  // 元函数：查询文档已加入的归档 id 集合（排除墓碑）
  const getFolderIdsByDoc = async (
    db: Database,
    documentId: string,
  ): Promise<string[]> => {
    const rows = await db.select<{ folder_id: string }[]>(
      "SELECT folder_id FROM folder_document WHERE document_id = $1 AND deleted_at IS NULL",
      [documentId],
    );
    return rows.map((r) => r.folder_id);
  };

  // 元函数：查询归档下全部文档（排除墓碑关联与软删除文档）
  const getDocsByFolder = async (
    db: Database,
    folderId: string,
  ): Promise<Doc[]> => {
    return db.select<Doc[]>(
      `SELECT d.* FROM folder_document fd
       JOIN documents d ON d.id = fd.document_id AND d.deleted_at IS NULL
       WHERE fd.folder_id = $1 AND fd.deleted_at IS NULL
       ORDER BY fd.sort_order ASC`,
      [folderId],
    );
  };

  // 元函数：查询归档下全部文档条目（排除墓碑关联与软删除文档）
  const getDocEntriesByFolder = async (
    db: Database,
    folderId: string,
  ): Promise<DocEntry[]> => {
    return db.select<DocEntry[]>(
      `SELECT d.id, d.title, d.doc_type, d.word_count, d.viewed_at, d.created_at, d.updated_at
       FROM folder_document fd
       JOIN documents d ON d.id = fd.document_id AND d.deleted_at IS NULL
       WHERE fd.folder_id = $1 AND fd.deleted_at IS NULL
       ORDER BY fd.sort_order ASC`,
      [folderId],
    );
  };

  // 元函数：按传入文档 id 顺序批量重写该归档内 sort_order（仅作用于有效关联）
  const reorder = async (
    db: Database,
    folderId: string,
    documentIds: string[],
  ): Promise<void> => {
    const now = Date.now();
    for (let i = 0; i < documentIds.length; i++) {
      await db.execute(
        "UPDATE folder_document SET sort_order = $1, updated_at = $4 WHERE folder_id = $2 AND document_id = $3 AND deleted_at IS NULL",
        [i, folderId, documentIds[i], now],
      );
    }
  };

  return {
    add,
    remove,
    addMany,
    removeMany,
    removeByDoc,
    getFolderIdsByDoc,
    getDocsByFolder,
    getDocEntriesByFolder,
    reorder,
  };
};
