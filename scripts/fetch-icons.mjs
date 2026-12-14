// Tải icon từ thesvg.org vào repo (chạy lại khi cần thêm icon): node scripts/fetch-icons.mjs
// Brand icons: MIT. UI icons: CC BY 4.0, ghi công thesvg.org (sidebar + README).
import { mkdirSync, writeFileSync } from "node:fs";

const BRANDS = {
  "aws-s3": "aws-amazon-simple-storage-service",
  minio: "minio",
  cloudflare: "cloudflare",
};
const UI = [
  "refresh-cw", "database", "plus", "search", "chevron-right", "play", "circle-stop", "trash", "flask-conical",
  "server", "circle-check", "triangle-alert", "info", "key", "plug", "pencil", "circle-x", "cloud", "arrow-right", "clock",
  "folder", "file", "download",
];

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
};

mkdirSync("public/brands", { recursive: true });
for (const [name, slug] of Object.entries(BRANDS))
  writeFileSync(`public/brands/${name}.svg`, await get(`https://thesvg.org/icons/${slug}/default.svg`));

const inner = {};
for (const slug of UI) {
  const svg = await get(`https://thesvg.org/ui/${slug}/outline.svg`);
  inner[slug] = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<!--[\s\S]*?-->/g, "");
}
writeFileSync(
  "src/components/icons/ui-icons.ts",
  `// Sinh bởi scripts/fetch-icons.mjs — thesvg UI icons (outline), CC BY 4.0, https://thesvg.org/ui\n` +
    `export const UI_ICONS = ${JSON.stringify(inner, null, 2)} as const;\n\nexport type IconName = keyof typeof UI_ICONS;\n`,
);
console.log("ok", Object.keys(BRANDS).length, "brands,", UI.length, "ui icons");
