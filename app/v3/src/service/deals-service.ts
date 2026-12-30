import {
  type Change,
  type DealsStore,
  type Revision,
  type Stored,
  StoreError,
} from "../data/store.ts";
import { type Activity, nextActivityId } from "../domain/activity.ts";
import { canonicalJson } from "../domain/canonical.ts";
import { addDays, localToday } from "../domain/common.ts";
import { type Company, nextCompanyId } from "../domain/company.ts";
import { type Contact, nextContactId } from "../domain/contact.ts";
import { type Deal, nextDealId } from "../domain/deal.ts";
import { type Forecast, type ForecastFilter, forecast } from "../domain/forecast.ts";
import {
  type ForecastEntry,
  type ForecastNote,
  nextForecastEntryId,
} from "../domain/forecast-entry.ts";
import { formatMoney, MAX_AMOUNT } from "../domain/money.ts";
import {
  brokenSettled,
  type Payment,
  type PaymentPlan,
  withInvoice,
  withPaid,
} from "../domain/payment-plan.ts";
import { nextPricebookItemId, type PricebookItem } from "../domain/pricebook.ts";
import {
  canChangeStatus,
  excessiveAmounts,
  isFrozen,
  isIssued,
  nextQuoteNumber,
  offeredContent,
  type Quote,
  type QuoteStatus,
  quoteRevisionId,
  valueFromQuotes,
} from "../domain/quote.ts";
import { nextSalespersonId, type Salesperson } from "../domain/salesperson.ts";
import { billingEntityById, type Settings, stageById } from "../domain/settings.ts";
import { type Stats, type StatsFilter, type StatsPeriod, stats } from "../domain/stats.ts";

/**
 * The operations of Deals over the storage port, shared by the HTTP API, the
 * tools for agents and the command line. Each one reads what it needs, gives
 * a new record its id and saves a draft; none of them publishes.
 *
 * New records get the next free id, a deal moves through the stages with
 * what closing it needs, a deal's value follows its primary quote, and the
 * forecast and the statistics are computed from one consistent read.
 */
export interface ServiceOptions {
  /** Today's date for new records and the forecast; injectable for tests. */
  today?: () => string;
}

type Audit = "revision" | "updatedAt" | "updatedBy";
export type NewCompany = Omit<Company, "id" | Audit>;
export type NewContact = Omit<Contact, "id" | Audit>;
export type NewSalesperson = Omit<Salesperson, "id" | Audit>;
export type NewPricebookItem = Omit<PricebookItem, "id" | Audit>;
export type NewForecastEntry = Omit<ForecastEntry, "id" | Audit>;
export type NewDeal = Omit<Deal, "id" | "createdAt" | Audit> & {
  createdAt?: string | undefined;
};
export type NewActivity = Omit<Activity, "id" | Audit>;

/**
 * A move of a deal to another stage. Won asks for the value, the day it was
 * won and how it is invoiced (a payment plan, else it waits unassigned in the
 * forecast); lost for the reason, the day and an optional note; a move to an
 * open stage reopens a closed deal and forgets what closing it said.
 */
export interface StageMove {
  stageId: string;
  baseRevision: Revision;
  value?: number | undefined;
  closedAt?: string | undefined;
  lossReasonId?: string | undefined;
  lossNote?: string | undefined;
  paymentPlan?: PaymentPlan | undefined;
}

/** A change of one payment's invoice or payment: a day, or `null` to take it back. */
export interface PaymentChange {
  baseRevision: Revision;
  invoicedOn?: string | null | undefined;
  paidOn?: string | null | undefined;
}

/** What a new quote may set beyond what it takes from its deal. */
export interface NewQuote {
  dealId: string;
  title?: string | undefined;
  /** Copy the lines of the price list items (`I-0001`) into the first sections. */
  pricebookItemIds?: string[] | undefined;
  /** The same with a quantity and a discount each; wins over `pricebookItemIds`. */
  items?: NewQuoteItem[] | undefined;
}

export interface NewQuoteItem {
  pricebookItemId: string;
  quantity?: number | undefined;
  /** In basis points. */
  discount?: number | undefined;
}

/** The default period of the statistics: the last 90 days up to today, both included. */
export function lastDays(today: string, days = 90): StatsPeriod {
  return { from: addDays(today, -(days - 1)), to: today };
}

