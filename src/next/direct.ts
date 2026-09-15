import type { Answer } from "./types";

// Small offline conveniences; everything else goes through the First-Move
// decision. This function never creates a task, reads material, or constructs
// an artifact. There is intentionally no keyword-based material invitation:
// deciding that material is needed is the decision layer's job, not regex.
export function directAnswer(input: string): Answer | null {
  const text = input.trim();
  if (
    /^(deepseek\s*(官网|官方网站|网站|网址)|deepseek official (site|website))[？?。.!！\s]*$/i.test(
      text,
    )
  ) {
    return {
      text: "DeepSeek 官网",
      link: { label: "打开 deepseek.com", url: "https://www.deepseek.com/" },
    };
  }
  if (
    /pdf/i.test(text) &&
    /word/i.test(text) &&
    /区别|不同|difference/i.test(text)
  ) {
    return {
      text: "Word 适合写作和反复修改；PDF 适合保留版式、分享和打印。\n\n还要一起改内容，选 Word。已经定稿、希望别人看到同样的排版，选 PDF。PDF 也可以编辑，只是通常没有 Word 方便。",
    };
  }
  if (
    /^(TypeError:)?\s*Cannot read properties of (undefined|null)/i.test(text)
  ) {
    return {
      text: "代码在一个没有值的对象上读取属性。例如 user 是 undefined 时，user.name 就会报这个错。\n\n检查报错行之前这个值从哪里来：接口尚未返回、查找没有结果，或字段名不匹配。可选链 user?.name 能避免这次报错，但是否该用默认值，还要看业务要求。仅凭这一行不能确定你项目里的根因。",
    };
  }
  return null;
}
