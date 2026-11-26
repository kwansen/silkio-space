<script setup lang="ts">
import ExternalLink from "@/components/icons/ExternalLink.vue";
import SilkioSpace from "@/components/icons/SilkioSpace.vue";
import { getVersion, getTauriVersion } from "@tauri-apps/api/app";
import type { Update } from "@tauri-apps/plugin-updater";
import { onMounted, ref } from "vue";
import { checkForUpdate, downloadAndInstall } from "@/services/updater";

const appVersion = ref("-");
const tauriVersion = ref("-");

type UpdateState = "idle" | "checking" | "available" | "downloading" | "error";
const updateState = ref<UpdateState>("idle");
const updateVersion = ref("");
const progress = ref(0);
const hint = ref("");

onMounted(async () => {
  try {
    appVersion.value = await getVersion();
    tauriVersion.value = await getTauriVersion();
  } catch (e) {
    console.error(e);
  }
});

async function handleCheckUpdate() {
  if (updateState.value === "checking" || updateState.value === "downloading")
    return;
  updateState.value = "checking";
  hint.value = "";
  try {
    const update: Update | null = await checkForUpdate();
    if (update) {
      updateVersion.value = update.version;
      updateState.value = "available";
    } else {
      hint.value = "已是最新版本";
      updateState.value = "idle";
    }
  } catch {
    hint.value = "检查更新失败，请检查网络";
    updateState.value = "error";
  }
}

async function handleInstall() {
  updateState.value = "downloading";
  progress.value = 0;
  try {
    await downloadAndInstall(({ received, total }) => {
      progress.value =
        total && total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
    });
  } catch {
    hint.value = "更新下载失败，请稍后重试";
    updateState.value = "idle";
  }
}

const list = [
  { name: "用户协议", link: "" },
  { name: "隐私条款", link: "" },
  { name: "开源软件声明", link: "" },
  { name: "帮助文档", link: "" },
  { name: "联系我们", link: "" },
  { name: "报告问题", link: "" },
];
</script>

<template>
  <div class="rounded-lg border border-border divide-y divide-border bg-white">
    <div class="flex items-center px-4 py-2.5">
      <div
        class="size-10 bg-surface-200 grid place-items-center rounded-md mr-4"
      >
        <SilkioSpace bg="black" text="white" class="size-10" />
      </div>
      <div>
        <div class="text-sm mb-1">版本：{{ appVersion }}</div>
        <div class="text-xs text-muted-foreground">
          <template v-if="updateState === 'checking'">正在检查更新…</template>
          <template v-else-if="updateState === 'available'"
            >发现新版本 v{{ updateVersion }}</template
          >
          <template v-else-if="updateState === 'downloading'"
            >正在下载更新… {{ progress }}%</template
          >
          <template v-else-if="hint">{{ hint }}</template>
          <template v-else>已是最新</template>
        </div>
      </div>
      <div class="flex-1"></div>
      <button
        v-if="updateState === 'available'"
        class="px-4 py-2 bg-brand-500 text-white rounded-md cursor-pointer"
        @click="handleInstall"
      >
        下载并安装
      </button>
      <div v-else-if="updateState === 'downloading'" class="w-40 h-1.5 rounded-full bg-surface-200 overflow-hidden">
        <div
          class="h-full bg-brand-500 transition-all"
          :style="{ width: `${progress}%` }"
        ></div>
      </div>
      <button
        v-else
        class="px-4 py-2 bg-surface-100 rounded-md cursor-pointer disabled:opacity-60"
        :disabled="updateState === 'checking'"
        @click="handleCheckUpdate"
      >
        {{ updateState === "checking" ? "检查中…" : "检查并更新" }}
      </button>
    </div>
    <div
      v-for="i in list"
      class="flex items-center justify-between px-4 py-2.5 cursor-pointer"
    >
      <span>{{ i.name }}</span>
      <ExternalLink class="size-5" />
    </div>
  </div>
</template>
