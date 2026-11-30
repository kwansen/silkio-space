// 图片同步服务：内容寻址（sha256 命名）的直传/直下通道。
// - 上传：推送前对远端缺失的图片逐个直传（PUT 签名 URL），失败不抛出而是收集
// - 下载：拉取合并后对本地缺失的图片直下（GET 签名 URL），SHA-256 校验后落盘
// 全部操作幂等：同名文件内容恒等，重复上传/下载结果一致。
import { fetch } from "@tauri-apps/plugin-http";
import { exists, mkdir, readFile, writeFile, BaseDirectory } from "@tauri-apps/plugin-fs";
import { info as logInfo, error as logError } from "@tauri-apps/plugin-log";
import { appDataDir, join } from "@tauri-apps/api/path";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  fetchImageDownloadUrl,
  fetchImageStatus,
  fetchImageUploadMeta,
} from "@/infrastructure/api/images";

// 单次 status 查询的文件数上限（与服务端 STATUS_MAX_FILES 对齐）
const STATUS_BATCH_SIZE = 100;

async function log(level: "info" | "error", message: string): Promise<void> {
  try {
    if (level === "error") await logError(`[image-sync] ${message}`);
    else await logInfo(`[image-sync] ${message}`);
  } catch {
    // 非 Tauri 环境忽略
  }
}

// 本地 images/<fileName> 是否已存在
export async function imageExists(fileName: string): Promise<boolean> {
  try {
    return await exists(`images/${fileName}`, { baseDir: BaseDirectory.AppData });
  } catch {
    return false;
  }
}

// 本地文件的展示 URL（convertFileSrc 产物，供 <img> 渲染）
export async function localImageUrl(fileName: string): Promise<string> {
  const baseDir = await appDataDir();
  const path = await join(baseDir, "images", fileName);
  return convertFileSrc(path);
}

// SHA-256（hex），下载后与文件名中的 hash 比对做完整性校验
async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// 分批查询远端已存在的文件名
async function remoteExisting(fileNames: string[]): Promise<Set<string>> {
  const existing = new Set<string>();
  for (let i = 0; i < fileNames.length; i += STATUS_BATCH_SIZE) {
    const batch = fileNames.slice(i, i + STATUS_BATCH_SIZE);
    for (const name of await fetchImageStatus(batch)) existing.add(name);
  }
  return existing;
}

// 直传单个图片：读本地文件 → 签名直传 URL → PUT 字节（自足签名，无需平台凭证）
async function uploadOne(fileName: string): Promise<void> {
  const bytes = await readFile(`images/${fileName}`, {
    baseDir: BaseDirectory.AppData,
  });
  const meta = await fetchImageUploadMeta(fileName, bytes.byteLength);
  if (meta.alreadyExists) return; // 远端已有同内容对象（内容寻址），无需重传
  if (!meta.uploadUrl) throw new Error("服务端未返回直传地址");
  const response = await fetch(meta.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": meta.contentType },
    body: bytes,
  });
  if (!response.ok) {
    throw new Error(`直传失败（HTTP ${response.status}）：${fileName}`);
  }
}

// 直下单个图片：签名 URL → GET 字节 → SHA-256 校验 → 落盘
async function downloadOne(fileName: string): Promise<void> {
  const downloadUrl = await fetchImageDownloadUrl(fileName);
  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error(`直下失败（HTTP ${response.status}）：${fileName}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const hash = fileName.split(".")[0];
  const actual = await sha256Hex(bytes);
  if (actual !== hash) {
    throw new Error(`完整性校验失败：${fileName}（期望 ${hash}，实际 ${actual}）`);
  }
  await mkdir("images", { baseDir: BaseDirectory.AppData, recursive: true });
  await writeFile(`images/${fileName}`, bytes, {
    baseDir: BaseDirectory.AppData,
  });
}

// 推送前预传：只上传「远端缺失且本地存在」的文件。
// 返回直传失败的文件集合（调用方据此推迟相关文档的推送）；
// 网关层面不可用（未登录/接口异常）时抛出，由调用方决定降级策略。
export async function ensureImagesUploaded(
  fileNames: Iterable<string>,
): Promise<Set<string>> {
  const unique = [...new Set(fileNames)];
  if (unique.length === 0) return new Set();

  const local = new Set<string>();
  for (const name of unique) {
    if (await imageExists(name)) local.add(name);
  }
  const missingLocally = unique.filter((name) => !local.has(name));
  if (missingLocally.length > 0) {
    await log("info", `${missingLocally.length} 个图片本地缺失，跳过预传`);
  }
  if (local.size === 0) return new Set();

  const existing = await remoteExisting([...local]);
  const pending = [...local].filter((name) => !existing.has(name));
  if (pending.length === 0) return new Set();

  await log("info", `预传 ${pending.length} 个图片`);
  const failed = new Set<string>();
  for (const name of pending) {
    try {
      await uploadOne(name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await log("error", `图片直传失败：${message}`);
      failed.add(name);
    }
  }
  return failed;
}

// 拉取合并后补下：为本地缺失的图片逐个下载并校验落盘。
// 失败只记日志不抛出（渲染层占位，下一轮同步/渲染时自动重试）。
export async function ensureImagesDownloaded(
  fileNames: Iterable<string>,
): Promise<void> {
  const pending: string[] = [];
  for (const name of new Set(fileNames)) {
    if (!(await imageExists(name))) pending.push(name);
  }
  if (pending.length === 0) return;

  await log("info", `补下 ${pending.length} 个图片`);
  for (const name of pending) {
    try {
      await downloadOne(name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await log("error", `图片补下失败：${message}`);
    }
  }
}
