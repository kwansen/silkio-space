<script setup lang="ts">
// silkio-image:// 图片节点的渲染解析：canonical/历史路径引用 → 本地文件 URL；
// 文件缺失时渲染占位并触发后台补下，落盘后自动切换为真实图片。
// 在线图片（普通 URL）原样透传。
import { computed, ref, watch } from "vue";
import type { NodeViewProps } from "@tiptap/vue-3";
import {
  parseImageFileRef,
} from "@/utils/imageRef";
import {
  ensureImagesDownloaded,
  imageExists,
  localImageUrl,
} from "@/services/imageSync";

const props = defineProps<NodeViewProps>();

const rawSrc = computed(() => String(props.node.attrs.src ?? ""));
const fileRef = computed(() => parseImageFileRef(rawSrc.value));
const resolvedSrc = ref<string | null>(null);
const missing = ref(false);

watch(
  fileRef,
  async (file) => {
    // 在线图片：直接用原 URL
    if (!file) {
      resolvedSrc.value = rawSrc.value;
      missing.value = false;
      return;
    }
    if (await imageExists(file)) {
      resolvedSrc.value = await localImageUrl(file);
      missing.value = false;
      return;
    }
    // 本地缺失（刚从其他设备同步过来）：占位 + 后台补下
    resolvedSrc.value = null;
    missing.value = true;
    await ensureImagesDownloaded([file]);
    if (await imageExists(file)) {
      resolvedSrc.value = await localImageUrl(file);
      missing.value = false;
    }
  },
  { immediate: true },
);
</script>

<template>
  <div
    class="silkio-image-node"
    :class="{ 'silkio-image-node--selected': selected }"
    :data-silkio-image="fileRef ?? undefined"
  >
    <img v-if="resolvedSrc" :src="resolvedSrc" :alt="node.attrs.alt ?? ''" :title="node.attrs.title ?? ''" />
    <div
      v-else-if="fileRef"
      class="silkio-image-placeholder"
    >
      {{ missing ? "图片同步中…" : "图片加载中…" }}
    </div>
  </div>
</template>

<style scoped>
.silkio-image-node {
  display: block;
  position: relative;
}

.silkio-image-node--selected {
  outline: 2px solid var(--p-primary-400, #8b5cf6);
  outline-offset: 1px;
}

.silkio-image-node img {
  display: block;
  max-width: 100%;
}

.silkio-image-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 6rem;
  border: 1px dashed var(--p-surface-300, #d4d4d8);
  border-radius: 0.5rem;
  color: var(--p-text-muted-color, #71717a);
  font-size: 0.875rem;
  user-select: none;
}
</style>
