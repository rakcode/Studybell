#!/usr/bin/env node
// Release helper used by CI (and runnable locally).
//
//   node scripts/release.mjs plan            -> work out the next version from
//                                               Conventional Commits since the last
//                                               v* tag, write release notes to
//                                               release-notes.md, print the version
//   node scripts/release.mjs set-version X   -> write version X into package.json,
//                                               src-tauri/Cargo.toml and tauri.conf.json
//
// Versioning: tags (vX.Y.Z) are the source of truth. The first release uses the
// version in package.json. After that: breaking change -> major (minor while 0.x),
// feat -> minor, anything else -> patch.

import { execSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const sh = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const tryShell = (cmd) => {
  try {
    return sh(cmd);
  } catch {
    return "";
  }
};

const SECTIONS = [
  { type: "feat", title: "✨ New features" },
  { type: "fix", title: "🐞 Bug fixes" },
  { type: "perf", title: "⚡ Performance" },
  { type: "other", title: "🧹 Other changes" },
];
const HIDDEN = new Set(["chore", "ci", "build", "test", "style"]);

export function parseCommit(subject, body = "") {
  const m = subject.match(/^(\w+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/);
  const breaking = !!m?.[3] || /BREAKING[ -]CHANGE/.test(body);
  if (!m) return { type: "other", scope: null, text: subject, breaking };
  return { type: m[1].toLowerCase(), scope: m[2] ?? null, text: m[4], breaking };
}

export function bump(version, commits) {
  const [maj, min, pat] = version.split(".").map(Number);
  if (commits.some((c) => c.breaking)) return maj === 0 ? `0.${min + 1}.0` : `${maj + 1}.0.0`;
  if (commits.some((c) => c.type === "feat")) return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

function readCommits(range) {
  const raw = tryShell(`git log ${range} --no-merges --format=%H%x1f%s%x1f%b%x1e`);
  return raw
    .split("\x1e")
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [hash, subject, body] = r.split("\x1f");
      return { hash, ...parseCommit(subject, body) };
    })
    .filter((c) => !/^chore\(release\)/.test(c.text));
}

function repoUrl() {
  if (process.env.GITHUB_REPOSITORY) return `https://github.com/${process.env.GITHUB_REPOSITORY}`;
  const url = tryShell("git remote get-url origin");
  return url.replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/");
}

export function renderNotes({ version, lastTag, commits, url }) {
  const out = [`# Studybell v${version}`, ""];
  const breaking = commits.filter((c) => c.breaking);
  if (breaking.length) {
    out.push("## ⚠️ Breaking changes", "", ...breaking.map((c) => `- ${c.text}`), "");
  }
  for (const s of SECTIONS) {
    const items = commits.filter((c) => (s.type === "other" ? !["feat", "fix", "perf"].includes(c.type) && !HIDDEN.has(c.type) : c.type === s.type));
    if (!items.length) continue;
    out.push(`## ${s.title}`, "");
    for (const c of items) {
      const scope = c.scope ? `**${c.scope}:** ` : "";
      const link = url ? ` ([${c.hash.slice(0, 7)}](${url}/commit/${c.hash}))` : "";
      out.push(`- ${scope}${c.text}${link}`);
    }
    out.push("");
  }
  if (!commits.some((c) => !HIDDEN.has(c.type))) out.push("Maintenance release: build and tooling updates only.", "");
  out.push(
    "## 📦 Downloads",
    "",
    "- **Windows 10/11:** `Studybell_" + version + "_x64-setup.exe`",
    "- **macOS (Apple Silicon + Intel):** `Studybell_" + version + "_universal.dmg`",
    "- **Linux (beta):** `.AppImage` or `.deb`",
    "",
    "Your data stays on your computer; installing a new version keeps your plans, notes and progress.",
    "",
  );
  if (url && lastTag) out.push(`**Full changelog:** ${url}/compare/${lastTag}...v${version}`, "");
  return out.join("\n");
}

function plan() {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const lastTag = tryShell('git describe --tags --abbrev=0 --match "v[0-9]*"');
  const commits = readCommits(lastTag ? `${lastTag}..HEAD` : "HEAD");
  const version = lastTag ? bump(lastTag.replace(/^v/, ""), commits) : pkg.version;
  const notes = renderNotes({ version, lastTag, commits, url: repoUrl() });
  writeFileSync("release-notes.md", notes);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\ntag=v${version}\n`);
  }
  console.log(version);
}

function setVersion(v) {
  if (!/^\d+\.\d+\.\d+$/.test(v ?? "")) throw new Error(`Bad version: ${v}`);
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  pkg.version = v;
  writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
  const confPath = "src-tauri/tauri.conf.json";
  const conf = JSON.parse(readFileSync(confPath, "utf8"));
  conf.version = v;
  writeFileSync(confPath, JSON.stringify(conf, null, 2) + "\n");
  const cargoPath = "src-tauri/Cargo.toml";
  writeFileSync(cargoPath, readFileSync(cargoPath, "utf8").replace(/^version = ".*"$/m, `version = "${v}"`));
  console.log(`version set to ${v}`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "plan") plan();
else if (cmd === "set-version") setVersion(arg);
else if (cmd) {
  console.error("usage: release.mjs plan | set-version X.Y.Z");
  process.exit(1);
}
