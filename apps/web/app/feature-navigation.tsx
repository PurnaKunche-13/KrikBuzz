'use client';

export const featureNavigation: Record<
  string,
  ReadonlyArray<readonly [string, string]>
> = {
  Community: [
    ['post', 'Social feed'],
    ['following', 'Following'],
    ['short', 'Cricket shorts'],
    ['club', 'Fan clubs'],
    ['room', 'Friend match rooms'],
    ['debate', 'Debate arena'],
    ['chat', 'Fan chat'],
    ['local', 'Local cricket finder'],
  ],
  'Fan zone': [
    ['Stadium', 'Virtual stadium & reactions'],
    ['Polls', 'Polls'],
    ['Dream XI', 'Dream XI'],
    ['Quiz', 'Daily cricket quiz'],
    ['Trophies', 'Digital trophies'],
    ['What-if', 'What-if simulator'],
  ],
};

export function defaultFeature(page: string): string {
  return featureNavigation[page]?.[0]?.[0] ?? '';
}

export function FeatureLinks({
  page,
  active,
  section,
  onSelect,
}: {
  page: string;
  active: boolean;
  section: string;
  onSelect: (page: string, section: string) => void;
}) {
  return (
    <div className="nav-children" aria-label={page + ' features'}>
      {featureNavigation[page]?.map(([key, label]) => {
        const selected = active && (section || defaultFeature(page)) === key;
        return (
          <button
            key={key}
            type="button"
            className={'nav nav-child' + (selected ? ' active' : '')}
            aria-current={selected ? 'page' : undefined}
            onClick={() => onSelect(page, key)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
