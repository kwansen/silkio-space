// 图片引用规范：文档 content 内的图片一律以 silkio-image://<sha256>.<ext> 存储，
// 渲染时解析为本地文件（images/ 目录，AppData 下）。
// 兼容历史版本写入的本机绝对路径（convertFileSrc 产物）：
// 解析与规范化都只认「路径含 images/ 目录 + 64 位 hex 文件名」，与 imageGc 的提取正则同源。

export const SILKIO_IMAGE_SCHEME = "silkio-image://";

// 图片文件名：<sha256 hex>.<扩展名>（与 imageGc.ts 的 IMAGE_REF_RE 同源）
const FILE_NAME_RE = /^([0-9a-f]{64})\.([A-Za-z0-9]{1,8})$/;

// 历史本机路径：convertFileSrc 产物（Windows 为 http://asset.localhost/<编码路径>，
// 其他平台 asset://localhost/...），路径分隔符可能被编码为 / %2F %5C
const LEGACY_LOCAL_RE =
  /^(?:https?|asset):\/\/[^\s"'\\<>]*(?:%2F|%5C|\/)images(?:%2F|%5C|\/)([0-9a-f]{64}\.[A-Za-z0-9]{1,8})$/i;

// 全文提取图片文件名（canonical 与历史路径通吃；正文里 64 位 hex 误匹配概率可忽略）
const ANY_FILE_RE = /[0-9a-f]{64}\.[A-Za-z0-9]{1,8}/g;

// 解析图片引用：返回 <sha256>.<ext> 文件名；在线图片等普通 URL 返回 null
export function parseImageFileRef(src: unknown): string | null {
  const value = String(src ?? "").trim();
  if (!value) return null;
  if (value.startsWith(SILKIO_IMAGE_SCHEME)) {
    const rest = value.slice(SILKIO_IMAGE_SCHEME.length);
    return FILE_NAME_RE.test(rest) ? rest : null;
  }
  const legacy = LEGACY_LOCAL_RE.exec(value);
  return legacy ? legacy[1] : null;
}

export function isImageFileRef(src: unknown): boolean {
  return parseImageFileRef(src) !== null;
}

// 从文档 content（JSON 字符串）提取全部图片文件名，去重
export function extractImageFileNames(content: unknown): Set<string> {
  const result = new Set<string>();
  const text = typeof content === "string" ? content : "";
  for (const match of text.matchAll(ANY_FILE_RE)) result.add(match[0]);
  return result;
}

// 保存前规范化：把历史本机绝对路径改写为 silkio-image:// 引用；
// canonical 引用与在线图片 URL 原样保留。无改动时返回原字符串。
export function normalizeContentImages(content: string): string {
  if (!content) return content;
  // JSON 中的 URL 以引号收尾且不含反斜杠/引号本身，按此边界截取 URL 词法
  return content.replace(
    /(?:https?|asset):\/\/[^\s"'\\<>]+/gi,
    (url) => {
      if (url.startsWith(SILKIO_IMAGE_SCHEME)) return url;
      const ref = parseImageFileRef(url);
      return ref ? `${SILKIO_IMAGE_SCHEME}${ref}` : url;
    },
  );
}
