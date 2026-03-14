import { Fragment } from "preact";

type SummaryCard = {
  title: string;
  rows: Array<[string, string | number]>;
};

export function SummaryCards(props: { cards: SummaryCard[] }) {
  return (
    <div class="stack">
      {props.cards.map((card) => (
        <div class="summary-card" key={card.title}>
          <h3>{card.title}</h3>
          <dl class="meta">
            {card.rows.map(([label, value]) => (
              <Fragment key={`${card.title}-${label}`}>
                <dt>{label}</dt>
                <dd>{String(value)}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
