<!-- 思维导图顶部悬浮工具条：全图标化 + 悬浮面板（参照 .examples/mindmap）。
纯展示+交互转发组件，画布动作由父组件 MindMap.vue 提供；
按钮/菜单/缩放区块复用 @/components/toolbar 下的通用组件 -->
<script setup lang="ts">
import { computed, type Component } from "vue";
import type { EdgeShape } from "@silkor/core";
import { useToolbarMenu } from "@/utils/toolbarMenu";
import ToolbarButton from "@/components/toolbar/ToolbarButton.vue";
import ToolbarMenu from "@/components/toolbar/ToolbarMenu.vue";
import ZoomControl from "@/components/toolbar/ZoomControl.vue";
import type { LayoutDirection } from "@/components/sections/MindMap/mindMapDoc";
import Focus from "@/components/icons/Focus.vue";
import Redo from "@/components/icons/Redo.vue";
import Undo from "@/components/icons/Undo.vue";
import EdgeBezier from "@/components/icons/EdgeBezier.vue";
import EdgeOrthogonalDouble from "@/components/icons/EdgeOrthogonalDouble.vue";
import EdgeOrthogonalRounded from "@/components/icons/EdgeOrthogonalRounded.vue";
import ChevronsDownUp from "@/components/icons/ChevronsDownUp.vue";
import ChevronsUpDown from "@/components/icons/ChevronsUpDown.vue";
import Aiming from "@/components/icons/Aiming.vue";
import Download from "@/components/icons/Download.vue";
import RightMindmap from "@/components/icons/RightMindmap.vue";
import BothMindmap from "@/components/icons/BothMindmap.vue";
import LeftMindmap from "@/components/icons/LeftMindmap.vue";
import DownMindmap from "@/components/icons/DownMindmap.vue";

const props = defineProps<{
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  direction: LayoutDirection;
  edgeShape: EdgeShape;
}>();

const emit = defineEmits<{
  undo: [];
  redo: [];
  setLayout: [value: LayoutDirection];
  setEdgeStyle: [value: EdgeShape];
  collapseOthers: [];
  expandAll: [];
  fitView: [];
  centerView: [];
  zoomIn: [];
  zoomOut: [];
  setZoom: [scale: number];
  exportPng: [];
}>();

// 布局方向清单
const DIRECTION_OPTIONS: {
  value: LayoutDirection;
  label: string;
  icon: Component;
}[] = [
  { value: "right", label: "向右展开", icon: RightMindmap },
  { value: "left", label: "向左展开", icon: LeftMindmap },
  { value: "both", label: "两侧展开", icon: BothMindmap },
  { value: "down", label: "向下展开", icon: DownMindmap },
];
// 触发器图标随当前方向变化
const directionIcon = computed(
  () => DIRECTION_OPTIONS.find((d) => d.value === props.direction)?.icon,
);

// 连线形状选项：'bezier' 纯贝塞尔 S 曲线，'path' 直角 Z 字折线，'rPath' 圆角折线
const EDGE_OPTIONS: {
  value: EdgeShape;
  label: string;
  icon: Component;
}[] = [
  { value: "bezier", label: "贝塞尔曲线", icon: EdgeBezier },
  { value: "path", label: "直角折线", icon: EdgeOrthogonalDouble },
  { value: "rPath", label: "圆角折线", icon: EdgeOrthogonalRounded },
];
// 触发器图标随当前线型变化
const edgeIcon = computed(
  () => EDGE_OPTIONS.find((e) => e.value === props.edgeShape)?.icon,
);

// 点击菜单：点击开合，外点/Esc 关闭兜底
const { openMenu, closeMenu, toggleMenu } = useToolbarMenu();

// 方向/连线选项面板：图标磁贴竖排（参照 .examples/mindmap）
const tileClass =
  "w-16 flex flex-col items-center gap-1 py-2 rounded-md cursor-pointer transition-colors";
</script>

<template>
  <!-- 顶部悬浮工具条 -->
  <div
    class="text-icon-700 absolute top-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-1.5 h-11 bg-white rounded-xl shadow-md ring-1 ring-border"
  >
    <!-- 历史 -->
    <ToolbarButton
      :icon="Undo"
      title="撤销"
      :disabled="!canUndo"
      @click="emit('undo')"
    />
    <ToolbarButton
      :icon="Redo"
      title="重做"
      :disabled="!canRedo"
      @click="emit('redo')"
    />

    <div class="w-px h-4 bg-surface-200 mx-1"></div>

    <!-- 布局方向：触发器随当前方向变化，面板为图标磁贴 -->
    <ToolbarMenu
      :icon="directionIcon!"
      title="布局方向"
      :open="openMenu === 'layout'"
      icon-class="size-5 fixed-stroke"
      panel-class="flex flex-col items-center gap-1"
      @toggle="toggleMenu('layout')"
      @close="closeMenu"
    >
      <button
        v-for="d in DIRECTION_OPTIONS"
        :key="d.value"
        :class="[
          tileClass,
          d.value === direction
            ? 'bg-primary-50 text-primary-400'
            : 'text-icon-700 hover:bg-surface-100',
        ]"
        :title="d.label"
        @click="
          emit('setLayout', d.value);
          closeMenu();
        "
      >
        <component :is="d.icon" class="size-8" fixed-stroke />
      </button>
    </ToolbarMenu>

    <!-- 连线样式：触发器随当前线型变化 -->
    <ToolbarMenu
      :icon="edgeIcon!"
      title="连线样式"
      :open="openMenu === 'edge'"
      icon-class="size-5 fixed-stroke"
      panel-class="flex flex-col items-center gap-1"
      @toggle="toggleMenu('edge')"
      @close="closeMenu"
    >
      <button
        v-for="e in EDGE_OPTIONS"
        :key="e.value"
        :class="[
          tileClass,
          e.value === edgeShape
            ? 'bg-primary-50 text-primary-400'
            : 'text-muted-foreground hover:bg-surface-100 hover:text-foreground',
        ]"
        :title="e.label"
        @click="
          emit('setEdgeStyle', e.value);
          closeMenu();
        "
      >
        <component :is="e.icon" class="size-8" fixed-stroke />
      </button>
    </ToolbarMenu>

    <!-- 折叠 / 展开：两个低频但常用的动作直接平铺，双 V 形向内收=折叠、向外张=展开 -->
    <ToolbarButton
      :icon="ChevronsDownUp"
      title="折叠其他分支"
      @click="emit('collapseOthers')"
    />
    <ToolbarButton
      :icon="ChevronsUpDown"
      title="展开全部"
      @click="emit('expandAll')"
    />

    <div class="w-px h-4 bg-surface-200 mx-1"></div>

    <ToolbarButton :icon="Focus" title="适应视图" @click="emit('fitView')" />
    <ToolbarButton :icon="Aiming" title="居中" @click="emit('centerView')" />

    <div class="w-px h-4 bg-surface-200 mx-1"></div>

    <ZoomControl
      :zoom="zoom"
      :open="openMenu === 'zoom'"
      @zoom-in="emit('zoomIn')"
      @zoom-out="emit('zoomOut')"
      @set-zoom="emit('setZoom', $event)"
      @toggle="toggleMenu('zoom')"
      @close="closeMenu"
    />

    <div class="w-px h-4 bg-surface-200 mx-1"></div>

    <ToolbarButton
      :icon="Download"
      title="导出 PNG"
      @click="emit('exportPng')"
    />
  </div>
</template>
