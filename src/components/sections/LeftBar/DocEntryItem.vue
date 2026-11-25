<script setup lang="ts">
import Close from "@/components/icons/Close.vue";
import Doc from "@/components/icons/Doc.vue";
import Flowchart from "@/components/icons/Flowchart.vue";
import Mindmap from "@/components/icons/Mindmap.vue";
import { DocEntry } from "@/types/doc";

// 纯展示组件：hover 状态与拖拽锁由父组件统一管理，
// mouseenter/mouseleave 监听未在此声明，会透传到根元素
defineProps<{
  entry: DocEntry;
  active: boolean;
  hovered: boolean;
}>();

const emit = defineEmits<{
  open: [];
  remove: [];
}>();
</script>

<template>
  <div
    class="flex items-center cursor-pointer gap-1.5 h-8 px-2.5 mb-0.5 relative rounded-md text-sm group"
    :class="active ? 'bg-primary-50' : hovered ? 'bg-surface-100' : ''"
    @click="emit('open')"
  >
    <Mindmap
      v-if="entry.doc_type === 'mindMap'"
      class="size-5 shrink-0"
      :class="active ? 'text-primary-400' : 'text-muted-foreground'"
    />
    <Flowchart
      v-else-if="entry.doc_type === 'flowChart'"
      class="size-5 shrink-0"
      :class="active ? 'text-primary-400' : 'text-muted-foreground'"
    />
    <Doc
      v-else
      class="size-5 shrink-0"
      :class="active ? 'text-primary-400' : 'text-muted-foreground'"
    />
    <span
      class="flex-1 min-w-0 truncate"
      :class="active ? 'text-primary-700' : 'text-foreground'"
    >
      {{ entry.title || "未命名标题" }}
    </span>
    <button
      class="size-5 shrink-0 grid place-items-center rounded-md cursor-pointer text-muted-foreground hover:bg-red-50 hover:text-red-500 transition-opacity"
      :class="hovered ? 'opacity-100' : 'opacity-0 pointer-events-none'"
      title="移出归档"
      @click.stop="emit('remove')"
    >
      <Close class="size-5" />
    </button>
  </div>
</template>
