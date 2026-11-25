<script setup lang="ts">
import { NodeViewWrapper, nodeViewProps } from "@tiptap/vue-3";

const props = defineProps(nodeViewProps);
</script>

<template>
  <NodeViewWrapper>
    <div
      class="my-[0.8rem] py-[1.6rem]"
      :class="props.selected ? 'bg-primary-50  ' : ''"
    >
      <hr class="border-t border-border-strong" />
    </div>
  </NodeViewWrapper>
</template>
