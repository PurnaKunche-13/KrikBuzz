# v0.18.3 — Full feature navigation

The same navigation catalogue is used throughout the application. All eight Community and six Fan Zone features appear as individually selectable children underneath their expandable groups.

- Match day remains at the top: Live matches, Schedule, Predictions, Leaderboard and Reward store.
- Community: Social feed, Following, Shorts, Fan clubs, Friend rooms, Debate arena, Fan chat and Local cricket.
- Fan Zone: Stadium, Polls, Dream XI, Quiz, Trophies and What-if.
- AI analyst, Notifications, Profile, and the administrator link (administrators only) remain accessible.

Both groups start expanded. The menu independently scrolls, with a fixed brand and release footer. Selecting a child opens the feature directly, highlights its link and updates the page heading; the redundant inner tab bars are hidden. Fan chat opens the conversation directly. The back arrow returns to the social feed; club and friend-room conversations return to their own lists. Clicking the active group child again reopens its initial screen.

Desktop uses a persistent sidebar. On tablets and phones at widths up to 1050px, use the header menu or bottom More button to open the same slide-out sidebar. It closes when a feature is selected, when tapping outside, or with Escape. This leaves the existing live-match score and prediction picker their available width.

The v0.18.2 source consistency, Docker and Prisma generation safeguards remain included. There are no new database migrations for this navigation change. Use the complete matching release and existing deployment configuration; see the Render recovery guide if upgrading from mixed releases.
