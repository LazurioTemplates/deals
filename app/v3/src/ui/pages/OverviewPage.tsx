import { Badge, Band, BandStat, Button, GettingStarted, Icon, Meter } from "design-system/react";
import { useMemo, useState } from "react";
import { localToday, monthOf } from "../../domain/common.ts";
import { amountsOf, forecast, forecastRows } from "../../domain/forecast.ts";
import { sumAmounts } from "../../domain/money.ts";
import { addMonths } from "../../domain/payment-plan.ts";
import { openStages } from "../../domain/settings.ts";
import { type AppData, dataSetOf } from "../App.tsx";
import { monthName } from "../components/charts/format.ts";
import { PageHeader, StageChip } from "../components/common.tsx";
import { startSteps } from "../getting-started.ts";
import { type CountWords, DEALS, useFormat, useLocale, useT } from "../i18n.tsx";
import { useLookups } from "../lookups.ts";
import { href } from "../routes.ts";
import { useCanWrite } from "../write.tsx";

const SOONEST = 8;

/**
 * The overview: this month's forecast from the payment plans in the deep
 * band with the next months and what is on the way, the open pipeline by
 * stage with the deals in each, the open deals closing soonest and the
 * overdue payments. The numbers come from the same pure functions as the
 * forecast page.
 */
