import { Fragment, type ReactNode } from "react";

/** 把文案里的 {name} 占位符换成 React 元素(加粗、链接等),其余部分按原文输出。 */
export default function Rich({ text, parts }: { text: string; parts: Record<string, ReactNode> }) {
  return (
    <>
      {text.split(/(\{\w+\})/).map((seg, i) => {
        const name = /^\{(\w+)\}$/.exec(seg)?.[1];
        return <Fragment key={i}>{name && name in parts ? parts[name] : seg}</Fragment>;
      })}
    </>
  );
}
