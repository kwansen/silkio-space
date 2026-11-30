// Image 扩展定制：保持 schema 与解析行为不变（沿用默认 Image 的 parseHTML/规则），
// 仅替换渲染为 Vue 节点视图，负责把 silkio-image:// 引用与历史本机路径解析为本地文件。
// content 中的图片引用规范见 utils/imageRef.ts。
import Image from "@tiptap/extension-image";
import { VueNodeViewRenderer } from "@tiptap/vue-3";
import RTImageNode from "../RTImageNode.vue";

export const SilkioImage = Image.extend({
  addNodeView() {
    return VueNodeViewRenderer(RTImageNode);
  },
});
