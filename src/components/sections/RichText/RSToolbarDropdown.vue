<script setup lang="ts">
import { type Component, computed, ref, useTemplateRef } from "vue";
import { autoUpdate, flip, offset, useFloating } from "@floating-ui/vue";
import { onClickOutside } from "@vueuse/core";
import ChevronDown from "@/components/icons/ChevronDown.vue";
import { Btn } from "./type.ts";

interface Prop {
  icon: Component;
  buttons: Btn[];
}

defineProps<Prop>();

const show = ref<boolean>(false);
const target = useTemplateRef("target");
const floating = useTemplateRef("floating");

const { floatingStyles } = useFloating(target, floating, {
  placement: "bottom-start",
  middleware: [flip(), offset(8)],
  whileElementsMounted: autoUpdate,
});

onClickOutside(
  floating,
  () => {
    show.value = false;
  },
  { ignore: [computed(() => target.value)] },
);
</script>
<template>
  <div
    ref="target"
    class="px-1 h-7 mx-1 shrink-0 rounded-md flex justify-center items-center text-muted-foreground hover:text-foreground cursor-pointer select-none"
    :class="show ? 'bg-surface-200' : 'hover:bg-surface-200'"
    @click="show = !show"
  >
    <component :is="icon" class="size-5" />
    <ChevronDown class="size-3" />
  </div>
  <!-- Teleport 到 body，避免被工具栏 overflow-hidden 裁剪 -->
  <Teleport to="body">
    <div
      v-if="show"
      ref="floating"
      class="rounded-lg shadow-md bg-white px-1 py-1 select-none space-y-1"
      :style="floatingStyles"
    >
      <div
        v-for="b in buttons"
        class="px-4 h-12 flex items-center rounded-md cursor-pointer"
        :class="[
          b.active()
            ? 'bg-primary-50 text-primary-400'
            : b.disabled()
              ? 'text-muted-foreground'
              : 'text-muted-foreground hover:text-foreground',
          !b.active() && !b.disabled() ? 'hover:bg-surface-100' : '',
          b.disabled() ? 'opacity-30' : '',
        ]"
        @click="!b.disabled() && (b.action(), (show = false))"
      >
        <component :is="b.icon" class="size-5 mr-2" />
        <span class="text-xs">{{ b.name }}</span>
        <span class="text-[10px] ml-auto">（{{ b.shortcut }}）</span>
      </div>
    </div>
  </Teleport>
</template>