const ids = (entries: readonly Stored<{ id: string }>[]) => entries.map((entry) => entry.value.id);

const notFound = (cs: string, en: string) => new StoreError("not_found", { cs, en });

/** Refuses a quote with a line or a sum too large to count, naming each such line. */
function requireCountable(value: Quote): void {
  const excessive = excessiveAmounts(value.lines);
  if (!excessive) return;
  const limit = {
    cs: formatMoney(MAX_AMOUNT, value.currency, "cs"),
    en: formatMoney(MAX_AMOUNT, value.currency, "en"),
  };
  const issues = excessive.lines.map((index) => ({
    path: `lines.${index}.quantity`,
    message: {
      cs: `cena × počet položky ${value.lines[index]?.name} je víc než ${limit.cs}`,
      en: `price × quantity of ${value.lines[index]?.name} is more than ${limit.en}`,
    },
  }));
  if (issues.length === 0) {
    issues.push({
      path: "lines",
      message: {
        cs: `součet položek je víc než ${limit.cs}`,
        en: `the sum of the lines is more than ${limit.en}`,
      },
    });
  }
  throw new StoreError(
    "invalid_record",
    {
      cs: `Nabídka má příliš velkou částku: ${issues.map((issue) => issue.message.cs).join("; ")}.`,
      en: `The quote has an amount that is too large: ${issues.map((issue) => issue.message.en).join("; ")}.`,
    },
    issues,
  );
}

/** What a save of a quote never changes: whose it is, and what its status records. */
const FIXED_QUOTE_FIELDS = [
  "dealId",
  "number",
  "version",
  "status",
  "sentOn",
  "approvedOn",
] as const;

/**
 * Refuses a save that moves a quote to another deal, changes its status past
 * `setQuoteStatus`, or rewrites what a sent or approved one offers.
 */
function requireSameQuote(before: Quote, after: Quote): void {
  const moved = FIXED_QUOTE_FIELDS.filter((field) => before[field] !== after[field]);
  if (moved.length > 0) {
    const names = moved.join(", ");
    const message = {
      cs: `Uložení nabídky ${before.id} nemění ${names}: nabídka zůstává u svého případu a stav se mění zvlášť.`,
      en: `Saving the quote ${before.id} does not change ${names}: a quote stays with its deal, and its status changes on its own.`,
    };
    throw new StoreError(
      "invalid_record",
      message,
      moved.map((path) => ({ path, message })),
    );
  }
  if (!isIssued(before)) return;
  if (canonicalJson(offeredContent(before)) === canonicalJson(offeredContent(after))) return;
  throw new StoreError("quote_frozen", {
    cs: `Nabídka ${before.id} už byla odeslaná nebo schválená a to, co nabízí, zůstává. Změny zapište do nové revize; upravit jde jen interní poznámku a záznam o přijetí podmínek.`,
    en: `The quote ${before.id} was already sent or approved, and what it offers stays. Write the changes into a new revision; only the internal note and the record of the accepted terms can change.`,
  });
}

/** Refuses to change or drop a payment that was invoiced or paid. */
function requireSettledKept(before: PaymentPlan | undefined, after: PaymentPlan | undefined): void {
  const broken = brokenSettled(before, after);
  if (broken.length === 0) return;
  const names = broken.map((entry) => entry.label ?? `${entry.month} (${entry.id})`).join(", ");
  throw new StoreError("payment_settled", {
    cs: `Platby ${names} jsou vyfakturované nebo zaplacené a změna by o to přišla. Nejdřív u nich v plánu plateb zrušte fakturu.`,
    en: `The payments ${names} are invoiced or paid, and the change would lose that. Take their invoice back in the payment plan first.`,
  });
}

