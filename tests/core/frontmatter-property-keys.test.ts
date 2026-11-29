import { describe, expect, it } from "vitest";
import { parseDocument } from "yaml";

import {
  diagnoseFrontmatterReorder,
  getFrontmatterListPropertyValues,
  moveFrontmatterListPropertyValue,
  reorderFrontmatterListProperty,
} from "../../src/core/frontmatter";

const unicodeKeys = [
  "tags\u00a0",
  "\u00a0tags",
  "tags\u3000",
  "\u3000tags",
  "a:\u00a0b",
  "a:\u3000b",
];

function readYaml(content: string) {
  const closingIndex = content.indexOf("\n---\n", 4);
  expect(closingIndex).toBeGreaterThan(4);
  const document = parseDocument(content.slice(4, closingIndex));
  expect(document.errors).toEqual([]);
  return document.toJS() as Record<string, unknown>;
}

describe.each(["plain", "quoted"])("%s YAML property key identity", (style) => {
  it.each(["tags", "status[en]", "phase:{draft}", ...unicodeKeys])("reorders the exact key %j", (key) => {
    const keyText = style === "quoted" ? JSON.stringify(key) : key;
    const input = `---\n${keyText}: [alpha, beta]\nunrelated: retained\n---\nBody\n`;
    expect(readYaml(input)).toEqual({ [key]: ["alpha", "beta"], unrelated: "retained" });
    expect(getFrontmatterListPropertyValues(input, key)).toEqual(["alpha", "beta"]);
    expect(diagnoseFrontmatterReorder(input, key)).toBe("ok");

    const output = reorderFrontmatterListProperty(input, {
      propertyKey: key,
      sourceIndex: 0,
      targetSlot: 2,
      writebackFormat: "preserve",
      normalizeAsTextList: true,
    });

    expect(output).toBe(`---\n${keyText}: [beta, alpha]\nunrelated: retained\n---\nBody\n`);
    expect(readYaml(output ?? "")).toEqual({
      [key]: ["beta", "alpha"],
      unrelated: "retained",
    });
  });
});

