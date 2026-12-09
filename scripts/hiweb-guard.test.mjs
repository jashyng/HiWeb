import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { resolveDefaultHiwebDir, syncHiweb, verifyHiweb } from "./hiweb-guard.mjs";

const tempDirs = [];

function makeTempDir(prefix) {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function sha512(content) {
  return `sha512-${createHash("sha512").update(content).digest("base64")}`;
}

function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function initGitRepo(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content, "utf8");
  }
  git(dir, ["init", "-b", "dev"]);
  git(dir, ["config", "user.name", "Test"]);
  git(dir, ["config", "user.email", "test@example.com"]);
  git(dir, ["add", "."]);
  git(dir, ["commit", "-m", "init"]);
}

function createFakeHiwebFixture(baseDir) {
  const hiwebDir = path.join(baseDir, "HiWeb");
  const guardSourcePath = path.resolve(import.meta.dirname, "hiweb-guard.mjs");
  const guardContent = existsSync(guardSourcePath) ? readFileSync(guardSourcePath, "utf8") : "// placeholder";

  const pkgContents = {
    "jashyng-hiweb-base-0.0.1.tgz": "fake-tgz-base",
    "jashyng-hiweb-store-0.0.1.tgz": "fake-tgz-store",
    "jashyng-hiweb-suite-0.0.1.tgz": "fake-tgz-suite",
    "jashyng-hiweb-tooling-0.0.1.tgz": "fake-tgz-tooling",
    "jashyng-hiweb-contract-0.0.1.tgz": "fake-tgz-contract",
  };

  const manifest = {
    guard: {
      file: "scripts/hiweb-guard.mjs",
      sha256: sha256(guardContent),
    },
    packages: {
      "@jashyng/hiweb-base": {
        version: "0.0.1",
        tarball: "jashyng-hiweb-base-0.0.1.tgz",
        sha256: sha256(pkgContents["jashyng-hiweb-base-0.0.1.tgz"]),
      },
      "@jashyng/hiweb-store": {
        version: "0.0.1",
        tarball: "jashyng-hiweb-store-0.0.1.tgz",
        sha256: sha256(pkgContents["jashyng-hiweb-store-0.0.1.tgz"]),
      },
      "@jashyng/hiweb-suite": {
        version: "0.0.1",
        tarball: "jashyng-hiweb-suite-0.0.1.tgz",
        sha256: sha256(pkgContents["jashyng-hiweb-suite-0.0.1.tgz"]),
      },
      "@jashyng/hiweb-tooling": {
        version: "0.0.1",
        tarball: "jashyng-hiweb-tooling-0.0.1.tgz",
        sha256: sha256(pkgContents["jashyng-hiweb-tooling-0.0.1.tgz"]),
      },
      "@jashyng/hiweb-contract": {
        version: "0.0.1",
        tarball: "jashyng-hiweb-contract-0.0.1.tgz",
        sha256: sha256(pkgContents["jashyng-hiweb-contract-0.0.1.tgz"]),
      },
    },
  };

  const files = {
    "scripts/hiweb-guard.mjs": guardContent,
    "artifacts/manifest.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "packages/base/package.json": JSON.stringify({ name: "@jashyng/hiweb-base", version: "0.0.1" }),
    "packages/store/package.json": JSON.stringify({
      name: "@jashyng/hiweb-store",
      version: "0.0.1",
      dependencies: { "@jashyng/hiweb-base": "workspace:*" },
    }),
    "packages/suite/package.json": JSON.stringify({
      name: "@jashyng/hiweb-suite",
      version: "0.0.1",
      dependencies: { "@jashyng/hiweb-base": "workspace:*", "@jashyng/hiweb-store": "workspace:*" },
    }),
    "packages/tooling/package.json": JSON.stringify({ name: "@jashyng/hiweb-tooling", version: "0.0.1" }),
    "packages/contract/package.json": JSON.stringify({ name: "@jashyng/hiweb-contract", version: "0.0.1" }),
  };

  for (const [tarball, content] of Object.entries(pkgContents)) {
    files[`artifacts/tgz/${tarball}`] = content;
  }

  initGitRepo(hiwebDir, files);
  const commitSha = git(hiwebDir, ["rev-parse", "HEAD"]);
  return { hiwebDir, commitSha, pkgContents };
}

