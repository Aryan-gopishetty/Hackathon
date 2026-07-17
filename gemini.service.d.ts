/**
 * GeminiService
 *
 * Thin shared wrapper around the official `@google/genai` SDK.
 * - Initializes a single GoogleGenAI client from GEMINI_API_KEY.
 * - Exposes `generateJson<T>()` for structured output using
 *   `config.responseMimeType = "application/json"` + `config.responseSchema`.
 *
 * IMPORTANT: this helper NEVER throws to callers. If the key is missing,
 * the network call fails, or the model returns malformed JSON, it returns
 * `null` so upstream services can fall back to fixtures / mock data and the
 * widgets keep rendering.
 */
export declare class GeminiService {
    private readonly apiKey;
    private readonly model;
    private client;
    /** Whether Gemini is configured (a key is present). */
    isEnabled(): boolean;
    private getClient;
    /**
     * Generate structured JSON matching the given responseSchema (JSON Schema subset).
     * Returns the parsed object of type T, or `null` on any failure.
     *
     * @param prompt        The user/content prompt.
     * @param responseSchema JSON Schema subset object (types: object/array/string/number/boolean...).
     */
    generateJson<T>(prompt: string, responseSchema: Record<string, unknown>): Promise<T | null>;
}
//# sourceMappingURL=gemini.service.d.ts.map