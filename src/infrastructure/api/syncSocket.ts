// WebSocket 实时通知客户端：连接云托管 ws-sync 服务（VITE_SYNC_WS_URL）。
// 服务端在收到某设备推送后，向该用户其他在线设备广播 { type: "changes", latestSeq }；
// 客户端据此立刻做一次增量拉取合并，不必等 15 秒轮询或每日全量比对。
// 本服务只做通知不传业务数据；未配置 WS 地址时保持纯轮询模式。
import { isLoggedIn, loadSyncConfig } from "./sync";

const RECONNECT_BASE_MS = 2_000;
const RECONNECT_MAX_MS = 60_000;

type ChangeHandler = (latestSeq: number) => void;

export interface SyncSocketController {
  // 幂等：已按同一令牌连接时直接返回；令牌变化（重新登录）时先断开重连
  start: () => void;
  stop: () => void;
}

interface SocketMessage {
  type?: string;
  latestSeq?: number;
  serverTime?: number;
}

let ws: WebSocket | null = null;
let connectedToken = "";
let attempt = 0;
let stopped = true;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let changeHandler: ChangeHandler | null = null;

function wsUrl(): string | null {
  const raw = (import.meta.env.VITE_SYNC_WS_URL || "").trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "");
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(): void {
  if (stopped) return;
  clearReconnectTimer();
  const delay = Math.min(
    RECONNECT_BASE_MS * 2 ** Math.min(attempt, 6),
    RECONNECT_MAX_MS,
  );
  attempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

function handleMessage(event: MessageEvent): void {
  let data: SocketMessage;
  try {
    data = JSON.parse(String(event.data));
  } catch {
    return;
  }
  if (data.type === "changes" && typeof data.latestSeq === "number") {
    changeHandler?.(data.latestSeq);
  }
}

function closeCurrentSocket(): void {
  if (ws) {
    ws.onclose = null;
    ws.onerror = null;
    ws.onmessage = null;
    try {
      ws.close();
    } catch {
      // 已关闭或正在关闭
    }
    ws = null;
  }
  connectedToken = "";
}

function connect(): void {
  const url = wsUrl();
  if (!url || stopped || !isLoggedIn()) return;
  closeCurrentSocket();

  const config = loadSyncConfig();
  if (!config.token) return;
  connectedToken = config.token;

  const socket = new WebSocket(url);
  ws = socket;
  socket.onopen = () => {
    attempt = 0;
    // 浏览器 WebSocket 无法自定义请求头，认证走首条消息帧
    socket.send(JSON.stringify({ type: "auth", token: config.token }));
  };
  socket.onmessage = handleMessage;
  socket.onclose = (event) => {
    ws = null;
    connectedToken = "";
    // 4401：令牌无效/过期，服务端拒绝认证——停止重连，等待下次登录后再启动
    if (event.code === 4401) {
      stopped = true;
      return;
    }
    scheduleReconnect();
  };
  socket.onerror = () => {
    socket.close();
  };
}

export function startSyncSocket(onChanges: ChangeHandler): void {
  if (!wsUrl()) return;
  changeHandler = onChanges;

  // 已按同一令牌在线：无需重连
  if (ws && connectedToken === loadSyncConfig().token) {
    stopped = false;
    return;
  }

  stopped = false;
  attempt = 0;
  clearReconnectTimer();
  connect();
}

export function stopSyncSocket(): void {
  stopped = true;
  clearReconnectTimer();
  changeHandler = null;
  closeCurrentSocket();
}

// 供 scheduler 周期性检查：登录态变化（登出/重新登录）时保持连接与令牌一致
export function ensureSyncSocket(onChanges: ChangeHandler): void {
  if (!isLoggedIn()) {
    if (!stopped) stopSyncSocket();
    return;
  }
  startSyncSocket(onChanges);
}