function writeFakePnpmLock(consumerDir, packages) {
  const overrideLines = Object.entries(packages)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, tarball]) => `  '${name}': file:./vendor/hiweb/${tarball}`)
    .join("\n");
  const pkgBlocks = Object.entries(packages)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, tarball]) => {
      const tgzContent = readFileSync(path.join(consumerDir, "vendor/hiweb", tarball));
      return [
        `  '${name}@file:vendor/hiweb/${tarball}':`,
        `    resolution: {integrity: ${sha512(tgzContent)}, tarball: file:vendor/hiweb/${tarball}}`,
        `    version: 0.0.1`,
      ].join("\n");
    })
    .join("\n\n");

  const yaml = [
    `---`,
    `lockfileVersion: '9.0'`,
    ``,
    `importers:`,
    `  .:`,
    `    packageManagerDependencies:`,
    `      pnpm:`,
    `        specifier: 12.21.0`,
    `        version: 12.21.0`,
    ``,
    `packages:`,
    `  '@pnpm/exe.linux-x64@12.21.0':`,
    `    resolution: {integrity: sha512-dummy}`,
    `---`,
    `lockfileVersion: '9.0'`,
    ``,
    `overrides:`,
    overrideLines,
    ``,
    `packages:`,
    ``,
    pkgBlocks,
    ``,
  ].join("\n");
  writeFileSync(path.join(consumerDir, "pnpm-lock.yaml"), yaml, "utf8");
}

