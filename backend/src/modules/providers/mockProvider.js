/**
 * Development provider adapter. It intentionally does not echo prompt content.
 * @returns {{name: string, type: string, complete(input: {prompt: string}): Promise<string>}}
 */
export function createMockProvider() {
  return {
    name: 'PolicyGate Mock Provider',
    type: 'mock',
    async complete({ prompt }) {
      if (typeof prompt !== 'string') throw new TypeError('Mock provider prompt must be a string.');
      return `Synthetic mock response for a ${prompt.length}-character prompt.`;
    }
  };
}

export const mockProvider = createMockProvider();
