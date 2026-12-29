// The roadmap reads from the goal down to the earliest prerequisite.
export type Context = { goal: string; steps: string[] };

// Only steps added by the latest message. A current position needs confirmation.
export type Turn = {
  goal: string;
  steps: string[];
  current: string | null;
  // Local-only anchor when the user says an existing milestone is behind them.
  after?: string;
};

// Review walks from current towards the goal. gap 0 lies between goal and steps[0].
export type ReviewContext = Context & { current: string };
export type Proposal = { gap: number; title: string; reason: string };
