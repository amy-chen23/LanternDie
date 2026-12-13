import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { PageHeader } from './PageHeader';
import { Text, TextInput } from '../lib/typography';
import { DeviceMap } from './DeviceMap';
import type { DeviceCoordinates, DeviceLocationStatus } from '../hooks/useDeviceLocation';
import { loadMapZoneSummary, mapRadiusOptions } from '../lib/report-map-locations';
import type { MapRadiusMiles, MapZoneSummary } from '../lib/report-map-locations';
import { searchMapLocation } from '../lib/map-location-search';

export function LocationMap({
  coordinates,
  status,
  error,
  revision,
  recenter,
  viewerId,
}: {
  coordinates: DeviceCoordinates | null;
  status: DeviceLocationStatus;
  error: string | null;
  revision: number;
  recenter: () => void;
  viewerId: string | null;
}) {
  const [zoneSummary, setZoneSummary] = useState<MapZoneSummary | null>(null);
  const [zoneStatus, setZoneStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'signed-out'>('idle');
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [zoneRetry, setZoneRetry] = useState(0);
  const [radiusMiles, setRadiusMiles] = useState<MapRadiusMiles>(5);
  const [searchText, setSearchText] = useState('');
  const [searchedLocation, setSearchedLocation] = useState<DeviceCoordinates | null>(null);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const mapCenter = searchedLocation ?? coordinates;

  const statusText = status === 'permission-denied'
    ? 'Location permission is off. Allow location access to center the map.'
    : status === 'unavailable'
      ? coordinates
        ? 'Could not refresh your location. The map is still showing your last fix.'
        : error
          ? `Location unavailable. ${error}`
          : 'Location unavailable. Check your device settings and try again.'
      : 'Finding your current location…';

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let hasLoaded = false;
    setZoneSummary(null);
    setZoneError(null);
    if (!viewerId) {
      setZoneStatus('signed-out');
      return () => { active = false; };
    }
    if (!mapCenter) {
      setZoneStatus('idle');
      return () => { active = false; };
    }

    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      if (!hasLoaded) setZoneStatus('loading');
      try {
        const summary = await loadMapZoneSummary(mapCenter, radiusMiles);
        if (!active) return;
        hasLoaded = true;
        setZoneSummary(summary);
        setZoneError(null);
        setZoneStatus('ready');
      } catch (loadError) {
        if (!active) return;
        setZoneError(loadError instanceof Error ? loadError.message : 'Unexpected response.');
        setZoneStatus('error');
      } finally {
        inFlight = false;
      }
    };
    const refreshIfActive = () => {
      if (AppState.currentState === 'active') void refresh();
    };

    void refresh();
    const timer = setInterval(refreshIfActive, 60_000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    if (Platform.OS === 'web') window.addEventListener('focus', refreshIfActive);
    return () => {
      active = false;
      clearInterval(timer);
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('focus', refreshIfActive);
    };
  }, [viewerId, mapCenter?.latitude, mapCenter?.longitude, radiusMiles, zoneRetry]);

  const submitSearch = async () => {
    const query = searchText.trim();
    if (!query) {
      setSearchError('Enter a city or address to search.');
      setSearchFeedback(null);
      return;
    }

    setSearching(true);
    setSearchError(null);
    setSearchFeedback(null);
    try {
      const result = await searchMapLocation(query);
      if (!result) {
        setSearchError('No matching location found. Try a nearby city or a more specific address.');
        return;
      }
      setSearchedLocation({ latitude: result.latitude, longitude: result.longitude });
      setSearchFeedback(`Showing ${result.label}`);
    } catch (cause) {
      setSearchError(cause instanceof Error ? cause.message : 'Location search failed unexpectedly.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <View style={styles.screen}>
      <PageHeader action={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={coordinates ? 'Recenter map' : 'Try location again'}
          disabled={status === 'loading'}
          onPress={() => {
            if (coordinates) {
              setSearchedLocation(null);
              setSearchFeedback(null);
            }
            recenter();
          }}
          style={({ pressed }) => [styles.recenterButton, pressed && styles.pressed, status === 'loading' && styles.disabled]}
        >
          <Text style={styles.recenterText}>
            {status === 'loading' && !coordinates ? 'Locating…' : coordinates ? 'Recenter' : 'Try again'}
          </Text>
        </Pressable>
      } />
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search map location"
          placeholder="Search a city or address"
          placeholderTextColor="#696969"
          value={searchText}
          onChangeText={setSearchText}
          onSubmitEditing={() => { void submitSearch(); }}
          returnKeyType="search"
          autoCapitalize="words"
          autoCorrect={false}
          editable={!searching}
          style={styles.searchInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go to searched location"
          disabled={searching}
          onPress={() => { void submitSearch(); }}
          style={({ pressed }) => [styles.searchButton, pressed && styles.pressed, searching && styles.disabled]}
        >
          <Text style={styles.searchButtonText}>{searching ? 'Searching…' : 'Go'}</Text>
        </Pressable>
      </View>
      {searchError || searchFeedback ? (
        <Text accessibilityLiveRegion="polite" style={searchError ? styles.searchError : styles.searchFeedback}>
          {searchError ?? searchFeedback}
        </Text>
      ) : null}
      {status !== 'ready' && coordinates ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>{statusText}</Text>
      ) : null}
      <View style={styles.radiusSection}>
        <Text style={styles.radiusLabel}>REPORT RADIUS</Text>
        <View style={styles.radiusOptions}>
          {mapRadiusOptions.map(option => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={`${option} mile radius`}
              accessibilityState={{ selected: radiusMiles === option }}
              onPress={() => setRadiusMiles(option)}
              style={({ pressed }) => [
                styles.radiusOption,
                radiusMiles === option && styles.radiusOptionSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.radiusOptionText, radiusMiles === option && styles.radiusOptionTextSelected]}>
                {option} mi
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.pinLegend}>
        <View style={styles.userPin} />
        <Text style={styles.pinLegendText}>You</Text>
        <View style={styles.communityPin} />
        <Text style={styles.pinLegendText}>Shared photo location</Text>
      </View>
      <View style={styles.mapFrame}>
        {mapCenter ? (
          <DeviceMap
            coordinate={mapCenter}
            userCoordinate={coordinates ?? undefined}
            recenterKey={`${revision}-${radiusMiles}-${mapCenter.latitude}-${mapCenter.longitude}`}
            communityLocations={zoneSummary?.locations ?? []}
            radiusMiles={radiusMiles}
            title={searchedLocation ? 'Map centered on searched location' : 'Map centered on your location'}
          />
        ) : (
          <View accessibilityLiveRegion="polite" style={styles.locationState}>
            {status === 'idle' || status === 'loading'
              ? <ActivityIndicator color="#F72D33" size="large" />
              : null}
            <Text style={styles.locationMessage}>{statusText}</Text>
          </View>
        )}
      </View>
      <View style={styles.zoneSummary}>
        <Text style={styles.zoneHeading}>ACTIVE LANTERNFLY REPORTS</Text>
        <Text accessibilityLiveRegion="polite" style={styles.zoneCount}>
          {zoneStatus === 'ready'
            ? `${zoneSummary?.reportCount ?? 0} within ${radiusMiles} mile${radiusMiles === 1 ? '' : 's'}`
            : zoneStatus === 'loading'
              ? `Loading reports within ${radiusMiles} mile${radiusMiles === 1 ? '' : 's'}…`
              : zoneStatus === 'error'
                ? `Report count unavailable: ${zoneError}`
                : zoneStatus === 'signed-out'
                  ? 'Sign in to see shared report counts.'
                  : 'Set a map location to see nearby reports.'}
        </Text>
        {zoneStatus === 'error' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading area reports"
            onPress={() => setZoneRetry(value => value + 1)}
            style={styles.retryZone}
          >
            <Text style={styles.retryZoneText}>Retry</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.localStar}>
        <Text style={styles.localStarTitle}>LOCAL STAR</Text>
        {zoneStatus === 'ready' && zoneSummary?.leaders.length
          ? zoneSummary.leaders.map((leader, index) => (
            <Text key={`${leader.displayName}-${index}`} style={styles.localStarLeader}>
              {leader.displayName} · {leader.verifiedKills} verified kills
            </Text>
          ))
          : (
            <Text style={styles.localStarMessage}>
              {zoneStatus === 'ready'
                ? 'No verified-kill leader in this area yet.'
                : zoneStatus === 'loading'
                  ? 'Finding the local leader…'
                  : zoneStatus === 'error'
                    ? 'Local Star is unavailable until area data loads.'
                    : zoneStatus === 'signed-out'
                      ? 'Sign in to see the local leader.'
                      : 'Set a map location to see the local leader.'}
            </Text>
          )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 12 },
  radiusSection: { marginBottom: 8 },
  radiusLabel: { color: '#696969', fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 5 },
  radiusOptions: { flexDirection: 'row', gap: 7 },
  radiusOption: { flex: 1, minHeight: 36, justifyContent: 'center', alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#D1D1D1', backgroundColor: '#FFFFFF' },
  radiusOptionSelected: { backgroundColor: '#AAB07A', borderColor: '#AAB07A' },
  radiusOptionText: { color: '#696969', fontSize: 12, fontWeight: '700' },
  radiusOptionTextSelected: { color: '#111111' },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  searchInput: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: '#D1D1D1', borderRadius: 8, paddingHorizontal: 12, color: '#111111', backgroundColor: '#FFFFFF', fontSize: 14 },
  searchButton: { minHeight: 44, minWidth: 58, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: '#AAB07A' },
  searchButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  searchError: { color: '#B42318', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  searchFeedback: { color: '#696969', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  recenterButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: '#F72D33' },
  recenterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.65 },
  notice: { color: '#696969', fontSize: 12, lineHeight: 18, marginBottom: 10 },
  zoneSummary: { marginTop: 9, padding: 10, borderRadius: 10, backgroundColor: '#F5F5F5' },
  zoneHeading: { color: '#696969', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  zoneCount: { color: '#111111', fontSize: 15, fontWeight: '700', marginTop: 3 },
  retryZone: { alignSelf: 'flex-start', marginTop: 4, paddingVertical: 4, paddingHorizontal: 8 },
  retryZoneText: { color: '#111111', fontSize: 11, fontWeight: '700' },
  localStar: { marginTop: 7, padding: 10, borderRadius: 10, backgroundColor: '#F5F5F5' },
  localStarTitle: { color: '#696969', fontSize: 9, fontWeight: '800', letterSpacing: 0.8, marginBottom: 3 },
  localStarLeader: { color: '#111111', fontSize: 13, fontWeight: '700', lineHeight: 19 },
  localStarMessage: { color: '#696969', fontSize: 12, lineHeight: 17 },
  mapFrame: { flex: 1, minHeight: 240, overflow: 'hidden', borderRadius: 12, backgroundColor: '#E8E8E8' },
  locationState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  locationMessage: { color: '#696969', fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 12 },
  userPin: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2364D2' },
  communityPin: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#F72D33', marginLeft: 8 },
  pinLegendText: { color: '#696969', fontSize: 10, lineHeight: 14 },
  pinLegend: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 7 },
});
