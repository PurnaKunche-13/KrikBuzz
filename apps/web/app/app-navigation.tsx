'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ACCOUNT_PAGES,
  COMMUNITY_FEATURES,
  FAN_FEATURES,
  MATCH_DAY,
  isActiveDestination,
  type AppPage,
  type Destination,
  type NavigationGroup,
} from './navigation-model';

export type GroupState = Record<NavigationGroup, boolean>;
type Navigate = (page: AppPage, section?: string) => void;

const groups = [
  { page: 'Community', icon: '◎', features: COMMUNITY_FEATURES },
  { page: 'Fan zone', icon: '✦', features: FAN_FEATURES },
] as const;

export function NavigationList({
  active,
  expanded,
  onToggle,
  onNavigate,
  isAdmin,
}: {
  active: Destination;
  expanded: GroupState;
  onToggle: (group: NavigationGroup) => void;
  onNavigate: Navigate;
  isAdmin: boolean;
}) {
  function standalone(item: (typeof MATCH_DAY)[number] | (typeof ACCOUNT_PAGES)[number]) {
    const selected = isActiveDestination(active, item.page);
    return (
      <button
        key={item.page}
        type="button"
        className={'nav ' + (selected ? 'active' : '')}
        aria-current={selected ? 'page' : undefined}
        onClick={() => onNavigate(item.page)}
      >
        <span className="navicon" aria-hidden="true">
          {item.icon}
        </span>
        {item.page}
      </button>
    );
  }
  return (
    <nav className="sidebar-navigation" aria-label="Krikbuzz sections">
      <div className="navlabel">Match day</div>
      {MATCH_DAY.map(standalone)}
      {groups.map((group) => {
        const open = expanded[group.page];
        const activeGroup = active.page === group.page;
        const id =
          group.page === 'Community' ? 'community-navigation' : 'fan-zone-navigation';
        return (
          <div className="nav-group" key={group.page}>
            <button
              type="button"
              className={'nav nav-group-toggle ' + (activeGroup ? 'active-group' : '')}
              aria-expanded={open}
              aria-controls={id}
              onClick={() => onToggle(group.page)}
            >
              <span className="navicon" aria-hidden="true">
                {group.icon}
              </span>
              <span className="nav-group-name">
                {group.page === 'Fan zone' ? 'Fan Zone' : group.page}
              </span>
              <span
                className={'nav-chevron ' + (open ? 'nav-chevron-open' : '')}
                aria-hidden="true"
              />
            </button>
            <div id={id} className="nav-children" hidden={!open}>
              {group.features.map((feature) => {
                const selected = isActiveDestination(active, group.page, feature.section);
                return (
                  <button
                    key={feature.section}
                    type="button"
                    className={'nav-child ' + (selected ? 'active' : '')}
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => onNavigate(group.page, feature.section)}
                  >
                    {feature.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="navlabel navlabel-account">Tools & account</div>
      {ACCOUNT_PAGES.map(standalone)}
      {isAdmin && (
        <a className="nav" href="/admin">
          <span className="navicon" aria-hidden="true">
            ⚙
          </span>
          Admin dashboard
        </a>
      )}
    </nav>
  );
}

export function Sidebar({
  active,
  visit,
  open,
  onClose,
  onNavigate,
  isAdmin,
}: {
  active: Destination;
  visit: number;
  open: boolean;
  onClose: () => void;
  onNavigate: Navigate;
  isAdmin: boolean;
}) {
  const [expanded, setExpanded] = useState<GroupState>({
    Community: true,
    'Fan zone': true,
  });
  const [compact, setCompact] = useState(false);
  const aside = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const activeButton = useRef<HTMLElement | null>(null);
  const drawer = compact && open;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1050px)');
    const sync = () => {
      setCompact(query.matches);
      if (!query.matches) closeRef.current();
    };
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  // Opening a feature by another shortcut expands its group.
  useEffect(() => {
    if (active.page === 'Community' || active.page === 'Fan zone')
      setExpanded((old) => ({ ...old, [active.page]: true }));
  }, [active.page, active.section, visit]);
  useEffect(() => {
    if (!drawer) return;
    activeButton.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      } else if (event.key === 'Tab') {
        const controls = Array.from(
          aside.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href]',
          ) ?? [],
        ).filter((element) => element.getClientRects().length > 0);
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', keys);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', keys);
      activeButton.current?.focus();
      activeButton.current = null;
    };
  }, [drawer]);

  return (
    <>
      {open && (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={onClose}
        />
      )}
      <aside
        id="app-sidebar"
        ref={aside}
        className={'sidebar app-sidebar ' + (open ? 'sidebar-open' : '')}
        aria-label="Main navigation"
        role={drawer ? 'dialog' : undefined}
        aria-modal={drawer || undefined}
      >
        <div className="sidebar-brand-row">
          <div className="brand">
            <span className="logo" aria-hidden="true">
              K<span>•</span>
            </span>
            <div>
              <strong>
                KRIKBUZZ<span className="accent"> LIVE</span>
              </strong>
              <small>THE CRICKET CLUB</small>
            </div>
          </div>
          <button
            ref={closeButton}
            type="button"
            className="sidebar-close"
            aria-label="Close navigation"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <NavigationList
          active={active}
          expanded={expanded}
          onToggle={(group) => setExpanded((old) => ({ ...old, [group]: !old[group] }))}
          onNavigate={onNavigate}
          isAdmin={isAdmin}
        />
        <div className="sidebar-foot">
          <span className="statusdot" aria-hidden="true" />
          <span>
            Development release
            <br />
            <small>v0.19.4 · Real + simulation</small>
          </span>
        </div>
      </aside>
    </>
  );
}
