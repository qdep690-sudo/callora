'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { InfluencerCard, InfluencerCardData } from '@/components/influencer-card';

const LANGUAGES = ['all', 'English', 'Hindi', 'Tamil', 'Telugu', 'Marathi', 'Bengali', 'Punjabi', 'Malayalam', 'Urdu'];

function ExploreContent() {
  const sp = useSearchParams();
  const [items, setItems] = useState<InfluencerCardData[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(sp.get('search') || '');
  const [category, setCategory] = useState(sp.get('category') || 'all');
  const [language, setLanguage] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(sp.get('onlineOnly') === 'true');
  const [sort, setSort] = useState(sp.get('sort') || 'popularity');

  useEffect(() => {
    apiFetch('/influencers/categories', { skipAuth: true })
      .then((data) => setCategories(data || []))
      .catch(() => {});
  }, []);

  const loadInfluencers = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (category !== 'all') params.set('category', category);
    if (language !== 'all') params.set('language', language);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (minRating) params.set('minRating', minRating);
    if (onlineOnly) params.set('onlineOnly', 'true');
    if (sort) params.set('sort', sort);
    params.set('limit', '24');

    try {
      const res = await apiFetch(`/influencers?${params.toString()}`, { skipAuth: true });
      setItems(res?.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [search, category, language, maxPrice, minRating, onlineOnly, sort]);

  useEffect(() => {
    const t = setTimeout(loadInfluencers, 200);
    return () => clearTimeout(t);
  }, [loadInfluencers]);

  const resetFilters = () => {
    setSearch('');
    setCategory('all');
    setLanguage('all');
    setMaxPrice('');
    setMinRating('');
    setOnlineOnly(false);
    setSort('popularity');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Explore Influencers</h1>
          <p className="mt-1 text-sm text-[rgb(var(--fg-muted))]">
            Filter by category, language, ratings, availability, and per-minute coin rate.
          </p>
        </div>
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[rgb(var(--fg-muted))]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search creators, skills, topics..."
            className="input-field !pl-10"
          />
        </div>
      </div>

      {/* Category chips */}
      <div id="categories" className="flex gap-2 overflow-x-auto pb-3 mb-5">
        <button
          onClick={() => setCategory('all')}
          className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold border transition ${
            category === 'all'
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'border-[rgb(var(--border))] hover:bg-[rgb(var(--surface-muted))]'
          }`}
        >
          All Categories
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.slug)}
            className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold border transition ${
              category === c.slug
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-[rgb(var(--border))] hover:bg-[rgb(var(--surface-muted))]'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="card p-4 mb-8 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[rgb(var(--fg-muted))] mr-1">
          <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
        </span>
        <select value={language} onChange={(e) => setLanguage(e.target.value)} className="input-field !w-auto !py-1.5 text-xs">
          {LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l === 'all' ? 'All Languages' : l}
            </option>
          ))}
        </select>
        <select value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="input-field !w-auto !py-1.5 text-xs">
          <option value="">Any Rate</option>
          <option value="20">Up to 20 coins/min</option>
          <option value="35">Up to 35 coins/min</option>
          <option value="50">Up to 50 coins/min</option>
          <option value="100">Up to 100 coins/min</option>
        </select>
        <select value={minRating} onChange={(e) => setMinRating(e.target.value)} className="input-field !w-auto !py-1.5 text-xs">
          <option value="">Any Rating</option>
          <option value="4.5">4.5★ & up</option>
          <option value="4.8">4.8★ & up</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field !w-auto !py-1.5 text-xs">
          <option value="popularity">Sort: Popularity</option>
          <option value="online">Sort: Online First</option>
          <option value="price_asc">Rate: Low to High</option>
          <option value="price_desc">Rate: High to Low</option>
          <option value="rating">Highest Rated</option>
          <option value="newest">Recently Joined</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer ml-auto">
          <input
            type="checkbox"
            checked={onlineOnly}
            onChange={(e) => setOnlineOnly(e.target.checked)}
            className="rounded border-[rgb(var(--border))] accent-emerald-500 h-4 w-4"
          />
          Online Only
        </label>
        <button onClick={resetFilters} className="btn-ghost !py-1.5 !px-2.5 text-xs">
          <X className="h-3.5 w-3.5" /> Reset
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="card h-80 animate-pulse bg-[rgb(var(--surface-muted))]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card p-16 text-center">
          <p className="font-semibold text-lg">No creators match your filters</p>
          <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">Try widening your price range or clearing filters.</p>
          <button onClick={resetFilters} className="btn-primary mt-5">
            Clear All Filters
          </button>
        </div>
      ) : (
        <>
          <p className="text-xs text-[rgb(var(--fg-muted))] mb-4">{items.length} creators found</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {items.map((inf) => (
              <InfluencerCard key={inf.id} inf={inf} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm text-[rgb(var(--fg-muted))]">Loading marketplace...</div>}>
      <ExploreContent />
    </Suspense>
  );
}