export function OverviewPage({
  data,
  today = localToday(),
}: {
  data: AppData;
  /** Kept for the App's page contract; the overview itself changes nothing. */
  onChanged?: () => Promise<void>;
  today?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const canWrite = useCanWrite();
  const settings = data.settings.value;
  const f = useFormat(settings.currency);
  const lookups = useLookups(data);
  const set = useMemo(() => dataSetOf(data), [data]);
  const thisMonth = monthOf(today);
  const pipeline = openStages(settings).map((stage) => {
    const deals = data.deals.filter((entry) => entry.value.stageId === stage.id);
    return { stage, deals, sum: sumAmounts(deals.map((entry) => entry.value.value)) };
  });
  const openDeals = pipeline.flatMap((column) => column.deals);
  const outlook = useMemo(() => forecast(set, { today }), [set, today]);
  const month = outlook.months.find((entry) => entry.month === thisMonth);
  const rows = useMemo(() => forecastRows(set, today), [set, today]);
  const all = amountsOf(rows);
  const overdue = rows
    .filter((row) => row.state === "overdue")
    .sort((left, right) => (left.dueOn ?? "").localeCompare(right.dueOn ?? ""));
  const soonest = openDeals
    .filter((entry) => entry.value.expectedClose !== undefined)
    .sort((left, right) =>
      (left.value.expectedClose ?? "").localeCompare(right.value.expectedClose ?? ""),
    )
    .slice(0, SOONEST);

  const owners = data.salespeople
    .map((entry) => entry.value)
    .filter((person) => openDeals.some((entry) => entry.value.ownerId === person.id));
  const [owner, setOwner] = useState("");
  const shown = (deals: typeof openDeals) =>
    owner ? deals.filter((entry) => entry.value.ownerId === owner) : deals;
  // The band's chart: this month and the five after it, what is invoiced
  // (paid included) and what is only planned.
  const outlookMonths = Array.from({ length: 6 }, (_, index) => {
    const month = addMonths(thisMonth, index);
    const amounts = amountsOf(rows.filter((row) => row.month === month));
    return {
      month,
      done: amounts.invoiced,
      plan: Math.max(0, amounts.forecast - amounts.invoiced),
    };
  });
  const peak = Math.max(1, ...outlookMonths.map((entry) => entry.done + entry.plan));
  const pipelineValue = sumAmounts(openDeals.map((entry) => entry.value.value));
  const meta = [
    t.count(openDeals.length, OPEN_DEALS),
    overdue.length > 0
      ? `${t.count(overdue.length, PAYMENTS)} ${t("po splatnosti", "overdue")}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="overview-page">
      <PageHeader
        title={t("Přehled", "Overview")}
        subtitle={meta}
        actions={
          canWrite ? (
            <Button
              variant="primary"
              icon="plus"
              href={href({ page: "new-deal", company: null, stage: null })}
            >
              {t("Nový případ", "New deal")}
            </Button>
          ) : null
        }
      />

      <GettingStarted
        id="deals-start"
        title={t("Začínáme s Obchodními případy", "Getting started with Deals")}
        steps={startSteps(data, locale)}
        locale={locale}
      />

      <Band label={t("Forecast", "Forecast")} className="overview-band">
        <BandStat
          lead
          label={t(
            `Forecast na ${monthName(thisMonth, locale)}`,
            `Forecast for ${monthName(thisMonth, locale)}`,
          )}
          value={f.money(month?.forecast ?? 0)}
          sub={
            (month?.forecast ?? 0) > 0 && (month?.paid ?? 0) >= (month?.forecast ?? 0)
              ? t("Zaplaceno celé", "Paid in full")
              : t(`Zaplaceno ${f.money(month?.paid ?? 0)}`, `Paid ${f.money(month?.paid ?? 0)}`)
          }
        />
        <a
          className="band-chart"
          href={href({ page: "forecast" })}
          aria-label={t("Otevřít forecast", "Open the forecast")}
        >
          <span className="band-chart-legend" aria-hidden="true">
            <span>
              <i className="is-done" />
              {t("Vyfakturováno", "Invoiced")}
            </span>
            <span>
              <i className="is-plan" />
              {t("Plán", "Plan")}
            </span>
          </span>
          <span className="band-chart-bars">
            {outlookMonths.map((entry) => (
              <span
                key={entry.month}
                className="band-chart-bar"
                title={`${monthName(entry.month, locale)}: ${f.money(entry.done + entry.plan)}`}
              >
                <i className="is-plan" style={{ height: `${(entry.plan / peak) * 100}%` }} />
                <i className="is-done" style={{ height: `${(entry.done / peak) * 100}%` }} />
              </span>
            ))}
          </span>
          <span className="band-chart-months" aria-hidden="true">
            {outlookMonths.map((entry, index) => (
              <span key={entry.month} className={index === 0 ? "is-now" : undefined}>
                {monthName(entry.month, locale).slice(0, 3)}
              </span>
            ))}
          </span>
        </a>
        <BandStat
          tile
          label={t("Otevřená pipeline", "Open pipeline")}
          value={f.money(pipelineValue)}
          sub={t.count(openDeals.length, DEALS)}
        />
        <BandStat
          tile
          label={t("Na cestě", "On the way")}
          value={f.money(all.onTheWay)}
          sub={t("Vyfakturováno, čeká na platbu", "Invoiced, waiting for payment")}
        />
      </Band>

      <section aria-labelledby="pipeline-heading">
        <div className="ds-section-head">
          <h2 className="ds-section-head__title" id="pipeline-heading">
            {t("Pipeline", "Pipeline")}
          </h2>
          {owners.length > 1 ? (
            <fieldset className="ds-chips">
              <legend className="ds-visually-hidden">{t("Obchodník", "Salesperson")}</legend>
              <button
                type="button"
                className="ds-chip"
                aria-pressed={owner === ""}
                onClick={() => setOwner("")}
              >
                {t("Všichni", "Everyone")}
              </button>
              {owners.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className="ds-chip"
                  aria-pressed={owner === person.id}
                  onClick={() => setOwner(person.id)}
                >
                  {person.name}
                </button>
              ))}
            </fieldset>
          ) : null}
          <a className="section-link" href={href({ page: "deals", tab: "open" })}>
            {t("Všechny případy", "All deals")}
            <Icon name="arrow-right" size="sm" />
          </a>
        </div>
        <div className="pipeline">
          {pipeline.map(({ stage, deals }) => {
            const visible = shown(deals);
            const sum = sumAmounts(visible.map((entry) => entry.value.value));
            const first = visible.slice(0, CARDS);
            return (
              <section key={stage.id} className="pipeline-column" aria-label={stage.label}>
                <header className="pipeline-head">
                  <h3>
                    {stage.label} <span className="pipeline-count">{visible.length}</span>
                  </h3>
                  <span className="pipeline-head-row">
                    <span className="num pipeline-sum">{f.money(sum)}</span>
                    <Meter value={stage.probability} label={t("Pravděpodobnost", "Probability")} />
                  </span>
                </header>
                {visible.length === 0 ? (
                  <p className="muted small pipeline-empty">{t("Žádný případ.", "No deal.")}</p>
                ) : (
                  <ul className="deal-cards">
                    {first.map((entry) => {
                      const deal = entry.value;
                      const late = deal.expectedClose !== undefined && deal.expectedClose < today;
                      return (
                        <li key={deal.id} className="deal-card">
                          <a className="deal-card-title" href={href({ page: "deal", id: deal.id })}>
                            {deal.title}
                          </a>
                          <span className="muted small deal-card-company">
                            {lookups.companyName(deal.companyId)}
                          </span>
                          <span className="deal-card-meta">
                            <span className="num deal-card-value">{f.money(deal.value)}</span>
                            {late ? (
                              <Badge tone="warning" icon="clock" plain>
                                {t("Po termínu", "Overdue")}
                              </Badge>
                            ) : (
                              <span className="muted small">
                                {deal.expectedClose === undefined
                                  ? t("Bez data", "No date")
                                  : f.date(deal.expectedClose)}
                              </span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {visible.length > first.length ? (
                  <a className="pipeline-more" href={href({ page: "deals", tab: "open" })}>
                    {t(
                      `+ ${visible.length - first.length} další`,
                      `+ ${visible.length - first.length} more`,
                    )}
                  </a>
                ) : null}
              </section>
            );
          })}
        </div>
      </section>

      <div className="overview-tables">
        <section className="ds-table-wrap overview-table">
          <h2 className="overview-table-title">
            {t("Nejbližší uzavření", "Closing soonest")} <span>{soonest.length}</span>
          </h2>
          {soonest.length === 0 ? (
            <p className="muted small overview-table-empty">
              {t("Žádný otevřený případ s datem.", "No open deal with a date.")}
            </p>
          ) : (
            <table className="ds-table">
              <thead>
                <tr>
                  <th>{t("Případ", "Deal")}</th>
                  <th>{t("Fáze", "Stage")}</th>
                  <th className="ds-table__num">{t("Hodnota", "Value")}</th>
                  <th className="ds-table__num">{t("Uzavření", "Close")}</th>
                </tr>
              </thead>
              <tbody>
                {soonest.map((entry) => {
                  const deal = entry.value;
                  const late = (deal.expectedClose ?? "") < today;
                  return (
                    <tr key={deal.id}>
                      <td>
                        <a href={href({ page: "deal", id: deal.id })} className="cell-name">
                          {deal.title}
                        </a>
                        <span className="cell-sub">{lookups.companyName(deal.companyId)}</span>
                      </td>
                      <td>
                        <StageChip stage={lookups.stage(deal.stageId)} />
                      </td>
                      <td className="ds-table__num">{f.money(deal.value)}</td>
                      <td className="ds-table__num">
                        {late ? (
                          <Badge tone="warning" icon="clock" plain>
                            {f.date(deal.expectedClose)}
                          </Badge>
                        ) : (
                          <span className="muted">{f.date(deal.expectedClose)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <section className="ds-table-wrap overview-table">
          <h2 className="overview-table-title">
            {t("Platby po splatnosti", "Overdue payments")} <span>{overdue.length}</span>
          </h2>
          {overdue.length === 0 ? (
            <p className="muted small overview-table-empty">
              {t("Nic není po splatnosti.", "Nothing is overdue.")}
            </p>
          ) : (
            <table className="ds-table">
              <thead>
                <tr>
                  <th>{t("Platba", "Payment")}</th>
                  <th className="ds-table__num">{t("Částka", "Amount")}</th>
                  <th className="ds-table__num">{t("Splatnost", "Due")}</th>
                </tr>
              </thead>
              <tbody>
                {overdue.map((row) => (
                  <tr key={row.key}>
                    <td>
                      <a
                        href={href(
                          row.dealId ? { page: "deal", id: row.dealId } : { page: "forecast" },
                        )}
                        className="cell-name"
                      >
                        {row.title}
                      </a>
                      <span className="cell-sub">
                        {lookups.companyName(row.companyId)}
                        {row.label ? ` · ${row.label}` : ""}
                      </span>
                    </td>
                    <td className="ds-table__num">{f.money(row.amount)}</td>
                    <td className="ds-table__num">
                      <Badge tone="danger" plain>
                        {f.date(row.dueOn)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </section>
  );
}

const CARDS = 3;

const OPEN_DEALS: CountWords = {
  cs: { one: "otevřený případ", few: "otevřené případy", many: "otevřených případů" },
  en: { one: "open deal", other: "open deals" },
};

const PAYMENTS: CountWords = {
  cs: { one: "platba", few: "platby", many: "plateb" },
  en: { one: "payment", other: "payments" },
};
