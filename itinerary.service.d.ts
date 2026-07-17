import { DestinationsService } from '../planning/destinations.service.js';
import { GeminiService } from '../common/gemini.service.js';
export interface ItineraryDay {
    dayId: string;
    day: number;
    title: string;
    imageUrl: string;
    places: string[];
    activities: string[];
    food: string[];
    estimatedBudget: number;
}
export interface Itinerary {
    destinationId: string;
    destinationName: string;
    type: string;
    imageUrl: string;
    days: number;
    totalEstimatedBudget: number;
    currency: string;
    dayPlans: ItineraryDay[];
}
export declare class ItineraryService {
    private destinationsService;
    private geminiService;
    constructor(destinationsService: DestinationsService, geminiService: GeminiService);
    private readonly enableLlm;
    private rotate;
    build(destinationQuery: string, days: number): Promise<Itinerary | null>;
    private buildForDestination;
    getDay(dayId: string): Promise<{
        itinerary: Itinerary;
        day: ItineraryDay;
    } | null>;
}
//# sourceMappingURL=itinerary.service.d.ts.map