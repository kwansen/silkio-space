<!-- 画布工具栏缩放区块：± 步进快捷微调；百分比点击展开滑块（交互控件不走 hover
触发，避免误弹挡画布）。开合状态由父组件统一持有 -->
<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { onClickOutside } from "@vueuse/core";
import ToolbarButton from "@/components/toolbar/ToolbarButton.vue";
import ZoomIn from "@/components/icons/ZoomIn.vue";
import ZoomOut from "@/components/icons/ZoomOut.vue";

const props = defineProps<{
  zoom: number;
  open: boolean;
}>();

const emit = defineEmits<{
  zoomIn: [];
  zoomOut: [];
  setZoom: [scale: number];
  toggle: [];
  close: [];
}>();

// 缩放滑块轨道填充：左侧紫色已填充段，右侧浅色剩余段
const zoomTrackStyle = computed(() => {
  const value = Math.min(800, Math.max(20, props.zoom));
  const fill = ((value - 20) / (800 - 20)) * 100;
  return {
    background: `linear-gradient(to right, #8b5cf6 ${fill}%, #e5e7eb ${fill}%)`,
  };
});
const onZoomInput = (event: Event) => {
  emit("setZoom", Number((event.target as HTMLInputElement).value) / 100);
};

const rootRef = useTemplateRef<HTMLDivElement>("rootRef");
onClickOutside(rootRef, () => emit("close"));
</script>

<template>
  <div ref="rootRef" class="relative flex items-center gap-0.5">
    <ToolbarButton :icon="ZoomOut" title="缩小" @click="emit('zoomOut')" />
    <button
      class="h-7 px-1 flex items-center justify-center rounded-md cursor-pointer text-icon-700 hover:bg-surface-100 transition-colors"
      :class="open ? 'bg-surface-100' : ''"
      title="缩放"
      @click="emit('toggle')"
    >
      <span class="w-9 text-center text-[11px] tabular-nums">{{ zoom }}%</span>
    </button>
    <ToolbarButton :icon="ZoomIn" title="放大" @click="emit('zoomIn')" />
    <div
      v-show="open"
      class="absolute top-[calc(100%+8px)] right-0 z-10 min-w-45 flex items-center px-3.5 py-2.5 bg-white rounded-xl shadow-lg shadow-black/10 ring-1 ring-black/10"
    >
      <input
        class="h-1 w-36 cursor-pointer appearance-none rounded-full outline-none [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:cursor-grab [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary-400 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary-400 [&::-webkit-slider-thumb]:shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
        :style="zoomTrackStyle"
        type="range"
        min="20"
        max="800"
        step="5"
        :value="zoom"
        @input="onZoomInput"
      />
    </div>
  </div>
</template>
