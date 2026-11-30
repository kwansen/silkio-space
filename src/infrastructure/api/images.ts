// 图片直传网关 API：云函数只签发短时直传 URL 与查询远端存在性，
// 图片字节由客户端与对象存储直接传输（PUT / GET 签名 URL）。
import { authorizedRequest } from "@/infrastructure/api/sync";

export interface ImageUploadMeta {
  uploadUrl: string;
  contentType: string;
  // 远端已有同 hash 对象（内容寻址，无需重传）
  alreadyExists: boolean;
}

// 查询远端已存在的图片文件名列表（服务端按 uid 隔离校验）
export async function fetchImageStatus(
  fileNames: string[],
): Promise<string[]> {
  if (fileNames.length === 0) return [];
  const data = await authorizedRequest(
    `/sync/images/status?hashes=${encodeURIComponent(fileNames.join(","))}`,
  );
  return Array.isArray(data.existing) ? (data.existing as string[]) : [];
}

// 获取签名直传 URL（自足签名，客户端无需任何平台凭证即可 PUT）
export async function fetchImageUploadMeta(
  fileName: string,
  size: number,
): Promise<ImageUploadMeta> {
  const data = await authorizedRequest(
    `/sync/images/upload-url?file=${encodeURIComponent(fileName)}&size=${size}`,
  );
  const uploadUrl = String(data.uploadUrl ?? "");
  return {
    uploadUrl,
    contentType: String(data.contentType ?? "application/octet-stream"),
    alreadyExists: data.alreadyExists === true,
  };
}

// 获取签名下载 URL
export async function fetchImageDownloadUrl(
  fileName: string,
): Promise<string> {
  const data = await authorizedRequest(
    `/sync/images/download-url?file=${encodeURIComponent(fileName)}`,
  );
  const downloadUrl = String(data.downloadUrl ?? "");
  if (!downloadUrl) throw new Error("服务端未返回下载地址");
  return downloadUrl;
}
