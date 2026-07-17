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
import { DestinationsService } from '../planning/destinations.service.js';
import { GeminiService } from '../common/gemini.service.js';
const DAY_THEMES = [
    'Arrival & First Impressions',
    'Highlights & Sightseeing',
    'Adventure & Activities',
    'Local Culture & Food',
    'Relaxation & Beach Time',
    'Hidden Gems & Exploration',
    'Nightlife & Entertainment',
    'Farewell & Souvenirs',
];
let ItineraryService = class ItineraryService {
    destinationsService;
    geminiService;
    constructor(destinationsService, geminiService) {
        this.destinationsService = destinationsService;
        this.geminiService = geminiService;
    }
    enableLlm = (process.env.ENABLE_LLM_ITINERARY ?? 'false').toLowerCase() === 'true';
    rotate(arr, index) {
        if (arr.length === 0)
            return undefined;
        return arr[index % arr.length];
    }
    async build(destinationQuery, days) {
        const dest = await this.destinationsService.findById(destinationQuery);
        if (!dest)
            return null;
        // Use LLM-generated itineraries only when explicitly enabled via env.
        if (this.enableLlm && this.geminiService.isEnabled()) {
            try {
                const schema = {
                    type: 'object',
                    properties: {
                        dayPlans: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    day: { type: 'number' },
                                    title: { type: 'string' },
                                    places: { type: 'array', items: { type: 'string' } },
                                    activities: { type: 'array', items: { type: 'string' } },
                                    food: { type: 'array', items: { type: 'string' } },
                                    estimatedBudget: { type: 'number' },
                                },
                                required: ['day', 'title', 'places', 'activities', 'food', 'estimatedBudget'],
                            },
                        },
                    },
                    required: ['dayPlans'],
                };
                const prompt = `Create a ${Math.max(1, Math.min(days, 14))}-day itinerary for ${dest.name}.` +
                    ` Use the destination details: type=${dest.type}, dailyBudget=${dest.dailyBudget}.` +
                    ` Produce realistic places, activities, food suggestions and per-day estimatedBudget.`;
                const generated = await this.geminiService.generateJson(prompt, schema);
                if (generated && Array.isArray(generated.dayPlans) && generated.dayPlans.length) {
                    // Map into our Itinerary shape
                    const safeDays = Math.max(1, Math.min(days, 14));
                    const dayPlans = generated.dayPlans.slice(0, safeDays).map((d) => ({
                        dayId: `${dest.id}-day-${d.day}`,
                        day: d.day,
                        title: d.title,
                        imageUrl: dest.imageUrl,
                        places: Array.isArray(d.places) ? d.places : [],
                        activities: Array.isArray(d.activities) ? d.activities : [],
                        food: Array.isArray(d.food) ? d.food : [],
                        estimatedBudget: typeof d.estimatedBudget === 'number' ? Math.round(d.estimatedBudget) : dest.dailyBudget,
                    }));
                    return {
                        destinationId: dest.id,
                        destinationName: dest.name,
                        type: dest.type,
                        imageUrl: dest.imageUrl,
                        days: dayPlans.length,
                        totalEstimatedBudget: dayPlans.reduce((s, p) => s + (p.estimatedBudget || 0), 0),
                        currency: 'USD',
                        dayPlans,
                    };
                }
            }
            catch {
                // Fall back to deterministic generation below
            }
        }
        return this.buildForDestination(dest, days);
    }
    buildForDestination(dest, days) {
        const safeDays = Math.max(1, Math.min(days, 14));
        const dayPlans = [];
        for (let i = 0; i < safeDays; i++) {
            const dayNum = i + 1;
            const theme = i === 0
                ? DAY_THEMES[0]
                : i === safeDays - 1 && safeDays > 1
                    ? 'Farewell & Souvenirs'
                    : this.rotate(DAY_THEMES.slice(1, DAY_THEMES.length - 1), i - 1);
            const places = [
                this.rotate(dest.sampleActivities, i),
                this.rotate(dest.sampleActivities, i + 1),
            ].filter(Boolean);
            const activities = [
                `Morning: ${this.rotate(dest.sampleActivities, i)}`,
                `Afternoon: explore ${dest.name} — ${this.rotate(dest.sampleActivities, i + 2)}`,
                i === 0
                    ? 'Evening: settle in and enjoy a welcome dinner'
                    : `Evening: unwind and sample the local scene`,
            ];
            const food = [
                `Lunch: ${this.rotate(dest.sampleFood, i)}`,
                `Dinner: ${this.rotate(dest.sampleFood, i + 1)}`,
            ];
            dayPlans.push({
                dayId: `${dest.id}-day-${dayNum}`,
                day: dayNum,
                title: `Day ${dayNum}: ${theme}`,
                imageUrl: dest.imageUrl,
                places,
                activities,
                food,
                estimatedBudget: dest.dailyBudget,
            });
        }
        return {
            destinationId: dest.id,
            destinationName: dest.name,
            type: dest.type,
            imageUrl: dest.imageUrl,
            days: safeDays,
            totalEstimatedBudget: dest.dailyBudget * safeDays,
            currency: 'USD',
            dayPlans,
        };
    }
    async getDay(dayId) {
        // dayId format: <destinationId>-day-<n>
        const match = dayId.trim().toLowerCase().match(/^(.*)-day-(\d+)$/);
        if (!match)
            return null;
        const destId = match[1];
        const dayNum = parseInt(match[2], 10);
        const dest = await this.destinationsService.findById(destId);
        if (!dest)
            return null;
        const itinerary = await this.build(dest.id, Math.max(dayNum, dayNum));
        if (!itinerary)
            return null;
        const day = itinerary.dayPlans.find((d) => d.day === dayNum);
        if (!day)
            return null;
        return { itinerary, day };
    }
};
ItineraryService = __decorate([
    Injectable({ deps: [DestinationsService, GeminiService] }),
    __metadata("design:paramtypes", [DestinationsService,
        GeminiService])
], ItineraryService);
export { ItineraryService };
//# sourceMappingURL=itinerary.service.js.map