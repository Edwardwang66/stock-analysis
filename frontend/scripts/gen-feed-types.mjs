// 由 feed/schema/*.schema.json 生成前端的 feed 类型(lib/feed-types.ts)。
//   node scripts/gen-feed-types.mjs          重新生成
//   node scripts/gen-feed-types.mjs --check  只检查已提交的文件是否与 schema 一致(CI 用)
// 只支持这些 schema 实际用到的写法:type、properties/required、additionalProperties、items、
// enum、anyOf、#/$defs 引用。遇到不认识的写法直接报错,而不是悄悄生成 unknown。
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.resolve(here, "../../feed/schema");
export const OUTPUT = path.resolve(here, "../lib/feed-types.ts");
const KNOWN = new Set(["$schema", "$defs", "$ref", "title", "description", "type", "properties", "required",
  "additionalProperties", "items", "enum", "anyOf"]);
const PRIMITIVES = { string: "string", number: "number", integer: "number", boolean: "boolean", null: "null" };

function key(name) {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

function union(parts) {
  return [...new Set(parts)].join(" | ");
}

function typeOf(schema, indent, where) {
  for (const k of Object.keys(schema)) {
    if (!KNOWN.has(k)) throw new Error(`${where}: 不支持的 schema 关键字 ${k}`);
  }
  if (schema.$ref) {
    const m = /^#\/\$defs\/(\w+)$/.exec(schema.$ref);
    if (!m) throw new Error(`${where}: 只支持 #/$defs 引用,收到 ${schema.$ref}`);
    return m[1];
  }
  if (schema.anyOf) return union(schema.anyOf.map((s, i) => typeOf(s, indent, `${where}.anyOf[${i}]`)));
  if (schema.enum) return union(schema.enum.map((v) => JSON.stringify(v)));
  if (Array.isArray(schema.type)) {
    return union(schema.type.map((t) => typeOf({ ...schema, type: t }, indent, where)));
  }
  switch (schema.type) {
    case "array": {
      const item = schema.items ? typeOf(schema.items, indent, `${where}[]`) : "unknown";
      return item.includes(" | ") ? `(${item})[]` : `${item}[]`;
    }
    case "object": {
      const extra = schema.additionalProperties;
      if (!schema.properties) {
        return `Record<string, ${extra && extra !== true ? typeOf(extra, indent, `${where}.*`) : "unknown"}>`;
      }
      const required = new Set(schema.required ?? []);
      const pad = "  ".repeat(indent + 1);
      const rows = Object.entries(schema.properties).map(([name, prop]) => {
        const doc = prop.description ? `${pad}/** ${prop.description} */\n` : "";
        return `${doc}${pad}${key(name)}${required.has(name) ? "" : "?"}: ${typeOf(prop, indent + 1, `${where}.${name}`)};`;
      });
      return `{\n${rows.join("\n")}\n${"  ".repeat(indent)}}`;
    }
    case undefined:
      return "unknown";
    default:
      if (!(schema.type in PRIMITIVES)) throw new Error(`${where}: 不支持的类型 ${schema.type}`);
      return PRIMITIVES[schema.type];
  }
}

function declaration(name, schema, description) {
  const doc = description ? `/** ${description} */\n` : "";
  const body = typeOf(schema, 0, name);
  return body.startsWith("{") ? `${doc}export interface ${name} ${body}\n` : `${doc}export type ${name} = ${body};\n`;
}

export function generate() {
  const { families } = JSON.parse(readFileSync(path.join(SCHEMA_DIR, "families.json"), "utf8"));
  const sources = new Map(); // 类型名 → [声明, 来源文件]
  const add = (name, text, file) => {
    const seen = sources.get(name);
    if (seen && seen[0] !== text) throw new Error(`类型 ${name} 在 ${seen[1]} 与 ${file} 中定义不一致`);
    if (!seen) sources.set(name, [text, file]);
  };
  for (const { schema: file } of families) {
    const schema = JSON.parse(readFileSync(path.join(SCHEMA_DIR, file), "utf8"));
    const { $defs = {}, $schema: _dialect, title, description, ...root } = schema;
    if (!title) throw new Error(`${file}: 缺少 title`);
    for (const [name, def] of Object.entries($defs)) {
      const { description: defDoc, ...rest } = def;
      add(name, declaration(name, rest, defDoc), file);
    }
    add(title, declaration(title, root, description), file);
  }
  const header = [
    "// 本文件由 scripts/gen-feed-types.mjs 根据 feed/schema/*.schema.json 生成,不要手改。",
    "// 改字段:先改 schema,再运行 `npm run gen:feed-types`。",
    "",
  ].join("\n");
  return `${header}\n${[...sources.values()].map(([text]) => text).join("\n")}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = generate();
  if (process.argv.includes("--check")) {
    if (readFileSync(OUTPUT, "utf8") !== text) {
      console.error("lib/feed-types.ts 与 feed/schema 不一致,请运行 npm run gen:feed-types");
      process.exit(1);
    }
  } else {
    writeFileSync(OUTPUT, text);
    console.log(`已生成 ${path.relative(process.cwd(), OUTPUT)}`);
  }
}
