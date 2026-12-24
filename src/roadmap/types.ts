// The roadmap reads from the goal down to the earliest prerequisite.
export type Context = { goal: string; steps: string[] };

// Only steps added by the latest message. A current position needs confirmation.
export type Turn = { goal: string; steps: string[]; current: string | null };
