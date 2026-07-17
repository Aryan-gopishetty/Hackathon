var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable, Cache } from '@nitrostack/core';
/**
 * PhotoService
 *
 * Fetches high-quality destination photos from Unsplash.
 * - If UNSPLASH_ACCESS_KEY is set, uses the official search API for precise results.
 * - Falls back to the keyless `source.unsplash.com` random-image endpoint.
 *
 * Results are cached for 1 hour per query keyword to respect free-tier limits.
 */
let PhotoService = class PhotoService {
    accessKey = process.env.UNSPLASH_ACCESS_KEY ?? '';
    pixabayKey = process.env.PIXABAY_API_KEY ?? '';
    /**
     * Returns a photo URL for the given search query.
     * Cached 1 hour per unique query string.
     */
    async getPhotoUrl(query) {
        // Prefer Pixabay when available (user requested PIXABAY_API_KEY only),
        // then fall back to Unsplash (keyed), then keyless Unsplash.
        if (this.pixabayKey) {
            try {
                const p = await this.fetchFromPixabay(query);
                if (p)
                    return p;
            }
            catch { }
        }
        if (this.accessKey) {
            try {
                return await this.fetchFromApi(query);
            }
            catch {
                // continue to keyless fallback
            }
        }
        const encoded = encodeURIComponent(query);
        return `https://source.unsplash.com/1600x900/?${encoded},travel`;
    }
    /**
     * Fetch via the official Unsplash Search Photos API (requires access key).
     */
    async fetchFromApi(query) {
        try {
            const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=1&orientation=landscape`;
            const res = await fetch(url, {
                headers: { Authorization: `Client-ID ${this.accessKey}` },
            });
            if (!res.ok) {
                throw new Error(`Unsplash API error: ${res.status}`);
            }
            const json = (await res.json());
            if (json.results && json.results.length > 0) {
                return json.results[0].urls.regular;
            }
            // Fallback if no results
            return this.keylessFallback(query);
        }
        catch {
            return this.keylessFallback(query);
        }
    }
    async fetchFromPexels(query) {
        // Pexels support removed: Pixabay is the primary fallback per user request.
        return null;
    }
    async fetchFromPixabay(query) {
        try {
            const url = `https://pixabay.com/api/?key=${encodeURIComponent(this.pixabayKey)}&q=${encodeURIComponent(query)}&image_type=photo&per_page=3&safesearch=true`;
            const res = await fetch(url);
            if (!res.ok)
                return null;
            const json = (await res.json());
            if (json.hits && json.hits.length)
                return json.hits[0].largeImageURL || json.hits[0].webformatURL;
            return null;
        }
        catch {
            return null;
        }
    }
    keylessFallback(query) {
        const encoded = encodeURIComponent(query);
        return `https://source.unsplash.com/1600x900/?${encoded},travel`;
    }
};
__decorate([
    Cache({
        ttl: 3600,
        key: (query) => `photo:${String(query).toLowerCase().replace(/\s+/g, '-')}`,
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PhotoService.prototype, "getPhotoUrl", null);
PhotoService = __decorate([
    Injectable()
], PhotoService);
export { PhotoService };
//# sourceMappingURL=photo.service.js.map