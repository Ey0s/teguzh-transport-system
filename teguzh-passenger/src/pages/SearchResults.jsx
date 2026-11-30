import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { SlidersHorizontal, ArrowLeft, Search, Filter, AlertCircle, Bus } from 'lucide-react';
import { tripsApi } from '../api/trips.js';
import { useLang } from '../context/LanguageContext.jsx';
import TripCard from '../components/TripCard.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import styles from './SearchResults.module.css';

export default function SearchResults() {
  const [searchParams] = useSearchParams();
  const { t } = useLang();

  const origin = searchParams.get('origin') || '';
  const destination = searchParams.get('destination') || '';
  const date = searchParams.get('date') || '';
  const passengers = searchParams.get('passengers') || '1';

  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('price-asc');
  const [selectedCompany, setSelectedCompany] = useState('ALL');

  useEffect(() => {
    async function loadTrips() {
      setLoading(true);
      try {
        const res = await tripsApi.search({ origin, destination, date });
        let list = res.data?.trips || [];

        // If the query filter returned 0 trips, load all available scheduled trips from backend
        if (list.length === 0 && (origin || destination)) {
          const allRes = await tripsApi.search({});
          const allList = allRes.data?.trips || [];
          if (allList.length > 0) {
            list = allList;
          }
        }

        setTrips(list);
      } catch (err) {
        setTrips([]);
      } finally {
        setLoading(false);
      }
    }
    loadTrips();
  }, [origin, destination, date]);

  // Extract unique companies for filtering
  const companies = useMemo(() => {
    const set = new Set();
    trips.forEach((tr) => {
      const name = tr.company_name || tr.bus?.company?.company_name;
      if (name) set.add(name);
    });
    return Array.from(set);
  }, [trips]);

  // Sort & filter
  const filteredTrips = useMemo(() => {
    let result = [...trips];

    if (selectedCompany !== 'ALL') {
      result = result.filter((tr) => (tr.company_name || tr.bus?.company?.company_name) === selectedCompany);
    }

    result.sort((a, b) => {
      const priceA = parseFloat(trPrice(a));
      const priceB = parseFloat(trPrice(b));
      const timeA = a.departure_time || a.schedule?.departure_time || '00:00:00';
      const timeB = b.departure_time || b.schedule?.departure_time || '00:00:00';

      if (sortBy === 'price-asc') return priceA - priceB;
      if (sortBy === 'price-desc') return priceB - priceA;
      if (sortBy === 'time-asc') return timeA.localeCompare(timeB);
      return 0;
    });

    return result;
  }, [trips, selectedCompany, sortBy]);

  function trPrice(tr) {
    return tr.price !== undefined ? tr.price : (tr.schedule?.price || 0);
  }

  return (
    <div className={`page ${styles.searchResultsPage}`}>
      <div className="container">
        {/* Navigation & Summary Bar */}
        <div className={styles.topBar}>
          <Link to="/" className={styles.backLink}>
            <ArrowLeft size={18} />
            <span>{t('back')}</span>
          </Link>

          <div className={styles.searchSummary}>
            <div className={styles.routePill}>
              <span className={styles.pillOrigin}>{origin || 'All Origins'}</span>
              <span className={styles.pillArrow}>→</span>
              <span className={styles.pillDestination}>{destination || 'All Destinations'}</span>
            </div>
            {date && <span className={styles.dateBadge}>{date}</span>}
            <span className={styles.passengersBadge}>
              {passengers} {passengers === '1' ? 'Seat' : 'Seats'}
            </span>
          </div>
        </div>

        {/* Filters and Controls */}
        <div className={`glass-card ${styles.controlsBar}`}>
          <div className={styles.controlGroup}>
            <Filter size={16} className={styles.controlIcon} />
            <label className={styles.controlLabel}>{t('filterByCompany')}:</label>
            <select
              value={selectedCompany}
              onChange={(e) => setSelectedCompany(e.target.value)}
              className={styles.controlSelect}
            >
              <option value="ALL">All Companies ({trips.length})</option>
              {companies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.controlGroup}>
            <SlidersHorizontal size={16} className={styles.controlIcon} />
            <label className={styles.controlLabel}>{t('sortBy')}:</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className={styles.controlSelect}
            >
              <option value="price-asc">{t('sortPriceLow')}</option>
              <option value="price-desc">{t('sortPriceHigh')}</option>
              <option value="time-asc">{t('sortDeparture')}</option>
            </select>
          </div>
        </div>

        {/* Results Stream */}
        {loading ? (
          <LoadingSpinner fullPage text="Finding available buses from database..." />
        ) : filteredTrips.length === 0 ? (
          <div className={`glass-card ${styles.emptyState}`}>
            <AlertCircle size={48} className={styles.emptyIcon} />
            <h3 className={styles.emptyTitle}>{t('noTripsFound')}</h3>
            <p className={styles.emptyText}>
              There are no scheduled trips matching your exact route or company filter.
            </p>
            <Link to="/" className="btn-primary" style={{ marginTop: 'var(--space-4)' }}>
              <Search size={16} />
              <span>{t('tryDifferentSearch')}</span>
            </Link>
          </div>
        ) : (
          <div className={styles.tripsList}>
            <div className={styles.resultsCount}>
              Showing <strong>{filteredTrips.length}</strong> available trips from live schedules
            </div>
            {filteredTrips.map((trip) => (
              <TripCard key={trip.id} trip={trip} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