export function createService(store: DealsStore, options: ServiceOptions = {}) {
  const today = options.today ?? (() => localToday());

  async function requireDeal(id: string): Promise<Stored<Deal>> {
    const found = await store.getDeal(id);
    if (!found)
      throw notFound(`Obchodní případ ${id} neexistuje.`, `The deal ${id} does not exist.`);
    return found;
  }

  async function requireQuote(id: string): Promise<Stored<Quote>> {
    const found = await store.get("quotes", id);
    if (!found) throw notFound(`Nabídka ${id} neexistuje.`, `The quote ${id} does not exist.`);
    return found;
  }

  /** Refuses to give a deal to somebody who is no longer active. */
  async function requireActive(ownerId: string): Promise<void> {
    const owner = (await store.get("salespeople", ownerId))?.value;
    if (!owner || owner.active) return;
    const message = {
      cs: `Obchodník ${owner.name} už není aktivní, případ mu přidělit nejde.`,
      en: `The salesperson ${owner.name} is no longer active and cannot be given a deal.`,
    };
    throw new StoreError("invalid_record", message, [{ path: "ownerId", message }]);
  }

  /**
   * A quote with the supplier and the contact it prints. A draft follows the
   * settings and the contacts; any other status holds a copy, taken once and
   * taken again only for another entity or contact. A copy a caller sends is
   * never used.
   */
  async function withParties(value: Quote, before: Quote | undefined): Promise<Quote> {
    const { supplier: _supplier, contact: _contact, ...next }: Quote = value;
    if (value.status === "draft") return next;
    let supplier = before?.billingEntityId === value.billingEntityId ? before?.supplier : undefined;
    if (!supplier) {
      const settings = (await store.settings()).value;
      supplier =
        billingEntityById(settings, value.billingEntityId) ?? settings.billingEntities?.[0];
    }
    let contact = before?.contactId === value.contactId ? before?.contact : undefined;
    if (!contact && value.contactId) {
      const found = (await store.getContact(value.contactId))?.value;
      if (found) contact = { name: found.name, ...(found.email ? { email: found.email } : {}) };
    }
    return {
      ...next,
      ...(supplier ? { supplier: structuredClone(supplier) } : {}),
      ...(contact ? { contact } : {}),
    };
  }

  /**
   * Saves quotes and, in the same write, the deal whose value follows them:
   * the deal's value becomes its primary quote's subtotal once that quote
   * has a line.
   */
  async function saveQuotes(
    asked: { value: Quote; baseRevision: Revision | null }[],
    dealPatch?: (deal: Deal) => Deal,
  ): Promise<Stored<Quote>[]> {
    const dealId = asked[0]?.value.dealId;
    if (!dealId) return [];
    const [deal, quotes] = await Promise.all([requireDeal(dealId), store.list("quotes")]);
    const merged = new Map(quotes.map((entry) => [entry.value.id, entry.value]));
    const changes = await Promise.all(
      asked.map(async (change) => ({
        ...change,
        value: await withParties(change.value, merged.get(change.value.id)),
      })),
    );
    for (const change of changes) merged.set(change.value.id, change.value);
    let next = dealPatch ? dealPatch(deal.value) : deal.value;
    const value = valueFromQuotes(next, [...merged.values()]);
    if (value !== undefined && value !== next.value) next = { ...next, value };
    const writes: Change[] = changes.map((change) => ({
      collection: "quotes" as const,
      value: change.value,
      baseRevision: change.baseRevision,
    }));
    if (next !== deal.value) {
      writes.push({ collection: "deals", value: next, baseRevision: deal.revision });
    }
    const saved = await store.saveAll(writes);
    return saved.slice(0, changes.length) as Stored<Quote>[];
  }

  function dueDaysOf(settings: Settings, company: Company | undefined): number {
    return company?.paymentDueDays ?? settings.paymentDueDays;
  }

  function applyChange(value: Payment, change: PaymentChange, dueDays: number): Payment {
    let next = value;
    if (change.invoicedOn !== undefined) next = withInvoice(next, change.invoicedOn, dueDays);
    if (change.paidOn !== undefined) next = withPaid(next, change.paidOn, dueDays);
    return next;
  }

  return {
    /** Saves the settings; the currency stays while quotes are written in another one. */
    async saveSettings(value: Settings, baseRevision: Revision): Promise<Stored<Settings>> {
      const [current, quotes] = await Promise.all([store.settings(), store.list("quotes")]);
      const other = quotes.filter((entry) => entry.value.currency !== value.currency);
      if (current.value.currency !== value.currency && other.length > 0) {
        const message = {
          cs: `Měnu nejde změnit na ${value.currency}: počet nabídek v jiné měně je ${other.length} a částky by se jen přejmenovaly, nepřepočetly.`,
          en: `The currency cannot change to ${value.currency}: ${other.length} quotes are in another one, and amounts would be renamed, not converted.`,
        };
        throw new StoreError("currency_in_use", message, [{ path: "currency", message }]);
      }
      return store.saveSettings(value, baseRevision);
    },

    async createCompany(input: NewCompany): Promise<Stored<Company>> {
      const id = nextCompanyId(ids(await store.listCompanies()));
      return store.saveCompany({ id, ...input }, null);
    },

    async createContact(input: NewContact): Promise<Stored<Contact>> {
      const id = nextContactId(ids(await store.listContacts()));
      return store.saveContact({ id, ...input }, null);
    },

    async createSalesperson(input: NewSalesperson): Promise<Stored<Salesperson>> {
      const id = nextSalespersonId(ids(await store.list("salespeople")));
      return store.save("salespeople", { id, ...input }, null);
    },

    async createPricebookItem(input: NewPricebookItem): Promise<Stored<PricebookItem>> {
      const id = nextPricebookItemId(ids(await store.list("pricebook")));
      return store.save("pricebook", { id, ...input }, null);
    },

    /** A new deal, numbered in the year it is created: `D-2026-0015`. */
    async createDeal(input: NewDeal): Promise<Stored<Deal>> {
      await requireActive(input.ownerId);
      const createdAt = input.createdAt ?? today();
      const id = nextDealId(createdAt.slice(0, 4), ids(await store.listDeals()));
      return store.saveDeal({ ...input, id, createdAt }, null);
    },

    /** A new activity, numbered in the year it happens: `A-2026-00021`. */
    async logActivity(input: NewActivity): Promise<Stored<Activity>> {
      const id = nextActivityId(input.at.slice(0, 4), ids(await store.listActivities()));
      return store.saveActivity({ id, ...input }, null);
    },

    /**
     * Saves a deal; while it has a quote with a line, its value follows the
     * primary quote. It keeps a salesperson who left, but is not given to one,
     * and it keeps its settled payments.
     */
    async saveDeal(value: Deal, baseRevision: Revision): Promise<Stored<Deal>> {
      const current = await store.getDeal(value.id);
      if (current?.revision === baseRevision) {
        if (current.value.ownerId !== value.ownerId) await requireActive(value.ownerId);
        requireSettledKept(current.value.paymentPlan, value.paymentPlan);
      }
      const quotes = (await store.list("quotes")).map((entry) => entry.value);
      const followed = valueFromQuotes(value, quotes);
      return store.saveDeal(
        followed === undefined ? value : { ...value, value: followed },
        baseRevision,
      );
    },

    /**
     * Moves a deal to another stage; the rules refuse a won deal without a
     * value. The value still follows the primary quote, so winning at another
     * one is refused, and a move that would lose a settled payment is too.
     */
    async moveDeal(id: string, move: StageMove): Promise<Stored<Deal>> {
      const [settings, current, quotes] = await Promise.all([
        store.settings(),
        requireDeal(id),
        store.list("quotes"),
      ]);
      const stage = stageById(settings.value, move.stageId);
      if (!stage) {
        throw new StoreError("invalid_record", {
          cs: `Fáze ${move.stageId} neexistuje.`,
          en: `The stage ${move.stageId} does not exist.`,
        });
      }
      const {
        closedAt: _closedAt,
        lossReasonId: _reason,
        lossNote: _note,
        paymentPlan: _plan,
        ...open
      } = current.value;
      const next: Deal = { ...open, stageId: stage.id };
      const followed = valueFromQuotes(
        current.value,
        quotes.map((entry) => entry.value),
      );
      if (followed !== undefined) next.value = followed;
      if (stage.kind === "won") {
        if (followed === undefined) next.value = move.value ?? current.value.value;
        else if (move.value !== undefined && move.value !== followed) {
          const money = (locale: "cs" | "en") =>
            formatMoney(followed, settings.value.currency, locale);
          const message = {
            cs: `Hodnota případu se řídí jeho nabídkou: ${money("cs")} bez DPH. Zadejte ji, nebo nejdřív upravte nabídku.`,
            en: `The value of the deal follows its quote: ${money("en")} without VAT. Use it, or change the quote first.`,
          };
          throw new StoreError("value_follows_quote", message, [{ path: "value", message }]);
        }
        next.closedAt = move.closedAt ?? current.value.closedAt ?? today();
        next.paymentPlan = move.paymentPlan ??
          current.value.paymentPlan ?? { status: "unassigned", payments: [] };
      }
      if (stage.kind === "lost") {
        next.closedAt = move.closedAt ?? today();
        if (move.lossReasonId !== undefined) next.lossReasonId = move.lossReasonId;
        if (move.lossNote?.trim()) next.lossNote = move.lossNote.trim();
      }
      if (current.revision === move.baseRevision) {
        requireSettledKept(current.value.paymentPlan, next.paymentPlan);
      }
      return store.saveDeal(next, move.baseRevision);
    },

    /**
     * Plans how a won deal is invoiced, or puts it back among the unassigned;
     * its settled payments stay (`changePayment` takes one back).
     */
    async planPayments(id: string, plan: PaymentPlan, baseRevision: Revision) {
      const current = await requireDeal(id);
      if (current.revision === baseRevision) {
        requireSettledKept(current.value.paymentPlan, plan);
      }
      return store.saveDeal({ ...current.value, paymentPlan: plan }, baseRevision);
    },

    /**
     * Marks a payment of a won deal invoiced or paid on a day, or takes it
     * back; the due date follows from the company's days, else the settings'.
     */
    async changePayment(dealId: string, paymentId: string, change: PaymentChange) {
      const [settings, current] = await Promise.all([store.settings(), requireDeal(dealId)]);
      const plan = current.value.paymentPlan;
      const found = plan?.payments.find((entry) => entry.id === paymentId);
      if (!plan || !found) {
        throw notFound(
          `Platba ${paymentId} v případu ${dealId} neexistuje.`,
          `The payment ${paymentId} of the deal ${dealId} does not exist.`,
        );
      }
      const company = (await store.getCompany(current.value.companyId))?.value;
      const days = dueDaysOf(settings.value, company);
      const payments = plan.payments.map((entry) =>
        entry.id === paymentId ? applyChange(entry, change, days) : entry,
      );
      return store.saveDeal(
        { ...current.value, paymentPlan: { ...plan, payments } },
        change.baseRevision,
      );
    },

    /** A manual row of the forecast, numbered in the year of its month: `F-2026-0003`. */
    async createForecastEntry(input: NewForecastEntry): Promise<Stored<ForecastEntry>> {
      const id = nextForecastEntryId(
        input.month.slice(0, 4),
        ids(await store.list("forecastEntries")),
      );
      return store.save("forecastEntries", { id, ...input }, null);
    },

    /** Marks a manual forecast row invoiced or paid, like a payment. */
    async changeForecastEntry(id: string, change: PaymentChange) {
      const [settings, current] = await Promise.all([
        store.settings(),
        store.get("forecastEntries", id),
      ]);
      if (!current) {
        throw notFound(
          `Řádek forecastu ${id} neexistuje.`,
          `The forecast row ${id} does not exist.`,
        );
      }
      const company = current.value.companyId
        ? (await store.getCompany(current.value.companyId))?.value
        : undefined;
      const days = dueDaysOf(settings.value, company);
      const { invoicedOn, dueOn, paidOn } = applyChange(
        {
          id: "p1",
          month: current.value.month,
          amount: current.value.amount,
          ...pickDates(current.value),
        },
        change,
        days,
      );
      const { invoicedOn: _i, dueOn: _d, paidOn: _p, ...rest } = current.value;
      return store.save(
        "forecastEntries",
        {
          ...rest,
          ...(invoicedOn ? { invoicedOn } : {}),
          ...(dueOn ? { dueOn } : {}),
          ...(paidOn ? { paidOn } : {}),
        },
        change.baseRevision,
      );
    },

    /** Writes the note of a month of the forecast; an empty text removes it. */
    async saveForecastNote(
      month: string,
      text: string,
      baseRevision: Revision | null,
    ): Promise<Stored<ForecastNote> | null> {
      if (text.trim() === "") {
        if (baseRevision !== null) await store.remove("forecastNotes", month, baseRevision);
        return null;
      }
      return store.save("forecastNotes", { id: month, text: text.trim() }, baseRevision);
    },

    /**
     * A new quote of a deal, numbered in the year it is written: revision 1
     * of `Q-2026-0004`, as a draft, with the customer copied from the deal's
     * company and the defaults of the settings.
     */
    async createQuote(input: NewQuote): Promise<Stored<Quote>> {
      const [settings, deal, quotes, items] = await Promise.all([
        store.settings(),
        requireDeal(input.dealId),
        store.list("quotes"),
        store.list("pricebook"),
      ]);
      const defaults = settings.value.quotes;
      const company = (await store.getCompany(deal.value.companyId))?.value;
      const issuedOn = today();
      const number = nextQuoteNumber(
        issuedOn.slice(0, 4),
        quotes.map((entry) => entry.value.number),
      );
      const firstSection = defaults.sections[0]?.id ?? "items";
      const wanted: NewQuoteItem[] =
        input.items ?? (input.pricebookItemIds ?? []).map((id) => ({ pricebookItemId: id }));
      const lines = wanted.flatMap((entry, index) => {
        const item = items.find((stored) => stored.value.id === entry.pricebookItemId)?.value;
        if (!item) return [];
        const sectionId = defaults.sections.some((section) => section.id === item.sectionId)
          ? (item.sectionId as string)
          : firstSection;
        return [
          {
            id: `l${index + 1}`,
            sectionId,
            pricebookItemId: item.id,
            name: item.name,
            ...(item.description ? { description: item.description } : {}),
            quantity: entry.quantity ?? 1,
            unit: item.unit,
            unitPrice: item.unitPrice,
            ...(entry.discount ? { discount: entry.discount } : {}),
          },
        ];
      });
      const entity = deal.value.billingEntityId ?? settings.value.billingEntities?.[0]?.id;
      const value: Quote = {
        id: quoteRevisionId(number, 1),
        number,
        version: 1,
        dealId: deal.value.id,
        status: "draft",
        title: input.title?.trim() || deal.value.title,
        issuedOn,
        validUntil: addDays(issuedOn, defaults.validityDays),
        currency: settings.value.currency,
        ...(entity ? { billingEntityId: entity } : {}),
        customer: {
          ...(company ? { companyId: company.id } : {}),
          name: company?.name ?? deal.value.title,
          ...(company?.ico ? { ico: company.ico } : {}),
          ...(company?.dic ? { dic: company.dic } : {}),
          ...(company?.address ? { address: company.address } : {}),
        },
        ...(deal.value.contactIds?.[0] ? { contactId: deal.value.contactIds[0] } : {}),
        vatRate: defaults.vatRate,
        sections: structuredClone(defaults.sections),
        lines,
        ...(defaults.terms ? { terms: structuredClone(defaults.terms) } : {}),
        ...(defaults.termsVersion || defaults.termsUrl
          ? {
              commercialTerms: {
                customerScope: "unresolved" as const,
                ...(defaults.termsVersion ? { termsVersion: defaults.termsVersion } : {}),
                ...(defaults.termsUrl ? { termsUrl: defaults.termsUrl } : {}),
              },
            }
          : {}),
      };
      requireCountable(value);
      const [saved] = await saveQuotes([{ value, baseRevision: null }]);
      return saved as Stored<Quote>;
    },

    /**
     * Saves a quote; its deal's value follows when it is the primary quote. A
     * superseded or cancelled quote is refused (`isFrozen`). A stale revision is left to the store, which says what changed.
     */
    async saveQuote(value: Quote, baseRevision: Revision): Promise<Stored<Quote>> {
      const current = await requireQuote(value.id);
      if (current.revision === baseRevision && isFrozen(current.value.status)) {
        throw new StoreError(
          "quote_frozen",
          current.value.status === "superseded"
            ? {
                cs: `Nabídka ${value.id} je nahrazená novější revizí a zůstává, jak byla odeslána; upravit ji nejde.`,
                en: `The quote ${value.id} is superseded by a later revision and stays as it was sent; it cannot be edited.`,
              }
            : {
                cs: `Nabídka ${value.id} je zrušená a jen ke čtení; změnit jde jen její stav.`,
                en: `The quote ${value.id} is cancelled and read-only; only its status can be changed.`,
              },
        );
      }
      if (current.revision === baseRevision) requireSameQuote(current.value, value);
      requireCountable(value);
      const [saved] = await saveQuotes([{ value, baseRevision }]);
      return saved as Stored<Quote>;
    },

    /**
     * The next revision of a quote, as a draft copied from its latest
     * revision; an active latest revision becomes superseded.
     */
    async reviseQuote(id: string): Promise<Stored<Quote>> {
      const [settings, source, quotes] = await Promise.all([
        store.settings(),
        requireQuote(id),
        store.list("quotes"),
      ]);
      const family = quotes.filter((entry) => entry.value.number === source.value.number);
      const latest = family.reduce((best, entry) =>
        entry.value.version > best.value.version ? entry : best,
      );
      const issuedOn = today();
      const { sentOn: _sent, approvedOn: _approved, ...copy } = structuredClone(latest.value);
      const version = latest.value.version + 1;
      const next: Quote = {
        ...copy,
        id: quoteRevisionId(latest.value.number, version),
        version,
        status: "draft",
        issuedOn,
        validUntil: addDays(issuedOn, settings.value.quotes.validityDays),
      };
      const changes: { value: Quote; baseRevision: Revision | null }[] = [
        { value: next, baseRevision: null },
      ];
      if (latest.value.status === "active") {
        changes.push({
          value: { ...latest.value, status: "superseded" },
          baseRevision: latest.revision,
        });
      }
      const [saved] = await saveQuotes(changes, (deal) =>
        deal.primaryQuoteId === latest.value.id ? { ...deal, primaryQuoteId: next.id } : deal,
      );
      return saved as Stored<Quote>;
    },

    /**
     * Changes the status of a quote: active records the day it was sent,
     * approved the day it was approved and makes it the deal's primary quote.
     * A superseded revision keeps its status, and one that was sent or
     * approved is no draft again: either would let somebody rewrite what the
     * customer got.
     */
    async setQuoteStatus(
      id: string,
      status: QuoteStatus,
      baseRevision: Revision,
    ): Promise<Stored<Quote>> {
      const current = await requireQuote(id);
      if (current.revision === baseRevision && !canChangeStatus(current.value, status)) {
        throw new StoreError(
          "quote_frozen",
          current.value.status === "superseded"
            ? {
                cs: `Nabídka ${id} je nahrazená novější revizí a její stav už změnit nejde. Pokračujte v nejnovější revizi, nebo založte další.`,
                en: `The quote ${id} is superseded by a later revision and its status can no longer change. Go on in the latest revision, or create the next one.`,
              }
            : {
                cs: `Nabídka ${id} už byla odeslaná nebo schválená a konceptem být znovu nemůže. Změny zapište do nové revize.`,
                en: `The quote ${id} was already sent or approved and cannot be a draft again. Write the changes into a new revision.`,
              },
        );
      }
      const next: Quote = { ...current.value, status };
      if (status === "active" && !next.sentOn) next.sentOn = today();
      if (status === "approved" && !next.approvedOn) next.approvedOn = today();
      const [saved] = await saveQuotes([{ value: next, baseRevision }], (deal) => {
        if (status === "approved") return { ...deal, primaryQuoteId: id };
        if (deal.primaryQuoteId === id && (status === "superseded" || status === "cancelled")) {
          const { primaryQuoteId: _primary, ...rest } = deal;
          return rest;
        }
        return deal;
      });
      return saved as Stored<Quote>;
    },

    async forecast(year?: number, filter?: ForecastFilter): Promise<Forecast> {
      return forecast(await store.readData(), { today: today(), year, filter });
    },

    /** The statistics of a period, the last 90 days by default. */
    async stats(period: StatsPeriod = lastDays(today()), filter?: StatsFilter): Promise<Stats> {
      return stats(await store.readData(), period, filter);
    },
  };
}

function pickDates(value: { invoicedOn?: string; dueOn?: string; paidOn?: string }) {
  return {
    ...(value.invoicedOn ? { invoicedOn: value.invoicedOn } : {}),
    ...(value.dueOn ? { dueOn: value.dueOn } : {}),
    ...(value.paidOn ? { paidOn: value.paidOn } : {}),
  };
}

export type DealsService = ReturnType<typeof createService>;
