import { PhotoService } from './photo.service.js';
import { GeminiService } from '../common/gemini.service.js';
export interface Destination {
    id: string;
    name: string;
    type: string;
    tags: string[];
    imageUrl: string;
    dailyBudget: number;
    bestFor: string;
    sampleActivities: string[];
    sampleFood: string[];
}
export interface ScoredDestination {
    destination: Destination;
    score: number;
    matchedInterests: string[];
    livePhotoUrl: string;
}
export declare class DestinationsService {
    private photoService;
    private geminiService;
    constructor(photoService: PhotoService, geminiService: GeminiService);
    private readonly enableLlm;
    /** Seed destinations loaded from fixtures. Doubles as an offline fallback + cache. */
    private seed;
    /** Dynamically generated destinations, cached in-memory by normalized name/id. */
    private dynamicCache;
    private loadSeed;
    /** All seed destinations (used to rank the curated set for recommendations). */
    getAll(): Destination[];
    private slugify;
    /**
     * Find a destination by id or name.
     * 1. Check the seed fixtures (fast, deterministic).
     * 2. Check the in-memory dynamic cache.
     * 3. Fall through to a Gemini-structured lookup for ANY destination worldwide.
     *
     * Returns `undefined` only when Gemini is unavailable/fails AND there is no
     * seed/cache match — callers handle that as "not found".
     */
    findById(id: string): Promise<Destination | undefined>;
    /**
     * Ask Gemini to structure a real-world destination into the `Destination` shape,
     * then enrich it with a live cover photo. Returns `null` on any failure so callers
     * can degrade gracefully.
     */
    private generateDestination;
    private coerceRawToDestination;
    private deterministicFromWiki;
    /**
     * Score seed destinations against user preferences and return them ranked best-first.
     * Fetches a live cover photo for the top results.
     *
     * Recommendations still rank the curated seed set (deterministic, fast). Free-text
     * "plan a trip to <anywhere>" flows through `findById` -> dynamic generation instead.
     */
    recommend(prefs: {
        budget?: number;
        days?: number;
        type?: string;
        interests?: string[];
    }): Promise<ScoredDestination[]>;
}
//# sourceMappingURL=destinations.service.d.ts.map