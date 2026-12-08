import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import X from 'lucide-react-native/icons/x';
import Check from 'lucide-react-native/icons/check';
import { Text } from '../lib/typography';

const colors = ['#F72D33', '#FDE8E9', '#111111', '#FFFFFF'];
const pieces = Array.from({ length: 56 }, (_, index) => ({
  left: (index * 37 % 101) / 100,
  delay: (index * 137) % 1600,
  drift: (index % 2 ? 1 : -1) * (20 + index % 60),
  rotation: (index % 2 ? 1 : -1) * (180 + index * 19 % 360),
}));

function Confetti() {
  const { width, height } = useWindowDimensions();
  const progress = useRef(pieces.map(() => new Animated.Value(0))).current;
  // Wait for the accessibility preference before starting any motion.
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (reduceMotion) return;
    progress.forEach(value => value.setValue(0));
    const animation = Animated.parallel(progress.map((value, index) => Animated.timing(value, {
      toValue: 1, duration: 2800 + index % 5 * 180, delay: pieces[index].delay,
      easing: Easing.linear, useNativeDriver: true,
      isInteraction: false,
    })));
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion, width, height]);
  if (reduceMotion) return null;
  return <View testID="upload-confetti" pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.confetti}>
    {pieces.map((piece, index) => <Animated.View key={index} style={{
      position: 'absolute', top: -24, left: piece.left * Math.max(0, width - 12),
      width: index % 3 === 0 ? 8 : 6, height: index % 3 === 0 ? 8 : 14,
      borderRadius: index % 3 === 0 ? 4 : 1, backgroundColor: colors[index % colors.length],
      opacity: progress[index].interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
      transform: [
        { translateY: progress[index].interpolate({ inputRange: [0, 1], outputRange: [0, height + 48] }) },
        { translateX: progress[index].interpolate({ inputRange: [0, 1], outputRange: [0, piece.drift] }) },
        { rotate: progress[index].interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${piece.rotation}deg`] }) },
      ],
    }} />)}
  </View>;
}

export function UploadSuccessModal({ photoUri, onClose, onSeePost }: {
  photoUri: string; onClose: () => void; onSeePost: () => void;
}) {
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <View accessibilityViewIsModal accessibilityRole="dialog" accessibilityLabel="Photo uploaded successfully" style={styles.dialog}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close upload success popup" onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}><X size={22} color="#696969" /></Pressable>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.check}><Check size={30} color="#F72D33" /></View>
          <Text accessibilityRole="header" style={styles.title}>Yay!</Text>
          <Text style={styles.message}>You've successfully uploaded your photo!</Text>
          <Image source={{ uri: photoUri }} accessibilityLabel="Your uploaded photo" resizeMode="contain"
            style={[styles.photo, { height: Math.min(280, height * 0.3) }]} />
          <Pressable accessibilityRole="button" onPress={onSeePost} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonText}>See My Post</Text>
          </Pressable>
        </ScrollView>
      </View>
      <Confetti />
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 440, maxHeight: '90%', borderRadius: 16, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  close: { alignSelf: 'flex-end', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', margin: 4 },
  content: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 24 },
  check: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FDE8E9', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 32, fontWeight: '800', color: '#111111', marginTop: 12, textAlign: 'center' },
  message: { fontSize: 17, lineHeight: 25, color: '#696969', textAlign: 'center', marginTop: 6, marginBottom: 20 },
  photo: { width: '100%', backgroundColor: '#F5F5F5', borderRadius: 12 },
  button: { alignSelf: 'stretch', minHeight: 50, borderRadius: 6, backgroundColor: '#F72D33', alignItems: 'center', justifyContent: 'center', marginTop: 20, padding: 12 },
  buttonText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  pressed: { opacity: 0.75 },
  confetti: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
});
