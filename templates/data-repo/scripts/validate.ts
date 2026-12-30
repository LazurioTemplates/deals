// Validator of the Deals data repository, run by repository-db before every
// publish (`validate` in repository-db.yaml) and by CI.
//
// Every document `data/<collection>/<id>.yaml` is checked against
// `schemas/<collection>.schema.json`, which the Deals App generates from its
// Zod schemas: the envelope (`schemaVersion`, `id`, `record`) and the record.
// It has no dependencies (Bun parses the YAML), never leaves this checkout and
// refuses symbolic links. Rules across records (a deal names a company and a
// stage that exist, a won deal has a value) are checked by the App, before it
// publishes and in `bun run validate:db`.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Schema = {
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  pattern?: string;
  format?: string;
  "x-calendar-day"?: boolean;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  multipleOf?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  propertyNames?: Schema;
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
};

/**
 * Whether `YYYY-MM-DD` at the start of a value names a day of the calendar,
 * as the App's `isCalendarDate` checks it: `2027-02-31` does not.
 */
export function isCalendarDate(value: string): boolean {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

/** The subset of JSON Schema 2020-12 that the generated schemas use. */
export function check(schema: Schema, value: unknown, at = ""): string[] {
  const here = at || "(record)";
  if (schema.anyOf || schema.oneOf) {
    const options = schema.anyOf ?? schema.oneOf ?? [];
    const passing = options.filter((option) => check(option, value, at).length === 0).length;
    if (schema.oneOf ? passing !== 1 : passing === 0) {
      return [`${here}: matches none of the allowed shapes`];
    }
    return [];
  }
  const errors: string[] = [];
  for (const part of schema.allOf ?? []) errors.push(...check(part, value, at));
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = typeOf(value);
    const ok = types.includes(actual) || (actual === "integer" && types.includes("number"));
    if (!ok) return [...errors, `${here}: expected ${types.join(" or ")}, got ${actual}`];
  }
  if ("const" in schema && value !== schema.const) {
    errors.push(`${here}: must be ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${here}: must be one of ${schema.enum.join(", ")}`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${here}: must not be empty`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${here}: must be at most ${schema.maxLength} characters`);
    }
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) {
      errors.push(`${here}: does not match ${schema.pattern}`);
    }
    const calendar =
      schema.format === "date" || schema.format === "date-time" || schema["x-calendar-day"];
    if (calendar && !isCalendarDate(value)) {
      errors.push(`${here}: is not a day of the calendar`);
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${here}: must be at least ${schema.minimum}`);
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      errors.push(`${here}: must be more than ${schema.exclusiveMinimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${here}: must be at most ${schema.maximum}`);
    }
    if (schema.multipleOf !== undefined) {
      // 10000.005 / 0.001 is not whole in floating point, and is off by more the
      // larger it is; the tolerance grows with it, as in the App's schemas (Zod).
      const ratio = value / schema.multipleOf;
      const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
      if (Math.abs(ratio - Math.round(ratio)) >= tolerance) {
        errors.push(`${here}: must be a multiple of ${schema.multipleOf}`);
      }
    }
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${here}: needs at least ${schema.minItems} item(s)`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${here}: has at most ${schema.maxItems} item(s)`);
    }
    if (schema.items) {
      value.forEach((item, index) => {
        errors.push(...check(schema.items as Schema, item, `${at}/${index}`));
      });
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in record)) errors.push(`${at}/${key}: is required`);
    }
    for (const [key, item] of Object.entries(record)) {
      if (schema.propertyNames && check(schema.propertyNames, key).length > 0) {
        errors.push(`${at}/${key}: is not an allowed name`);
        continue;
      }
      const property = schema.properties?.[key];
      if (property) errors.push(...check(property, item, `${at}/${key}`));
      else if (schema.additionalProperties === false) errors.push(`${at}/${key}: is not allowed`);
      else if (typeof schema.additionalProperties === "object") {
        errors.push(...check(schema.additionalProperties, item, `${at}/${key}`));
      }
    }
  }
  return errors;
}

function entries(root: string, directory: string): string[] {
  const path = join(root, directory);
  let names: string[];
  try {
    names = readdirSync(path).sort();
  } catch {
    return [];
  }
  return names.map((name) => {
    const child = join(directory, name);
    if (lstatSync(join(root, child)).isSymbolicLink()) {
      throw new Error(`${child} is a symbolic link; links are refused.`);
    }
    return name;
  });
}

export function validateRepository(root: string): string[] {
  const errors: string[] = [];
  for (const collection of entries(root, "data")) {
    if (collection === ".gitkeep") continue;
    const directory = join("data", collection);
    if (!lstatSync(join(root, directory)).isDirectory()) {
      errors.push(`${directory}: not a collection directory`);
      continue;
    }
    let schema: Schema;
    try {
      schema = JSON.parse(readFileSync(join(root, "schemas", `${collection}.schema.json`), "utf8"));
    } catch {
      errors.push(`${directory}: no schema schemas/${collection}.schema.json`);
      continue;
    }
    for (const name of entries(root, directory)) {
      if (name === ".gitkeep") continue;
      const file = join(directory, name);
      if (!name.endsWith(".yaml") || !lstatSync(join(root, file)).isFile()) {
        errors.push(`${file}: not a document <id>.yaml`);
        continue;
      }
      let document: unknown;
      try {
        document = Bun.YAML.parse(readFileSync(join(root, file), "utf8"));
      } catch (error) {
        errors.push(`${file}: not valid YAML (${error instanceof Error ? error.message : error})`);
        continue;
      }
      errors.push(...check(schema, document).map((error) => `${file} ${error}`));
      const id = decodeURIComponent(name.slice(0, -".yaml".length));
      const envelope = document as { id?: unknown; record?: { id?: unknown } } | null;
      if (envelope?.id !== id) {
        errors.push(`${file}: the id must be the file name, ${JSON.stringify(id)}`);
      }
      // The App stores a record under the id inside it; settings is one document.
      if (collection === "settings") {
        if (id !== "settings") errors.push(`${file}: the settings are one document settings.yaml`);
      } else if (envelope?.record?.id !== id) {
        errors.push(`${file}: record.id must be the file name, ${JSON.stringify(id)}`);
      }
    }
  }
  return errors;
}

if (import.meta.main) {
  const errors = validateRepository(process.cwd());
  if (errors.length > 0) {
    console.error(`Deals data: ${errors.length} problem(s)`);
    for (const error of errors) console.error(`  ${error}`);
    process.exit(1);
  }
  console.log("Deals data: OK");
}
