import { expect, it } from "vitest";

import { planFrontmatterListPropertyReorder } from "../src/core/frontmatter";

it("reorders a long block list without rewriting unrelated text", () => {
  const size = 30_000;
  const items = Array.from({ length: size }, (_, index) => `  - Reader's note ${index}`);
  const note = (lines: string[]) => [
    "---", "titles: # curated", ...lines, "owner: retain", "---", "Unsaved body 📝", "",
  ].join("\r\n");
  const source = note(items);
  const expected = note([...items.slice(1), items[0]]);
  const samples: number[] = [];
  for (let run = 0; run < 6; run += 1) {
    const start = performance.now();
    const result = planFrontmatterListPropertyReorder(source, {
      propertyKey: "titles", sourceIndex: 0, targetSlot: size,
      normalizeAsTextList: true, writebackFormat: "preserve",
    });
    const duration = performance.now() - start;
    expect(result?.content).toBe(expected);
    expect(result?.changes).toHaveLength(1);
    if (run > 0) samples.push(duration);
  }
  const median = samples.sort((left, right) => left - right)[2];
  console.info(`Reorder ${size} block items in ${source.length} characters: median=${median.toFixed(2)}ms`);
  expect(median).toBeLessThan(200);
});
