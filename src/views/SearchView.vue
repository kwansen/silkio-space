<script setup lang="ts">
import { useDocAction } from "@/actions/docAction";
import Doc from "@/components/icons/Doc.vue";
import { useDocSearchStore } from "@/stores/docSearchStore";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { storeToRefs } from "pinia";
import { watch } from "vue";
import { onMounted, onUnmounted, ref, useTemplateRef } from "vue";
import Flowchart from "@/components/icons/Flowchart.vue";
import Mindmap from "@/components/icons/Mindmap.vue";
import Search from "@/components/icons/Search.vue";
import EmptyHint from "@/components/shared/EmptyHint.vue";
import { ScoredDoc } from "@/types/doc";
const store = useDocSearchStore();
const { setPageSize, setDocs, setQuery } = store;
const { query, currentPage, docsThisPage, totalPages, activeIndex } =
  storeToRefs(store);
const action = useDocAction();

// 打开选中文档后隐藏搜索窗
const openResult = async (d: ScoredDoc | undefined) => {
  if (!d) return;
  await action.openDoc(d.id);
  getCurrentWindow().hide();
};

// 统一键盘处理：↑↓ 选择、PgUp/PgDn 翻页、Esc 关闭、回车打开、Ctrl+1~7 快速打开
const handleKeyDown = (event: KeyboardEvent) => {
  const { key, ctrlKey } = event;
  if (ctrlKey && /^[1-7]$/.test(key)) {
    event.preventDefault();
    openResult(docsThisPage.value[Number(key) - 1]);
    return;
  }
  switch (key) {
    case "Escape":
      getCurrentWindow().hide();
      break;
    case "ArrowDown":
      event.preventDefault();
      store.activateNext();
      break;
    case "ArrowUp":
      event.preventDefault();
      store.activatePrev();
      break;
    case "PageUp":
      event.preventDefault();
      store.prevPage();
      break;
    case "PageDown":
      event.preventDefault();
      store.nextPage();
      break;
    case "Enter":
      openResult(store.searchedDocs[activeIndex.value]);
      break;
  }
};

let stopOnFocus: (() => void) | null = null;

const input = useTemplateRef("input");
const isLoading = ref(false);

watch(
  () => query.value,
  async (v) => {
    if (v) {
      isLoading.value = true;
      await store.searchDocs(v);
      isLoading.value = false;
    } else {
      setDocs([]);
    }
  },
);

// 窗口固定尺寸（创建时 720x800），不做动态 resize：
// Windows + WebView2 上任何可见期间的 setSize 都会让 webview 表面按新尺寸
// 重建/重新合成，新帧就绪前的空帧就是闪烁，JS 侧无法消除。
// 卡片固定顶部，下方为透明区域，点击卡片外即关闭。
const onDocPointerDown = (e: PointerEvent) => {
  if (!(e.target as HTMLElement | null)?.closest("[data-card]")) {
    getCurrentWindow().hide();
  }
};

onMounted(async () => {
  setPageSize(7);
  window.addEventListener("keydown", handleKeyDown);
  stopOnFocus = await getCurrentWindow().onFocusChanged(
    ({ payload: focused }) => {
      if (focused) {
        input.value?.focus();
      } else {
        getCurrentWindow().hide();
        setQuery("");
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
  <div class="w-180 px-6 select-none">
    <div class="h-6"></div>
    <div
      data-card
      class="bg-white rounded-2xl overflow-hidden shadow-[0_0_10px_rgba(0,0,0,0.1)]"
    >
      <!-- 分隔线与主窗口 DocSearch 同策略：仅有搜索词时显示，border 在
           h-16 头部内部，位置与其他 tab 一致 -->
      <div
        class="flex h-16"
        :class="query?.trim() ? 'border-b border-primary-400' : ''"
      >
        <div class="size-16 grid place-items-center">
          <Search class="size-5" />
        </div>
        <input
          ref="input"
          type="text"
          name=""
          id=""
          v-model="query"
          class="flex-1 pr-4 outline-none"
        />
      </div>

      <EmptyHint
        class="h-16 border-t border-border"
        v-if="docsThisPage.length === 0 && !!query?.trim()"
      >
        未找到匹配的文档，尝试使用其他关键词搜索。
      </EmptyHint>
      <div
        v-if="docsThisPage.length > 0"
        v-for="(d, index) in docsThisPage"
        class="h-16 flex items-center px-4 border-t border-border cursor-pointer"
        :class="
          activeIndex % 7 === index ? 'bg-primary-50' : 'hover:bg-surface-100'
        "
        @click="openResult(d)"
      >
        <div
          class="size-8 bg-surface-50 grid place-items-center rounded-md text-muted-foreground"
        >
          <doc class="size-5" v-if="d.doc_type === 'richText'" />
          <flowchart class="size-5" v-if="d.doc_type === 'flowChart'" />
          <mindmap class="size-5" v-if="d.doc_type === 'mindMap'" />
        </div>
        <div class="flex-1 px-4 min-w-0">
          <div class="truncate">
            {{ d.title || "未命名标题" }}
          </div>
          <div class="truncate text-xs text-muted-foreground mt-0.5">
            {{ d.plain_text?.trim() || "暂无内容" }}
          </div>
        </div>
        <div class="text-muted-foreground text-xs">Ctrl + {{ index + 1 }}</div>
      </div>
      <div
        v-if="docsThisPage.length > 0"
        class="h-16 border-t border-border flex items-center gap-4 px-4 text-xs text-muted-foreground"
      >
        <span>↑↓ 选择</span>
        <span>↵ 打开</span>
        <span>Esc 关闭</span>
        <span>PgUp/PgDn 翻页</span>
        <span>Ctrl+1~7 快速打开</span>
        <div class="flex-1"></div>
        <span>{{ currentPage }}/{{ totalPages }}</span>
      </div>
    </div>
    <div class="h-6"></div>
  </div>
</template>
