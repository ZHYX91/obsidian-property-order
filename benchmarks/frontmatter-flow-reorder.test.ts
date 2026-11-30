import { expect, it } from "vitest";

import { planFrontmatterListPropertyReorder } from "../src/core/frontmatter";

it("reorders a long flow list with apostrophes while preserving the draft", () => {
  const values = Array.from({ length: 4_000 }, (_, index) => `Reader's note ${index}`);
  const note = (items: string[]) => `---\ntitles: [${items.join(", ")}] # curated\n---\nWorking draft\n`;
  const source = note(values);
  const expected = note([...values.slice(1), values[0]]);
  const samples: number[] = [];
  for (let run = 0; run < 6; run += 1) {
    const start = performance.now();
    const result = planFrontmatterListPropertyReorder(source, {
      propertyKey: "titles", sourceIndex: 0, targetSlot: values.length,
      normalizeAsTextList: true, writebackFormat: "preserve",
    });
    const duration = performance.now() - start;
    expect(result?.content).toBe(expected);
    if (run > 0) samples.push(duration);
  }
  const median = samples.sort((left, right) => left - right)[2];
  console.info(`Reorder ${values.length} flow items in ${source.length} characters: median=${median.toFixed(2)}ms`);
  expect(median).toBeLessThan(150);
});
