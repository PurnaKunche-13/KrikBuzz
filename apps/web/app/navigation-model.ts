// One navigation catalogue drives both sidebar and feature destinations.
export const MATCH_DAY = [
  { page: 'Live matches', icon: '◉' },
  { page: 'Schedule', icon: '▦' },
  { page: 'Predictions', icon: '⌁' },
  { page: 'Leaderboard', icon: '▥' },
  { page: 'Reward store', icon: '◇' },
] as const;

export const COMMUNITY_FEATURES = [
  { section: 'post', label: 'Social feed' },
  { section: 'following', label: 'Following' },
  { section: 'short', label: 'Shorts' },
  { section: 'club', label: 'Fan clubs' },
  { section: 'room', label: 'Friend rooms' },
  { section: 'debate', label: 'Debate arena' },
  { section: 'chat', label: 'Fan chat' },
  { section: 'local', label: 'Local cricket' },
] as const;

export const FAN_FEATURES = [
  { section: 'Stadium', label: 'Stadium' },
  { section: 'Polls', label: 'Polls' },
  { section: 'Dream XI', label: 'Dream XI' },
  { section: 'Quiz', label: 'Quiz' },
  { section: 'Trophies', label: 'Trophies' },
  { section: 'What-if', label: 'What-if' },
] as const;

export const ACCOUNT_PAGES = [
  { page: 'AI analyst', icon: '✧' },
  { page: 'Notifications', icon: '◌' },
  { page: 'Profile', icon: '○' },
] as const;

export type CommunityFeature = (typeof COMMUNITY_FEATURES)[number]['section'];
export type FanFeature = (typeof FAN_FEATURES)[number]['section'];
type StandalonePage =
  | (typeof MATCH_DAY)[number]['page']
  | (typeof ACCOUNT_PAGES)[number]['page'];
export type AppPage = StandalonePage | 'Community' | 'Fan zone';
export type Destination =
  | { page: StandalonePage; section?: never }
  | { page: 'Community'; section: CommunityFeature }
  | { page: 'Fan zone'; section: FanFeature };
export type NavigationGroup = 'Community' | 'Fan zone';

export function destinationFor(page: AppPage, section?: string): Destination {
  if (page === 'Community') {
    const feature = COMMUNITY_FEATURES.find((item) => item.section === section);
    return { page, section: feature?.section ?? 'post' };
  }
  if (page === 'Fan zone') {
    const feature = FAN_FEATURES.find((item) => item.section === section);
    return { page, section: feature?.section ?? 'Stadium' };
  }
  return { page };
}
export function destinationLabel(destination: Destination) {
  if (destination.page === 'Community')
    return COMMUNITY_FEATURES.find((item) => item.section === destination.section)!.label;
  if (destination.page === 'Fan zone')
    return FAN_FEATURES.find((item) => item.section === destination.section)!.label;
  return destination.page;
}
export function isActiveDestination(
  active: Destination,
  page: AppPage,
  section?: string,
) {
  return active.page === page && active.section === destinationFor(page, section).section;
}
