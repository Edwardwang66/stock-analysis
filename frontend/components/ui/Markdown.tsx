// 极简 Markdown 渲染:给报告的阅读视图用。只支持报告里实际出现的语法——标题、列表、表格、引用、
// 代码块、分隔线,以及行内的 **粗体**、`代码` 和 http(s) 链接。全部生成 React 节点,不注入 HTML。
import type { ReactNode } from "react";

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) out.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) out.push(<code key={key}>{tok.slice(1, -1)}</code>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\((.+)\)$/.exec(tok) as RegExpExecArray;
      out.push(<a key={key} href={href} target="_blank" rel="noreferrer">{label}</a>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const isTableRule = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

export default function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  const key = () => `b${blocks.length}`;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) body.push(lines[i++]);
      i++;
      blocks.push(<pre key={key()}><code>{body.join("\n")}</code></pre>);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length + 1, 5);  // 页面已有 h1,报告里的标题从 h2 起
      const Tag = `h${level}` as "h2" | "h3" | "h4" | "h5";
      blocks.push(<Tag key={key()}>{inline(heading[2], key())}</Tag>);
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { blocks.push(<hr key={key()} />); i++; continue; }

    if (line.trim().startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      const hasHead = rows.length > 1 && isTableRule(rows[1]);
      const body = rows.filter((r, n) => !(n === 1 && hasHead) && !isTableRule(r));
      const k = key();
      blocks.push(
        <div key={k} className="md-table">
          <table>
            {hasHead && <thead><tr>{cells(body[0]).map((c, n) => <th key={n}>{inline(c, `${k}-h${n}`)}</th>)}</tr></thead>}
            <tbody>
              {body.slice(hasHead ? 1 : 0).map((r, rn) => (
                <tr key={rn}>{cells(r).map((c, n) => <td key={n}>{inline(c, `${k}-${rn}-${n}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const bullet = /^\s*([-*+]|\d+[.)])\s+/;
    if (bullet.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && (bullet.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        if (bullet.test(lines[i])) items.push(lines[i].replace(bullet, ""));
        else items[items.length - 1] += `\n${lines[i].trim()}`;  // 缩进的续行并入上一项
        i++;
      }
      const k = key();
      const List = ordered ? "ol" : "ul";
      blocks.push(<List key={k}>{items.map((it, n) => <li key={n}>{inline(it, `${k}-${n}`)}</li>)}</List>);
      continue;
    }
    if (line.startsWith(">")) {
      const body: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) body.push(lines[i++].replace(/^>\s?/, ""));
      const k = key();
      blocks.push(<blockquote key={k}>{inline(body.join("\n"), k)}</blockquote>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*\||\s*([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++]);
    const k = key();
    blocks.push(<p key={k}>{inline(para.join("\n"), k)}</p>);
  }
  return <div className="md">{blocks}</div>;
}
