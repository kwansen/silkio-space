<!-- 画布工具栏通用点击菜单：图标触发器 + 悬浮面板（slot），外点收起。
开合状态由父组件的 useToolbarMenu 统一持有，保证同一时间只开一个面板、Esc 全局关闭 -->
<script setup lang="ts">
import { useTemplateRef, type Component } from "vue";
import { onClickOutside } from "@vueuse/core";
import ToolbarButton from "@/components/toolbar/ToolbarButton.vue";

withDefaults(
  defineProps<{
    icon: Component;
    title: string;
    open: boolean;
    disabled?: boolean;
    iconClass?: string;
    // 面板内容布局：磁贴竖排传 flex 竖排类，形状网格传 grid 类等
    panelClass?: string;
  }>(),
  { iconClass: "size-5" },
);

const emit = defineEmits<{ toggle: []; close: [] }>();

const rootRef = useTemplateRef<HTMLDivElement>("rootRef");
onClickOutside(rootRef, () => emit("close"));
</script>

<template>
  <div ref="rootRef" class="relative">
    <ToolbarButton
      :icon="icon"
      :title="title"
      :disabled="disabled"
      :active="open"
      :icon-class="iconClass"
      @click="emit('toggle')"
    />
    <div
      v-show="open"
      class="absolute top-[calc(100%+10px)] left-0 z-10 p-1.5 bg-white rounded-xl shadow-md ring-1 ring-border before:content-[''] before:absolute before:-top-2 before:left-0 before:right-0 before:h-2"
      :class="panelClass"
    >
      <slot />
    </div>
  </div>
</template>
