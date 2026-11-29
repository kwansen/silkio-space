<script setup lang="ts">
import { FocusScope } from "@zhencai/vue-focus-scope";
import { onKeyStroke } from "@vueuse/core";
import { useUiStore } from "@/stores/uiStore";

interface ShortcutError {
  shortcut: string;
  name: string;
}

interface Props {
  errors: ShortcutError[];
}

defineProps<Props>();
const emit = defineEmits<{ close: [] }>();

const uiStore = useUiStore();

// ESC 关闭
onKeyStroke("Escape", () => emit("close"));

// 跳转到设置的快捷键页
const goSetting = () => {
  uiStore.setSettingNav("shortcut");
  uiStore.setSettingDialogShow(true);
  emit("close");
};
</script>

<template>
  <div class="fixed inset-0 grid place-items-center bg-black/10">
    <FocusScope
      class="w-80 bg-white rounded-2xl overflow-hidden shadow-lg"
    >
      <div class="pt-8 pb-1 px-8">
        <div class="text-sm font-medium">快捷键冲突</div>
        <div class="mt-1.5 text-xs text-muted-foreground">
          以下快捷键已被占用，请重新设置
        </div>
      </div>

      <div class="px-8 py-3">
        <div class="flex flex-col gap-2">
          <div
            v-for="e in errors"
            :key="e.shortcut"
            class="flex items-center h-9 px-3 rounded-md bg-surface-100"
          >
            <span class="text-xs">{{ e.shortcut }}</span>
            <span class="ml-auto text-xs text-muted-foreground truncate max-w-40">
              {{ e.name }}
            </span>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 px-8 pb-6 pt-2">
        <button
          class="h-9 bg-surface-100 px-4 rounded-md text-xs cursor-pointer hover:bg-surface-200"
          @click="emit('close')"
        >
          稍后修改
        </button>
        <button
          class="h-9 bg-primary-400 px-4 rounded-md text-xs text-white cursor-pointer"
          @click="goSetting"
        >
          去修改
        </button>
      </div>
    </FocusScope>
  </div>
</template>
