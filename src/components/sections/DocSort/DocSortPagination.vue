<script setup lang="ts">
import ChevronLeft from "@/components/icons/ChevronLeft.vue";
import ChevronRight from "@/components/icons/ChevronRight.vue";
import { useDocSortStore } from "@/stores/docSortStore";
import { generatePages } from "@zhencai/generate-pages";
import { storeToRefs } from "pinia";
import { computed } from "vue";

const store = useDocSortStore();
const { currentPage, totalPages } = storeToRefs(store);
const pages = computed(() =>
  generatePages(currentPage.value, totalPages.value),
);
</script>
<template>
  <div
    class="h-16 bg-white flex justify-center items-center gap-2 border-t border-border select-none"
  >
    <!-- 上一页 -->
    <div
      @click="store.goSortedPrev"
      class="w-9 h-9 rounded-md grid place-items-center"
      :class="[
        currentPage <= 1
          ? 'opacity-40 cursor-default'
          : 'cursor-pointer hover:bg-surface-100',
      ]"
    >
      <ChevronLeft class="size-5" />
    </div>

    <div
      v-for="page in pages"
      @click="page !== -1 && store.goToSortedPage(page)"
      class="w-9 h-9 rounded-md grid place-items-center"
      :class="[
        page === store.currentPage
          ? 'cursor-pointer font-medium text-primary-700 bg-primary-50'
          : page === -1
            ? 'cursor-default'
            : 'cursor-pointer hover:bg-surface-100',
      ]"
    >
      {{ page === -1 ? "..." : page }}
    </div>

    <!-- 下一页 -->
    <div
      @click="store.goSortedNext"
      class="w-9 h-9 rounded-md grid place-items-center"
      :class="[
        store.currentPage >= store.totalPages
          ? 'opacity-40 cursor-default'
          : 'cursor-pointer hover:bg-surface-100',
      ]"
    >
      <ChevronRight class="size-5" />
    </div>
  </div>
</template>
