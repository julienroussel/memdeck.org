/// <reference types="node" />
// `tla` passes a model that exports no invariant, since it then checks nothing.
import { readFileSync } from "node:fs";
import { compile, parseConfig } from "tla";

const models = await Promise.all(
  process.argv.slice(2).map(async (fileName) => {
    const spec = await compile({
      fileName,
      source: readFileSync(fileName, "utf-8"),
    });
    return { fileName, invariants: parseConfig(spec.config).invariants };
  })
);

const unchecked = models.filter((m) => m.invariants.length === 0);
if (unchecked.length > 0) {
  process.stderr.write(
    `No invariant exported, so nothing is checked: ${unchecked.map((m) => m.fileName).join(", ")}\n`
  );
  process.exit(1);
}