function createOfflineConsumerFixture(baseDir, commitSha = "a".repeat(40)) {
  const consumerDir = path.join(baseDir, "AppConsumer");
  const missingHiwebDir = path.join(baseDir, "MissingHiWeb");
  const tarball = "jashyng-hiweb-base-0.0.1.tgz";
  const tgzContent = "fake-tgz-base";

  mkdirSync(path.join(consumerDir, "vendor", "hiweb"), { recursive: true });
  writeFileSync(path.join(consumerDir, "vendor", "hiweb", tarball), tgzContent, "utf8");
  writeFileSync(
    path.join(consumerDir, "package.json"),
    JSON.stringify({
      name: "app-consumer",
      private: true,
      dependencies: { "@jashyng/hiweb-base": `file:./vendor/hiweb/${tarball}` },
    }),
    "utf8",
  );
  writeFileSync(
    path.join(consumerDir, "pnpm-workspace.yaml"),
    `saveExact: true\noverrides:\n  "@jashyng/hiweb-base": "file:./vendor/hiweb/${tarball}"\n`,
    "utf8",
  );
  writeFileSync(
    path.join(consumerDir, "hiweb.lock.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        repository: "https://github.com/jashyng/HiWeb.git",
        commitSha,
        packages: {
          "@jashyng/hiweb-base": {
            version: "0.0.1",
            tarball,
            sha256: sha256(tgzContent),
          },
        },
      },
      null,
      2,
    ),
    "utf8",
  );
  writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": tarball });

  return { consumerDir, missingHiwebDir, commitSha };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("hiweb-guard", () => {
  it("--sync 按实际依赖传递闭包同步、生成统一 schemaVersion=1 锁并保留 pnpm-workspace.yaml 既有配置", () => {
    const baseDir = makeTempDir("hiweb-guard-sync-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);
    const consumerDir = path.join(baseDir, "AppConsumer");
    mkdirSync(consumerDir, { recursive: true });

    writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify(
        {
          name: "app-consumer",
          private: true,
          dependencies: {
            "@jashyng/hiweb-suite": "file:./vendor/hiweb/old.tgz",
            react: "19.3.1",
          },
          devDependencies: {
            "@jashyng/hiweb-tooling": "file:./vendor/hiweb/old-tooling.tgz",
          },
          overrides: {
            "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz",
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    writeFileSync(
      path.join(consumerDir, "pnpm-workspace.yaml"),
      `saveExact: true\nminimumReleaseAge: 1440\nallowBuilds:\n  "@swc/core": false\noverrides:\n  react: "19.3.1"\n  "@jashyng/hiweb-contract": "file:./vendor/hiweb/stale.tgz"\n`,
      "utf8",
    );

    mkdirSync(path.join(consumerDir, "vendor/hiweb"), { recursive: true });
    writeFileSync(path.join(consumerDir, "vendor/hiweb/stale.tgz"), "old", "utf8");

    const lock = syncHiweb({ rootDir: consumerDir, hiwebDir });

    expect(lock.schemaVersion).toBe(1);
    expect(lock.repository).toBe("https://github.com/jashyng/HiWeb.git");
    expect(lock.commitSha).toBe(commitSha);
    expect("commit" in lock).toBe(false);

    // 传递闭包包含 suite, store, base, tooling，不包含未引用的 contract
    expect(Object.keys(lock.packages).sort()).toEqual([
      "@jashyng/hiweb-base",
      "@jashyng/hiweb-store",
      "@jashyng/hiweb-suite",
      "@jashyng/hiweb-tooling",
    ]);
    for (const entry of Object.values(lock.packages)) {
      expect("path" in entry).toBe(false);
    }

    // 过期 tgz 已清理
    expect(existsSync(path.join(consumerDir, "vendor/hiweb/stale.tgz"))).toBe(false);
    // 权威脚本已同步
    expect(sha256(readFileSync(path.join(consumerDir, "scripts/hiweb-guard.mjs")))).toBe(
      sha256(readFileSync(path.join(hiwebDir, "scripts/hiweb-guard.mjs"))),
    );

    // package.json 中旧 overrides 已移除，直接依赖已更新
    const updatedPkg = JSON.parse(readFileSync(path.join(consumerDir, "package.json"), "utf8"));
    expect(updatedPkg.overrides).toBeUndefined();
    expect(updatedPkg.dependencies["@jashyng/hiweb-suite"]).toBe("file:./vendor/hiweb/jashyng-hiweb-suite-0.0.1.tgz");
    expect(updatedPkg.devDependencies["@jashyng/hiweb-tooling"]).toBe(
      "file:./vendor/hiweb/jashyng-hiweb-tooling-0.0.1.tgz",
    );

    // pnpm-workspace.yaml 保留原有配置与非 hiweb overrides
    const workspaceYaml = readFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "utf8");
    expect(workspaceYaml).toContain("saveExact: true");
    expect(workspaceYaml).toContain("minimumReleaseAge: 1440");
    expect(workspaceYaml).toContain('"@swc/core": false');
    expect(workspaceYaml).toContain('react: "19.3.1"');
    expect(workspaceYaml).not.toContain("@jashyng/hiweb-contract");

    // 写入合法 pnpm-lock.yaml 后 verify 通过
    writeFakePnpmLock(consumerDir, {
      "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz",
      "@jashyng/hiweb-store": "jashyng-hiweb-store-0.0.1.tgz",
      "@jashyng/hiweb-suite": "jashyng-hiweb-suite-0.0.1.tgz",
      "@jashyng/hiweb-tooling": "jashyng-hiweb-tooling-0.0.1.tgz",
    });

    const verified = verifyHiweb({ rootDir: consumerDir, hiwebDir });
    expect(verified.commitSha).toBe(commitSha);
  });

  it("--verify 阻断 guard 副本分叉、残余 package-lock.json、tgz 篡改与非法 tarball 命名", () => {
    const baseDir = makeTempDir("hiweb-guard-verify-");
    const { hiwebDir } = createFakeHiwebFixture(baseDir);
    const consumerDir = path.join(baseDir, "AppConsumer");
    mkdirSync(consumerDir, { recursive: true });
    writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify({
        name: "app-consumer",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "utf8",
    );
    writeFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "saveExact: true\n", "utf8");
    syncHiweb({ rootDir: consumerDir, hiwebDir });
    writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });

    // 1. guard 副本被篡改 -> 阻断
    const consumerGuard = path.join(consumerDir, "scripts/hiweb-guard.mjs");
    const originalGuard = readFileSync(consumerGuard, "utf8");
    writeFileSync(consumerGuard, `${originalGuard}\n// drifted\n`, "utf8");
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/一致|同步/);
    writeFileSync(consumerGuard, originalGuard, "utf8");

    // 2. 残余 package-lock.json -> 阻断
    writeFileSync(path.join(consumerDir, "package-lock.json"), "{}", "utf8");
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/package-lock\.json/);
    rmSync(path.join(consumerDir, "package-lock.json"));

    // 3. tgz 篡改 -> 阻断
    const tgzPath = path.join(consumerDir, "vendor/hiweb/jashyng-hiweb-base-0.0.1.tgz");
    const origTgz = readFileSync(tgzPath);
    writeFileSync(tgzPath, "tampered", "utf8");
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/SHA-256/);
    writeFileSync(tgzPath, origTgz);

    // 4. 非规范 tarball 命名 -> 阻断
    const lockPath = path.join(consumerDir, "hiweb.lock.json");
    const origLock = readFileSync(lockPath, "utf8");
    const badTarballLock = JSON.parse(origLock);
    badTarballLock.packages["@jashyng/hiweb-base"].tarball = "wrong-hiweb-base-0.0.1.tgz";
    writeFileSync(lockPath, JSON.stringify(badTarballLock, null, 2), "utf8");
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/jashyng-hiweb-base-0\.0\.1\.tgz/);
    writeFileSync(lockPath, origLock, "utf8");

    // 5. 移除同级 HiWeb 后单仓离线 verify 通过
    rmSync(hiwebDir, { recursive: true, force: true });
    expect(verifyHiweb({ rootDir: consumerDir, hiwebDir }).commitSha).toBeTruthy();
  });

  it("无同级 HiWeb 且启用 requireRemote 时，远端分支头包含锁定 SHA 则离线校验通过", () => {
    const baseDir = makeTempDir("hiweb-guard-remote-ok-");
    const { consumerDir, missingHiwebDir, commitSha } = createOfflineConsumerFixture(baseDir);
    let receivedArgs = null;

    const verified = verifyHiweb({
      rootDir: consumerDir,
      hiwebDir: missingHiwebDir,
      requireRemote: true,
      lsRemote: (rootDir, repository) => {
        receivedArgs = [rootDir, repository];
        return `${"b".repeat(40)}\trefs/heads/main\n${commitSha}\trefs/heads/dev\n`;
      },
    });

    expect(receivedArgs).toEqual([consumerDir, "https://github.com/jashyng/HiWeb.git"]);
    expect(verified.commitSha).toBe(commitSha);
  });

  it("无同级 HiWeb 且启用 requireRemote 时，远端不可达则抛出连接错误", () => {
    const baseDir = makeTempDir("hiweb-guard-remote-err-");
    const { consumerDir, missingHiwebDir } = createOfflineConsumerFixture(baseDir);

    expect(() =>
      verifyHiweb({
        rootDir: consumerDir,
        hiwebDir: missingHiwebDir,
        requireRemote: true,
        lsRemote: () => {
          throw new Error("network unreachable");
        },
      }),
    ).toThrow(/无法连接远端仓库 https:\/\/github\.com\/jashyng\/HiWeb\.git：network unreachable/);
  });

  it("无同级 HiWeb 且启用 requireRemote 时，远端分支头不包含锁定 SHA 则抛错", () => {
    const baseDir = makeTempDir("hiweb-guard-remote-miss-");
    const { consumerDir, missingHiwebDir, commitSha } = createOfflineConsumerFixture(baseDir);

    expect(() =>
      verifyHiweb({
        rootDir: consumerDir,
        hiwebDir: missingHiwebDir,
        requireRemote: true,
        lsRemote: () => `${"b".repeat(40)}\trefs/heads/dev\n${"c".repeat(40)}\trefs/heads/main\n`,
      }),
    ).toThrow(new RegExp(`远端 dev/main 最新头不包含锁定 SHA ${commitSha}`));
  });

  it("拒绝带 v 前缀或预发布后缀的非法包版本（v0.1.0 / 0.1.0-alpha.1）", () => {
    for (const invalidVersion of ["v0.1.0", "0.1.0-alpha.1"]) {
      const baseDir = makeTempDir("hiweb-guard-semver-");
      const { hiwebDir } = createFakeHiwebFixture(baseDir);
      const consumerDir = path.join(baseDir, "AppConsumer");
      mkdirSync(consumerDir, { recursive: true });
      writeFileSync(
        path.join(consumerDir, "package.json"),
        JSON.stringify({
          name: "app-consumer",
          private: true,
          dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
        }),
        "utf8",
      );
      writeFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "saveExact: true\n", "utf8");
      syncHiweb({ rootDir: consumerDir, hiwebDir });
      writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });

      // 1. hiweb.lock.json 中含非法 version -> verifyHiweb 拒绝
      const lockPath = path.join(consumerDir, "hiweb.lock.json");
      const lock = JSON.parse(readFileSync(lockPath, "utf8"));
      const origLockText = readFileSync(lockPath, "utf8");
      lock.packages["@jashyng/hiweb-base"].version = invalidVersion;
      writeFileSync(lockPath, JSON.stringify(lock, null, 2), "utf8");
      expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/裸 x\.y\.z|version/i);
      writeFileSync(lockPath, origLockText, "utf8");

      // 2. manifest.json 中含非法 version -> syncHiweb 拒绝
      const manifestPath = path.join(hiwebDir, "artifacts/manifest.json");
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      manifest.packages["@jashyng/hiweb-base"].version = invalidVersion;
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
      git(hiwebDir, ["add", "artifacts/manifest.json"]);
      git(hiwebDir, ["commit", "-m", `invalid version ${invalidVersion}`]);
      expect(() => syncHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/裸 x\.y\.z|version/i);
    }
  });

  it("支持 .git linked worktree 自动回落解析主工作区同级 HiWeb 目录", () => {
    const baseDir = makeTempDir("hiweb-guard-wt-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);

    // 主工作区与一个嵌套在其它目录下的 linked worktree（直接父目录没有 HiWeb）
    const mainConsumer = path.join(baseDir, "MainConsumer");
    initGitRepo(mainConsumer, {
      "package.json": JSON.stringify({
        name: "main-consumer",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "pnpm-workspace.yaml": "saveExact: true\n",
    });

    const nestedParent = path.join(baseDir, "isolated-worktrees");
    mkdirSync(nestedParent, { recursive: true });
    const wtDir = path.join(nestedParent, "wt-feature");
    git(mainConsumer, ["worktree", "add", "-b", "feat/wt", wtDir]);

    // 未显式传 hiwebDir，从嵌套 worktree 应回落解析到 baseDir/HiWeb
    const resolved = resolveDefaultHiwebDir(wtDir);
    expect(realpathSync(resolved)).toBe(realpathSync(hiwebDir));

    const lock = syncHiweb({ rootDir: wtDir });
    expect(lock.commitSha).toBe(commitSha);
    writeFakePnpmLock(wtDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });
    expect(verifyHiweb({ rootDir: wtDir }).commitSha).toBe(commitSha);
  });

  it("支持多端单仓一级及深层子目录通过 Git 仓库根父目录定位同级 HiWeb", () => {
    const baseDir = makeTempDir("hiweb-guard-monorepo-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);

    const monorepoDir = path.join(baseDir, "Monorepo");
    initGitRepo(monorepoDir, {
      "console/package.json": JSON.stringify({
        name: "monorepo-console",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "console/pnpm-workspace.yaml": "saveExact: true\n",
      "apps/web/package.json": JSON.stringify({
        name: "monorepo-apps-web",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
    });

    const consoleDir = path.join(monorepoDir, "console");
    const deepWebDir = path.join(monorepoDir, "apps", "web");

    expect(realpathSync(resolveDefaultHiwebDir(consoleDir))).toBe(realpathSync(hiwebDir));
    expect(realpathSync(resolveDefaultHiwebDir(deepWebDir))).toBe(realpathSync(hiwebDir));

    const lock = syncHiweb({ rootDir: consoleDir });
    expect(lock.commitSha).toBe(commitSha);
    writeFakePnpmLock(consoleDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });
    expect(verifyHiweb({ rootDir: consoleDir }).commitSha).toBe(commitSha);

    // 验证 HIWEB_DIR 显式覆盖优先级高于 Git 根定位
    const overrideDir = path.join(baseDir, "CustomHiWeb");
    mkdirSync(overrideDir, { recursive: true });
    const prevEnv = process.env.HIWEB_DIR;
    process.env.HIWEB_DIR = "../../CustomHiWeb";
    try {
      expect(realpathSync(resolveDefaultHiwebDir(consoleDir))).toBe(realpathSync(overrideDir));
    } finally {
      if (prevEnv === undefined) delete process.env.HIWEB_DIR;
      else process.env.HIWEB_DIR = prevEnv;
    }
  });

  it("支持多端单仓 linked worktree 下子目录回落定位至主仓父目录的 HiWeb", () => {
    const baseDir = makeTempDir("hiweb-guard-mono-wt-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);

    const mainMonorepo = path.join(baseDir, "MainMonorepo");
    initGitRepo(mainMonorepo, {
      "console/package.json": JSON.stringify({
        name: "monorepo-console",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "console/pnpm-workspace.yaml": "saveExact: true\n",
    });

    const nestedParent = path.join(baseDir, "isolated-worktrees");
    mkdirSync(nestedParent, { recursive: true });
    const wtMonorepo = path.join(nestedParent, "wt-monorepo");
    git(mainMonorepo, ["worktree", "add", "-b", "feat/mono-wt", wtMonorepo]);

    const wtConsoleDir = path.join(wtMonorepo, "console");
    expect(realpathSync(resolveDefaultHiwebDir(wtConsoleDir))).toBe(realpathSync(hiwebDir));

    const lock = syncHiweb({ rootDir: wtConsoleDir });
    expect(lock.commitSha).toBe(commitSha);
    writeFakePnpmLock(wtConsoleDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });
    expect(verifyHiweb({ rootDir: wtConsoleDir }).commitSha).toBe(commitSha);
  });

  it("无同级 HiWeb 时按 Git 根父目录或直接同级路径回退并正常进入离线校验", () => {
    const baseDir = makeTempDir("hiweb-guard-fallback-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);

    const monorepoDir = path.join(baseDir, "Monorepo");
    initGitRepo(monorepoDir, {
      "console/package.json": JSON.stringify({
        name: "monorepo-console",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "console/pnpm-workspace.yaml": "saveExact: true\n",
    });

    const consoleDir = path.join(monorepoDir, "console");
    syncHiweb({ rootDir: consoleDir });
    writeFakePnpmLock(consoleDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });

    // 删除同级 HiWeb 模拟云端单仓 CI 环境
    rmSync(hiwebDir, { recursive: true, force: true });

    const resolvedMonoFallback = resolveDefaultHiwebDir(consoleDir);
    expect(resolvedMonoFallback).toBe(path.join(realpathSync(baseDir), "HiWeb"));
    expect(verifyHiweb({ rootDir: consoleDir }).commitSha).toBe(commitSha);

    // 无 .git 测试目录且无同级 HiWeb 时回退到 directSibling（../HiWeb）
    const nonGitDir = path.join(baseDir, "PlainConsumer");
    mkdirSync(nonGitDir, { recursive: true });
    expect(resolveDefaultHiwebDir(nonGitDir)).toBe(path.resolve(nonGitDir, "../HiWeb"));
  });

  it("在 node_modules 存在时放行正常 @jashyng 安装结构并拦截残留旧 scope 与空 scope 目录", () => {
    const baseDir = makeTempDir("hiweb-guard-nm-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);
    const consumerDir = path.join(baseDir, "AppConsumer");
    mkdirSync(consumerDir, { recursive: true });
    writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify({
        name: "app-consumer",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "utf8",
    );
    writeFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "saveExact: true\n", "utf8");
    syncHiweb({ rootDir: consumerDir, hiwebDir });
    writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });

    // ① 正常 node_modules 目录（含 @jashyng 软链接、非空无关 scope 与其他 @*/非-hiweb-* 包）应通过
    const storeBaseDir = path.join(
      consumerDir,
      "node_modules/.pnpm/@jashyng+hiweb-base@0.0.1/node_modules/@jashyng/hiweb-base",
    );
    mkdirSync(storeBaseDir, { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/@jashyng"), { recursive: true });
    symlinkSync(storeBaseDir, path.join(consumerDir, "node_modules/@jashyng/hiweb-base"), "dir");
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@jashyng"), { recursive: true });
    symlinkSync(storeBaseDir, path.join(consumerDir, "node_modules/.pnpm/node_modules/@jashyng/hiweb-base"), "dir");
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@types/node"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/@legacy/other-pkg"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/@other+react@19.3.1"), { recursive: true });

    expect(verifyHiweb({ rootDir: consumerDir, hiwebDir }).commitSha).toBe(commitSha);

    // ② 拦截 node_modules/@legacy/hiweb-base 与 .pnpm/node_modules/@legacy/hiweb-base（含软链接）
    const topLegacyHiweb = path.join(consumerDir, "node_modules/@legacy/hiweb-base");
    mkdirSync(topLegacyHiweb, { recursive: true });
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/node_modules\/@legacy\/hiweb-base/);
    rmSync(topLegacyHiweb, { recursive: true, force: true });

    const topLegacySymlink = path.join(consumerDir, "node_modules/@legacy/hiweb-core");
    symlinkSync("missing-target", topLegacySymlink, "dir");
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(/node_modules\/@legacy\/hiweb-core/);
    rmSync(topLegacySymlink, { recursive: true, force: true });

    const pnpmLegacyHiweb = path.join(consumerDir, "node_modules/.pnpm/node_modules/@legacy/hiweb-base");
    mkdirSync(pnpmLegacyHiweb, { recursive: true });
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(
      /node_modules\/\.pnpm\/node_modules\/@legacy\/hiweb-base/,
    );
    rmSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@legacy"), { recursive: true, force: true });

    // ③ 拦截 .pnpm/@legacy+hiweb-base@0.0.1 顶层残留目录
    const pnpmTopLegacy = path.join(consumerDir, "node_modules/.pnpm/@legacy+hiweb-base@0.0.1");
    mkdirSync(pnpmTopLegacy, { recursive: true });
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(
      /node_modules\/\.pnpm\/@legacy\+hiweb-base@0\.0\.1/,
    );
    rmSync(pnpmTopLegacy, { recursive: true, force: true });

    // ④ 拦截 .pnpm/node_modules/@stale-scope 空残余目录并提示删除 node_modules 重跑 pnpm install --frozen-lockfile
    const staleEmptyScope = path.join(consumerDir, "node_modules/.pnpm/node_modules/@stale-scope");
    mkdirSync(staleEmptyScope, { recursive: true });
    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir })).toThrow(
      /node_modules.*pnpm install --frozen-lockfile/,
    );
  });

  it("syncHiweb 自动清理 @jashyng 缓存及 .pnpm/node_modules 下空 scope 与非 @jashyng 的 hiweb-* 目录", () => {
    const baseDir = makeTempDir("hiweb-guard-sync-clean-");
    const { hiwebDir, commitSha } = createFakeHiwebFixture(baseDir);
    const consumerDir = path.join(baseDir, "AppConsumer");
    mkdirSync(consumerDir, { recursive: true });
    writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify({
        name: "app-consumer",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "utf8",
    );
    writeFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "saveExact: true\n", "utf8");

    mkdirSync(path.join(consumerDir, "node_modules/@jashyng/hiweb-base"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/@legacy/hiweb-base"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@stale-scope"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@legacy/hiweb-base"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@mixed/hiweb-core"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@mixed/unrelated-pkg"), { recursive: true });
    mkdirSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@types/node"), { recursive: true });

    const lock = syncHiweb({ rootDir: consumerDir, hiwebDir });
    expect(lock.commitSha).toBe(commitSha);

    expect(existsSync(path.join(consumerDir, "node_modules/@jashyng"))).toBe(false);
    expect(existsSync(path.join(consumerDir, "node_modules/@legacy"))).toBe(false);
    expect(existsSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@stale-scope"))).toBe(false);
    expect(existsSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@legacy"))).toBe(false);
    expect(existsSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@mixed/hiweb-core"))).toBe(false);
    expect(existsSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@mixed/unrelated-pkg"))).toBe(true);
    expect(existsSync(path.join(consumerDir, "node_modules/.pnpm/node_modules/@types/node"))).toBe(true);

    writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });
    expect(verifyHiweb({ rootDir: consumerDir, hiwebDir }).commitSha).toBe(commitSha);
  });

  it("同级 HiWeb 启用 requireRemote 时区分 fetch 网络失败与 origin/dev 未包含锁定 SHA", () => {
    const baseDir = makeTempDir("hiweb-guard-sibling-remote-split-");
    const { hiwebDir, commitSha: firstSha } = createFakeHiwebFixture(baseDir);

    // 推进一个新提交并让 origin/dev 停留在旧提交 firstSha，模拟本地已提交但尚未推送 origin/dev
    writeFileSync(path.join(hiwebDir, "README.md"), "# temp\n", "utf8");
    git(hiwebDir, ["add", "README.md"]);
    git(hiwebDir, ["commit", "-m", "chore: advance local dev"]);
    const latestSha = git(hiwebDir, ["rev-parse", "HEAD"]);
    git(hiwebDir, ["update-ref", "refs/remotes/origin/dev", firstSha]);

    const consumerDir = path.join(baseDir, "AppConsumer");
    mkdirSync(consumerDir, { recursive: true });
    writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify({
        name: "app-consumer",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "utf8",
    );
    writeFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "saveExact: true\n", "utf8");
    syncHiweb({ rootDir: consumerDir, hiwebDir });
    writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });

    // 1. fetchRemote 抛错 -> 报“无法拉取 HiWeb 远端引用”，不误报为未到达 origin/dev
    expect(() =>
      verifyHiweb({
        rootDir: consumerDir,
        hiwebDir,
        requireRemote: true,
        fetchRemote: () => {
          throw new Error("ssh handshake timed out");
        },
      }),
    ).toThrow(/无法拉取 HiWeb 远端引用.*ssh handshake timed out/);

    // 2. fetchRemote 成功但 origin/dev 停留在旧提交 -> 报“尚未到达 HiWeb 的 origin/dev”
    expect(() =>
      verifyHiweb({
        rootDir: consumerDir,
        hiwebDir,
        requireRemote: true,
        fetchRemote: () => {},
      }),
    ).toThrow(new RegExp(`版本锁 commitSha ${latestSha} 尚未到达 HiWeb 的 origin/dev`));

    // 3. skipRemoteFetch: true 跳过 fetchRemote，但仍强制执行 merge-base 祖先校验
    let fetchCalls = 0;
    expect(() =>
      verifyHiweb({
        rootDir: consumerDir,
        hiwebDir,
        requireRemote: true,
        skipRemoteFetch: true,
        fetchRemote: () => {
          fetchCalls += 1;
        },
      }),
    ).toThrow(/尚未到达 HiWeb 的 origin\/dev/);
    expect(fetchCalls).toBe(0);

    // 4. 更新 refs/remotes/origin/dev 至 latestSha 后，skipRemoteFetch: true 通过且仍不重复 fetch
    git(hiwebDir, ["update-ref", "refs/remotes/origin/dev", latestSha]);
    const verified = verifyHiweb({
      rootDir: consumerDir,
      hiwebDir,
      requireRemote: true,
      skipRemoteFetch: true,
      fetchRemote: () => {
        fetchCalls += 1;
      },
    });
    expect(verified.commitSha).toBe(latestSha);
    expect(fetchCalls).toBe(0);
  });

  it("拒绝在未联合 --verify --require-remote 时使用 skipRemoteFetch / --skip-remote-fetch", () => {
    const baseDir = makeTempDir("hiweb-guard-skip-fetch-arg-");
    const { hiwebDir } = createFakeHiwebFixture(baseDir);
    const consumerDir = path.join(baseDir, "AppConsumer");
    mkdirSync(consumerDir, { recursive: true });
    writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify({
        name: "app-consumer",
        private: true,
        dependencies: { "@jashyng/hiweb-base": "file:./vendor/hiweb/old.tgz" },
      }),
      "utf8",
    );
    writeFileSync(path.join(consumerDir, "pnpm-workspace.yaml"), "saveExact: true\n", "utf8");
    syncHiweb({ rootDir: consumerDir, hiwebDir });
    writeFakePnpmLock(consumerDir, { "@jashyng/hiweb-base": "jashyng-hiweb-base-0.0.1.tgz" });

    expect(() => verifyHiweb({ rootDir: consumerDir, hiwebDir, skipRemoteFetch: true })).toThrow(
      /skipRemoteFetch 仅适用于 requireRemote/,
    );

    const guardScriptPath = path.resolve(import.meta.dirname, "hiweb-guard.mjs");
    for (const cliArgs of [
      ["--verify", "--skip-remote-fetch"],
      ["--sync", "--skip-remote-fetch"],
    ]) {
      let caught = null;
      try {
        execFileSync(process.execPath, [guardScriptPath, ...cliArgs], {
          cwd: consumerDir,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeTruthy();
      const stderr = caught && typeof caught === "object" && "stderr" in caught ? String(caught.stderr) : "";
      expect(stderr).toMatch(/--skip-remote-fetch 仅适用于 --verify --require-remote/);
    }
  });
});
