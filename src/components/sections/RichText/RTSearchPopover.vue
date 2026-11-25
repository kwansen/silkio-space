<script setup lang="ts">
import Search from "@/components/icons/Search.vue";
import { autoUpdate, flip, offset, useFloating } from "@floating-ui/vue";
import { Editor } from "@tiptap/vue-3";
import { ref, useTemplateRef } from "vue";
import RTSearchPopoverPanel from "./RTSearchPopoverPanel.vue";

interface Props {
  editor: Editor | undefined;
}

defineProps<Props>();

const target = useTemplateRef("traget");
const floating = useTemplateRef("floating");
const { floatingStyles } = useFloating(target, floating, {
  placement: "bottom-end",
  middleware: [flip(), offset(8)],
  whileElementsMounted: autoUpdate,
});

const show = ref(false);
</script>
<template>
  <div
    ref="traget"
    @click="show = !show"
    :class="show ? 'bg-surface-200' : 'hover:bg-surface-200'"
    class="size-8 rounded-md mx-1 grid place-items-center cursor-pointer select-none text-muted-foreground hover:text-foreground"
  >
    <Search class="size-5" />
  </div>
  <!-- Teleport 到 body，避免被工具栏 overflow-hidden 裁剪 -->
  <Teleport to="body">
    <div v-if="show" ref="floating" :style="floatingStyles">
      <RTSearchPopoverPanel :editor="editor" @close="show = false" />
    </div>
  </Teleport>
</template>
