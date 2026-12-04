import type { StartStep } from "design-system";
import source from "../../../../docs/getting-started.json";
import type { Locale } from "../i18n/locale.ts";
import type { AppData } from "./App.tsx";
import { href, type Route } from "./routes.ts";

/**
 * Getting started on the overview: the steps of docs/getting-started.json,
 * each done by the data. The agent walks the person through the same steps
 * after an adoption (docs/adoption.md).
 */
type Words = { title: string; text: string; action?: string; prompt?: string };
type Entry = { id: string; page?: Route["page"]; cs: Words; en: Words };

/** The placeholder names of the empty start's billing entity, in both languages. */
const PLACEHOLDER = /^(Vaše firma s\.r\.o\.|Your Company Ltd)$/;

export function doneSteps(data: AppData): Record<string, boolean> {
  const entities = data.settings.value.billingEntities ?? [];
  return {
    company: entities.length > 0 && entities.every((entity) => !PLACEHOLDER.test(entity.name)),
    salespeople: data.salespeople.length > 0,
    pricebook: data.pricebook.length > 0,
    deals: data.deals.length > 0,
    mail: data.activities.some((entry) => entry.value.type === "email"),
  };
}

export function startSteps(data: AppData, locale: Locale): StartStep[] {
  const done = doneSteps(data);
  return (source.steps as Entry[]).map((entry) => {
    const words = entry[locale];
    const route = entry.page ? ({ page: entry.page } as Route) : null;
    return {
      id: entry.id,
      title: words.title,
      text: words.text,
      done: done[entry.id] ?? false,
      ...(route && words.action ? { action: { label: words.action, href: href(route) } } : {}),
      ...(words.prompt ? { prompt: words.prompt } : {}),
    };
  });
}
