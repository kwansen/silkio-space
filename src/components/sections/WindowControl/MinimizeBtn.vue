<script setup lang="ts">
import Minimize from "@/components/icons/Minimize.vue";
import PixelAlign from "@/components/shared/PixelAlign.vue";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ref } from "vue";

const isHover = ref<boolean>(false);

const handleClick = async () => {
  try {
    await getCurrentWindow().minimize();
    unhover();
  } catch {
    console.error;
  }
};

const hover = () => {
  isHover.value = true;
};

const unhover = () => {
  isHover.value = false;
};
</script>

<template>
  <div
    class="h-full aspect-square grid place-items-center"
    :class="isHover ? 'bg-surface-100' : ''"
    @mouseenter="hover"
    @mouseleave="unhover"
    @click="handleClick"
  >
    <PixelAlign><Minimize class="text-black" /></PixelAlign>
  </div>
</template>