describe("YAML property key separation", () => {
  it.each(["status[en]", "phase:{draft}"])("reorders a list after an unquoted %j key", (key) => {
    const input = `---\n${key}: active\nitems: [first, last]\n---\nBody\n`;
    expect(readYaml(input)).toEqual({ [key]: "active", items: ["first", "last"] });
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: "items", sourceIndex: 1, targetSlot: 0, writebackFormat: "preserve",
    })).toBe(input.replace("[first, last]", "[last, first]"));
  });

  it.each(["tags", "'tags'", '"tags"'])("rejects a missing block mapping separator after %s", (keyText) => {
    const input = `---\n${keyText}:[alpha, beta]\n---\nBody\n`;
    expect(getFrontmatterListPropertyValues(input, "tags")).toBeNull();
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: "tags", sourceIndex: 0, targetSlot: 2, writebackFormat: "preserve",
    })).toBeNull();
  });

  it.each(["&ref tags", "!!str tags", "? tags", "- next"])("keeps quoted literal %s editable beside an anchored value", (key) => {
    const input = `---\nother: &ref untouched\n"${key}": [alpha, beta]\n---\nBody\n`;
    expect(readYaml(input)).toEqual({ other: "untouched", [key]: ["alpha", "beta"] });
    expect(getFrontmatterListPropertyValues(input, key)).toEqual(["alpha", "beta"]);
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: key, sourceIndex: 1, targetSlot: 0, writebackFormat: "preserve",
    })).toBe(input.replace("[alpha, beta]", "[beta, alpha]"));
  });

  it("does not claim a mapping inside an unindented sequence item as a top-level key", () => {
    const input = "---\nparent:\n- next: [alpha, beta]\n---\nBody\n";
    expect(readYaml(input)).toEqual({ parent: [{ next: ["alpha", "beta"] }] });
    expect(getFrontmatterListPropertyValues(input, "- next")).toBeNull();
  });

  it.each(["&ref tags", "!!str tags"])("rejects a duplicate key obscured by %s", (decorated) => {
    const input = `---\ntags: [first, second]\n${decorated}: [other]\n---\nBody\n`;
    const parsed = parseDocument(input.slice(4, input.indexOf("\n---\n", 4)));
    expect(parsed.errors.map((error) => error.code)).toContain("DUPLICATE_KEY");
    expect(getFrontmatterListPropertyValues(input, "tags")).toBeNull();
  });

  it("keeps quoted literal keys and nearby lists editable beside an implicit numeric key", () => {
    const input = '---\nitems:\n  - first\n  - last\n01: [owned, elsewhere]\n"01": [alpha, beta]\n---\nBody\n';
    expect(readYaml(input)).toEqual({ items: ["first", "last"], "1": ["owned", "elsewhere"], "01": ["alpha", "beta"] });
    expect(getFrontmatterListPropertyValues(input, "1")).toBeNull();
    expect(getFrontmatterListPropertyValues(input, "01")).toEqual(["alpha", "beta"]);
    expect(getFrontmatterListPropertyValues(input, "items")).toEqual(["first", "last"]);
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: "01", sourceIndex: 1, targetSlot: 0, writebackFormat: "preserve",
    })).toBe(input.replace("[alpha, beta]", "[beta, alpha]"));
  });

  it("does not write a string key whose host name is also resolved from an implicit key", () => {
    const input = '---\n"1": [alpha, beta]\n01: [owned, elsewhere]\n---\nBody\n';
    expect(getFrontmatterListPropertyValues(input, "1")).toBeNull();
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: "1", sourceIndex: 1, targetSlot: 0, writebackFormat: "preserve",
    })).toBeNull();
  });

  it.each(["tags  ", "tags\t"])("preserves ASCII separator spacing in %j", (keyText) => {
    const input = `---\n${keyText}: [alpha, beta]\n---\nBody\n`;
    expect(readYaml(input)).toEqual({ tags: ["alpha", "beta"] });
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: "tags",
      sourceIndex: 0,
      targetSlot: 2,
      writebackFormat: "preserve",
      normalizeAsTextList: true,
    })).toBe(`---\n${keyText}: [beta, alpha]\n---\nBody\n`);
  });

  it.each(["status[en]", ...unicodeKeys])("rejects a quoted duplicate of the exact key %j", (key) => {
    const input = `---\n${key}: [alpha, beta]\n${JSON.stringify(key)}: [gamma]\n---\nBody\n`;
    expect(getFrontmatterListPropertyValues(input, key)).toBeNull();
    expect(diagnoseFrontmatterReorder(input, key)).toBe("unsupported_property");
    expect(reorderFrontmatterListProperty(input, {
      propertyKey: key,
      sourceIndex: 0,
      targetSlot: 2,
      writebackFormat: "preserve",
      normalizeAsTextList: true,
    })).toBeNull();
  });

  it.each([
    ["tags\u00a0", "\u3000tags"],
    ["\u3000tags", "tags\u00a0"],
  ])("moves from %j to %j without touching the ordinary tags key", (sourceKey, targetKey) => {
    const input = [
      "---",
      "tags: [untouched]",
      `${sourceKey}: [alpha, beta]`,
      `${targetKey}:`,
      "  - gamma",
      "---",
      "Body",
      "",
    ].join("\n");

    const output = moveFrontmatterListPropertyValue(input, {
      sourcePropertyKey: sourceKey,
      targetPropertyKey: targetKey,
      sourceIndex: 0,
      targetSlot: 1,
      writebackFormat: "preserve",
      normalizeAsTextList: true,
    });

    expect(output).toBe([
      "---",
      "tags: [untouched]",
      `${sourceKey}: [beta]`,
      `${targetKey}:`,
      "  - gamma",
      "  - alpha",
      "---",
      "Body",
      "",
    ].join("\n"));
    expect(readYaml(output ?? "")).toEqual({
      tags: ["untouched"],
      [sourceKey]: ["beta"],
      [targetKey]: ["gamma", "alpha"],
    });
  });
});
