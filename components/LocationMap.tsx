import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { PageHeader } from './PageHeader';
import { Text, TextInput } from '../lib/typography';
import { DeviceMap } from './DeviceMap';
import type { DeviceCoordinates, DeviceLocationStatus } from '../hooks/useDeviceLocation';
import { loadCommunityMapLocations } from '../lib/report-map-locations';
import type { CommunityMapLocation } from '../lib/community-map-locations';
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
  const [communityLocations, setCommunityLocations] = useState<CommunityMapLocation[]>([]);
  const [pinsStatus, setPinsStatus] = useState<'loading' | 'ready' | 'error' | 'signed-out'>('loading');
  const [pinsError, setPinsError] = useState<string | null>(null);
  const [pinsRetry, setPinsRetry] = useState(0);
  const [searchText, setSearchText] = useState('');
  const [searchedLocation, setSearchedLocation] = useState<DeviceCoordinates | null>(null);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let active = true;
    setCommunityLocations([]);
    setPinsError(null);
    if (!viewerId) {
      setPinsStatus('signed-out');
      return () => { active = false; };
    }

    setPinsStatus('loading');
    loadCommunityMapLocations().then(locations => {
      if (!active) return;
      setCommunityLocations(locations);
      setPinsStatus('ready');
    }).catch(loadError => {
      if (!active) return;
      setPinsError(loadError instanceof Error ? loadError.message : 'Unexpected response.');
      setPinsStatus('error');
    });

    return () => { active = false; };
  }, [viewerId, pinsRetry]);

  const statusText = status === 'permission-denied'
    ? 'Location permission is off. Allow location access to center the map.'
    : status === 'unavailable'
      ? coordinates
        ? 'Could not refresh your location. The map is still showing your last fix.'
        : error
          ? `Location unavailable. ${error}`
          : 'Location unavailable. Check your device settings and try again.'
      : 'Finding your current location…';
  const mapCenter = searchedLocation ?? coordinates;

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
      <PageHeader label="MAP" action={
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
      <View style={styles.mapFrame}>
        {mapCenter ? (
          <DeviceMap
            coordinate={mapCenter}
            userCoordinate={coordinates ?? undefined}
            recenterKey={revision}
            communityLocations={communityLocations}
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
      <View style={styles.pinStatus}>
        <View style={styles.pinLegend}>
          <View style={styles.userPin} />
          <Text style={styles.pinLegendText}>You</Text>
          <View style={styles.communityPin} />
          <Text style={styles.pinLegendText}>Approximate shared photo locations</Text>
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.providerNotice}>
          {pinsStatus === 'loading'
            ? 'Loading community pins…'
            : pinsStatus === 'error'
              ? `Community pins could not be loaded: ${pinsError}`
              : pinsStatus === 'signed-out'
                ? 'Sign in to see community pins.'
                : `${communityLocations.length} approximate community photo location${communityLocations.length === 1 ? '' : 's'} loaded; visible pins depend on the map area.`}
        </Text>
        {pinsStatus === 'error' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading community pins"
            onPress={() => setPinsRetry(value => value + 1)}
            style={styles.retryPins}
          >
            <Text style={styles.retryPinsText}>Retry</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.providerNotice}>
        OpenStreetMap and unpkg provide map rendering. Map searches are sent to OpenStreetMap Nominatim; OpenStreetMap receives the map center. LanternDie does not save your search or map-view location.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 12 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  searchInput: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: '#D1D1D1', borderRadius: 8, paddingHorizontal: 12, color: '#111111', backgroundColor: '#FFFFFF', fontSize: 14 },
  searchButton: { minHeight: 44, minWidth: 58, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: '#111111' },
  searchButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  searchError: { color: '#B42318', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  searchFeedback: { color: '#696969', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  recenterButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: '#111111' },
  recenterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.65 },
  notice: { color: '#696969', fontSize: 12, lineHeight: 18, marginBottom: 10 },
  mapFrame: { flex: 1, minHeight: 240, overflow: 'hidden', borderRadius: 12, backgroundColor: '#E8E8E8' },
  locationState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  locationMessage: { color: '#696969', fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 12 },
  pinStatus: { marginTop: 8 },
  pinLegend: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  userPin: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2364D2' },
  communityPin: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#F72D33', marginLeft: 8 },
  pinLegendText: { color: '#696969', fontSize: 10, lineHeight: 14 },
  providerNotice: { color: '#696969', fontSize: 10, lineHeight: 15, marginTop: 8 },
  retryPins: { alignSelf: 'flex-start', marginTop: 4, paddingVertical: 4, paddingHorizontal: 8 },
  retryPinsText: { color: '#111111', fontSize: 11, fontWeight: '700' },
});
