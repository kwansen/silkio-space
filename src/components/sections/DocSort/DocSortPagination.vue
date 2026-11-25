<script setup lang="ts">
import ChevronLeft from "@/components/icons/ChevronLeft.vue";
import ChevronRight from "@/components/icons/ChevronRight.vue";
import { useDocSortStore } from "@/stores/docSortStore";
import { storeToRefs } from "pinia";

const store = useDocSortStore();
const { currentPage, totalPages } = storeToRefs(store);
</script>
<template>
  <div
    class="h-16 bg-white flex justify-center items-center gap-2 border-t border-border"
  >
    <!-- 上一页 -->
    <div
      @click="store.goSortedPrev"
      class="w-9 h-9 rounded-md cursor-pointer grid place-items-center"
      :class="[currentPage <= 1 ? 'opacity-40' : 'hover:bg-surface-100']"
    >
      <ChevronLeft class="size-5" />
    </div>

    <div
      v-for="page in totalPages"
      @click="store.goToSortedPage(page)"
      class="w-9 h-9 rounded-md cursor-pointer grid place-items-center"
      :class="[
        page === store.currentPage
          ? 'font-medium text-primary-400'
          : 'hover:bg-surface-100',
      ]"
    >
      {{ page }}
    </div>

    <!-- 下一页 -->
    <div
      @click="store.goSortedNext"
      class="w-9 h-9 rounded-md cursor-pointer grid place-items-center"
      :class="[
        store.currentPage >= store.totalPages
          ? 'opacity-40'
          : 'hover:bg-surface-100',
      ]"
    >
      <ChevronRight class="size-5" />
    </div>
  </div>
</template>
