import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTranslation } from "../../src/shared/i18n";
import { SUPPORTED_LOCALES } from "../../src/shared/locale-catalog";

// @ts-expect-error The README checker is an executable JavaScript module.
import { checkReadmeI18n } from "../../scripts/check-readme-i18n.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const temporaryDirectories: string[] = [];
let fixtureRoot = "";

beforeEach(async () => {
  fixtureRoot = await mkdtemp(path.join(tmpdir(), "property-order-readme-"));
  temporaryDirectories.push(fixtureRoot);
  await Promise.all([
    cp(path.join(projectRoot, "README.md"), path.join(fixtureRoot, "README.md")),
    cp(path.join(projectRoot, "manifest.json"), path.join(fixtureRoot, "manifest.json")),
    cp(path.join(projectRoot, "LICENSE"), path.join(fixtureRoot, "LICENSE")),
    cp(path.join(projectRoot, "CHANGELOG.md"), path.join(fixtureRoot, "CHANGELOG.md")),
    cp(path.join(projectRoot, "CONTRIBUTING.md"), path.join(fixtureRoot, "CONTRIBUTING.md")),
    cp(path.join(projectRoot, "SECURITY.md"), path.join(fixtureRoot, "SECURITY.md")),
    cp(path.join(projectRoot, "docs"), path.join(fixtureRoot, "docs"), { recursive: true }),
  ]);
});

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true }),
    ),
  );
});

describe("README marketplace link contract", () => {
  it("accepts the synchronized repository READMEs", () => {
    expect(checkReadmeI18n(fixtureRoot)).toEqual([]);
  });

  it("uses the live labels for the in-app guide and issue link in every language", async () => {
    for (const { id } of SUPPORTED_LOCALES) {
      const guide = id === "en" ? "README.md" : `docs/i18n/README.${id}.md`;
      const markdown = await readFile(path.join(fixtureRoot, guide), "utf8");
      const lines = markdown.split("\n");
      const support = lines.find((line) => line.includes("**" + getTranslation(id, "settings.support.name") + "**"));
      for (const key of ["settings.tab.general", "settings.support.guide", "settings.support.issue"] as const) {
        expect(support, guide).toContain("**" + getTranslation(id, key) + "**");
      }
    }
  });

  it("keeps wildcard previews and the post-save refresh action discoverable in every guide", async () => {
    for (const { id } of SUPPORTED_LOCALES) {
      const guide = id === "en" ? "README.md" : `docs/i18n/README.${id}.md`;
      const markdown = await readFile(path.join(fixtureRoot, guide), "utf8");
      const example = markdown.split("\n\n").find((paragraph) => paragraph.includes("`TQ_owner`"));
      expect(example, guide).toContain("`TQ_*`");
      expect(example, guide).toContain(getTranslation(id, "settings.keyOrder.ruleDiagnostic.name"));
      expect(markdown, guide).toContain(getTranslation(id, "notice.propertiesRefreshAction"));
    }
  });

  it.each(["vi-VN", "ar"])("rejects supported UI language %s without its complete README", async (locale) => {
    await rm(path.join(fixtureRoot, `docs/i18n/README.${locale}.md`));

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      `Missing README file: docs/i18n/README.${locale}.md`,
    );
  });

  it("rejects incomplete language navigation in another translation", async () => {
    await replaceInReadme(
      "docs/i18n/README.ja-JP.md",
      " · [Tiếng Việt](README.vi-VN.md)",
      "",
    );

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.ja-JP.md must place its canonical language navigation after the title",
    );
  });

  it("rejects a translated README missing an installation section", async () => {
    await replaceInReadme("docs/i18n/README.de-DE.md", "## Installation\n", "");

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.de-DE.md must use the configured H2 section order",
    );
  });

  it("rejects a repository-relative target in the English marketplace README", async () => {
    await replaceInReadme(
      "README.md",
      "[English](https://github.com/ZHYX91/obsidian-property-order/blob/main/README.md)",
      "[English](README.md)",
    );

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "README.md must use a canonical absolute GitHub target for repository content: README.md",
    );
  });

  it("rejects an absolute repository target in a translated README", async () => {
    await replaceInReadme(
      "docs/i18n/README.zh-CN.md",
      "[English](../../README.md)",
      "[English](https://github.com/ZHYX91/obsidian-property-order/blob/main/README.md)",
    );

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.zh-CN.md must use a relative target for repository content: https://github.com/ZHYX91/obsidian-property-order/blob/main/README.md",
    );
  });

  it("rejects a missing translated image target", async () => {
    await replaceInReadme(
      "docs/i18n/README.zh-CN.md",
      "../assets/property-order-cross-property-drag.gif",
      "../assets/missing-demo.gif",
    );

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.zh-CN.md contains a missing relative target: ../assets/missing-demo.gif",
    );
  });

  it("requires examples showing YAML scalar type changes", async () => {
    await replaceInReadme("docs/i18n/README.zh-CN.md", "`\"true\"`", "`true`");
    expect(checkReadmeI18n(fixtureRoot)).toContain(
      'docs/i18n/README.zh-CN.md is missing YAML type-change example: `"true"`',
    );
  });

  it("guards the mobile host-menu fallback explanation", async () => {
    await replaceInReadme(
      "docs/i18n/README.de-DE.md",
      "Wert weiterhin wie gewohnt bearbeiten",
      "anderes mobiles Menü",
    );
    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.de-DE.md is missing current drag safety explanation: Wert weiterhin wie gewohnt bearbeiten",
    );
  });

  it("guards the list-format loss warning beside settings", async () => {
    await replaceInReadme(
      "docs/i18n/README.fr-FR.md",
      "perdre les commentaires ou lignes vides",
      "changer certains détails",
    );
    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.fr-FR.md is missing current drag safety explanation: perdre les commentaires ou lignes vides",
    );
  });

  it("rejects a localized README that drops a current feature concept", async () => {
    await replaceAllInReadme(
      "docs/i18n/README.zh-CN.md",
      "属性类型分组",
      "类型分类",
    );

    expect(checkReadmeI18n(fixtureRoot)).toContain(
      "docs/i18n/README.zh-CN.md is missing required README semantic phrase: 属性类型分组",
    );
  });
});

async function replaceInReadme(filePath: string, search: string, replacement: string) {
  const absolutePath = path.join(fixtureRoot, filePath);
  const source = await readFile(absolutePath, "utf8");
  expect(source).toContain(search);
  await writeFile(absolutePath, source.replace(search, replacement));
}

async function replaceAllInReadme(filePath: string, search: string, replacement: string) {
  const absolutePath = path.join(fixtureRoot, filePath);
  const source = await readFile(absolutePath, "utf8");
  expect(source).toContain(search);
  await writeFile(absolutePath, source.split(search).join(replacement));
}
