import type { Answer } from "./types";

// Small offline conveniences; everything else uses one ordinary answer call.
// This function never creates a task, reads material, or constructs an artifact.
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

export function materialInvitation(goal: string): Answer | null {
  if (/文件夹|downloads|整理.*文件|folder/i.test(goal))
    return {
      text: "选中你想处理的文件夹，我先看看里面有什么。只读查看后，再判断有没有值得动的部分。",
      needsMaterial: true,
    };
  if (/坏了|修了|修复|项目.*报错|AI.*不行/i.test(goal))
    return {
      text: "把项目、错误日志或导出的文本交给我，我先找能核实的线索。这里可以读材料、准备修复交接；还不能运行项目或替外部平台修好它。",
      needsMaterial: true,
    };
  if (/要交|作业|老师|assignment/i.test(goal))
    return {
      text: "把老师的要求或已有材料加进来，我先找截止时间、交付要求和允许使用 AI 的范围。文本和 Markdown 可以直接读；PDF、录音暂时需要可读的文字版本。",
      needsMaterial: true,
    };
  return null;
}
