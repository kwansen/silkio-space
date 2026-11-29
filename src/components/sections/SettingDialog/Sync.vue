<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getDb } from "@/infrastructure/db";
import {
  getEntitlement,
  getPendingCount,
  isLoggedIn,
  loadSyncConfig,
  login,
  logout,
  pushPendingChanges,
  type Entitlement,
} from "@/infrastructure/api/sync";
import { runFullSync } from "@/services/syncEngine";

const REGISTER_URL =
  import.meta.env.VITE_REGISTER_URL || "https://space.silkio.cn/register/";
const PURCHASE_URL =
  import.meta.env.VITE_PURCHASE_URL || "https://space.silkio.cn/purchase/";

const loggedIn = ref(isLoggedIn());
const uid = ref(loadSyncConfig().uid);
const account = ref("");
const password = ref("");
const showPassword = ref(false);
const loggingIn = ref(false);
const pushing = ref(false);
const fullSyncing = ref(false);
const pending = ref(0);
const entitlement = ref<Entitlement | null>(null);
const message = ref("");
const messageError = ref(false);

const fieldClass =
  "h-8 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-foreground outline-none focus:border-primary-400";
const primaryButtonClass =
  "h-8 shrink-0 rounded-md bg-primary-400 px-3 text-sm text-white transition-colors hover:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButtonClass =
  "h-8 shrink-0 rounded-md border border-border-strong bg-white px-3 text-sm text-foreground transition-colors hover:bg-surface-100 disabled:cursor-not-allowed disabled:opacity-60";

const refreshPending = async () => {
  if (!loggedIn.value) {
    pending.value = 0;
    return;
  }
  try {
    pending.value = await getPendingCount(getDb());
  } catch {
    pending.value = 0;
  }
};

const refreshEntitlement = async () => {
  if (!loggedIn.value) {
    entitlement.value = null;
    return;
  }
  try {
    entitlement.value = await getEntitlement();
  } catch {
    entitlement.value = null;
  }
};

onMounted(() => {
  refreshPending();
  refreshEntitlement();
});

const submitLogin = async () => {
  if (loggingIn.value) return;
  message.value = "";
  messageError.value = false;
  loggingIn.value = true;
  try {
    const result = await login(account.value, password.value);
    loggedIn.value = true;
    uid.value = result.uid;
    password.value = "";
    message.value = "登录成功";
    await refreshPending();
    await refreshEntitlement();
  } catch (error) {
    messageError.value = true;
    message.value = error instanceof Error ? error.message : String(error);
  } finally {
    loggingIn.value = false;
  }
};

const submitPush = async () => {
  if (pushing.value) return;
  message.value = "";
  messageError.value = false;
  pushing.value = true;
  try {
    const summary = await pushPendingChanges(getDb(), loadSyncConfig());
    message.value =
      `已处理 ${summary.synced} 条：服务端应用 ${summary.applied}，` +
      `服务端已更新 ${summary.stale}，` +
      `失败 ${summary.failed}，剩余 ${summary.remaining} 条。`;
    await refreshPending();
  } catch (error) {
    messageError.value = true;
    message.value = error instanceof Error ? error.message : String(error);
  } finally {
    pushing.value = false;
  }
};

const submitFullSync = async () => {
  if (fullSyncing.value) return;
  message.value = "";
  messageError.value = false;
  fullSyncing.value = true;
  try {
    const summary = await runFullSync();
    message.value =
      `全量同步完成：队列压缩 ${summary.compacted} 条，` +
      `拉取 ${summary.pulled} 条（合并 ${summary.applied} 条），` +
      `推送 ${summary.push.synced} 条（服务端应用 ${summary.push.applied}，` +
      `服务端已更新 ${summary.push.stale}，失败 ${summary.push.failed}，剩余 ${summary.push.remaining} 条）。`;
    await refreshPending();
  } catch (error) {
    messageError.value = true;
    message.value = error instanceof Error ? error.message : String(error);
  } finally {
    fullSyncing.value = false;
  }
};

const openRegister = async () => {
  try {
    await openUrl(REGISTER_URL);
  } catch (error) {
    messageError.value = true;
    message.value = error instanceof Error ? error.message : String(error);
  }
};

const openPurchase = async () => {
  message.value = "";
  messageError.value = false;
  try {
    await openUrl(PURCHASE_URL);
    message.value = "已在浏览器打开购买页，支付成功后回到这里刷新权限。";
  } catch (error) {
    messageError.value = true;
    message.value = error instanceof Error ? error.message : String(error);
  }
};

