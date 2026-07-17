var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nitrostack/core';
import { PhotoService } from './photo.service.js';
import { GeminiService } from '../common/gemini.service.js';
import * as fs from 'fs';
import * as path from 'path';
// Lightweight helpers to fetch factual data from Wikimedia/Wikivoyage and
// optionally Google Places when an API key is provided. These enrich the
// context we feed into the LLM so generated `Destination` objects remain
// factual and grounded for any destination worldwide.
async function fetchWikivoyageSummary(query) {
    try {
        const searchUrl = `https://en.wikivoyage.org/w/api.php?action=query&format=json&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3`;
        const sres = await fetch(searchUrl);
        if (!sres.ok)
            return null;
        const sjson = (await sres.json());
        const pages = sjson?.query?.search ?? [];
        if (!pages.length)
            return null;
        // Pick best match and fetch extract + coordinates + top links
        const title = pages[0].title;
        const pageUrl = `https://en.wikivoyage.org/w/api.php?action=query&format=json&prop=extracts|coordinates|links&titles=${encodeURIComponent(title)}&exintro=1&explaintext=1&pllimit=10`;
        const pres = await fetch(pageUrl);
        if (!pres.ok)
            return null;
        const pjson = (await pres.json());
        const pageKey = Object.keys(pjson.query.pages)[0];
        const page = pjson.query.pages[pageKey];
        const extract = page.extract ?? '';
        const coords = page.coordinates ? page.coordinates[0] : null;
        const links = (page.links || []).slice(0, 6).map((l) => l.title);
        let out = `Wikivoyage summary for ${title}: ${extract}`;
        if (coords)
            out += ` Coordinates: ${coords.lat}, ${coords.lon}.`;
        if (links.length)
            out += ` Top links: ${links.join(', ')}.`;
        return out;
    }
    catch {
        return null;
    }
}
async function fetchGooglePlacesContext(query) {
    const key = process.env.GOOGLE_PLACES_API_KEY;
    if (!key)
        return null;
    try {
        // Use the Find Place From Text endpoint for precise single-place lookup.
        const url = `https://maps.googleapis.com/maps/api/place/findplacefromtext/json?input=${encodeURIComponent(query)}&inputtype=textquery&fields=formatted_address,name,rating,opening_hours,geometry&key=${key}`;
        const res = await fetch(url);
        if (!res.ok)
            return null;
        const json = (await res.json());
        const top = (json.candidates || []).slice(0, 5);
        if (!top.length)
            return null;
        const parts = top.map((r) => {
            const name = r.name || '';
            const addr = r.formatted_address || '';
            const rating = r.rating ? `rating:${r.rating}` : '';
            const coords = r.geometry?.location ? `coords:${r.geometry.location.lat},${r.geometry.location.lng}` : '';
            return `${name} ${rating} ${coords} — ${addr}`.trim();
        });
        return `Google Places (findplacefromtext) top results: ${parts.join('; ')}`;
    }
    catch {
        return null;
    }
}
const VALID_TYPES = ['beach', 'cultural', 'mountain', 'city', 'adventure'];
/**
 * JSON Schema (subset) describing the `Destination` shape for Gemini structured output.
 * Field names/types mirror the `Destination` interface exactly so widgets render unchanged.
 */
