var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Injectable } from '@nitrostack/core';
import { GoogleGenAI } from '@google/genai';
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
let GeminiService = class GeminiService {
    apiKey = process.env.GEMINI_API_KEY ?? '';
    model = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash';
    client = null;
    /** Whether Gemini is configured (a key is present). */
    isEnabled() {
        return this.apiKey.length > 0;
    }
    getClient() {
        if (!this.isEnabled())
            return null;
        if (!this.client) {
            this.client = new GoogleGenAI({ apiKey: this.apiKey });
        }
        return this.client;
    }
    /**
     * Generate structured JSON matching the given responseSchema (JSON Schema subset).
     * Returns the parsed object of type T, or `null` on any failure.
     *
     * @param prompt        The user/content prompt.
     * @param responseSchema JSON Schema subset object (types: object/array/string/number/boolean...).
     */
    async generateJson(prompt, responseSchema) {
        const client = this.getClient();
        if (!client)
            return null;
        try {
            const response = await client.models.generateContent({
                model: this.model,
                contents: prompt,
                config: {
                    responseMimeType: 'application/json',
                    responseSchema: responseSchema,
                },
            });
            const text = response.text;
            if (!text)
                return null;
            return JSON.parse(text);
        }
        catch {
            return null;
        }
    }
};
GeminiService = __decorate([
    Injectable()
], GeminiService);
export { GeminiService };
//# sourceMappingURL=gemini.service.js.map