<!-- 流程图顶部悬浮工具条：全图标化 + 悬浮面板（参照 .examples/flowchart）。
纯展示+交互转发组件，画布动作由父组件 FlowChart.vue 提供；
按钮/菜单/缩放区块复用 @/components/toolbar 下的通用组件 -->
<script setup lang="ts">
import { watch, type Component } from "vue";
import type { ShapeKind } from "silkio-flowchart";
import { useToolbarMenu } from "@/utils/toolbarMenu";
import ToolbarButton from "@/components/toolbar/ToolbarButton.vue";
import ToolbarMenu from "@/components/toolbar/ToolbarMenu.vue";
import ZoomControl from "@/components/toolbar/ZoomControl.vue";
import Redo from "@/components/icons/Redo.vue";
import Swap from "@/components/icons/Swap.vue";
import Undo from "@/components/icons/Undo.vue";
import Plus from "@/components/icons/Plus.vue";
import Focus from "@/components/icons/Focus.vue";
import Aiming from "@/components/icons/Aiming.vue";
import Download from "@/components/icons/Download.vue";
import Rect from "@/components/icons/Rect.vue";
import Diamond from "@/components/icons/Diamond.vue";
import Ellipse from "@/components/icons/Ellipse.vue";
import Parallelogram from "@/components/icons/Parallelogram.vue";
import Hexagon from "@/components/icons/Hexagon.vue";
import Cylinder from "@/components/icons/Cylinder.vue";
import Memo from "@/components/icons/Memo.vue";

const props = defineProps<{
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  zoom: number;
}>();

const emit = defineEmits<{
  undo: [];
  redo: [];
  addShape: [kind: ShapeKind, text: string];
  replaceShape: [kind: ShapeKind];
  fitView: [];
  centerView: [];
  zoomIn: [];
  zoomOut: [];
  setZoom: [scale: number];
  exportPng: [];
}>();

// 内置形状清单（label 用于 tooltip，text 为新节点默认文案），
// note 由 noteShapes 插件注册，与 .examples/flowchart 的 shapeOptions 一致共 7 种
const SHAPE_OPTIONS: {
  kind: ShapeKind;
  label: string;
  text: string;
}[] = [
  { kind: "rect", label: "矩形 · 步骤", text: "" },
  { kind: "diamond", label: "菱形 · 判断", text: "" },
  { kind: "ellipse", label: "椭圆 · 起止", text: "" },
  {
    kind: "parallelogram",
    label: "平行四边形 · 输入输出",
    text: "",
  },
  {
    kind: "hexagon",
    label: "六边形 · 准备",
    text: "",
  },
  {
    kind: "database",
    label: "数据库",
    text: "",
  },
  { kind: "note", label: "便签", text: "" },
];

// 形状 → 菜单图标的映射（database 对应圆柱图标，note 对应便签图标）
const SHAPE_ICONS: Record<ShapeKind, Component> = {
  rect: Rect,
  diamond: Diamond,
  ellipse: Ellipse,
  parallelogram: Parallelogram,
  hexagon: Hexagon,
  database: Cylinder,
  note: Memo,
};

// 点击菜单：点击开合，外点/Esc 关闭兜底
const { openMenu, closeMenu, toggleMenu } = useToolbarMenu();

// 选中被清空（点画布空白、undo/redo 等）时收起替换面板，避免面板开着却不可用
watch(
  () => props.hasSelection,
  (has) => {
    if (!has) closeMenu();
  },
);

// 形状菜单：大图标网格（每行 4 个自动换行），无文字标签，悬停/原始 tooltip 提示名称
const shapeItemClass =
  "w-14 h-14 grid place-items-center gap-1 rounded-md cursor-pointer text-muted-foreground hover:bg-surface-100 hover:text-primary-400 transition-colors";
</script>

<template>
  <!-- 顶部悬浮工具条 -->
  <div
    class="absolute top-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-1.5 h-11 bg-white rounded-xl shadow-md ring-1 ring-border text-icon-700"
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

    <!-- 添加形状：图标触发 + 形状图标网格（每行 4 个自动换行，悬停 tooltip 提示名称） -->
    <ToolbarMenu
      :icon="Plus"
      title="添加形状"
      :open="openMenu === 'add'"
      panel-class="grid grid-cols-4 gap-1 w-60"
      @toggle="toggleMenu('add')"
      @close="closeMenu"
    >
      <button
        v-for="s in SHAPE_OPTIONS"
        :key="s.kind"
        type="button"
        :class="shapeItemClass"
        :title="s.label"
        @click="
          emit('addShape', s.kind, s.text);
          closeMenu();
        "
      >
        <component :is="SHAPE_ICONS[s.kind]" class="size-12" />
      </button>
    </ToolbarMenu>

    <!-- 替换选中形状：无选中时禁用；选中清空时面板自动收起 -->
    <ToolbarMenu
      :icon="Swap"
      title="替换选中形状"
      :open="openMenu === 'replace'"
      :disabled="!hasSelection"
      panel-class="grid grid-cols-4 gap-1 w-60"
      @toggle="toggleMenu('replace')"
      @close="closeMenu"
    >
      <button
        v-for="s in SHAPE_OPTIONS"
        :key="s.kind"
        type="button"
        :class="shapeItemClass"
        :title="s.label"
        @click="
          emit('replaceShape', s.kind);
          closeMenu();
        "
      >
        <component :is="SHAPE_ICONS[s.kind]" class="size-12" />
      </button>
    </ToolbarMenu>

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

    <div class="flex-1"></div>

    <ToolbarButton
      :icon="Download"
      title="导出 PNG"
      @click="emit('exportPng')"
    />
  </div>
</template>