const DESTINATION_SCHEMA = {
    type: 'object',
    properties: {
        name: { type: 'string' },
        type: { type: 'string', enum: [...VALID_TYPES] },
        tags: { type: 'array', items: { type: 'string' } },
        dailyBudget: { type: 'number' },
        bestFor: { type: 'string' },
        sampleActivities: { type: 'array', items: { type: 'string' } },
        sampleFood: { type: 'array', items: { type: 'string' } },
    },
    required: [
        'name',
        'type',
        'tags',
        'dailyBudget',
        'bestFor',
        'sampleActivities',
        'sampleFood',
    ],
};
let DestinationsService = class DestinationsService {
    photoService;
    geminiService;
    constructor(photoService, geminiService) {
        this.photoService = photoService;
        this.geminiService = geminiService;
    }
    enableLlm = (process.env.ENABLE_LLM_DESTINATIONS ?? 'false').toLowerCase() === 'true';
    /** Seed destinations loaded from fixtures. Doubles as an offline fallback + cache. */
    seed = null;
    /** Dynamically generated destinations, cached in-memory by normalized name/id. */
    dynamicCache = new Map();
    loadSeed() {
        if (this.seed)
            return this.seed;
        try {
            const filePath = path.join(process.cwd(), 'fixtures', 'destinations.json');
            const raw = fs.readFileSync(filePath, 'utf-8');
            this.seed = JSON.parse(raw);
        }
        catch {
            this.seed = [];
        }
        return this.seed;
    }
    /** All seed destinations (used to rank the curated set for recommendations). */
    getAll() {
        return this.loadSeed();
    }
    slugify(value) {
        return value
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
    }
    /**
     * Find a destination by id or name.
     * 1. Check the seed fixtures (fast, deterministic).
     * 2. Check the in-memory dynamic cache.
     * 3. Fall through to a Gemini-structured lookup for ANY destination worldwide.
     *
     * Returns `undefined` only when Gemini is unavailable/fails AND there is no
     * seed/cache match — callers handle that as "not found".
     */
    async findById(id) {
        const norm = id.trim().toLowerCase();
        // 1. Seed match (exact id or name contains)
        const seeded = this.loadSeed().find((d) => d.id === norm || d.name.toLowerCase().includes(norm));
        if (seeded)
            return seeded;
        // 2. Dynamic cache
        const slug = this.slugify(norm);
        const cached = this.dynamicCache.get(slug);
        if (cached)
            return cached;
        // 3. Generate dynamically for any destination in the world
        const generated = await this.generateDestination(id.trim());
        if (generated) {
            this.dynamicCache.set(slug, generated);
            return generated;
        }
        return undefined;
    }
    /**
     * Ask Gemini to structure a real-world destination into the `Destination` shape,
     * then enrich it with a live cover photo. Returns `null` on any failure so callers
     * can degrade gracefully.
     */
    async generateDestination(query) {
        // Attempt to gather factual context from Wikivoyage / Google Places.
        const wiki = await fetchWikivoyageSummary(query);
        const places = await fetchGooglePlacesContext(query);
        // If LLM generation is enabled and the GeminiService is configured, try it first.
        if (this.enableLlm && this.geminiService.isEnabled()) {
            let context = '';
            if (wiki)
                context += `\n\nWIKIVOYAGE:\n${wiki}`;
            if (places)
                context += `\n\nGOOGLE_PLACES:\n${places}`;
            const prompt = `You are a travel database. Using the factual context provided, produce factual travel details for the destination "${query}".` +
                ` Choose the single best-fitting "type" from: beach, cultural, mountain, city, adventure.` +
                ` "tags" should be 4-6 short lowercase keywords (e.g. "snorkeling", "nightlife", "temples").` +
                ` "dailyBudget" is a realistic mid-range per-person daily budget in USD (integer).` +
                ` "bestFor" is one sentence describing who this destination suits.` +
                ` "sampleActivities" is 4-6 real, specific things to do there.` +
                ` "sampleFood" is 4-6 real local dishes or foods to try.` +
                `${context}`;
            const raw = await this.geminiService.generateJson(prompt, DESTINATION_SCHEMA);
            if (raw && raw.name) {
                const candidate = this.coerceRawToDestination(raw, query);
                if (candidate)
                    return candidate;
            }
        }
        // LLM disabled or failed — fallback to deterministic generator using Wikivoyage or seed.
        const deterministic = await this.deterministicFromWiki(query, wiki);
        if (deterministic)
            return deterministic;
        return null;
    }
    coerceRawToDestination(raw, query) {
        const type = VALID_TYPES.includes(raw.type) ? raw.type : 'city';
        const name = String(raw.name).trim() || query;
        const id = this.slugify(name);
        const imageUrl = `https://source.unsplash.com/1600x900/?${encodeURIComponent(name)},travel`;
        return {
            id,
            name,
            type,
            tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 8) : [],
            imageUrl,
            dailyBudget: typeof raw.dailyBudget === 'number' && raw.dailyBudget > 0 ? Math.round(raw.dailyBudget) : 150,
            bestFor: String(raw.bestFor ?? `A great ${type} destination.`),
            sampleActivities: Array.isArray(raw.sampleActivities) ? raw.sampleActivities.map(String).slice(0, 8) : [],
            sampleFood: Array.isArray(raw.sampleFood) ? raw.sampleFood.map(String).slice(0, 8) : [],
        };
    }
    async deterministicFromWiki(query, wikiText) {
        // If we have Wikivoyage content, extract simple heuristics to build a Destination.
        const content = wikiText ?? (await fetchWikivoyageSummary(query));
        const name = query.trim();
        if (!content)
            return null;
        // Simple heuristics: pick a type by keyword presence
        const text = content.toLowerCase();
        let type = 'city';
        if (text.includes('beach') || text.includes('surf') || text.includes('snorkel'))
            type = 'beach';
        else if (text.includes('mountain') || text.includes('hike') || text.includes('summit'))
            type = 'mountain';
        else if (text.includes('temple') || text.includes('museum') || text.includes('cathedral'))
            type = 'cultural';
        else if (text.includes('adventure') || text.includes('rafting') || text.includes('climb'))
            type = 'adventure';
        const tags = Array.from(new Set((text.match(/\b([a-z]{4,})\b/g) || []).slice(0, 20))).slice(0, 6);
        const sampleActivities = (content.split('.').slice(0, 6).map(s => s.trim()).filter(Boolean)).slice(0, 6);
        const sampleFood = ['local cuisine', 'street food', 'seafood'].slice(0, 6);
        const id = this.slugify(name);
        const imageUrl = await this.photoService.getPhotoUrl(`${name} ${type} travel`).catch(() => `https://source.unsplash.com/1600x900/?${encodeURIComponent(name)},travel`);
        return {
            id,
            name,
            type,
            tags,
            imageUrl,
            dailyBudget: 150,
            bestFor: `Good for travelers who enjoy ${tags.slice(0, 3).join(', ')}`,
            sampleActivities: sampleActivities.length ? sampleActivities : ['Sightseeing', 'Local market', 'Walking tour'],
            sampleFood: sampleFood,
        };
    }
    /**
     * Score seed destinations against user preferences and return them ranked best-first.
     * Fetches a live cover photo for the top results.
     *
     * Recommendations still rank the curated seed set (deterministic, fast). Free-text
     * "plan a trip to <anywhere>" flows through `findById` -> dynamic generation instead.
     */
    async recommend(prefs) {
        const days = prefs.days && prefs.days > 0 ? prefs.days : 1;
        const perDayBudget = prefs.budget ? prefs.budget / days : undefined;
        const interests = (prefs.interests ?? []).map((i) => i.toLowerCase());
        const type = prefs.type?.toLowerCase();
        const ranked = this.loadSeed()
            .map((destination) => {
            let score = 0;
            const matchedInterests = [];
            // Type match
            if (type && destination.type.toLowerCase() === type) {
                score += 40;
            }
            // Interest match against tags
            for (const interest of interests) {
                const hit = destination.tags.some((t) => t.toLowerCase().includes(interest) || interest.includes(t.toLowerCase()));
                if (hit) {
                    score += 20;
                    matchedInterests.push(interest);
                }
            }
            // Budget fit (per-day budget must comfortably cover destination daily budget)
            if (perDayBudget !== undefined) {
                if (perDayBudget >= destination.dailyBudget) {
                    score += 25;
                }
                else if (perDayBudget >= destination.dailyBudget * 0.75) {
                    score += 10;
                }
                else {
                    score -= 10;
                }
            }
            return { destination, score, matchedInterests };
        })
            .sort((a, b) => b.score - a.score);
        // Enrich top 4 results with live photos (in parallel)
        const topFour = ranked.slice(0, 4);
        const photos = await Promise.all(topFour.map((r) => this.photoService
            .getPhotoUrl(`${r.destination.name} ${r.destination.type} travel`)
            .catch(() => r.destination.imageUrl)));
        return ranked.map((r, i) => ({
            ...r,
            livePhotoUrl: i < 4 ? photos[i] : r.destination.imageUrl,
        }));
    }
};
DestinationsService = __decorate([
    Injectable({ deps: [PhotoService, GeminiService] }),
    __metadata("design:paramtypes", [PhotoService,
        GeminiService])
], DestinationsService);
export { DestinationsService };
//# sourceMappingURL=destinations.service.js.map