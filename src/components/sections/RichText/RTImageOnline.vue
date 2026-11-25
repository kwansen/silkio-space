<script setup lang="ts">
import { useRichtextStore } from "@/stores/richtextStore";
import { Editor } from "@tiptap/vue-3";
import { ref } from "vue";

interface Props {
  editor: Editor | undefined;
}
const props = defineProps<Props>();
const url = ref("");

const { setDialog } = useRichtextStore();

const close = () => {
  setDialog("");
};

const handleConfirm = () => {
  props.editor?.chain().setImage({ src: url.value }).run();
  close();
};

import { onKeyStroke } from "@vueuse/core";

// ESC 关闭
onKeyStroke("Escape", () => {
  close();
});

// 回车提交
onKeyStroke("Enter", () => {
  handleConfirm();
});
</script>

<template>
  <div class="w-full h-9 flex items-center gap-4 mt-6">
    <div>链接</div>
    <input
      type="text"
      v-model="url"
      class="flex-1 h-9 rounded-md px-4 ring ring-border-strong focus:ring-primary-400 outline-none"
    />
  </div>
  <div class="h-6"></div>
  <div class="flex justify-end gap-2">
    <button
      class="h-9 bg-surface-100 px-4 rounded-md cursor-pointer"
      @click="close"
    >
      取消
    </button>
    <button
      :disabled="!url"
      class="h-9 bg-primary-400 px-4 rounded-md text-white cursor-pointer disabled:bg-primary-50 disabled:cursor-default"
      @click="handleConfirm"
    >
      确认
    </button>
  </div>
</template>
