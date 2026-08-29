/**
 * Education articles.
 *
 * Written to be checkable. Every figure here is arithmetic a reader can redo,
 * and the worked examples use this platform's own published costs and leverage
 * so the numbers agree with the pricing page rather than floating free of it.
 *
 * The house style: state the mechanism, then the number, then what it means for
 * the reader — including when the answer is "do not do this".
 */

export type Article = {
  slug: string;
  title: string;
  summary: string;
  /** Reading time in minutes, for the card. */
  minutes: number;
  /** Icon name resolved on the client. Never the component: it cannot cross the boundary. */
  icon: "margin" | "drawdown" | "leverage" | "costs";
  sections: { heading: string; paragraphs: string[] }[];
  /** The one sentence worth remembering, pulled out at the end. */
  takeaway: string;
};

export const ARTICLES: Article[] = [
  {
    slug: "how-margin-works",
    title: "How margin actually works",
    summary:
      "Why a 1:200 account is not '200x your money', what free margin means, and the arithmetic of a stop-out.",
    minutes: 6,
    icon: "margin",
    takeaway:
      "Margin is a deposit the position holds, not money you have been lent. The number that ends positions is free margin, and it falls with every tick against you.",
    sections: [
      {
        heading: "Margin is a deposit, not a loan",
        paragraphs: [
          "Leverage of 1:200 does not mean the broker hands you two hundred times your balance. It means that to hold a position, you must set aside one two-hundredth of its value. That set-aside is margin. It is still your money; it is simply unavailable while the position is open.",
          "One standard lot of EURUSD is 100,000 euro. At a price of 1.0800 that position is worth 108,000 USD. On a 1:200 account the margin required is 108,000 ÷ 200 = 540.00 USD. Open that position with 1,000 USD in the account and 540 is locked, leaving 460 free.",
        ],
      },
      {
        heading: "Free margin is the number that matters",
        paragraphs: [
          "Equity is your balance plus the running profit or loss on open positions. Free margin is equity minus the margin your positions are holding. It is what absorbs a move against you, and it changes with every tick.",
          "In the example above, equity starts at 1,000 and used margin is 540, so free margin is 460. If the position loses 200 USD, equity falls to 800 and free margin to 260. The margin requirement has not changed — your buffer has.",
        ],
      },
      {
        heading: "The arithmetic of a stop-out",
        paragraphs: [
          "Margin level is equity divided by used margin, as a percentage. At 1,000 equity against 540 used margin it is 185%. A broker will typically warn near 100% and close positions automatically at 50%.",
          "A stop-out at 50% means positions close when equity falls to half the used margin: 270 USD. Starting from 1,000, that is 730 USD of loss you can absorb. On one lot of EURUSD a single pip is 10 USD, so 730 USD is 73 pips. A 1,000 USD account holding one standard lot is roughly seventy pips from being closed out — less than a normal day's range on a major pair.",
          "This is the calculation most worth doing before you open a position, and it takes ten seconds: how many pips away is my stop-out? If the answer is smaller than the instrument's usual daily range, the position is too large.",
        ],
      },
      {
        heading: "A stop-out is not a guaranteed exit",
        paragraphs: [
          "Automatic closure happens at the price available when the level is breached, not the level itself. In a gap — a weekend open, a central bank surprise, a flash move — the next available price can be far worse. That is how an account goes negative.",
          "Neither a stop-out nor a stop-loss order is a floor you can rely on absolutely. Both are instructions to trade at the market, and the market is not obliged to be there.",
        ],
      },
    ],
  },
  {
    slug: "reading-a-drawdown",
    title: "Reading a drawdown",
    summary:
      "Why peak-to-trough matters more than headline return, and why a 90% drawdown needs a 900% gain to recover.",
    minutes: 5,
    icon: "drawdown",
    takeaway:
      "Losses and the gains needed to undo them are not symmetric, and the gap widens fast. A strategy's worst drawdown tells you more about it than its best year.",
    sections: [
      {
        heading: "Recovery is not symmetric",
        paragraphs: [
          "A 50% loss does not need a 50% gain to recover. It needs 100%. Halve 100 and you have 50; to get back to 100 you must double. The deeper the hole, the more violently the required gain accelerates.",
          "Lose 20% and you need 25% back. Lose a third and you need 50%. Lose half and you need 100%. Lose 90% and 10 remains, so you need to multiply by ten — a gain of 900%. The formula is simply: required gain = loss ÷ (1 − loss).",
          "This is why a track record showing a 90% drawdown is not describing a strategy that had a bad year. It is describing one that has, in practical terms, not recovered and probably will not.",
        ],
      },
      {
        heading: "What peak-to-trough measures",
        paragraphs: [
          "Maximum drawdown is the largest fall from any high point to the following low, measured across the whole history. It answers a question annual return cannot: what was the worst it got, for someone who joined at the least fortunate moment?",
          "Two strategies can both return 30% a year. If one did it with a 6% maximum drawdown and the other with a 55% one, they are not comparable products. The second asks its investors to sit through losing more than half their money, and most people do not — they exit at the bottom, converting a paper drawdown into a realised loss.",
        ],
      },
      {
        heading: "Why we show drawdown next to return",
        paragraphs: [
          "Every strategy listed for copy trading on this platform shows its maximum drawdown beside its return, at the same size and weight. A return figure on its own is not information about risk, and presenting it alone invites a decision no one would make with the full picture.",
          "When you compare strategies, sort by drawdown first and read the returns second. It reverses the ranking surprisingly often.",
        ],
      },
    ],
  },
  {
    slug: "what-leverage-costs",
    title: "What leverage costs you",
    summary:
      "The relationship between leverage, position size and the distance to a margin call — with worked examples.",
    minutes: 7,
    icon: "leverage",
    takeaway:
      "Leverage does not set your risk; position size does. What high leverage changes is the size you are permitted to open, and permission is not the same as prudence.",
    sections: [
      {
        heading: "The common misunderstanding",
        paragraphs: [
          "It is usually said that higher leverage is riskier. That is true in practice but not for the reason most people give. Leverage does not multiply your losses on a given position — the position size does that. Leverage only determines how much capital you must post to hold that size.",
          "Take a 1,000 USD account and one standard lot of EURUSD at 1.0800, worth 108,000 USD. At 1:200 the margin is 540 and a 50% stop-out triggers at 270 equity, so you can lose 730 USD, or 73 pips. At 1:500 the margin is 216 and the stop-out sits at 108, so you can lose 892 USD, or 89 pips. The higher leverage gave you slightly more room, not less, for the same position.",
        ],
      },
      {
        heading: "Where the danger actually is",
        paragraphs: [
          "Now try the same trade at 1:30. Margin on one lot would be 3,600 USD, and the account holds 1,000. The position cannot be opened at all. The account supports 1,000 ÷ 3,600 = 0.2778 lots, which rounds down to 0.27 — 0.28 would require 1,008 USD of margin against a 1,000 USD balance.",
          "That is the real effect of leverage, and it runs the opposite way to the usual explanation. Low leverage does not make each trade safer — it makes the dangerous trade impossible. High leverage removes that constraint and leaves the sizing decision entirely to you.",
          "At 0.27 lots each pip is 2.70 USD instead of 10.00. The account can now absorb roughly 190 pips rather than 73. Nothing about the market changed; only the size did.",
        ],
      },
      {
        heading: "Sizing from risk, not from margin",
        paragraphs: [
          "The margin requirement tells you what you are allowed to open. It says nothing about what you should. A more useful approach is to start from the loss you are willing to take and work backwards.",
          "If you will risk 2% of a 1,000 USD account, that is 20 USD. If your stop is 40 pips away, then 20 ÷ 40 = 0.50 USD per pip, which is 0.05 lots on a major pair. That is the position size, and it is the same answer whether the account is 1:30 or 1:500. Leverage never entered the calculation.",
          "If the size that comes out of this arithmetic feels too small to be worth trading, that is a signal about the account, not about the method.",
        ],
      },
      {
        heading: "Why regulators cap it",
        paragraphs: [
          "Several jurisdictions limit retail leverage on major pairs to 1:30 or similar. The reason is not that the cap makes any individual trade safer. It is that removing the constraint reliably produces position sizes retail accounts cannot survive, and the aggregate outcome across thousands of clients is worse.",
          "If you are choosing high leverage specifically so you can open a larger position than your capital would otherwise allow, the leverage is not the tool you think it is.",
        ],
      },
    ],
  },
  {
    slug: "spread-commission-swap",
    title: "Spread, commission and swap",
    summary:
      "The three costs on every position, when each one applies, and which account type is cheaper for your size.",
    minutes: 4,
    icon: "costs",
    takeaway:
      "Spread and commission are paid per lot, so neither has a size threshold. Swap is the cost that grows with time rather than size, and it is the one most often forgotten.",
    sections: [
      {
        heading: "Spread: paid the moment you open",
        paragraphs: [
          "Every instrument has two prices: the bid, at which you can sell, and the ask, at which you can buy. The gap between them is the spread, and you cross it on entry. A position is therefore slightly negative the instant it opens, before the market has moved at all.",
          "On a standard lot of a major pair, one pip is 10 USD. A 1.2 pip spread costs 12.00 USD per lot, charged once per round trip.",
        ],
      },
      {
        heading: "Commission: an explicit alternative to a wide spread",
        paragraphs: [
          "A raw-spread account narrows the spread toward zero and charges a separate commission instead. On this platform that is 3.50 USD per lot per side, so 7.00 USD for a round turn.",
          "Both costs scale with position size, which means there is no crossover point where one account overtakes the other — a claim made surprisingly often. Standard costs 12.00 per lot. Raw ECN costs 7.00 plus the raw spread, so it is cheaper while that spread stays under 0.5 pips, and cheaper by the same proportion at 0.1 lots as at 50.",
          "The genuine difference between the two is the minimum deposit: Standard opens at 50 USD, Raw ECN at 500. For a small account, that is what decides it.",
        ],
      },
      {
        heading: "Swap: the cost of time",
        paragraphs: [
          "Holding a position past the daily rollover incurs swap, reflecting the interest rate difference between the two currencies. It can be a charge or a credit, and it applies every night the position stays open. Wednesday is charged at triple rate to cover the weekend.",
          "Swap is the cost that surprises people, because it is invisible on the day you open and compounds quietly afterwards. A position carrying −4.00 USD a night costs 120 USD over a month — which on a small account can exceed everything the trade was likely to make.",
          "Before holding anything for weeks, look up its swap rate and multiply by the nights you expect to hold. If that number is a meaningful fraction of your target, the trade needs rethinking or a different instrument.",
        ],
      },
      {
        heading: "Putting the three together",
        paragraphs: [
          "A single lot on a Standard account, opened and closed the same day, costs 12.00 USD in spread and nothing else. Held for a week at −4.00 a night, it costs 12.00 plus 28.00, or 40.00 USD before the market does anything.",
          "None of these are hidden, and all three are stated on the pricing page before you open an account. The point of setting them out is that costs are the one part of a trade's outcome you can know in advance.",
        ],
      },
    ],
  },
];

export const articleBySlug = (slug: string): Article | undefined =>
  ARTICLES.find((a) => a.slug === slug);
