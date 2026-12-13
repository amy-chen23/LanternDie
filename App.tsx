import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  BackHandler,
  Image,
  type ImageSourcePropType,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Text, TextInput, useAppFonts } from './lib/typography';
import { defaultProfilePhoto } from './lib/default-profile-photo';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Session } from '@supabase/supabase-js';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import CircleHelp from 'lucide-react-native/icons/circle-question-mark';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import Plus from 'lucide-react-native/icons/plus';
import ListFilter from 'lucide-react-native/icons/list-filter';
import MapPin from 'lucide-react-native/icons/map-pin';
import Pencil from 'lucide-react-native/icons/pencil';
import Search from 'lucide-react-native/icons/search';
import RotateCw from 'lucide-react-native/icons/rotate-cw';
import Trash2 from 'lucide-react-native/icons/trash';
import Trophy from 'lucide-react-native/icons/trophy';
import UserRound from 'lucide-react-native/icons/user-round';
import { deleteOwnedReport } from './lib/report-deletion';
import { loadReports, loadPublicReports, loadReportEngagement, setReportVote, submitReport, updateReportDetails, type Report, type ReportDetails } from './lib/reports';
import { approximateCoordinates, type ApproximateCoordinates } from './lib/approximate-location';
import { searchMapLocation } from './lib/map-location-search';
import { matchesSubmissionFilter, type SubmissionFilter } from './lib/submission-filters';
import { clearProfilePhotoUrls, loadProfilePhoto, saveProfilePhoto } from './lib/profile-photo';
import { clearReportPhotoUrls } from './lib/report-photo-urls';
import { loadLeaderboard, type LeaderboardEntry, type LeaderboardPeriod } from './lib/leaderboard';
import { supabase } from './lib/supabase';
import { hasPendingProcessing } from './lib/report-processing';
import { currentKillStreak } from './lib/kill-streak';
import { useBadgeProgress, type BadgeProgressState } from './hooks/useBadgeProgress';
import type { BadgeProgress } from './lib/badges';
import { ReportIdentification, IdentificationResultsModal } from './components/ReportIdentification';
import { PageHeader } from './components/PageHeader';
import { MemberProfile } from './components/MemberProfile';
import { FieldPoints } from './components/FieldPoints';
import { ProfileFriends } from './components/Friends';
import { LocationMap } from './components/LocationMap';
import { DeviceMap } from './components/DeviceMap';
import { useDeviceLocation } from './hooks/useDeviceLocation';
import { useFriendships, FriendshipRefreshContext, type FriendshipState } from './hooks/useFriendships';
import type { MemberIdentity } from './lib/friends';
import { SightingBody, ReportVoteControls } from './components/SightingTile';
import { ProfileLink, ProfileNavigationContext } from './components/ProfileLink';
import { UploadSuccessModal } from './components/UploadSuccessModal';

WebBrowser.maybeCompleteAuthSession();

const palette = {
  background: '#F5F5F5',
  paper: '#FFFFFF',
  ink: '#111111',
  muted: '#696969',
  red: '#F72D33',
  paleRed: '#FDE8E9',
  line: '#E2E2E2',
  black: '#111111',
  white: '#FFFFFF',
};

type Screen = 'community' | 'map' | 'leaderboard' | 'profile';
type SightingsView = 'explore' | 'mine';
type AuthMode = 'sign-in' | 'sign-up';
const previewLeaderboardRankings: Record<LeaderboardPeriod, LeaderboardEntry[]> = {
  weekly: [
    { userId: null, name: 'Maya Chen', initials: 'MC', verifiedKills: 12, avatarUrl: null },
    { userId: null, name: 'Jordan Lee', initials: 'JL', verifiedKills: 9, avatarUrl: null },
    { userId: null, name: 'Sam Rivera', initials: 'SR', verifiedKills: 7, avatarUrl: null },
  ],
  monthly: [
    { userId: null, name: 'Jordan Lee', initials: 'JL', verifiedKills: 38, avatarUrl: null },
    { userId: null, name: 'Maya Chen', initials: 'MC', verifiedKills: 31, avatarUrl: null },
    { userId: null, name: 'Avery Patel', initials: 'AP', verifiedKills: 24, avatarUrl: null },
  ],
};

const badgeIcons: Record<string, ImageSourcePropType> = {
  'Weekly Top Killer': require('./assets/weekly-top-killer.png'),
  'Monthly Top Killer': require('./assets/monthly-top-killer.png'),
  'Local Star': require('./assets/local-star.png'),
  'Kill Streak': require('./assets/kill-streak.png'),
};

function todayDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function newReportDetails(): ReportDetails {
  return { observed_on: todayDate(), place_name: '', caption: '' };
}

function getDisplayName(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim() : 'Field member';
}

function displayNameError(value: string): string | null {
  const name = value.trim();
  if (name.length < 2 || name.length > 30) return 'Use 2 to 30 characters for your display name.';
  if (name.includes('@') || /[\r\n\t\x00-\x1f\x7f]/.test(name)) {
    return 'Do not use an email address or control characters in your display name.';
  }
  return null;
}

