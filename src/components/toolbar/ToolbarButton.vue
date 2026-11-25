<!-- 画布工具栏通用图标按钮：动作按钮与菜单触发器共用，active 表示菜单展开高亮态 -->
<script setup lang="ts">
import type { Component } from "vue";

withDefaults(
  defineProps<{
    icon: Component;
    title: string;
    disabled?: boolean;
    active?: boolean;
    iconClass?: string;
  }>(),
  { iconClass: "size-5" },
);

const emit = defineEmits<{ click: [] }>();
</script>

<template>
  <button
    class="size-8 grid place-items-center rounded-md cursor-pointer text-icon-700 hover:bg-surface-100 transition-colors disabled:opacity-30 disabled:pointer-events-none"
    :class="active ? 'bg-surface-100' : ''"
    :disabled="disabled"
    :title="title"
    @click="emit('click')"
  >
    <component :is="icon" :class="iconClass" />
  </button>
</template>
