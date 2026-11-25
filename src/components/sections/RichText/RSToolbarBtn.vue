<script setup lang="ts">
import { autoUpdate, flip, offset, useFloating } from "@floating-ui/vue";
import { Btn } from "./type";
import { computed, ref, useTemplateRef } from "vue";

interface Prop {
  b: Btn;
}

const target = useTemplateRef("target");
const floating = useTemplateRef("floating");
const hovered = ref(false);

const { floatingStyles } = useFloating(target, floating, {
  placement: "bottom",
  middleware: [flip(), offset(8)],
  whileElementsMounted: autoUpdate,
});

const props = defineProps<Prop>();

const stateClass = computed(() => {
  const b = props.b;
  // 激活样式
  if (b.active()) return "bg-primary-200 text-primary-700";
  // 不可用样式
  if (b.disabled()) return "text-icon-700";
  // 正常样式
  return "text-icon-700 hover:bg-surface-200";
});
</script>
<template>
  <div
    ref="target"
    class="group size-8 shrink-0 rounded-md grid place-items-center relative"
    :class="[stateClass, b.disabled() ? 'opacity-30' : 'cursor-pointer']"
    @click="b.action()"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <component :is="b.icon" class="size-5" />
    <!-- Teleport 到 body 脱离父容器裁剪；v-if 懒挂载，autoUpdate 仅在 hover 期间活跃 -->
    <Teleport to="body">
      <div
        v-if="hovered"
        :style="floatingStyles"
        ref="floating"
        class="z-50 flex items-center gap-1 px-2 py-1 rounded-md bg-white shadow-md whitespace-nowrap pointer-events-none"
      >
        <span class="text-xs">{{ b.name }}</span>
        <span class="text-[10px]">{{ b.shortcut }}</span>
      </div>
    </Teleport>
  </div>
</template>
