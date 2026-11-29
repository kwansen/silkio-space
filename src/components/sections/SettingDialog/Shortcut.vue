<script setup lang="ts">
import { useSettingStore } from "@/stores/settingStore.ts";
import ShortcutItem from "./ShortcutItem.vue";
import { storeToRefs } from "pinia";
import { watch, type Ref } from "vue";
import {
  isRegistered,
  register,
  unregister,
} from "@tauri-apps/plugin-global-shortcut";
import { shortcutToRegister, shortcutToShow } from "@/utils/shortcut.ts";
import { Window } from "@tauri-apps/api/window";
import type { Shortcut } from "@/types/setting";
import { ref, computed, onMounted } from "vue";

const settingStore = useSettingStore();
const { openSearchWindow, openToolWindow } = storeToRefs(settingStore);

const showWindow = async (label: string) => {
  const win = await Window.getByLabel(label);
  if (!win) return;
  win.unminimize();
  win.show();
  win.setFocus();
};

// 注册失败时行内提示并回退到旧快捷键，避免设置里保存了一个实际未生效的快捷键
const searchError = ref("");
const toolError = ref("");

const watchShortcut = (
  model: Ref<Shortcut>,
  error: Ref<string>,
  onRegister: () => Promise<void>,
) => {
  let prev = model.value;
  watch(model, async (nv, ov) => {
    const nvCode = shortcutToRegister(nv);
    const ovCode = shortcutToRegister(ov);
    // 回退旧值触发的 watch 不清除错误提示，只在新录制时清除
    if (nvCode !== shortcutToRegister(prev)) {
      error.value = "";
    }
    if (nvCode && nvCode !== ovCode) {
      try {
        if (await isRegistered(ovCode)) {
          await unregister(ovCode);
        }
        await register(nvCode, onRegister);
        prev = nv;
      } catch (e) {
        console.error(e);
        model.value = prev;
        error.value = `「${shortcutToShow(nv)}」已被占用`;
      }
    }
  });
};

watchShortcut(openSearchWindow, searchError, () => showWindow("search"));
watchShortcut(openToolWindow, toolError, () => showWindow("tool"));

// 启动时注册失败的快捷键（如被微信等其他程序占用）不会出现在设置里，
// 打开设置页时主动检测：未注册说明启动时注册失败，直接标红提示
const checkStartupConflict = async (
  model: Ref<Shortcut>,
  error: Ref<string>,
) => {
  const code = shortcutToRegister(model.value);
  if (code && !(await isRegistered(code))) {
    error.value = `已被占用`;
  }
};

onMounted(async () => {
  await checkStartupConflict(openSearchWindow, searchError);
  await checkStartupConflict(openToolWindow, toolError);
});

// 两个快捷键相同时，两侧录制按钮都标红
const duplicate = computed(
  () =>
    !!shortcutToRegister(openSearchWindow.value) &&
    shortcutToRegister(openSearchWindow.value) ===
      shortcutToRegister(openToolWindow.value),
);
</script>
<template>
  <ShortcutItem
    v-model="openSearchWindow"
    label="快捷搜索文档"
    :error="searchError"
    :conflict="duplicate"
  />
  <ShortcutItem
    v-model="openToolWindow"
    label="快捷创建文档"
    :error="toolError"
    :conflict="duplicate"
  />
</template>
