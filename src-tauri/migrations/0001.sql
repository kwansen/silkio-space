-- 分类表：预留，后期可能需要
CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    command TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    display INTEGER DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

-- 片段表：预留，后期可能需要
CREATE TABLE IF NOT EXISTS snippets (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    display INTEGER DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snippets_category_id ON snippets(category_id);

-- 文档表
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT,
    content TEXT,
    plain_text TEXT,
    doc_type TEXT NOT NULL ,
    word_count INTEGER NOT NULL,
    viewed_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_documents_word_count ON documents(word_count ) ;
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at);
CREATE INDEX IF NOT EXISTS idx_documents_updated_at ON documents(updated_at);
CREATE INDEX IF NOT EXISTS idx_documents_viewed_at ON documents(viewed_at);
CREATE INDEX IF NOT EXISTS idx_documents_type_created_at ON documents(doc_type, created_at);
CREATE INDEX IF NOT EXISTS idx_documents_type_updated_at ON documents(doc_type, updated_at);
CREATE INDEX IF NOT EXISTS idx_documents_type_viewed_at ON documents(doc_type, viewed_at);
CREATE INDEX IF NOT EXISTS idx_documents_type_word_count ON documents(doc_type, word_count);

-- 文件夹：其实就是归档，parent_id预留，后期可能需要
CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    parent_id TEXT,
    sort_order INTEGER NOT NULL,
    viewed_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_folders_parent_id ON folders(parent_id);

CREATE TABLE IF NOT EXISTS folder_document (
    folder_id TEXT NOT NULL,
    document_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER,
    PRIMARY KEY (folder_id, document_id)
);
CREATE INDEX IF NOT EXISTS idx_folder_document_document ON folder_document (document_id);
CREATE INDEX IF NOT EXISTS idx_folder_document_updated_at ON folder_document(updated_at);

-- 同步：待推送队列（只装活实体的 upsert；推送成功即删行，失败保留；
-- 服务端靠 LWW 时间戳判定挡住重试重发，行级映射用 entity_type+entity_id+updated_at）
CREATE TABLE IF NOT EXISTS sync_queue (
    entity_id TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('document', 'folder', 'folderDocument')),
    payload TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

-- 同步：物理删除墓碑，常存；软删除不进，墓碑清除由同步合并逻辑负责
CREATE TABLE IF NOT EXISTS tombstone (
    entity_id TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('document', 'folder', 'folderDocument')),
    deleted_at INTEGER NOT NULL,
    PRIMARY KEY (entity_type, entity_id)
);

-- 触发器统一约定：
-- 1. 数据变化（含软删除）→ 入同步队列；payload 为全量快照（camelCase），
--    updated_at 与 payload.updatedAt 同源。触发器与应用层写入同事务，
--    保证「数据已改、队列必有」；tauri-plugin-sql 单次仅执行一条语句，
--    应用层无法跨语句事务，故必须用 trigger。
-- 2. 物理删除 → 级联清理关联行（若有）+ 清该实体在队列中的待推送记录 + 写墓碑，
--    合并在一个触发器内；删除本身不入队，删除的推送从 tombstone 表读取
--    （只推 deleted_at > 上次推送水位的墓碑行）。
--    队列因此只含活实体的 upsert，无需单独压缩步骤；
--    级联删除的 folder_document 行同样触发其清队列与墓碑触发器。
-- folderDocument 的 entity_id 为复合串 "<folderId>:<documentId>"。

CREATE TRIGGER trg_documents_insert_enqueue
AFTER INSERT ON documents
BEGIN
    INSERT INTO sync_queue (entity_id, entity_type, payload, updated_at)
    VALUES (
        NEW.id, 'document',
        json_object(
            'title', NEW.title,
            'content', NEW.content,
            'plainText', NEW.plain_text,
            'docType', NEW.doc_type,
            'wordCount', NEW.word_count,
            'viewedAt', NEW.viewed_at,
            'createdAt', NEW.created_at,
            'updatedAt', NEW.updated_at,
            'deletedAt', NEW.deleted_at
        ),
        NEW.updated_at
    );
END;

