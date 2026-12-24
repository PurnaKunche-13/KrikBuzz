# Reward photo upload — v0.15.6

In Admin → Products → Add or Edit product, select a JPG, PNG or WebP (maximum 10 MB and 25 megapixels), check the preview and save. No separate storage key or bucket is needed. Existing externally hosted HTTPS photos are preserved.

- Every new upload is validated and converted using Sharp to a **640 × 640 WebP**, with EXIF orientation applied, aspect ratio retained, transparent padding when necessary, and metadata stripped. Maximum stored size is 256 KiB. WebP encoding uses a fast effort setting and reduces quality only when needed to meet the cap. For large JPEG uploads, compatible browsers first resize to reduce transfer time; the backend always verifies and normalizes the final image. PNG/WebP originals are server-decoded. Animated images and unsupported formats are rejected.
- The existing Supabase PostgreSQL database stores the optimized bytes in a separate RewardImage table, not in the product list JSON or ephemeral Render filesystem. Content-addressed IDs deduplicate identical output, and cacheable public WebP endpoints serve small binary images to the admin and fan store. Only signed-in authorized administrators can upload. Existing catalogue URL references still work.
- Uploaded photo references are portable across the existing single-service and split API deployment. The API rejects nonexistent internal image references. Updates preserve current inventory/version checks. Unattached uploads may remain if a product save fails or is abandoned; there is no automatic cleanup job in this release.
- Database-backed media is intended for a modest reward catalogue. For a very large catalogue or heavy uncached traffic, use an object store/CDN with a measured load test. No sub-second upload or production capacity guarantee is made.

## Upgrade Render
1. Back up Supabase and retain your existing environment variables. Replace the repository source with this release and push to the current branch.
2. Deploy the current service. The startup script runs Prisma migrate deploy, creating RewardImage and enabling RLS. The existing database owner/privileged Prisma role must be able to access it.
3. Confirm the health endpoint reports 0.15.6, sign in as administrator, select a product photo and save. Reopen the reward store and check the photo. Refresh the page and verify the image still displays.
4. If the upload reports a migration/database failure, check Render deployment logs for Prisma errors. Do not reset or delete the database. No new Supabase service-role secret is required.

## Checks
Run npm test for conversion, validation and persistence logic. After npm run build, run npm run test:reward-image-http to exercise multipart admin-only upload and public binary retrieval under split and combined API routing using isolated auth and DB doubles. Live Supabase/Render credentials are not required by these tests and live cloud upload has not been verified here.
