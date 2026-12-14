import { stripTypeScriptTypes } from "node:module";
import { mkdir, readFile, writeFile, copyFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("Node.js 24+ required");
const dist = process.argv[2] ? resolve(process.argv[2]) : join(root, "dist");
await mkdir(dist, { recursive: true });
const code = await readFile(join(root, "frontend", "app.ts"), "utf8");
const out = stripTypeScriptTypes(code, { mode: "strip" });
await writeFile(join(dist, "app.js"), out);
for (const name of ["index.html", "style.css"]) {
  await copyFile(join(root, "frontend", name), join(dist, name));
}
console.log("Amatsureina frontend ready.");