const syncEnabled = computed(
  () => entitlement.value?.syncEnabled === true,
);

const handleLogout = () => {
  logout();
  loggedIn.value = false;
  uid.value = "";
  pending.value = 0;
  entitlement.value = null;
  account.value = "";
  password.value = "";
  messageError.value = false;
  message.value = "已退出登录";
};
</script>

<template>
  <div class="flex flex-col gap-3 max-w-md" aria-labelledby="sync-heading">
    <div class="flex items-center gap-2">
      <span id="sync-heading" class="font-medium">云同步</span>
      <span
        class="text-xs px-2 py-0.5 rounded-full"
        :class="
          loggedIn
            ? 'bg-emerald-50 text-emerald-600'
            : 'bg-surface-200 text-muted-foreground'
        "
      >
        {{ loggedIn ? "已登录" : "未登录" }}
      </span>
      <span
        v-if="loggedIn"
        class="text-xs px-2 py-0.5 rounded-full bg-surface-200 text-muted-foreground"
      >
        {{ pending }} 条待推送
      </span>
    </div>

    <form
      v-if="!loggedIn"
      class="flex flex-col gap-3"
      :aria-busy="loggingIn"
      @submit.prevent="submitLogin"
    >
      <div class="flex flex-col gap-1">
        <label for="sync-account" class="text-sm text-muted-foreground">账号</label>
        <input
          id="sync-account"
          v-model.trim="account"
          name="account"
          type="text"
          required
          autocomplete="username"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          placeholder="用户名 / 邮箱 / 手机号"
          :class="fieldClass"
        />
      </div>

      <div class="flex flex-col gap-1">
        <label for="sync-password" class="text-sm text-muted-foreground">密码</label>
        <div class="flex items-center gap-2">
          <input
            id="sync-password"
            v-model="password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            required
            autocomplete="current-password"
            :class="fieldClass"
          />
          <button
            type="button"
            :aria-pressed="showPassword"
            class="h-8 shrink-0 rounded-md border border-border-strong bg-white px-2 text-xs text-muted-foreground transition-colors hover:bg-surface-100"
            @click="showPassword = !showPassword"
          >
            {{ showPassword ? "隐藏" : "显示" }}
          </button>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button type="submit" :disabled="loggingIn" :aria-busy="loggingIn" :class="primaryButtonClass">
          {{ loggingIn ? "登录中…" : "登录" }}
        </button>
        <button
          type="button"
          class="h-8 shrink-0 text-xs text-primary-400 hover:underline"
          @click="openRegister"
        >
          没有账号？前往注册
        </button>
        <span
          role="status"
          aria-live="polite"
          class="text-xs"
          :class="messageError ? 'text-red-500' : 'text-muted-foreground'"
        >
          {{ message }}
        </span>
      </div>
    </form>

    <div v-else class="flex flex-col gap-3">
      <div class="text-xs text-muted-foreground break-all">当前账号：{{ uid }}</div>
      <div class="flex items-center gap-2">
        <span
          class="text-xs px-2 py-0.5 rounded-full"
          :class="
            syncEnabled
              ? 'bg-emerald-50 text-emerald-600'
              : 'bg-amber-50 text-amber-600'
          "
        >
          {{ syncEnabled ? "同步已开通" : "同步未开通" }}
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" :disabled="pushing" :aria-busy="pushing" :class="primaryButtonClass" @click="submitPush">
          {{ pushing ? "推送中…" : "立即推送" }}
        </button>
        <button
          type="button"
          :disabled="fullSyncing"
          :aria-busy="fullSyncing"
          :class="secondaryButtonClass"
          @click="submitFullSync"
        >
          {{ fullSyncing ? "全量同步中…" : "全量同步" }}
        </button>
        <button
          v-if="!syncEnabled"
          type="button"
          :class="primaryButtonClass"
          @click="openPurchase"
        >
          去官网购买同步权限
        </button>
        <button type="button" :class="secondaryButtonClass" @click="handleLogout">
          退出登录
        </button>
      </div>
      <span
        role="status"
        aria-live="polite"
        class="text-xs"
        :class="messageError ? 'text-red-500' : 'text-muted-foreground'"
      >
        {{ message }}
      </span>
    </div>
  </div>
</template>