CREATE TRIGGER trg_documents_update_enqueue
AFTER UPDATE ON documents
BEGIN
    INSERT INTO sync_queue (entity_id, entity_type, payload, updated_at)
    VALUES (
        NEW.id, 'document',
        json_object(
            'title', NEW.title,
            'content', NEW.content,
            'plainText', NEW.plain_text,
            'docType', NEW.doc_type,
            'wordCount', NEW.word_count,
            'viewedAt', NEW.viewed_at,
            'createdAt', NEW.created_at,
            'updatedAt', NEW.updated_at,
            'deletedAt', NEW.deleted_at
        ),
        NEW.updated_at
    );
END;

CREATE TRIGGER trg_documents_delete
AFTER DELETE ON documents
BEGIN
    DELETE FROM folder_document WHERE document_id = OLD.id;
    DELETE FROM sync_queue WHERE entity_type = 'document' AND entity_id = OLD.id;
    INSERT INTO tombstone (entity_id, entity_type, deleted_at)
    VALUES (
        OLD.id, 'document',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = excluded.deleted_at;
END;

CREATE TRIGGER trg_folders_insert_enqueue
AFTER INSERT ON folders
BEGIN
    INSERT INTO sync_queue (entity_id, entity_type, payload, updated_at)
    VALUES (
        NEW.id, 'folder',
        json_object(
            'name', NEW.name,
            'parentId', NEW.parent_id,
            'sortOrder', NEW.sort_order,
            'viewedAt', NEW.viewed_at,
            'createdAt', NEW.created_at,
            'updatedAt', NEW.updated_at,
            'deletedAt', NEW.deleted_at
        ),
        NEW.updated_at
    );
END;

CREATE TRIGGER trg_folders_update_enqueue
AFTER UPDATE ON folders
BEGIN
    INSERT INTO sync_queue (entity_id, entity_type, payload, updated_at)
    VALUES (
        NEW.id, 'folder',
        json_object(
            'name', NEW.name,
            'parentId', NEW.parent_id,
            'sortOrder', NEW.sort_order,
            'viewedAt', NEW.viewed_at,
            'createdAt', NEW.created_at,
            'updatedAt', NEW.updated_at,
            'deletedAt', NEW.deleted_at
        ),
        NEW.updated_at
    );
END;

CREATE TRIGGER trg_folders_delete
AFTER DELETE ON folders
BEGIN
    DELETE FROM folder_document WHERE folder_id = OLD.id;
    DELETE FROM sync_queue WHERE entity_type = 'folder' AND entity_id = OLD.id;
    INSERT INTO tombstone (entity_id, entity_type, deleted_at)
    VALUES (
        OLD.id, 'folder',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = excluded.deleted_at;
END;

CREATE TRIGGER trg_folder_document_insert_enqueue
AFTER INSERT ON folder_document
BEGIN
    INSERT INTO sync_queue (entity_id, entity_type, payload, updated_at)
    VALUES (
        NEW.folder_id || ':' || NEW.document_id, 'folderDocument',
        json_object(
            'folderId', NEW.folder_id,
            'documentId', NEW.document_id,
            'sortOrder', NEW.sort_order,
            'updatedAt', NEW.updated_at,
            'deletedAt', NEW.deleted_at
        ),
        NEW.updated_at
    );
END;

CREATE TRIGGER trg_folder_document_update_enqueue
AFTER UPDATE ON folder_document
BEGIN
    INSERT INTO sync_queue (entity_id, entity_type, payload, updated_at)
    VALUES (
        NEW.folder_id || ':' || NEW.document_id, 'folderDocument',
        json_object(
            'folderId', NEW.folder_id,
            'documentId', NEW.document_id,
            'sortOrder', NEW.sort_order,
            'updatedAt', NEW.updated_at,
            'deletedAt', NEW.deleted_at
        ),
        NEW.updated_at
    );
END;

CREATE TRIGGER trg_folder_document_delete
AFTER DELETE ON folder_document
BEGIN
    DELETE FROM sync_queue
    WHERE entity_type = 'folderDocument'
      AND entity_id = OLD.folder_id || ':' || OLD.document_id;
    INSERT INTO tombstone (entity_id, entity_type, deleted_at)
    VALUES (
        OLD.folder_id || ':' || OLD.document_id, 'folderDocument',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = excluded.deleted_at;
END;
