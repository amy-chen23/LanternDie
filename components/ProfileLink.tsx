import { createContext, useContext, type ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import type { MemberIdentity } from '../lib/friends';

// One route for member identities across feeds, comments, rankings and requests.
export const ProfileNavigationContext = createContext<((member: MemberIdentity) => void) | null>(null);

export function ProfileLink({ member, children, style, onNavigate }: {
  member: MemberIdentity; children: ReactNode; style?: StyleProp<ViewStyle>; onNavigate?: () => void;
}) {
  const openProfile = useContext(ProfileNavigationContext);
  if (!openProfile || !member.user_id) return <View style={style}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${member.author_name}'s profile`}
    onPress={() => { onNavigate?.(); openProfile(member); }} style={({ pressed }) => [style, pressed && { opacity: 0.75 }]}>
    {children}
  </Pressable>;
}
