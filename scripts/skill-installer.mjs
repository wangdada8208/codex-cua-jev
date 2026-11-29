import fs from "node:fs";
import path from "node:path";

export const OPTIONAL_JEV_FILES = ["references/jev-loop.md"];

function replaceRepoPlaceholder(dir, repoRoot) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      replaceRepoPlaceholder(filePath, repoRoot);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      const content = fs.readFileSync(filePath, "utf8");
      fs.writeFileSync(filePath, content.replace(/\/path\/to\/codex-cua-jev/g, repoRoot));
    }
  }
}

function copyTreeContents(src, dst, { base = src, skip = new Set() } = {}) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    const relative = path.relative(base, srcPath).split(path.sep).join("/");
    if (skip.has(relative)) continue;
    if (entry.isDirectory()) copyTreeContents(srcPath, dstPath, { base, skip });
    else if (entry.isFile()) fs.copyFileSync(srcPath, dstPath);
  }
}

export function installSkill({
  sourceDir,
  targetDir,
  repoRoot,
  withJev = false,
}) {
  const skip = new Set(withJev ? [] : OPTIONAL_JEV_FILES);
  copyTreeContents(sourceDir, targetDir, { skip });
  replaceRepoPlaceholder(targetDir, repoRoot);

  if (!withJev) {
    for (const relative of OPTIONAL_JEV_FILES) {
      fs.rmSync(path.join(targetDir, relative), { force: true });
    }
  }
  return targetDir;
}
