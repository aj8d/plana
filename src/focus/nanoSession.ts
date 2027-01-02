type Session = {
  prompt(input: string, options: { signal: AbortSignal; responseConstraint: object }): Promise<string>;
  destroy(): void;
};
type PromptAPI = {
  create(options: {
    expectedInputs: object[]; expectedOutputs: object[]; signal: AbortSignal;
    initialPrompts: object[]; monitor(events: EventTarget): void;
  }): Promise<Session>;
};

export function createSession(signal: AbortSignal, onProgress: (n: number) => void, system?: string) {
  signal.throwIfAborted();
  const model = (globalThis as { LanguageModel?: PromptAPI }).LanguageModel;
  if (!model) throw new Error('内蔵AIを利用できません。');
  const languages = [{ type: 'text', languages: ['ja'] }];
  return model.create({
    expectedInputs: languages, expectedOutputs: languages, signal,
    initialPrompts: system ? [{ role: 'system', content: system }] : [],
    monitor(events) {
      events.addEventListener('downloadprogress', event => {
        if (!signal.aborted) onProgress((event as ProgressEvent).loaded);
      });
    },
  });
}

// Called directly by the setup button, while Chrome still has user activation.
// The initial session never sees workspace data or submits a prompt.
export async function prepareNano(signal: AbortSignal, onProgress: (n: number) => void) {
  const session = await createSession(signal, onProgress);
  session.destroy();
  signal.throwIfAborted();
}