export default function App() {
  const [fontsLoaded, fontError] = useAppFonts();
  const [session, setSession] = useState<Session | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [loadingSession, setLoadingSession] = useState(Boolean(supabase));
  const friendships = useFriendships(session?.user.id ?? null);
  const [screen, setScreen] = useState<Screen>('community');
  useEffect(() => { if (screen === 'profile') void friendships.refresh(); }, [screen, friendships.refresh]);
  const deviceLocation = useDeviceLocation(screen === 'map');
  const [profileHistory, setProfileHistory] = useState<MemberIdentity[]>([]);
  const memberProfile = profileHistory.at(-1);
  useEffect(() => { setProfileHistory([]); }, [session?.user.id, screen]);
  function openMemberProfile(member: MemberIdentity) {
    if (!session || previewMode) return;
    if (member.user_id === session.user.id) {
      setProfileHistory([]);
      setScreen('profile');
      return;
    }
    setProfileHistory(current => current.at(-1)?.user_id === member.user_id ? current : [...current, member]);
  }
  const activeScreen = useRef<Screen>(screen);
  activeScreen.current = screen;
  const [sightingsView, setSightingsView] = useState<SightingsView>('explore');
  const [submissionFilter, setSubmissionFilter] = useState<SubmissionFilter>('all');
  const [editingDetails, setEditingDetails] = useState<ReportDetails>(newReportDetails);
  const [photoAsset, setPhotoAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState<{ reportId: string; photoUri: string } | null>(null);
  const [featuredSubmissionId, setFeaturedSubmissionId] = useState<string | null>(null);
  const [approximateMapLocation, setApproximateMapLocation] = useState<ApproximateCoordinates | null>(null);
  const [shareApproximateLocation, setShareApproximateLocation] = useState(false);
  const [requestingUploadLocation, setRequestingUploadLocation] = useState(false);
  const [uploadLocationError, setUploadLocationError] = useState('');
  const [manualMapLocation, setManualMapLocation] = useState<{ query: string; coordinates: ApproximateCoordinates } | null>(null);
  const [manualLocationMessage, setManualLocationMessage] = useState('');
  const [manualLocationError, setManualLocationError] = useState('');
  const [findingManualLocation, setFindingManualLocation] = useState(false);
  const pickingPhoto = useRef(false);
  const photoSelectionRequest = useRef(0);
  const uploadInFlight = useRef(false);
  const [reportDetails, setReportDetails] = useState<ReportDetails>(newReportDetails);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [publicReports, setPublicReports] = useState<Report[]>([]);
  const [publicReportsViewerId, setPublicReportsViewerId] = useState<string | null>(null);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState('');
  const [submissionActionError, setSubmissionActionError] = useState('');
  const [communityBusyId, setCommunityBusyId] = useState<string | null>(null);
  const communityActionInFlight = useRef(false);
  const [reportsOwnerId, setReportsOwnerId] = useState<string | null>(null);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [savingReport, setSavingReport] = useState(false);
  const [deletingReportId, setDeletingReportId] = useState<string | null>(null);
  const deletionInFlight = useRef(false);
  const deletedReports = useRef(new Set<string>());
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [profilePhotoOwnerId, setProfilePhotoOwnerId] = useState<string | null>(null);
  const [profilePhotoError, setProfilePhotoError] = useState('');
  const [savingProfilePhoto, setSavingProfilePhoto] = useState(false);
  const activeUserId = useRef<string | null>(null);
  activeUserId.current = session?.user.id ?? null;
  const visibleReports = reportsOwnerId === session?.user.id ? reports : [];
  const killStreak = reportsOwnerId === session?.user.id ? currentKillStreak(visibleReports) : null;
  const killCreditVersion = visibleReports.map(report => `${report.id}:${report.verified_kills}:${report.workflow_status}`).join('|');
  const badgeProgress = useBadgeProgress(session?.user.id ?? null, !previewMode && (screen === 'profile' || screen === 'leaderboard'), killCreditVersion);
  const latestVisibleReports = useRef<Report[]>([]);
  latestVisibleReports.current = visibleReports;
  const visiblePublicReports = publicReportsViewerId === session?.user.id ? publicReports : [];
  const visibleProfilePhoto = profilePhotoOwnerId === session?.user.id ? profilePhotoUrl : null;
  const displayName = getDisplayName(session?.user.user_metadata?.display_name);
  const savedDisplayName = typeof session?.user.user_metadata?.display_name === 'string'
    ? session.user.user_metadata.display_name.trim() : '';

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession()
      .then(({ data }) => setSession(data.session))
      .finally(() => setLoadingSession(false));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    clearReportPhotoUrls();
    clearProfilePhotoUrls();
    setUploadSuccess(null);
    setFeaturedSubmissionId(null);
    setReports([]);
    setReportsOwnerId(null);
    setReportError('');
    setEditingReportId(null);
    setEditingDetails(newReportDetails());
    setSubmissionActionError('');
    setSightingsView('explore');
    setSubmissionFilter('all');
    setReportsLoading(false);
    setCommunityLoading(false);
  }, [session?.user.id]);

  useEffect(() => {
    setPublicReports([]);
    setPublicReportsViewerId(null);
    setCommunityError('');
  }, [session?.user.id]);

  useEffect(() => {
    const userId = session?.user.id;
    setProfilePhotoUrl(null);
    setProfilePhotoOwnerId(null);
    setProfilePhotoError('');
    if (!userId) return;

    loadProfilePhoto(userId)
      .then((url) => {
        if (activeUserId.current === userId) {
          setProfilePhotoUrl(url);
          setProfilePhotoOwnerId(userId);
        }
      })
      .catch((error) => {
        if (activeUserId.current === userId) {
          setProfilePhotoError(error instanceof Error ? error.message : 'Could not load your profile photo.');
        }
      });
  }, [session?.user.id]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId || !supabase) return;
    let alive = true;
    const resume = async () => {
      if (alive && activeUserId.current === userId) await Promise.all([
        refreshReports(userId, latestVisibleReports.current.length > 0),
        ...(activeScreen.current === 'community' ? [refreshCommunity(userId)] : []),
      ]);
    };
    void resume();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void resume();
    });
    return () => { alive = false; subscription.remove(); };
  }, [session?.user.id]);

  useEffect(() => {
    if (screen === 'community') void refreshActiveSightings();
    else if (screen === 'profile' || screen === 'leaderboard') void refreshReports(session?.user.id, true);
  }, [screen, sightingsView, session?.user.id]);

  const processingPending = hasPendingProcessing(visibleReports.map(report => report.processing));
  useEffect(() => {
    const userId = session?.user.id;
    if (!userId || !processingPending) return;
    let refreshing = false;
    const timer = setInterval(async () => {
      if (refreshing || AppState.currentState !== 'active') return;
      refreshing = true;
      try { await refreshReports(userId, true); } finally { refreshing = false; }
    }, 10_000);
    return () => clearInterval(timer);
  }, [session?.user.id, processingPending]);

  async function refreshReports(userId = session?.user.id, quiet = false) {
    if (!userId) return;
    if (!quiet) setReportsLoading(true);
    setReportError('');
    try {
      const nextReports = await loadReports(userId, quiet ? latestVisibleReports.current : []);
      if (activeUserId.current === userId) {
        setReports(nextReports.filter(report => !deletedReports.current.has(report.id)));
        setReportsOwnerId(userId);
      }
    } catch (error) {
      if (activeUserId.current === userId) {
        setReportError(error instanceof Error ? error.message : 'Could not load your reports.');
      }
    } finally {
      if (!quiet && activeUserId.current === userId) setReportsLoading(false);
    }
  }

  async function refreshSightingsFeed(_view: 'explore', userId = session?.user.id, quiet = false) {
    if (!userId) return;
    if (!quiet) setCommunityLoading(true);
    setCommunityError('');
    try {
      const next = await loadPublicReports(userId);
      if (activeUserId.current === userId) {
        setPublicReports(next.filter(report => !deletedReports.current.has(report.id)));
        setPublicReportsViewerId(userId);
      }
    } catch (error) {
      if (activeUserId.current === userId) setCommunityError(error instanceof Error ? error.message : 'Could not load sightings.');
    } finally { if (!quiet && activeUserId.current === userId) setCommunityLoading(false); }
  }
  async function refreshCommunity(userId = session?.user.id, quiet = false) {
    await refreshSightingsFeed('explore', userId, quiet);
  }

  function openMySubmissions() {
    setSightingsView('mine');
    setSubmissionFilter('all');
    setScreen('community');
  }

  async function refreshActiveSightings(quiet = false) {
    if (sightingsView === 'mine') await refreshReports(session?.user.id, quiet);
    else await refreshSightingsFeed(sightingsView, session?.user.id, quiet);
  }

  async function choosePhoto() {
    if (pickingPhoto.current || uploadInFlight.current || requestingUploadLocation) return;
    pickingPhoto.current = true;
    const selectionRequest = ++photoSelectionRequest.current;
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Photo access needed', 'Allow photo-library access to choose a lanternfly image.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.85,
      });
      if (!result.canceled && selectionRequest === photoSelectionRequest.current) {
        setUploadError('');
        setPhotoAsset(result.assets[0]);
        setApproximateMapLocation(null);
        setShareApproximateLocation(false);
        setUploadLocationError('');
        setManualMapLocation(null);
        setManualLocationMessage('');
        setManualLocationError('');
      }
    } catch (error) {
      Alert.alert('Could not choose photo', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      if (selectionRequest === photoSelectionRequest.current) pickingPhoto.current = false;
    }
  }

  async function setApproximateLocationSharing(share: boolean) {
    if (!share) {
      setShareApproximateLocation(false);
      setApproximateMapLocation(null);
      setUploadLocationError('');
      return;
    }
    if (!photoAsset || previewMode || uploadInFlight.current || requestingUploadLocation) return;
    setRequestingUploadLocation(true);
    setUploadLocationError('');
    try {
      const manualQuery = reportDetails.place_name.trim();
      if (manualQuery) {
        setFindingManualLocation(true);
        const manualLocation = manualMapLocation?.query === manualQuery
          ? manualMapLocation
          : await resolveManualMapLocation(manualQuery);
        setManualMapLocation(manualLocation);
        setApproximateMapLocation(manualLocation.coordinates);
        setShareApproximateLocation(true);
        setManualLocationMessage('This rounded address is selected for your map pin.');
        return;
      }
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== Location.PermissionStatus.GRANTED) {
        setUploadLocationError('Location permission was denied. This report can still be submitted without a map pin.');
        return;
      }
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setApproximateMapLocation(approximateCoordinates(fix.coords.latitude, fix.coords.longitude));
      setShareApproximateLocation(true);
    } catch (error) {
      setShareApproximateLocation(false);
      setApproximateMapLocation(null);
      setUploadLocationError(error instanceof Error ? error.message : 'Could not prepare an approximate map pin.');
    } finally {
      setFindingManualLocation(false);
      setRequestingUploadLocation(false);
    }
  }

  async function resolveManualMapLocation(query: string) {
    const result = await searchMapLocation(query);
    if (!result) {
      throw new Error('No matching location found. Try a nearby place or a more specific address.');
    }
    return {
      query,
      coordinates: approximateCoordinates(result.latitude, result.longitude),
    };
  }

  async function findManualLocation() {
    const query = reportDetails.place_name.trim();
    if (!query) {
      setManualLocationError('Enter an address, park, or general area first.');
      setManualLocationMessage('');
      return;
    }
    if (!photoAsset || previewMode || uploadInFlight.current || requestingUploadLocation) return;
    setRequestingUploadLocation(true);
    setFindingManualLocation(true);
    setManualLocationError('');
    setManualLocationMessage('');
    try {
      const manualLocation = await resolveManualMapLocation(query);
      setManualMapLocation(manualLocation);
      if (shareApproximateLocation) {
        setApproximateMapLocation(manualLocation.coordinates);
        setManualLocationMessage('This rounded address is selected for your map pin.');
      } else {
        setManualLocationMessage('Address found. Turn on approximate sharing above to include its rounded map pin.');
      }
    } catch (error) {
      setManualLocationError(error instanceof Error ? error.message : 'Could not find that location.');
    } finally {
      setFindingManualLocation(false);
      setRequestingUploadLocation(false);
    }
  }

  function changeReportDetails(details: ReportDetails) {
    const previousPlace = reportDetails.place_name.trim();
    const nextPlace = details.place_name.trim();
    if (previousPlace !== nextPlace) {
      const changedSelectedAddress = shareApproximateLocation && manualMapLocation?.query === previousPlace;
      setManualMapLocation(null);
      setManualLocationMessage('');
      setManualLocationError('');
      if (changedSelectedAddress) {
        setApproximateMapLocation(null);
        setShareApproximateLocation(false);
        setUploadLocationError('The marked address changed. Turn sharing back on to update the map pin.');
      }
    }
    setReportDetails(details);
  }

  async function saveReport() {
    if (!session || !photoAsset || uploadInFlight.current) return;
    uploadInFlight.current = true;
    setSavingReport(true);
    setUploadError('');
    try {
      const userId = session.user.id;
      const reportId = await submitReport(userId, photoAsset, reportDetails, shareApproximateLocation ? approximateMapLocation : null);
      if (activeUserId.current === userId) {
        setUploadSuccess({ reportId, photoUri: photoAsset.uri });
        setPhotoAsset(null);
        setReportDetails(newReportDetails());
        setApproximateMapLocation(null);
        setShareApproximateLocation(false);
        setUploadLocationError('');
        setManualMapLocation(null);
        setManualLocationMessage('');
        setManualLocationError('');
        // The database already enqueued detection. No inference runs on this device.
        openMySubmissions();
        void refreshReports(userId, true);
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Could not save your report.');
    } finally {
      uploadInFlight.current = false;
      setSavingReport(false);
    }
  }

  function cancelReportUpload() {
    if (uploadInFlight.current || requestingUploadLocation) return;
    photoSelectionRequest.current++;
    pickingPhoto.current = false;
    setPhotoAsset(null);
    setReportDetails(newReportDetails());
    setApproximateMapLocation(null);
    setShareApproximateLocation(false);
    setUploadLocationError('');
    setManualMapLocation(null);
    setManualLocationMessage('');
    setManualLocationError('');
    setUploadError('');
  }

  async function saveEditedReport() {
    if (!session || !editingReportId || savingReport || deletionInFlight.current) return;
    setSavingReport(true);
    setSubmissionActionError('');
    const userId = session.user.id;
    try {
      await updateReportDetails(editingReportId, editingDetails);
      if (activeUserId.current !== userId) return;
      setEditingReportId(null);
      setEditingDetails(newReportDetails());
      await Promise.all([refreshReports(session.user.id), refreshCommunity(session.user.id)]);
    } catch (error) {
      if (activeUserId.current === userId) setSubmissionActionError(error instanceof Error ? error.message : 'Could not update report.');
    } finally {
      setSavingReport(false);
    }
  }

  async function deleteSubmission(report: Report) {
    if (!supabase || !session || report.user_id !== session.user.id || savingReport || deletionInFlight.current) return;
    const userId = session.user.id;
    deletionInFlight.current = true;
    setDeletingReportId(report.id);
    setSubmissionActionError('');
    try {
      const photoRemoved = await deleteOwnedReport(supabase, report.id, userId);
      deletedReports.current.add(report.id);
      if (activeUserId.current !== userId) return;
      setReports(current => current.filter(item => item.id !== report.id));
      setPublicReports(current => current.filter(item => item.id !== report.id));
      if (editingReportId === report.id) {
        setEditingReportId(null);
        setEditingDetails(newReportDetails());
      }
      if (!photoRemoved) setSubmissionActionError('Submission deleted, but its photo could not be removed from storage.');
    } catch (error) {
      if (activeUserId.current === userId) setSubmissionActionError(error instanceof Error ? error.message : 'Could not delete your submission.');
    } finally {
      deletionInFlight.current = false;
      setDeletingReportId(null);
    }
  }

  function updateEngagementReports(update: (current: Report[]) => Report[]) {
    setReports(update);
    setPublicReports(update);
  }

  async function changeVote(report: Report, value: -1 | 1) {
    if (!session || communityActionInFlight.current) return;
    const setEngagementError = sightingsView === 'mine' ? setSubmissionActionError : setCommunityError;
    communityActionInFlight.current = true;
    const userId = session.user.id;
    const nextVote = report.my_vote === value ? 0 : value;
    setCommunityBusyId(report.id);
    setEngagementError('');
    updateEngagementReports(current => current.map(item => item.id === report.id ? {
      ...item,
      upvotes: item.upvotes - Number(item.my_vote === 1) + Number(nextVote === 1),
      downvotes: item.downvotes - Number(item.my_vote === -1) + Number(nextVote === -1),
      my_vote: nextVote,
    } : item));
    try {
      await setReportVote(report.id, userId, nextVote);
      try {
        const engagement = await loadReportEngagement(report.id);
        if (activeUserId.current === userId) updateEngagementReports(current => current.map(item => item.id === report.id ? { ...item, ...engagement } : item));
      } catch {
        if (activeUserId.current === userId) setEngagementError('Vote saved, but counts could not be refreshed. Refresh the feed to sync.');
      }
    } catch (error) {
      if (activeUserId.current === userId) {
        updateEngagementReports(current => current.map(item => item.id === report.id && item.my_vote === nextVote ? {
          ...item,
          upvotes: item.upvotes - Number(nextVote === 1) + Number(report.my_vote === 1),
          downvotes: item.downvotes - Number(nextVote === -1) + Number(report.my_vote === -1),
          my_vote: report.my_vote,
        } : item));
        setEngagementError(error instanceof Error ? error.message : 'Could not save vote.');
      }
    } finally {
      communityActionInFlight.current = false;
      setCommunityBusyId(null);
    }
  }

  async function chooseProfilePhoto() {
    if (!session || savingProfilePhoto) return;
    const userId = session.user.id;
    setProfilePhotoError('');
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setProfilePhotoError('Allow photo-library access to choose a profile picture.');
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled || !result.assets[0]) return;

      setSavingProfilePhoto(true);
      const url = await saveProfilePhoto(userId, result.assets[0]);
      if (activeUserId.current === userId) {
        setProfilePhotoUrl(url);
        setProfilePhotoOwnerId(userId);
      }
    } catch (error) {
      if (activeUserId.current === userId) {
        setProfilePhotoError(error instanceof Error ? error.message : 'Could not save your profile picture.');
      }
    } finally {
      setSavingProfilePhoto(false);
    }
  }

  async function signOut() {
    if (supabase && session) {
      await supabase.auth.signOut();
    }
    photoSelectionRequest.current++;
    pickingPhoto.current = false;
    setUploadError('');
    setPreviewMode(false);
    setPhotoAsset(null);
    setApproximateMapLocation(null);
    setShareApproximateLocation(false);
    setUploadLocationError('');
    setManualMapLocation(null);
    setManualLocationMessage('');
    setManualLocationError('');
    setReportDetails(newReportDetails());
    setEditingReportId(null);
    setReports([]);
    setPublicReports([]);
    setPublicReportsViewerId(null);
    setReportsOwnerId(null);
    setProfilePhotoUrl(null);
    setProfilePhotoOwnerId(null);
    setProfilePhotoError('');
    setScreen('community');
  }

  async function saveDisplayName(name: string) {
    if (!supabase || !session) throw new Error('Sign in to save your display name.');
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: name } });
    if (error) throw error;
    if (data.user) {
      setSession(current => current?.user.id === data.user.id ? { ...current, user: data.user } : current);
    }
  }

  if (!fontsLoaded && !fontError) {
    return <SafeAreaView style={styles.loadingScreen}><ActivityIndicator color={palette.black} size="large" /></SafeAreaView>;
  }

  if (loadingSession) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator color={palette.black} size="large" />
        <Text style={styles.loadingText}>Opening your field log...</Text>
      </SafeAreaView>
    );
  }

  if (!session && !previewMode) {
    return <AuthScreen onPreview={() => setPreviewMode(true)} />;
  }

  return (
    <FriendshipRefreshContext.Provider value={friendships.refresh}>
    <ProfileNavigationContext.Provider value={session && !previewMode ? openMemberProfile : null}>
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      {memberProfile && session ? <MemberProfile
        key={`${session.user.id}:${memberProfile.user_id}`} author={memberProfile} viewerId={session.user.id}
        backLabel={profileHistory.length > 1 ? `Back to ${profileHistory[profileHistory.length - 2].author_name}'s profile`
          : screen === 'profile' ? 'Back to my profile' : screen === 'leaderboard' ? 'Back to leaderboard' : 'Back to sightings'}
        onReportUpdated={updated => {
          const sync = (current: Report[]) => current.map(report => report.id === updated.id
            ? { ...report, upvotes: updated.upvotes, downvotes: updated.downvotes, my_vote: updated.my_vote } : report);
          setPublicReports(sync);
          setReports(sync);
        }}
        onClose={() => setProfileHistory(current => current.slice(0, -1))} /> : null}
      <View style={styles.appLayout}>
        <View style={styles.screenContainer}>
          {screen === 'community' ? (
            <CommunityScreen key={`${session?.user.id ?? 'preview'}:${featuredSubmissionId ?? ''}`} previewMode={previewMode} reports={visiblePublicReports}
              myReports={featuredSubmissionId ? [
                ...visibleReports.filter(report => report.id === featuredSubmissionId),
                ...visibleReports.filter(report => report.id !== featuredSubmissionId),
              ] : visibleReports} view={sightingsView} onChangeView={setSightingsView}
              submissionFilter={submissionFilter} onChangeSubmissionFilter={setSubmissionFilter}
              loading={sightingsView === 'mine' ? reportsLoading : communityLoading}
              error={sightingsView === 'mine' ? reportError : communityError}
              actionError={submissionActionError} busyId={communityBusyId} userId={session?.user.id ?? null}
              editingReportId={editingReportId} editingDetails={editingDetails} onChangeEditingDetails={setEditingDetails}
              savingReport={savingReport} deletingReportId={deletingReportId} onDeleteReport={deleteSubmission}
              onEditReport={report => {
                setSubmissionActionError('');
                setEditingReportId(report.id);
                setEditingDetails({ observed_on: report.observed_on, place_name: report.place_name ?? '', caption: report.caption ?? '' });
              }}
              onSaveEditedReport={saveEditedReport} onCancelEdit={() => { setEditingReportId(null); setSubmissionActionError(''); }}
              onRefresh={refreshActiveSightings} onVote={(report, value) => void changeVote(report, value)} />
          ) : screen === 'leaderboard' ? (
            <LeaderboardScreen previewMode={previewMode} streak={previewMode ? 0 : killStreak} creditVersion={killCreditVersion} badges={badgeProgress} />
          ) : screen === 'map' ? (
            <LocationMap {...deviceLocation} viewerId={session?.user.id ?? null} />
          ) : (
            <ProfileScreen
              key={session?.user.id ?? 'preview'}
              userId={session?.user.id ?? null}
              friendships={friendships}
              email={session?.user.email ?? 'Preview account'}
              profilePhotoUrl={visibleProfilePhoto}
              profilePhotoError={profilePhotoError}
              savingProfilePhoto={savingProfilePhoto}
              onChooseProfilePhoto={chooseProfilePhoto}
              displayName={displayName}
              savedDisplayName={savedDisplayName}
              previewMode={previewMode}
              submittedCount={visibleReports.length}
              verifiedKills={visibleReports.reduce((sum, report) => sum + report.verified_kills, 0)}
              streak={previewMode ? 0 : killStreak}
              badges={badgeProgress}
              onOpenSubmissions={openMySubmissions}
              onSaveDisplayName={saveDisplayName}
              onSignOut={signOut}
            />
          )}
        </View>
        <BottomNavigation activeScreen={screen} hasFriendRequests={friendships.incoming.length > 0} onSelect={setScreen} onAddPhoto={choosePhoto} />
        {photoAsset ? <ReportUploadDialog
          previewMode={previewMode} photoUri={photoAsset.uri} reportDetails={reportDetails}
          approximateLocation={approximateMapLocation} shareApproximateLocation={shareApproximateLocation}
          locationError={uploadLocationError} manualLocationMessage={manualLocationMessage}
          manualLocationError={manualLocationError} findingManualLocation={findingManualLocation}
          requestingLocation={requestingUploadLocation}
          onChangeReportDetails={changeReportDetails} onFindManualLocation={findManualLocation}
          reportError={uploadError} savingReport={savingReport}
          onToggleShareApproximate={setApproximateLocationSharing}
          onChoosePhoto={choosePhoto} onSubmitReport={saveReport} onCancelReportUpload={cancelReportUpload}
        /> : null}
        {uploadSuccess ? <UploadSuccessModal photoUri={uploadSuccess.photoUri}
          onClose={() => setUploadSuccess(null)}
          onSeePost={() => {
            setFeaturedSubmissionId(uploadSuccess.reportId);
            openMySubmissions();
            setUploadSuccess(null);
          }} /> : null}
      </View>
    </SafeAreaView>
    </ProfileNavigationContext.Provider>
    </FriendshipRefreshContext.Provider>
  );
}

