<script setup lang="ts">
import { useDocAction } from "@/actions/docAction";
import DocIcon from "@/components/icons/Doc.vue";
import FlowchartIcon from "@/components/icons/Flowchart.vue";
import MindmapIcon from "@/components/icons/Mindmap.vue";
import type { DocType } from "@/types/doc";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { onMounted, onUnmounted, ref, type Component } from "vue";

const action = useDocAction();

// 当前激活项：↑↓ 切换、Enter 创建、鼠标悬浮同步
const activeIndex = ref(0);

interface CreateItem {
  docType: DocType;
  icon: Component;
  text: string;
}

// 数字键 1~3 与条目顺序一一对应
const items: CreateItem[] = [
  { docType: "richText", icon: DocIcon, text: "富文本" },
  { docType: "mindMap", icon: MindmapIcon, text: "思维导图" },
  { docType: "flowChart", icon: FlowchartIcon, text: "流程图" },
];

// 创建对应类型文档后隐藏本窗口：
// 不广播 doc:changed（同 docAction 策略），main 的刷新由 editor 就绪显示后补发
const create = async (item: CreateItem) => {
  await action.createTyped(item.docType);
  getCurrentWindow().hide();
};

// 键盘处理：↑↓ 循环切换激活项、Enter 创建当前项、数字 1~3（主键区/小键盘）
// 快速创建、Esc 关闭
const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === "Escape") {
    getCurrentWindow().hide();
    return;
  }
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    event.preventDefault();
    const delta = event.key === "ArrowUp" ? -1 : 1;
    activeIndex.value =
      (activeIndex.value + delta + items.length) % items.length;
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    create(items[activeIndex.value]);
    return;
  }
  const digit = /^(Digit|Numpad)([1-3])$/.exec(event.code);
  if (digit) {
    event.preventDefault();
    create(items[Number(digit[2]) - 1]);
  }
};

// 窗口固定尺寸（创建时 428x264，约黄金比例 264*1.618≈428）且透明，
// 卡片固定居中，点击卡片外即关闭
const onDocPointerDown = (e: PointerEvent) => {
  if (!(e.target as HTMLElement | null)?.closest("[data-card]")) {
    getCurrentWindow().hide();
  }
};

let stopOnFocus: (() => void) | null = null;

onMounted(async () => {
  window.addEventListener("keydown", handleKeyDown);
  stopOnFocus = await getCurrentWindow().onFocusChanged(
    ({ payload: focused }) => {
      if (!focused) {
        // 关闭时重置激活项，下次唤起总是从首项开始
        activeIndex.value = 0;
        getCurrentWindow().hide();
      }
    },
  );
  document.addEventListener("pointerdown", onDocPointerDown);
});

onUnmounted(() => {
  stopOnFocus?.();
  window.removeEventListener("keydown", handleKeyDown);
  document.removeEventListener("pointerdown", onDocPointerDown);
});
</script>

<template>
  <div class="w-full h-full grid place-items-center select-none">
    <div class="w-95 px-6 py-6">
    <div
      data-card
      class="bg-white rounded-xl overflow-hidden p-1.5 space-y-0.5 shadow-[0_4px_24px_rgba(0,0,0,0.14)] ring-1 ring-black/5"
    >
      <div
        v-for="(item, index) in items"
        class="relative pl-4 pr-3 h-12 flex items-center gap-3 rounded-lg cursor-pointer transition-colors duration-100"
        :class="
          index === activeIndex
            ? 'bg-primary-50 text-primary-700'
            : 'text-foreground hover:bg-surface-50'
        "
        @click="create(item)"
      >
        <!-- 激活项左侧紫色指示条 -->
        <span
          v-if="index === activeIndex"
          class="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full bg-primary-400"
        ></span>
        <component
          :is="item.icon"
          class="size-5 shrink-0 transition-colors duration-100"
          :class="
            index === activeIndex ? 'text-primary-700' : 'text-muted-foreground'
          "
        />
        <span class="flex-1 text-sm font-medium">{{ item.text }}</span>
        <span
          class="size-5 grid place-items-center rounded text-[11px] transition-colors duration-100"
          :class="
            index === activeIndex
              ? 'bg-primary-400 text-white'
              : 'bg-surface-100 text-muted-foreground'
          "
        >
          {{ index + 1 }}
        </span>
      </div>
      <div
        class="border-t border-border h-12 px-3 flex items-center gap-2 text-[11px] text-muted-foreground"
      >
        <span class="flex items-center gap-1">
          <kbd
            class="px-1 py-px rounded bg-surface-100 text-muted-foreground font-medium"
            >↑↓</kbd
          >切换
        </span>
        <span class="flex items-center gap-1">
          <kbd
            class="px-1 py-px rounded bg-surface-100 text-muted-foreground font-medium"
            >Enter</kbd
          >创建
        </span>
        <span class="ml-auto">Esc 关闭</span>
      </div>
      </div>
    </div>
  </div>
</template>
