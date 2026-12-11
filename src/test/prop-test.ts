import { createPropTest } from "@anomaly/tear/pbt";
import { it } from "vite-plus/test";

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

export const propTest = createPropTest(
  () => it,
  (name) => `vp test -t ${shellQuote(`${escapeRegExp(name)}$`)}`,
);