function AuthScreen({ onPreview }: { onPreview: () => void }) {
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const hasAuthConfig = Boolean(supabase);

  async function submitAuth() {
    setMessage('');
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setMessage('Enter your email and password to continue.');
      return;
    }
    if (mode === 'sign-up') {
      const error = displayNameError(displayName);
      if (error) {
        setMessage(error);
        return;
      }
    }
    if (!supabase) {
      setMessage('Add your Supabase URL and anon key to .env to create an account.');
      return;
    }

    setBusy(true);
    const result = mode === 'sign-up'
      ? await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { display_name: displayName.trim() } },
        })
      : await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
    setBusy(false);

    if (result.error) {
      setMessage(result.error.message);
    } else if (mode === 'sign-up' && !result.data.session) {
      setMessage('Check your inbox to confirm your email, then come back to sign in.');
      setMode('sign-in');
    }
  }

  async function signInWithGoogle() {
    setMessage('');
    if (!supabase) {
      setMessage('Add your Supabase URL and anon key to .env to sign in.');
      return;
    }

    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: window.location.origin },
        });
        if (error) throw error;
        return;
      }

      const redirectTo = Linking.createURL('auth/callback', { scheme: 'lanterndie' });
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;
      if (!data.url) throw new Error('Could not start Google sign-in.');

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') return;
      if (result.url !== redirectTo && !result.url.startsWith(`${redirectTo}?`)
        && !result.url.startsWith(`${redirectTo}#`)) {
        throw new Error('Unexpected sign-in redirect.');
      }

      const callback = new URL(result.url);
      const params = new URLSearchParams(callback.hash.slice(1));
      const oauthError = params.get('error_description') ?? params.get('error')
        ?? callback.searchParams.get('error_description') ?? callback.searchParams.get('error');
      if (oauthError) throw new Error(oauthError);

      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      if (!accessToken || !refreshToken) throw new Error('Google sign-in did not return a session.');

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (sessionError) throw sessionError;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Google sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.authKeyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.authTopline}>
            <Image accessibilityLabel="LanternDie logo" source={require('./assets/logo.png')} resizeMode="contain" style={styles.appLogo} />
            <Text style={styles.eyebrow}>COMMUNITY FIELD LOG</Text>
          </View>
          <View style={styles.authHero}>
            <Text style={styles.heroKicker}>A SMALL ACT, COUNTED.</Text>
            <Text style={styles.authTitle}>Make every{ '\n' }sighting count.</Text>
            <Text style={styles.authDescription}>
              Track your spotted lanternfly reports and the days you show up for your local ecosystem.
            </Text>
          </View>

          <View style={styles.authPanel}>
            <View style={styles.modeSwitch}>
              <Pressable
                onPress={() => { setMode('sign-in'); setMessage(''); }}
                style={[styles.modeButton, mode === 'sign-in' && styles.modeButtonActive]}
              >
                <Text style={[styles.modeText, mode === 'sign-in' && styles.modeTextActive]}>Sign in</Text>
              </Pressable>
              <Pressable
                onPress={() => { setMode('sign-up'); setMessage(''); }}
                style={[styles.modeButton, mode === 'sign-up' && styles.modeButtonActive]}
              >
                <Text style={[styles.modeText, mode === 'sign-up' && styles.modeTextActive]}>Create account</Text>
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>EMAIL ADDRESS</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor="#9AA098"
              style={styles.input}
              value={email}
            />
            {mode === 'sign-up' ? (
              <>
                <Text style={styles.inputLabel}>PUBLIC DISPLAY NAME</Text>
                <TextInput
                  accessibilityLabel="Public display name"
                  autoCapitalize="words"
                  maxLength={30}
                  onChangeText={setDisplayName}
                  placeholder="Choose a name"
                  placeholderTextColor="#9AA098"
                  style={styles.input}
                  value={displayName}
                />
                <Text style={styles.inputHint}>This is the name people will see when community features are available. Do not use your email.</Text>
              </>
            ) : null}
            <Text style={styles.inputLabel}>PASSWORD</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete={mode === 'sign-up' ? 'new-password' : 'password'}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor="#9AA098"
              secureTextEntry
              style={styles.input}
              value={password}
            />

            {message ? <Text accessibilityRole="alert" style={styles.formMessage}>{message}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={submitAuth}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, busy && styles.disabled]}
            >
              {busy ? <ActivityIndicator color={palette.white} /> : (
                <Text style={styles.primaryButtonText}>{mode === 'sign-up' ? 'Create account' : 'Sign in'}  {'>'}</Text>
              )}
            </Pressable>

            <View style={styles.oauthDivider}><Text style={styles.oauthDividerText}>OR</Text></View>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={signInWithGoogle}
              style={({ pressed }) => [styles.oauthButton, pressed && styles.pressed, busy && styles.disabled]}
            >
              <Text style={styles.oauthButtonText}>Continue with Google</Text>
            </Pressable>

            {!hasAuthConfig ? (
              <View style={styles.previewBlock}>
                <Text style={styles.previewNote}>Backend credentials are not set up yet.</Text>
                <Pressable onPress={onPreview} style={styles.previewButton}>
                  <Text style={styles.previewButtonText}>Preview the app</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
          <Text style={styles.authFooter}>YOUR FIELD LOG STARTS HERE</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ReportUploadDialog({
  previewMode, photoUri, reportDetails, approximateLocation, shareApproximateLocation, locationError, requestingLocation,
  manualLocationMessage, manualLocationError, findingManualLocation,
  onChangeReportDetails, onFindManualLocation, reportError, savingReport, onToggleShareApproximate,
  onChoosePhoto, onSubmitReport, onCancelReportUpload,
}: {
  previewMode: boolean; photoUri: string; reportDetails: ReportDetails;
  approximateLocation: ApproximateCoordinates | null; shareApproximateLocation: boolean;
  locationError: string; requestingLocation: boolean; manualLocationMessage: string;
  manualLocationError: string; findingManualLocation: boolean;
  onChangeReportDetails: (details: ReportDetails) => void; reportError: string; savingReport: boolean;
  onFindManualLocation: () => void;
  onToggleShareApproximate: (share: boolean) => void;
  onChoosePhoto: () => void; onSubmitReport: () => void; onCancelReportUpload: () => void;
}) {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCancelReportUpload(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancelReportUpload]);

  return <Modal transparent visible animationType="fade" onRequestClose={onCancelReportUpload}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.uploadBackdrop}>
      <View accessibilityViewIsModal accessibilityRole="dialog" accessibilityLabel="Log a lanternfly" style={styles.uploadDialog}>
        <ScrollView contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
          <View style={styles.sectionHeadingRow}>
            <View>
              <Text style={styles.sectionEyebrow}>ADD TO THE COUNT</Text>
              <Text style={styles.sectionTitle}>Log a lanternfly</Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={savingReport || requestingLocation} onPress={onChoosePhoto}
            style={({ pressed }) => [styles.uploadButton, pressed && styles.pressed]}
          >
            <Image source={{ uri: photoUri }} style={styles.photoPreview} />
            <View style={styles.uploadCopy}>
              <Text style={styles.uploadTitle}>Choose another photo</Text>
              <Text style={styles.uploadSubtitle}>Tap to replace your selection</Text>
            </View>
            <Text style={styles.uploadArrow}>{'>'}</Text>
          </Pressable>
          {photoUri ? (
            <View style={styles.selectedPhotoNotice}>
              <Text style={styles.selectedPhotoTitle}>PHOTO SELECTED</Text>
              <Text style={styles.selectedPhotoCopy}>
                {previewMode ? 'This preview stays on your device.' : 'Photos are sent to Roboflow to identify lanternflies. Checks continue after you leave. Detected sightings appear in the feed. Field points total the upvotes minus downvotes on your posts.'}
              </Text>
            </View>
          ) : null}
          {photoUri ? (
            <>
              {!previewMode ? <>
                <ReportFields details={reportDetails} onChange={onChangeReportDetails}>
                  <View style={styles.locationSharePanel}>
                    <View style={styles.locationShareRow}>
                      <View style={styles.locationShareCopy}>
                        <Text style={styles.uploadLocationTitle}>Share approximate location on the community map</Text>
                        <Text style={styles.uploadLocationCopy}>
                          Off by default. If you enter a manual location below, its rounded pin is used when sharing is on; otherwise we use your device location. You can post without a pin.
                        </Text>
                      </View>
                      <Switch
                        accessibilityLabel="Share approximate location on the community map"
                        disabled={requestingLocation || savingReport}
                        value={shareApproximateLocation}
                        onValueChange={onToggleShareApproximate}
                      />
                    </View>
                    {requestingLocation ? <View style={styles.locationLoading}>
                      <ActivityIndicator color={palette.red} />
                      <Text style={styles.uploadLocationCopy}>
                        {findingManualLocation ? 'Finding your marked address…' : 'Getting a location fix for your approximate pin…'}
                      </Text>
                    </View> : null}
                    {shareApproximateLocation && approximateLocation ? <>
                      <Text style={styles.uploadLocationCopy}>
                        Preview: only this rounded location will be shared with the community map.
                      </Text>
                      <View style={styles.locationPreviewMap}>
                        <DeviceMap coordinate={approximateLocation} recenterKey={0} title="Approximate public map pin preview" />
                      </View>
                    </> : null}
                    {locationError ? <Text accessibilityRole="alert" style={styles.locationError}>{locationError}</Text> : null}
                  </View>
                </ReportFields>
                <View style={styles.manualLocationPanel}>
                  <Text style={styles.manualLocationTitle}>MARK LOCATION MANUALLY · OPTIONAL</Text>
                  <Text style={styles.manualLocationCopy}>
                    Add a city, park, address, or landmark as a visible tag on your post. Use Find address to choose it for the approximate map pin; the pin is shared only when the switch above is on.
                  </Text>
                  <TextInput
                    accessibilityLabel="Manual location"
                    value={reportDetails.place_name}
                    onChangeText={place_name => onChangeReportDetails({ ...reportDetails, place_name })}
                    onSubmitEditing={() => { void onFindManualLocation(); }}
                    returnKeyType="search"
                    placeholder="City, park, address, or landmark"
                    placeholderTextColor="#9AA098"
                    maxLength={100}
                    style={styles.reportInput}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Find manual location"
                    disabled={requestingLocation || savingReport}
                    onPress={onFindManualLocation}
                    style={({ pressed }) => [
                      styles.manualLocationButton,
                      pressed && styles.pressed,
                      (requestingLocation || savingReport) && styles.disabled,
                    ]}
                  >
                    <Text style={styles.manualLocationButtonText}>
                      {findingManualLocation ? 'Finding address…' : 'Find address'}
                    </Text>
                  </Pressable>
                  {shareApproximateLocation && reportDetails.place_name.trim() && !manualLocationMessage ? (
                    <Text style={styles.manualLocationCopy}>
                      The current map pin is still your device location. Find this address to use it instead.
                    </Text>
                  ) : null}
                  {manualLocationMessage ? <Text style={styles.manualLocationMessage}>{manualLocationMessage}</Text> : null}
                  {manualLocationError ? <Text accessibilityRole="alert" style={styles.locationError}>{manualLocationError}</Text> : null}
                </View>
              </> : null}
              <View style={styles.reportUploadActions}>
                {!previewMode ? <Pressable
                  accessibilityRole="button"
                  disabled={savingReport || requestingLocation}
                  onPress={onSubmitReport}
                  style={[styles.primaryButton, styles.reportSubmitButton, (savingReport || requestingLocation) && styles.disabled]}
                >
                  {savingReport ? <><ActivityIndicator color={palette.white} /><Text style={styles.primaryButtonText}>Uploading…</Text></> : <Text style={styles.primaryButtonText}>Submit report</Text>}
                </Pressable> : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel report upload" disabled={savingReport || requestingLocation}
                  onPress={onCancelReportUpload} style={[styles.cancelUploadButton, previewMode && styles.cancelUploadButtonFull, (savingReport || requestingLocation) && styles.disabled]}>
                  <Text style={styles.cancelUploadText}>Cancel</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          {reportError ? <Text accessibilityRole="alert" style={styles.formMessage}>{reportError}</Text> : null}

          <View style={styles.privacyNote}>
            <Text style={styles.privacyGlyph}>i</Text>
            <Text style={styles.privacyText}>{previewMode
              ? 'This preview stays on your device; no location metadata is saved.'
              : 'Photo GPS metadata is not read and is removed when the photo is re-encoded. A manual location tag is visible on the post. Map coordinates are shared only when you opt in and are rounded to an approximate location.'}</Text>
          </View>

        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function ReportFields({ details, onChange, children, includeLocationField = false }: {
  details: ReportDetails; onChange: (details: ReportDetails) => void; children?: ReactNode; includeLocationField?: boolean;
}) {
  return <View style={styles.reportFields}>
    <Text style={styles.reportInputLabel}>OBSERVATION DATE · YYYY-MM-DD</Text>
    <TextInput accessibilityLabel="Observation date" value={details.observed_on} onChangeText={observed_on => onChange({ ...details, observed_on })}
      placeholder="YYYY-MM-DD" placeholderTextColor="#9AA098" style={styles.reportInput} autoCapitalize="none" />
    {children ?? (includeLocationField ? <>
      <Text style={styles.reportInputLabel}>LOCATION · OPTIONAL</Text>
      <TextInput accessibilityLabel="General location" value={details.place_name} onChangeText={place_name => onChange({ ...details, place_name })}
        placeholder="City, park, or general area" placeholderTextColor="#9AA098" maxLength={100} style={styles.reportInput} />
    </> : null)}
    <Text style={styles.reportInputLabel}>CAPTION · OPTIONAL</Text>
    <TextInput accessibilityLabel="Report caption" value={details.caption} onChangeText={caption => onChange({ ...details, caption })}
      placeholder="Add context about the sighting" placeholderTextColor="#9AA098" maxLength={280} multiline style={[styles.reportInput, styles.captionInput]} />
    <Text style={styles.privacyText}>Detected lanternfly photos and captions are visible to signed-in community members.</Text>
  </View>;
}

function CommunityAuthor({ report }: { report: Report }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const photoUri = report.author_photo_url;
  return <ProfileLink member={report} style={styles.communityAuthor}>
    <View style={styles.communityAuthorAvatar}>
      {photoUri && photoUri !== failedUri ? <Image source={{ uri: photoUri }} style={styles.communityAuthorPhoto}
        accessibilityLabel={`${report.author_name}'s profile photo`} onError={() => setFailedUri(photoUri)} />
        : <Image source={defaultProfilePhoto} style={styles.communityAuthorPhoto} accessibilityLabel={`${report.author_name}'s profile photo`} />}
    </View>
    <Text numberOfLines={1} style={[styles.emptyActivityTitle, styles.communityAuthorName]}>{report.author_name}</Text>
  </ProfileLink>;
}

const submissionFilterLabels: Record<SubmissionFilter, string> = {
  all: 'All', pending: 'Pending', earned: 'Earned Points', no_points: 'No Points',
};

const submissionGuidance: Record<SubmissionFilter, { title: string; descriptions: string[] }> = {
  all: {
    title: 'How submissions work',
    descriptions: [
      'Photo checks identify lanternflies in your image. Checks continue after you leave this screen.',
      'Detected lanternflies are shown with numbered boxes. There is no alive/dead review.',
      'Each active lanternfly box counts as one verified kill. Field points separately total upvotes minus downvotes across your posts.',
    ],
  },
  pending: {
    title: 'While your submission is pending',
    descriptions: [
      'Photo saved → Lanternfly detection → Feed',
      'Detection runs in the background and interrupted checks retry automatically.',
      'Detected sightings appear in the feed. Failed submissions show an FYI explaining possible reasons.',
    ],
  },
  earned: {
    title: 'Earned Points',
    descriptions: [
      'Each active lanternfly box in these sightings earns one verified kill. Field points separately total your post upvotes minus downvotes.',
    ],
  },
  no_points: {
    title: 'No Points',
    descriptions: [
      'These sightings have no credited lanternfly boxes. Their social votes still contribute to profile field points.',
      'Open a sighting’s results to see its photo checks and any available details.',
    ],
  },
};

function CommunityScreen({ previewMode, reports, myReports, view, onChangeView,
  submissionFilter, onChangeSubmissionFilter, loading, error, actionError, busyId, userId, onRefresh,
  onVote, editingReportId, editingDetails, onChangeEditingDetails,
  savingReport, deletingReportId, onDeleteReport, onEditReport, onSaveEditedReport, onCancelEdit,
}: {
  previewMode: boolean; reports: Report[]; myReports: Report[];
  view: SightingsView; onChangeView: (view: SightingsView) => void;
  submissionFilter: SubmissionFilter; onChangeSubmissionFilter: (filter: SubmissionFilter) => void;
  loading: boolean; error: string; actionError: string; busyId: string | null; userId: string | null;
  onRefresh: (quiet?: boolean) => Promise<void>; onVote: (report: Report, value: -1 | 1) => void;
  editingReportId: string | null; editingDetails: ReportDetails;
  onChangeEditingDetails: (details: ReportDetails) => void; savingReport: boolean; deletingReportId: string | null;
  onDeleteReport: (report: Report) => Promise<void>; onEditReport: (report: Report) => void;
  onSaveEditedReport: () => void; onCancelEdit: () => void;
}) {
  const latestRefresh = useRef(onRefresh);
  latestRefresh.current = onRefresh;
  useEffect(() => {
    if (previewMode) return;
    let refreshing = false;
    const timer = setInterval(async () => {
      if (refreshing || AppState.currentState !== 'active') return;
      refreshing = true;
      try { await latestRefresh.current(true); } finally { refreshing = false; }
    }, 30_000);
    return () => clearInterval(timer);
  }, [previewMode]);
  const [feedWidth, setFeedWidth] = useState(0);
  const availableCardWidth = feedWidth >= 664 ? (feedWidth - 12) / 2 : feedWidth;
  const cardWidth = feedWidth >= 664 ? availableCardWidth : '100%';
  const [resultsReport, setResultsReport] = useState<Report | null>(null);
  const [menuReportId, setMenuReportId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [helpFilter, setHelpFilter] = useState<SubmissionFilter | null>(null);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const selectedStatusLabel = submissionFilterLabels[submissionFilter];
  useEffect(() => {
    if (!statusMenuOpen) return;
    if (Platform.OS === 'web') {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setStatusMenuOpen(false);
      };
      document.addEventListener('keydown', onKeyDown);
      return () => document.removeEventListener('keydown', onKeyDown);
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStatusMenuOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [statusMenuOpen]);
  const currentResultsReport = resultsReport
    ? [...myReports, ...reports].find(report => report.id === resultsReport.id) ?? resultsReport : null;
  const reportBusy = savingReport || deletingReportId !== null;
  function voteControls(report: Report) {
    return <ReportVoteControls report={report} previewMode={previewMode} disabled={Boolean(busyId)} onVote={onVote} />;
  }

  const displayed = view === 'mine' ? myReports.filter(report => matchesSubmissionFilter(report, submissionFilter))
    : reports;
  const chooseView = (next: SightingsView) => {
    setStatusMenuOpen(false);
    setHelpFilter(null);
    setMenuReportId(null);
    setConfirmDeleteId(null);
    onChangeView(next);
  };
  return (<>
    <ScrollView contentContainerStyle={[styles.pageContent, styles.feedContent]} showsVerticalScrollIndicator={false}>
      <PageHeader action={
          !previewMode ? <Pressable accessibilityRole="button" accessibilityLabel="Refresh feed"
            accessibilityState={{ disabled: loading, busy: loading }} disabled={loading} onPress={() => void onRefresh()}
            style={({ pressed }) => [styles.feedReloadButton, loading && styles.disabled, pressed && styles.pressed]}>
            {loading ? <ActivityIndicator size="small" color={palette.red} /> : <RotateCw color={palette.red} size={20} strokeWidth={2} />}
          </Pressable> : null
      } />
      {previewMode ? (
        <View style={styles.previewBanner}>
          <Text style={styles.previewBannerText}>PREVIEW MODE</Text>
          <Text style={styles.previewBannerDetail}>Sightings data is not connected yet.</Text>
        </View>
      ) : null}

      <View style={styles.feedToolbar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.feedTabs}>
          {([['explore', 'Explore'], ['mine', 'My submissions']] as const).map(([value, label]) => (
            <Pressable key={value} accessibilityRole="tab" aria-selected={view === value}
              onPress={() => chooseView(value)} style={({ pressed }) => [styles.feedTab, view === value && styles.feedTabSelected, pressed && styles.pressed]}>
              <Text style={[styles.feedTabText, view === value && styles.feedTabTextSelected]}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {view === 'mine' ? <View style={styles.submissionFilters}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Filter submissions by status: ${selectedStatusLabel}`}
          accessibilityState={{ expanded: statusMenuOpen }}
          onPress={() => { setStatusMenuOpen(current => !current); setMenuReportId(null); setConfirmDeleteId(null); }}
          style={({ pressed }) => [styles.statusFilterButton, pressed && styles.pressed]}>
          <ListFilter size={18} color={palette.ink} />
          <Text style={styles.statusFilterText}>Status: {selectedStatusLabel}</Text>
          <ChevronDown size={16} color={palette.muted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`About ${selectedStatusLabel} submissions`}
          onPress={() => { setStatusMenuOpen(false); setHelpFilter(submissionFilter); }}
          style={({ pressed }) => [styles.submissionHelpButton, pressed && styles.pressed]}>
          <CircleHelp size={18} color={palette.muted} />
        </Pressable>
        {statusMenuOpen ? <View accessibilityRole="menu" accessibilityLabel="Submission status" style={styles.statusFilterMenu}>
          {(['all', 'pending', 'earned', 'no_points'] as const).map(filter => (
            <Pressable key={filter} accessibilityRole="menuitem" accessibilityState={{ selected: submissionFilter === filter }}
              onPress={() => { onChangeSubmissionFilter(filter); setStatusMenuOpen(false); }}
              style={({ pressed }) => [styles.statusFilterOption, submissionFilter === filter && styles.statusFilterOptionSelected, pressed && styles.pressed]}>
              <Text style={styles.statusFilterText}>{submissionFilterLabels[filter]}</Text>
              <View style={styles.statusFilterCheck}>{submissionFilter === filter ? <Check size={18} color={palette.red} /> : null}</View>
            </Pressable>
          ))}
          </View>
        : null}
      </View> : null}
      {statusMenuOpen ? <Pressable accessibilityRole="button" accessibilityLabel="Close status filter menu"
        onPress={() => setStatusMenuOpen(false)} style={styles.statusFilterBackdrop} /> : null}
      {actionError ? <Text accessibilityRole="alert" style={styles.formMessage}>{actionError}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.formMessage}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={palette.red} /> : null}
      <View testID="feed-grid" onLayout={event => setFeedWidth(event.nativeEvent.layout.width)} style={styles.communityGrid}>
        {displayed.map(report => <View key={report.id} testID={`sighting-${report.id}`} style={[styles.communityCard, { width: cardWidth }]}>
          <View style={styles.sightingAuthorRow}>
            <View style={styles.reportCopy}><CommunityAuthor report={report} /></View>
            {!previewMode && report.user_id === userId ? <Pressable accessibilityRole="button" accessibilityLabel="Submission options"
              accessibilityState={{ expanded: menuReportId === report.id, disabled: reportBusy }} disabled={reportBusy}
              onPress={() => { setMenuReportId(current => current === report.id ? null : report.id); setConfirmDeleteId(null); }}
              style={styles.reportMenuButton}><Ellipsis size={22} color={palette.ink} /></Pressable> : null}
          </View>
          <SightingBody report={report} userId={userId} votes={voteControls(report)} onOpenPhoto={() => setResultsReport(report)} />
          {report.user_id === userId ? <ReportIdentification report={report} actionsOnly /> : null}
          {editingReportId === report.id ? <View style={styles.editPanel}>
            <ReportFields details={editingDetails} onChange={onChangeEditingDetails} includeLocationField />
            <Pressable accessibilityRole="button" disabled={reportBusy} onPress={onSaveEditedReport} style={[styles.primaryButton, reportBusy && styles.disabled]}>
              <Text style={styles.primaryButtonText}>{savingReport ? 'Saving...' : 'Save details'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onCancelEdit} style={styles.refreshButton}><Text style={styles.refreshText}>Cancel</Text></Pressable>
          </View> : null}
          {menuReportId === report.id ? <Pressable accessibilityRole="button" accessibilityLabel="Close submission options"
            onPress={() => setMenuReportId(null)} style={styles.reportMenuBackdrop} /> : null}
          {menuReportId === report.id ? <View style={[styles.reportMenu, styles.sightingMenu]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit report details" disabled={reportBusy}
              onPress={() => { setMenuReportId(null); onEditReport(report); }} style={styles.reportMenuItem}>
              <Pencil size={16} color={palette.ink} /><Text style={styles.reportMenuText}>Edit</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Delete submission" disabled={reportBusy}
              onPress={() => { setMenuReportId(null); setConfirmDeleteId(report.id); }} style={styles.reportMenuItem}>
              <Trash2 size={16} color={palette.red} /><Text style={[styles.reportMenuText, styles.deleteText]}>Delete</Text>
            </Pressable>
          </View> : null}
          {confirmDeleteId === report.id ? <View style={styles.deleteConfirmation}>
            <Text style={styles.emptyActivityTitle}>Delete this submission?</Text>
            <Text style={styles.emptyActivityCopy}>This will remove your post and its verified kills. This cannot be undone.</Text>
            <View style={styles.deleteActions}>
              <Pressable accessibilityRole="button" disabled={reportBusy} onPress={() => setConfirmDeleteId(null)} style={styles.reportMenuItem}>
                <Text style={styles.reportMenuText}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Confirm delete submission" disabled={reportBusy}
                onPress={() => void onDeleteReport(report)} style={[styles.reportMenuItem, reportBusy && styles.disabled]}>
                {deletingReportId === report.id ? <ActivityIndicator color={palette.red} /> : <Trash2 size={16} color={palette.red} />}
                <Text style={[styles.reportMenuText, styles.deleteText]}>{deletingReportId === report.id ? 'Deleting…' : 'Delete'}</Text>
              </Pressable>
            </View>
          </View> : null}


        </View>)}
      </View>
      {!loading && !error && !displayed.length ? <View style={styles.communityEmpty}>
        <View style={styles.communityEmptyMark}><Text style={styles.communityEmptyGlyph}>+</Text></View>
        <Text style={styles.emptyActivityTitle}>{view === 'mine' ? (submissionFilter === 'all' ? 'No submissions yet' : submissionFilter === 'pending' ? 'No pending submissions' : `No submissions marked ${selectedStatusLabel}`) : 'The field is quiet'}</Text>
        <Text style={styles.emptyActivityCopy}>{view === 'mine' ? 'Your matching submissions will appear here. Tap + to add a photo and log a sighting.' : 'Detected lanternfly sightings will show up here.'}</Text>
      </View> : null}
    </ScrollView>
    <IdentificationResultsModal report={currentResultsReport} onClose={() => setResultsReport(null)} />
    {helpFilter !== null ? <Modal transparent animationType="fade" visible onRequestClose={() => setHelpFilter(null)}>
      <View style={styles.submissionHelpBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close submission description" onPress={() => setHelpFilter(null)}
          style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={styles.submissionHelpDialog}>
          <View style={styles.submissionHelpHeader}>
            <Text accessibilityRole="header" style={[styles.emptyActivityTitle, styles.reportCopy]}>{submissionGuidance[helpFilter].title}</Text>
            <Pressable accessibilityRole="button" onPress={() => setHelpFilter(null)} style={styles.submissionHelpButton}>
              <Text style={styles.refreshText}>Close</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.submissionHelpContent} contentContainerStyle={styles.submissionHelpDescriptions}>
            {submissionGuidance[helpFilter].descriptions.map(description => (
              <Text key={description} style={styles.submissionGuideText}>{description}</Text>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal> : null}

  </>);
}

function LeaderboardScreen({ previewMode, streak, creditVersion, badges }: { previewMode: boolean; streak: number | null; creditVersion: string; badges: BadgeProgressState }) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [rankings, setRankings] = useState<LeaderboardEntry[]>([]);
  const [loadingRankings, setLoadingRankings] = useState(!previewMode);
  const [rankingError, setRankingError] = useState('');
  const [rankingRefresh, setRankingRefresh] = useState(0);
  useEffect(() => {
    if (previewMode) return;
    const refresh = () => { if (AppState.currentState === 'active') setRankingRefresh(value => value + 1); };
    const timer = setInterval(refresh, 5 * 60_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [previewMode]);
  const winnerTitle = period === 'weekly' ? 'WEEKLY TOP KILLER' : 'MONTHLY TOP KILLER';

  useEffect(() => {
    if (previewMode) {
      setRankings(previewLeaderboardRankings[period]);
      setLoadingRankings(false);
      setRankingError('');
      return;
    }

    let active = true;
    setLoadingRankings(true);
    setRankingError('');
    loadLeaderboard(period)
      .then(entries => {
        if (active) setRankings(entries);
      })
      .catch(error => {
        if (active) setRankingError(error instanceof Error ? error.message : 'Could not load leaderboard.');
      })
      .finally(() => {
        if (active) setLoadingRankings(false);
      });
    return () => { active = false; };
  }, [period, previewMode, rankingRefresh, creditVersion]);

  return (
    <ScrollView contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
      <PageHeader action={!previewMode ? <Pressable accessibilityRole="button" accessibilityLabel="Refresh leaderboard"
        disabled={loadingRankings} onPress={() => setRankingRefresh(value => value + 1)} style={styles.feedReloadButton}>
        <RotateCw size={20} color={palette.red} />
      </Pressable> : null} />
      <View style={styles.previewBanner}>
        <Text style={styles.previewBannerText}>{previewMode ? 'PREVIEW SAMPLE' : 'VERIFIED KILLS'}</Text>
        <Text style={styles.previewBannerDetail}>
          {previewMode
            ? 'Sample rankings for layout testing; not connected to reports.'
            : 'Each active lanternfly box counts as one verified kill. Field points separately total post upvotes minus downvotes.'}
        </Text>
      </View>

      <View style={styles.streakCard}>
        <View style={styles.streakTopline}>
          <Text style={styles.streakLabel}>YOUR CURRENT STREAK</Text>
          <View style={styles.streakDot} />
        </View>
        <View style={styles.streakNumberRow}>
          <Text testID="leaderboard-streak" style={styles.streakNumber}>{streak ?? '—'}</Text>
          <Text style={styles.streakDays}>{streak === 1 ? 'DAY' : 'DAYS'}</Text>
        </View>
        <View style={styles.streakDivider} />
        <View style={styles.streakBottomRow}>
          <Text style={styles.streakPrompt}>{streak === null ? 'Loading your streak…' : streak > 0 ? 'Keep your run going with a sighting today.' : 'Start a new run today.'}</Text>
          <Text style={styles.streakMark}>01</Text>
        </View>
        <View pointerEvents="none" style={styles.streakDecor}>
          <View style={styles.streakDecorRing} />
        </View>
      </View>

      <View style={styles.leaderboardPanel}>
        <View style={styles.leaderboardFilters}>
          {(['weekly', 'monthly'] as const).map(option => {
            const selected = period === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                aria-selected={selected}
                onPress={() => setPeriod(option)}
                style={[styles.leaderboardFilter, selected && styles.leaderboardFilterSelected]}
              >
                <Image
                  accessibilityElementsHidden
                  source={badgeIcons[option === 'weekly' ? 'Weekly Top Killer' : 'Monthly Top Killer']}
                  resizeMode="contain"
                  style={styles.leaderboardFilterIcon}
                />
                <Text style={[styles.leaderboardFilterText, selected && styles.leaderboardFilterTextSelected]}>
                  {option === 'weekly' ? 'Weekly' : 'Monthly'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.leaderboardPeriodHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>{period === 'weekly' ? 'THIS WEEK' : 'THIS MONTH'}</Text>
            <Text style={styles.sectionTitle}>{period === 'weekly' ? 'Weekly leaders' : 'Monthly leaders'}</Text>
          </View>
          <Image
            accessibilityLabel={period === 'weekly' ? 'Weekly Top Killer badge' : 'Monthly Top Killer badge'}
            source={badgeIcons[period === 'weekly' ? 'Weekly Top Killer' : 'Monthly Top Killer']}
            resizeMode="contain"
            style={styles.leaderboardPeriodIcon}
          />
        </View>

        {rankingError ? (
          <Text accessibilityRole="alert" style={styles.formMessage}>{rankingError}</Text>
        ) : loadingRankings ? (
          <ActivityIndicator color={palette.ink} />
        ) : rankings.length ? rankings.map((entry, index) => (
          <ProfileLink key={`${period}-${entry.userId ?? entry.name}`}
            member={{ user_id: entry.userId ?? '', author_name: entry.name, author_photo_url: entry.avatarUrl }} style={styles.leaderboardRow}>
            <Text style={styles.leaderboardRank}>{String(index + 1).padStart(2, '0')}</Text>
            <Image source={entry.avatarUrl ? { uri: entry.avatarUrl } : defaultProfilePhoto}
              accessibilityLabel={`${entry.name}'s profile photo`} style={styles.leaderboardAvatar} />
            <View style={styles.leaderboardDetails}>
              <Text numberOfLines={1} style={styles.leaderboardName}>{entry.name}</Text>
              {index === 0 ? (
                <View style={styles.winnerBadge}>
                  <BadgeIconSlot size={18} source={badgeIcons[winnerTitle === 'WEEKLY TOP KILLER' ? 'Weekly Top Killer' : 'Monthly Top Killer']} />
                  <Text style={styles.winnerBadgeText}>{winnerTitle}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.leaderboardCount}>
              <Text style={styles.leaderboardCountValue}>{entry.verifiedKills}</Text>
              <Text style={styles.leaderboardCountLabel}>{previewMode ? 'SAMPLE' : entry.verifiedKills === 1 ? 'KILL' : 'KILLS'}</Text>
            </View>
          </ProfileLink>
        )) : (
          <View style={styles.leaderboardEmptyState}>
            <View style={styles.leaderboardEmptyIcon}><Trophy color={palette.red} size={22} strokeWidth={1.8} /></View>
            <Text style={styles.leaderboardEmptyTitle}>No verified kills in this period</Text>
            <Text style={styles.leaderboardEmptyCopy}>Rankings appear when lanternfly boxes are detected and their reports publish.</Text>
          </View>
        )}
      </View>

      <View style={[styles.sectionHeadingRow, styles.communitySectionGap]}>
        <View>
          <Text style={styles.sectionEyebrow}>FIELD BADGES</Text>
          <Text style={styles.sectionTitle}>More ways to shine</Text>
        </View>
      </View>
      <AchievementBadges state={badges} previewMode={previewMode} compact />
    </ScrollView>
  );
}

function BadgeIconSlot({ size = 34, source }: { size?: number; source?: ImageSourcePropType }) {
  return source ? (
    <Image accessibilityElementsHidden source={source} resizeMode="contain" style={{ width: size, height: size }} />
  ) : (
    <View accessibilityElementsHidden style={[styles.badgeIconSlot, { width: size, height: size }]} />
  );
}

function BadgePreviewRow({ title, description, status = 'LOCKED' }: { title: string; description: string; status?: string }) {
  return (
    <View testID={`badge-${title.toLowerCase().replace(/\s+/g, '-')}`} style={[styles.badgePreviewRow, (status === 'EARNED' || status === 'LEADING') && styles.badgeEarnedRow]}>
      {title === 'First report' ? <View style={[styles.badgeSeal, status !== 'EARNED' && styles.badgeLockedSeal]}>
        <Check size={22} color={status === 'EARNED' ? palette.red : palette.muted} />
      </View> : <BadgeIconSlot source={badgeIcons[title]} />}
      <View style={styles.badgeCopy}>
        <Text style={styles.badgeTitle}>{title}</Text>
        <Text style={styles.badgeDescription}>{description}</Text>
      </View>
      <Text style={[styles.badgeLocked, (status === 'EARNED' || status === 'LEADING') && styles.badgeEarnedStatus]}>{status}</Text>
    </View>
  );
}

function AchievementBadges({ state, previewMode, compact = false }: { state: BadgeProgressState; previewMode: boolean; compact?: boolean }) {
  const status = (key: Exclude<keyof BadgeProgress, 'best_streak' | 'local_star_available'>, live = false) => {
    if (previewMode) return 'LOCKED';
    if (!state.data) return state.error ? 'UNAVAILABLE' : 'LOADING';
    return state.data[key] ? live ? 'LEADING' : 'EARNED' : 'LOCKED';
  };
  return <>
    {state.error && !previewMode ? <View>
      <Text accessibilityRole="alert" style={styles.formMessage}>{state.error}</Text>
      <Pressable accessibilityRole="button" onPress={state.retry} style={styles.refreshButton}><Text style={styles.refreshText}>Retry badges</Text></Pressable>
    </View> : null}
    {!compact ? <>
      <BadgePreviewRow title="First report" description="Publish your first detected lanternfly sighting." status={status('first_report')} />
      <BadgePreviewRow title="Weekly Top Killer" description="Most verified kills this week. Tied leaders share this badge." status={status('weekly_top_killer', true)} />
      <BadgePreviewRow title="Monthly Top Killer" description="Most verified kills this month. Tied leaders share this badge." status={status('monthly_top_killer', true)} />
    </> : null}
    <BadgePreviewRow title="Local Star" description="Most verified kills from shared sightings within 5 miles of your latest shared map pin."
      status={!previewMode && state.data && !state.data.local_star_available ? 'SHARE A PIN' : status('local_star', true)} />
    <BadgePreviewRow title="Kill Streak" description="Publish credited sightings on 5 consecutive upload days." status={status('kill_streak')} />
  </>;
}

function BottomNavigation({ activeScreen, onSelect, onAddPhoto, hasFriendRequests }: {
  hasFriendRequests: boolean; activeScreen: Screen; onSelect: (screen: Screen) => void; onAddPhoto: () => void;
}) {
  const tab = (screen: Screen, label: string, Icon: typeof Search) => {
    const active = activeScreen === screen;
    return <Pressable accessibilityRole="tab" accessibilityLabel={label} aria-selected={active}
      accessibilityHint={screen === 'profile' && hasFriendRequests ? 'You have pending friend requests' : undefined}
      onPress={() => onSelect(screen)} style={styles.tabButton}>
      <View style={styles.navIcon}>
        <Icon color={active ? palette.red : palette.muted} size={20} strokeWidth={active ? 2.4 : 1.8} />
        {screen === 'profile' && hasFriendRequests ? <View testID="friend-request-badge" style={styles.requestBadge}>
          <Text accessibilityLabel="Pending friend requests" style={styles.requestBadgeText}>!</Text>
        </View> : null}
      </View>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Pressable>;
  };
  return <View style={styles.tabBar}>
    <View style={styles.navTabGroup}>
      {tab('community', 'Sightings', Search)}
      {tab('map', 'Map', MapPin)}
    </View>
    <View style={styles.addPhotoSlot}>
      <Pressable accessibilityRole="button" accessibilityLabel="Add a photo" onPress={onAddPhoto}
        style={({ pressed }) => [styles.addPhotoButton, pressed && styles.pressed]}>
        <Plus color={palette.white} size={28} strokeWidth={2.4} />
      </Pressable>
    </View>
    <View style={styles.navTabGroup}>
      {tab('leaderboard', 'Leaderboard', Trophy)}
      {tab('profile', 'My Profile', UserRound)}
    </View>
  </View>;
}

function ProfileScreen({
  userId,
  friendships,
  email,
  profilePhotoUrl,
  profilePhotoError,
  savingProfilePhoto,
  onChooseProfilePhoto,
  displayName,
  savedDisplayName,
  previewMode,
  submittedCount,
  verifiedKills,
  streak,
  badges,
  onOpenSubmissions,
  onSaveDisplayName,
  onSignOut,
}: {
  email: string;
  userId: string | null;
  friendships: FriendshipState;
  profilePhotoUrl: string | null;
  profilePhotoError: string;
  savingProfilePhoto: boolean;
  onChooseProfilePhoto: () => void;
  displayName: string;
  savedDisplayName: string;
  previewMode: boolean;
  submittedCount: number;
  verifiedKills: number;
  streak: number | null;
  badges: BadgeProgressState;
  onOpenSubmissions: () => void;
  onSaveDisplayName: (name: string) => Promise<void>;
  onSignOut: () => void;
}) {
  const [nameDraft, setNameDraft] = useState(savedDisplayName);
  const [editingName, setEditingName] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [nameMessage, setNameMessage] = useState('');

  useEffect(() => {
    setNameDraft(savedDisplayName);
  }, [savedDisplayName, email]);

  async function saveName() {
    if (savingName) return;
    if (nameDraft.trim() === savedDisplayName) {
      setEditingName(false);
      return;
    }
    const error = displayNameError(nameDraft);
    if (error) {
      setNameMessage(error);
      return;
    }
    setSavingName(true);
    setNameMessage('');
    try {
      await onSaveDisplayName(nameDraft.trim());
      setEditingName(false);
    } catch (error) {
      setNameMessage(error instanceof Error ? error.message : 'Could not save your display name.');
    } finally {
      setSavingName(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pageContent}>
      <PageHeader />
      <View style={styles.profileIdentity}>
        <Pressable
          accessibilityLabel="Change profile picture"
          accessibilityRole="button"
          disabled={previewMode || savingProfilePhoto}
          onPress={onChooseProfilePhoto}
          style={({ pressed }) => [styles.profilePhotoButton, pressed && styles.pressed, (previewMode || savingProfilePhoto) && styles.disabled]}
        >
          <View style={styles.profileAvatar}>
            <Image source={profilePhotoUrl ? { uri: profilePhotoUrl } : defaultProfilePhoto}
              accessibilityLabel={`${displayName}'s profile photo`} style={styles.profileAvatarImage} />
          </View>
          {!previewMode ? (
            <View style={styles.profilePhotoBadge}>
              {savingProfilePhoto ? <ActivityIndicator color={palette.white} size="small" /> : (
                <Pencil color={palette.white} size={15} strokeWidth={2.5} />
              )}
            </View>
          ) : null}
        </Pressable>
        <View style={styles.profileIdentityCopy}>
          {editingName ? (
            <>
              <TextInput
                accessibilityLabel="Display name"
                autoCapitalize="words"
                autoFocus
                maxLength={30}
                onChangeText={(value) => { setNameDraft(value); setNameMessage(''); }}
                onSubmitEditing={() => void saveName()}
                placeholder="Choose a name"
                placeholderTextColor="#9AA098"
                returnKeyType="done"
                style={styles.profileNameInput}
                value={nameDraft}
              />
              {nameMessage ? <Text accessibilityRole="alert" style={styles.nameMessage}>{nameMessage}</Text> : null}
              <View style={styles.nameActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={savingName}
                  onPress={() => void saveName()}
                  style={({ pressed }) => [styles.nameActionButton, pressed && styles.pressed, savingName && styles.disabled]}
                >
                  <Text style={styles.nameSaveText}>{savingName ? 'Saving...' : 'Save'}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={savingName}
                  onPress={() => { setNameDraft(savedDisplayName); setNameMessage(''); setEditingName(false); }}
                  style={({ pressed }) => [styles.nameCancelButton, pressed && styles.pressed, savingName && styles.disabled]}
                >
                  <Text style={styles.nameCancelText}>Cancel</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Pressable
              accessibilityLabel="Edit display name"
              accessibilityRole="button"
              disabled={previewMode}
              onPress={() => { setNameDraft(savedDisplayName); setNameMessage(''); setEditingName(true); }}
              style={({ pressed }) => [styles.profileNameButton, pressed && styles.pressed]}
            >
              <Text numberOfLines={1} style={styles.profileName}>{displayName}</Text>
            </Pressable>
          )}
          <View style={styles.profileModeRow}>
            <Text style={styles.profileMode}>{previewMode ? 'PREVIEW ACCOUNT' : 'DISPLAY NAME'}</Text>
            {!previewMode && !editingName ? (
              <Pressable
                accessibilityLabel="Edit display name"
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => { setNameDraft(savedDisplayName); setNameMessage(''); setEditingName(true); }}
                style={({ pressed }) => [styles.profileNamePenButton, pressed && styles.pressed]}
              >
                <View style={styles.profileNamePen}><Pencil color={palette.white} size={11} strokeWidth={2.5} /></View>
              </Pressable>
            ) : null}
          </View>
        </View>
        <ProfileFriends state={friendships} signedIn={Boolean(userId)} />
      </View>
      {previewMode ? <Text style={styles.profilePhotoHint}>Sign in to save a profile picture.</Text> : null}
      {profilePhotoError ? <Text accessibilityRole="alert" style={styles.formMessage}>{profilePhotoError}</Text> : null}

      <Text style={styles.sectionEyebrow}>YOUR PROGRESS</Text>
      <View style={styles.profileStats}>
        <ProfileStat label="SUBMITTED REPORTS" value={String(submittedCount)} onOpenSubmissions={onOpenSubmissions} />
        <ProfileStat label="STREAK" value={streak === null ? 'Loading…' : `${streak} ${streak === 1 ? 'day' : 'days'}`} />
        <ProfileStat label="VERIFIED KILLS" value={String(verifiedKills)} onOpenSubmissions={onOpenSubmissions} />
        <ProfileStat label="BEST CONSECUTIVE DAYS" value={previewMode ? '0 days' : badges.data ? `${badges.data.best_streak} ${badges.data.best_streak === 1 ? 'day' : 'days'}` : badges.error ? 'Unavailable' : 'Loading…'} onOpenSubmissions={onOpenSubmissions} />
        <FieldPoints userId={userId} onOpenSubmissions={onOpenSubmissions} />
      </View>

      <Text style={[styles.sectionEyebrow, styles.badgesEyebrow]}>BADGES</Text>
      <AchievementBadges state={badges} previewMode={previewMode} />

      <View style={styles.accountNote}>
        <Text style={styles.accountNoteTitle}>ACCOUNT & PRIVACY</Text>
        <Text style={styles.accountNoteText}>Sign-in email: {email}. Your email stays private. Public reports show your display name and any place you choose to add.</Text>
      </View>
      <Pressable onPress={onSignOut} style={styles.signOutButton}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

function ProfileStat({ label, value, onOpenSubmissions }: { label: string; value: string; onOpenSubmissions?: () => void }) {
  const content = <>
    <Text style={styles.profileStatLabel}>{label}</Text>
    <Text style={styles.profileStatValue}>{value}</Text>
  </>;
  return onOpenSubmissions ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}. View submissions`}
    onPress={onOpenSubmissions} style={({ pressed }) => [styles.profileStatRow, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={styles.profileStatRow}>{content}</View>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  appLayout: { flex: 1, ...(Platform.OS === 'web' ? { width: '100%', maxWidth: 760, alignSelf: 'center' } as const : {}) },
  screenContainer: { flex: 1 },
  tabBar: { minHeight: 62, flexDirection: 'row', backgroundColor: palette.white, borderTopWidth: 1, borderTopColor: palette.line, paddingHorizontal: 4, paddingTop: 7, paddingBottom: 4 },
  navTabGroup: { flex: 1, flexDirection: 'row' },
  addPhotoSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  addPhotoButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: palette.red, alignItems: 'center', justifyContent: 'center' },
  uploadBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)', padding: 16 },
  uploadDialog: { width: '100%', maxWidth: 560, maxHeight: '90%', backgroundColor: palette.paper, borderRadius: 16, overflow: 'hidden' },
  navIcon: { position: 'relative' },
  requestBadge: { position: 'absolute', top: -7, right: -9, width: 16, height: 16, borderRadius: 8, backgroundColor: palette.red, borderWidth: 1, borderColor: palette.white, alignItems: 'center', justifyContent: 'center' },
  requestBadgeText: { color: palette.white, fontSize: 11, fontWeight: '800', lineHeight: 13 },
  tabButton: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 3 },
  tabLabel: { color: palette.muted, fontSize: 9, fontWeight: '600' },
  tabLabelActive: { color: palette.red, fontWeight: '800' },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background },
  loadingText: { marginTop: 14, color: palette.muted, fontSize: 14 },
  authKeyboard: { flex: 1, ...(Platform.OS === 'web' ? { width: '100%', maxWidth: 760, alignSelf: 'center' } as const : {}) },
  authScroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 18, paddingBottom: 28 },
  authTopline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  appLogo: { width: 42, height: 42 },
  brandMark: { width: 34, height: 34, borderRadius: 17, overflow: 'hidden', textAlign: 'center', textAlignVertical: 'center', backgroundColor: palette.black, color: palette.red, fontSize: 12, fontWeight: '800' },
  eyebrow: { color: palette.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  authHero: { paddingTop: 48, paddingBottom: 28 },
  heroKicker: { color: palette.red, fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginBottom: 12 },
  authTitle: { color: palette.ink, fontSize: 42, lineHeight: 47 },
  authDescription: { color: '#565656', fontSize: 15, lineHeight: 23, marginTop: 14, maxWidth: 330 },
  authPanel: { borderRadius: 16, backgroundColor: palette.paper, padding: 18, borderWidth: 1, borderColor: palette.line },
  modeSwitch: { flexDirection: 'row', backgroundColor: '#F1F1F1', padding: 3, marginBottom: 22 },
  modeButton: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  modeButtonActive: { backgroundColor: palette.black },
  modeText: { color: palette.muted, fontSize: 12, fontWeight: '700' },
  modeTextActive: { color: palette.white },
  inputLabel: { color: palette.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8, marginTop: 10 },
  input: { height: 48, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 13, color: palette.ink, fontSize: 14, backgroundColor: '#FFF' },
  inputHint: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  formMessage: { color: '#B4232A', fontSize: 12, lineHeight: 18, marginTop: 12 },
  primaryButton: { minHeight: 50, backgroundColor: palette.red, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  primaryButtonText: { color: palette.white, fontWeight: '700', fontSize: 14 },
  oauthDivider: { alignItems: 'center', marginTop: 18, marginBottom: 14 },
  oauthDividerText: { color: palette.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  oauthButton: { minHeight: 50, borderWidth: 1, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' },
  oauthButtonText: { color: palette.ink, fontWeight: '700', fontSize: 14 },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.65 },
  previewBlock: { borderTopWidth: 1, borderTopColor: palette.line, marginTop: 18, paddingTop: 14, alignItems: 'center' },
  previewNote: { color: palette.muted, fontSize: 11, textAlign: 'center' },
  previewButton: { paddingVertical: 12, paddingHorizontal: 16 },
  previewButtonText: { color: palette.red, fontSize: 13, fontWeight: '800' },
  authFooter: { color: '#93988F', textAlign: 'center', fontSize: 9, fontWeight: '700', letterSpacing: 1.5, marginTop: 24 },
  pageContent: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 34 },
  previewBanner: { borderRadius: 8, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, backgroundColor: palette.paleRed, borderLeftWidth: 3, borderLeftColor: palette.red, paddingHorizontal: 11, paddingVertical: 9, marginBottom: 14 },
  previewBannerText: { color: palette.red, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  previewBannerDetail: { color: '#555555', fontSize: 10, flexShrink: 1 },
  streakCard: { marginBottom: 20, borderRadius: 16, backgroundColor: palette.black, minHeight: 208, padding: 20, overflow: 'hidden', position: 'relative' },
  streakTopline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  streakLabel: { color: '#E6E6E6', fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  streakDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.red },
  streakNumberRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 16 },
  streakNumber: { color: palette.red, fontSize: 70, lineHeight: 78 },
  streakDays: { color: palette.white, fontSize: 11, fontWeight: '800', letterSpacing: 1.8, marginLeft: 10 },
  streakDivider: { height: 1, backgroundColor: '#414141', marginTop: 7, marginBottom: 12 },
  streakBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  streakPrompt: { color: '#E6E6E6', fontSize: 12 },
  streakMark: { color: '#B8B8B8', fontSize: 10, fontWeight: '700' },
  streakDecor: { position: 'absolute', width: 120, height: 120, borderWidth: 1, borderColor: '#353535', borderRadius: 60, right: -48, top: 48, alignItems: 'center', justifyContent: 'center' },
  streakDecorRing: { width: 82, height: 82, borderWidth: 1, borderColor: '#353535', borderRadius: 41 },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 13 },
  sectionEyebrow: { color: palette.red, fontSize: 9, fontWeight: '800', letterSpacing: 1.3 },
  sectionTitle: { color: palette.ink, fontSize: 21, marginTop: 4 },
  uploadButton: { borderRadius: 16, minHeight: 86, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 12, flexDirection: 'row', alignItems: 'center' },
  photoPreview: { borderRadius: 8, width: 70, height: 58, backgroundColor: palette.line },
  uploadCopy: { flex: 1, paddingHorizontal: 13 },
  uploadTitle: { color: palette.ink, fontSize: 14, fontWeight: '700' },
  uploadSubtitle: { color: palette.muted, fontSize: 10, marginTop: 5 },
  uploadArrow: { color: palette.red, fontSize: 17, fontWeight: '600', paddingHorizontal: 5 },
  selectedPhotoNotice: { borderRadius: 8, backgroundColor: '#F0F0F0', padding: 11, marginTop: 8 },
  selectedPhotoTitle: { color: palette.red, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  selectedPhotoCopy: { color: '#5D665D', fontSize: 11, lineHeight: 16, marginTop: 4 },
  reportUploadActions: { flexDirection: 'row', gap: 10 },
  reportSubmitButton: { flex: 1 },
  cancelUploadButton: { minWidth: 100, minHeight: 50, borderWidth: 1, borderColor: palette.red, alignItems: 'center', justifyContent: 'center', marginTop: 18, paddingHorizontal: 16 },
  cancelUploadButtonFull: { flex: 1 },
  cancelUploadText: { color: palette.red, fontSize: 14, fontWeight: '700' },
  privacyNote: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, marginBottom: 29 },
  privacyGlyph: { width: 16, height: 16, textAlign: 'center', textAlignVertical: 'center', borderRadius: 8, overflow: 'hidden', backgroundColor: palette.paleRed, color: palette.red, fontSize: 10, fontWeight: '800' },
  privacyText: { color: palette.muted, fontSize: 10, flex: 1 },
  emptyActivityTitle: { color: palette.ink, fontSize: 14, fontWeight: '700' },
  emptyActivityCopy: { color: palette.muted, fontSize: 11, marginTop: 4 },
  refreshButton: { alignSelf: 'flex-start', marginBottom: 12, paddingVertical: 6 },
  refreshText: { color: palette.red, fontSize: 11, fontWeight: '700' },
  reportCopy: { flex: 1 },
  reportMenuButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  reportMenuBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10 },
  reportMenu: { position: 'absolute', top: 54, right: 10, zIndex: 11, elevation: 8, minWidth: 150, borderWidth: 1, borderColor: palette.line, borderRadius: 10, backgroundColor: palette.paper, boxShadow: '0px 4px 14px rgba(0, 0, 0, 0.14)' },
  reportMenuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 16 },
  reportMenuText: { color: palette.ink, fontSize: 13, fontWeight: '700' },
  deleteText: { color: palette.red },
  deleteConfirmation: { padding: 14, backgroundColor: palette.paleRed },
  deleteActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
  editPanel: { padding: 12 },
  reportFields: { borderRadius: 16, padding: 12, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, marginVertical: 10 },
  locationSharePanel: { paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.line, marginVertical: 10 },
  uploadLocationTitle: { color: palette.ink, fontSize: 11, fontWeight: '800' },
  uploadLocationCopy: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  locationShareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  locationShareCopy: { flex: 1 },
  locationLoading: { alignItems: 'center', gap: 6, paddingVertical: 12 },
  locationPreviewMap: { height: 150, overflow: 'hidden', borderRadius: 8, backgroundColor: '#E8E8E8', marginTop: 8 },
  locationError: { color: '#B4232A', fontSize: 11, lineHeight: 16, marginTop: 8 },
  manualLocationPanel: { borderRadius: 12, padding: 12, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, marginBottom: 10 },
  manualLocationTitle: { color: palette.ink, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  manualLocationCopy: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  manualLocationButton: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 40, borderWidth: 1, borderColor: palette.red, borderRadius: 8, paddingHorizontal: 12, marginTop: 8 },
  manualLocationButtonText: { color: palette.red, fontSize: 12, fontWeight: '700' },
  manualLocationMessage: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 8 },
  reportInputLabel: { color: palette.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.7, marginTop: 10, marginBottom: 6 },
  reportInput: { borderWidth: 1, borderColor: palette.line, backgroundColor: palette.white, color: palette.ink, paddingHorizontal: 10, minHeight: 42, fontSize: 14 },
  captionInput: { minHeight: 72, paddingTop: 10, textAlignVertical: 'top' },
  sightingAuthorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4, minHeight: 44 },
  sightingStatus: { color: palette.muted, fontSize: 11, fontWeight: '700', marginVertical: 6 },
  sightingMenu: { top: 64, right: 16 },
  submissionFilters: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 16, zIndex: 20 },
  statusFilterButton: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderWidth: 1, borderColor: palette.line, borderRadius: 10, paddingHorizontal: 12, backgroundColor: palette.paper },
  statusFilterText: { color: palette.ink, fontSize: 13, fontWeight: '600' },
  statusFilterMenu: { position: 'absolute', top: 52, left: 0, width: 220, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, borderRadius: 12, overflow: 'hidden', zIndex: 21, elevation: 8, boxShadow: '0px 4px 14px rgba(0, 0, 0, 0.14)' },
  statusFilterOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44, paddingHorizontal: 14 },
  statusFilterOptionSelected: { backgroundColor: palette.paleRed },
  statusFilterCheck: { width: 18, height: 18 },
  statusFilterBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 15 },
  submissionHelpButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  submissionHelpBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)', padding: 22 },
  submissionHelpDialog: { width: '100%', maxWidth: 420, maxHeight: '80%', padding: 18, borderRadius: 16, backgroundColor: palette.paper },
  submissionHelpHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  submissionHelpContent: { flexShrink: 1 },
  submissionHelpDescriptions: { gap: 12 },
  submissionGuideText: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  feedToolbar: { borderBottomWidth: 1, borderBottomColor: palette.line, marginBottom: 8 },
  feedTabs: { flexGrow: 1, flexDirection: 'row', gap: 12 },
  feedTab: { minHeight: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  feedTabSelected: { borderBottomColor: palette.red },
  feedTabText: { color: palette.muted, fontSize: 13, fontWeight: '500' },
  feedTabTextSelected: { color: palette.ink, fontWeight: '700' },
  feedReloadButton: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  rankingsDescription: { marginTop: 0, marginBottom: 23 },
  communityDescription: { color: palette.muted, fontSize: 14, lineHeight: 21, marginTop: 9, maxWidth: 320 },
  communityEmpty: { borderRadius: 16, minHeight: 146, padding: 18, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, alignItems: 'center', justifyContent: 'center' },
  feedContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  communityGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 },
  communityCard: { borderRadius: 16, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 16 },
  communityAuthor: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  communityAuthorAvatar: { width: 32, height: 32, borderRadius: 16, overflow: 'hidden', backgroundColor: palette.paleRed, alignItems: 'center', justifyContent: 'center' },
  communityAuthorPhoto: { width: 32, height: 32, resizeMode: 'cover' },
  communityAuthorName: { flex: 1 },
  communityEmptyMark: { width: 38, height: 38, borderRadius: 19, backgroundColor: palette.paleRed, alignItems: 'center', justifyContent: 'center', marginBottom: 11 },
  communityEmptyGlyph: { color: palette.red, fontSize: 24, lineHeight: 28, fontWeight: '300' },
  communitySectionGap: { marginTop: 29 },
  leaderboardArrow: { color: palette.red, fontSize: 24, paddingLeft: 8 },
  leaderboardPanel: { borderRadius: 16, backgroundColor: '#AAB07A', padding: 14, marginBottom: 28 },
  leaderboardFilters: { borderRadius: 8, flexDirection: 'row', padding: 3, backgroundColor: 'rgba(255,255,255,0.55)', marginBottom: 20 },
  leaderboardFilter: { borderRadius: 8, flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  leaderboardFilterSelected: { backgroundColor: palette.black },
  leaderboardFilterIcon: { width: 25, height: 25 },
  leaderboardFilterText: { color: palette.muted, fontSize: 12, fontWeight: '700' },
  leaderboardFilterTextSelected: { color: palette.white },
  leaderboardPeriodHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  leaderboardPeriodIcon: { width: 42, height: 42 },
  leaderboardRow: { borderRadius: 8, minHeight: 76, flexDirection: 'row', alignItems: 'center', backgroundColor: palette.paper, borderBottomWidth: 1, borderBottomColor: palette.line, paddingHorizontal: 11, gap: 9 },
  leaderboardRank: { width: 23, color: palette.red, fontSize: 17 },
  leaderboardAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center' },
  leaderboardDetails: { flex: 1, minWidth: 0 },
  leaderboardName: { color: palette.ink, fontSize: 13, fontWeight: '700' },
  winnerBadge: { borderRadius: 8, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, backgroundColor: '#AAB07A', paddingHorizontal: 6, paddingVertical: 3, marginTop: 5 },
  badgeIconSlot: { borderWidth: 1, borderColor: '#858B5A', borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.2)' },
  winnerBadgeText: { color: palette.ink, fontSize: 7, fontWeight: '900', letterSpacing: 0.4 },
  leaderboardCount: { minWidth: 42, alignItems: 'flex-end' },
  leaderboardCountValue: { color: palette.ink, fontSize: 20, fontWeight: '800' },
  leaderboardCountLabel: { color: palette.muted, fontSize: 7, fontWeight: '800', letterSpacing: 0.7, marginTop: 1 },
  leaderboardEmptyState: { borderRadius: 16, minHeight: 210, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 22 },
  leaderboardEmptyIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: palette.paleRed, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  leaderboardEmptyTitle: { color: palette.ink, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  leaderboardEmptyCopy: { color: palette.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  leaderboardEmptyNote: { color: palette.muted, fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 12 },
  profileIdentity: { alignItems: 'center', gap: 12, paddingVertical: 24, borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.line, marginBottom: 28 },
  profileAvatar: { width: 100, height: 100, borderRadius: 50, overflow: 'hidden', backgroundColor: palette.black, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  profileAvatarImage: { width: 100, height: 100 },
  profilePhotoButton: { width: 112, height: 112 },
  profilePhotoBadge: { position: 'absolute', right: 0, bottom: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: palette.red, borderWidth: 2, borderColor: palette.background, alignItems: 'center', justifyContent: 'center' },
  profilePhotoHint: { color: palette.muted, fontSize: 11, marginTop: -20, marginBottom: 28 },
  profileIdentityCopy: { alignItems: 'center', width: '100%', maxWidth: 320 },
  profileNameButton: { alignItems: 'center', justifyContent: 'center', minHeight: 34, maxWidth: '100%' },
  profileName: { color: palette.ink, fontSize: 22, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  profileNamePenButton: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  profileNamePen: { width: 21, height: 21, borderRadius: 11, backgroundColor: palette.red, alignItems: 'center', justifyContent: 'center' },
  profileNameInput: { width: '100%', height: 44, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.white, paddingHorizontal: 10, color: palette.ink, fontSize: 16, textAlign: 'center' },
  profileModeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, marginTop: 5 },
  profileMode: { color: palette.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.1, textAlign: 'center' },
  nameMessage: { color: palette.muted, fontSize: 11, marginTop: 9 },
  nameActions: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 8 },
  nameActionButton: { minHeight: 38, minWidth: 68, backgroundColor: palette.black, alignItems: 'center', justifyContent: 'center' },
  nameCancelButton: { minHeight: 38, minWidth: 68, alignItems: 'center', justifyContent: 'center' },
  nameCancelText: { color: palette.muted, fontSize: 12, fontWeight: '700' },
  nameSaveText: { color: palette.white, fontSize: 12, fontWeight: '700' },
  profileStats: { borderRadius: 16, backgroundColor: palette.paper, marginTop: 11, paddingHorizontal: 14 },
  profileStatRow: { minHeight: 50, borderBottomWidth: 1, borderColor: palette.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profileStatLabel: { color: palette.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  profileStatValue: { color: palette.ink, fontSize: 14, fontWeight: '700' },
  badgesEyebrow: { marginTop: 28 },
  badgeRow: { borderRadius: 16, flexDirection: 'row', alignItems: 'center', backgroundColor: palette.paper, padding: 13, marginTop: 11, borderWidth: 1, borderColor: palette.line },
  badgePreviewRow: { borderRadius: 16, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.paper, paddingHorizontal: 11, paddingVertical: 8, marginTop: 8, borderWidth: 1, borderColor: palette.line },
  badgeSeal: { width: 39, height: 39, borderRadius: 20, backgroundColor: palette.paleRed, alignItems: 'center', justifyContent: 'center' },
  badgeSealText: { color: palette.red, fontSize: 10, fontWeight: '800' },
  badgeCopy: { flex: 1, paddingHorizontal: 11 },
  badgeTitle: { color: palette.ink, fontSize: 13, fontWeight: '700' },
  badgeDescription: { color: palette.muted, fontSize: 10, marginTop: 4 },
  badgeEarnedRow: { borderColor: palette.red },
  badgeLockedSeal: { backgroundColor: palette.background },
  badgeEarnedStatus: { color: palette.red },
  badgeLocked: { color: '#A1A59B', fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  accountNote: { borderRadius: 16, marginTop: 23, padding: 14, backgroundColor: '#F0F0F0' },
  accountNoteTitle: { color: palette.red, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  accountNoteText: { color: '#555555', fontSize: 11, lineHeight: 17, marginTop: 6 },
  signOutButton: { minHeight: 48, borderWidth: 1, borderColor: palette.red, alignItems: 'center', justifyContent: 'center', marginTop: 22 },
  signOutText: { color: palette.red, fontSize: 13, fontWeight: '700' },
});
