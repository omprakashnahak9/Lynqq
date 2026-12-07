# Multi-Image Carousel Implementation Plan

This plan implements multi-image carousel support for LYNQQ posts, allowing users to upload up to 10 images and/or videos per post. The implementation follows the approved design document and maintains full backward compatibility with existing single-media posts.

## Implementation Order

Backend changes first (schema, services, routes) → Frontend changes (API client, carousel component, composer, display) → Testing → Documentation

---

## Backend Implementation

### 1. Add Multi-Media Schema Fields to Post Model

**Files:** `backend/src/models/Post.ts`

**Changes:**
- Add new array fields to `IPost` interface:
  - `mediaUrls: string[]` — Cloudinary URLs for all media items
  - `mediaPublicIds: string[]` — Public IDs for cleanup (select: false)
  - `mediaTypes: ('image' | 'video')[]` — Type of each media item
  - `mediaDurations: string[]` — Duration for videos (e.g., "02:15"), empty string for images
  - `mediaThumbnails: string[]` — Thumbnail URLs for videos, empty string for images
- Add corresponding schema definitions with:
  - Type validation: `[{ type: String }]` with appropriate constraints
  - `maxlength: 2048` for URLs
  - `enum: ['image', 'video']` for mediaTypes
  - `default: []` for all array fields
  - `select: false` for mediaPublicIds
- Add pre-save validation hook to enforce array length consistency:
  ```typescript
  postSchema.pre('save', function (next) {
    const len = this.mediaUrls?.length ?? 0;
    if ((this.mediaPublicIds?.length ?? 0) !== len || ...) {
      return next(new Error('Media array lengths must match'));
    }
    next();
  });
  ```

**Verify:** Run `cd backend && npm run lint` — TypeScript compiles without errors.

---

### 2. Add Batch Upload Functions to Cloudinary Service

**Files:** `backend/src/services/cloudinary.service.ts`

**Changes:**
- Export new constant: `export const MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024;`
- Add `UploadedMediaItem` interface with url, publicId, type, thumbnailUrl, durationSeconds fields
- Implement `uploadPostMedia(userId, files[])` function:
  - Map files to individual upload promises (calling existing `uploadPostImage` or `uploadPostVideo`)
  - Use `Promise.allSettled()` to execute all uploads in parallel
  - Collect successful results and failures
  - If any failures, rollback all successful uploads by calling `deletePostImage`/`deletePostVideo`
  - Throw first error if rollback occurred
  - Return array of `UploadedMediaItem` on success
- Implement `deletePostMedia(items[])` function:
  - Accept array of `{publicId, type}` objects
  - Use `Promise.allSettled()` to call existing delete functions for each item
  - Return void (best-effort cleanup)

**Verify:** Run `cd backend && npm run lint` — no compilation errors.

---

### 3. Update Multer Middleware for Multiple Files

**Files:** `backend/src/middleware/postUpload.ts`

**Changes:**
- Update multer limits: `files: 10` (was 2)
- Update fileFilter to accept `images` (plural) and `videos` (plural) fieldnames
- Keep existing validation logic for MIME types

**Files:** `backend/src/routes/post.routes.ts`

**Changes:**
- Update POST `/` route to use:
  ```typescript
  postUpload.fields([
    { name: 'images', maxCount: 10 },
    { name: 'videos', maxCount: 10 },
  ])
  ```

**Verify:** Run `cd backend && npm run lint` — no compilation errors.

---

### 4. Update Post Service for Multi-Media

**Files:** `backend/src/services/post.service.ts`

**Changes:**

**A. Update interfaces:**
- Change `PostUploadFiles` to `{ images?: PostImageFile[]; videos?: PostVideoFile[] }`
- Add carousel fields to `PublicPost` interface (mediaUrls, mediaTypes, mediaDurations, mediaThumbnails arrays)

**B. Update `createPost` function:**
- Destructure `images` and `videos` arrays from files parameter
- Add validation:
  - Total files (images.length + videos.length) must be ≤ 10
  - Each file must have size > 0
  - Each image must be ≤ 6MB
  - Each video must be ≤ 60MB
  - Total size must be ≤ 100MB (MAX_TOTAL_UPLOAD_BYTES)
- Prepare files array: `[...images.map(...), ...videos.map(...)]` with buffer, mimetype, type
- Call `uploadPostMedia(authorId, filesToUpload)` instead of individual uploads
- Extract data from `uploadedMedia` array into separate arrays (mediaUrls, mediaPublicIds, etc.)
- Use `formatVideoDuration()` for mediaDurations, empty string for images
- Populate legacy fields for backward compatibility:
  - `imageUrl`: first item if type is 'image', else null
  - `videoUrl`: first item with type 'video' using `find()`, else null
  - Similar for videoThumbnailUrl and videoDuration
- In try-catch: on database error, call `deletePostMedia()` to cleanup uploaded assets

**C. Update `hydratePosts` function:**
- Add new carousel fields to returned PublicPost objects
- Populate legacy fields from carousel data if `mediaUrls.length > 0`, else use legacy fields
- Logic: `imageUrl = post.mediaUrls.length > 0 ? (post.mediaTypes[0] === 'image' ? post.mediaUrls[0] : null) : (post.imageUrl ?? null)`

**D. Update `deletePost` function:**
- Update select query: `.select('+imagePublicId +videoPublicId +mediaPublicIds mediaTypes')`
- If `post.mediaPublicIds?.length > 0`, call new `deletePostMedia()` with array of {publicId, type} objects
- Otherwise, cleanup legacy fields (existing behavior)

**Verify:** Run `cd backend && npm run lint && npm run build` — builds successfully.

---

### 5. Update Post Controller

**Files:** `backend/src/controllers/post.controller.ts`

**Changes:**
- Update `create` function to extract `images` and `videos` arrays from `req.files`
- Pass arrays to `createPost(req.auth!.userId, input, { images: files?.images ?? [], videos: files?.videos ?? [] })`

**Verify:** Run `cd backend && npm run lint && npm run build` — builds successfully.

---

## Frontend Implementation

### 6. Update Frontend API Client Types and Functions

**Files:** `frontend/src/lib/posts.ts`

**Changes:**

**A. Update interfaces:**
- Add carousel fields to `Post` interface: `mediaUrls: string[]; mediaTypes: ('image' | 'video')[]; mediaDurations: string[]; mediaThumbnails: string[];`
- Change `CreatePostInput`: `images?: File[]; videos?: File[];` (arrays instead of single)

**B. Update `createPost` function:**
- Loop through `input.images` array and append each with `form.append('images', image)`
- Loop through `input.videos` array and append each with `form.append('videos', video)`

**C. Update `toInsightPost` function:**
- Add carousel fields to returned InsightPost object (mediaUrls, mediaTypes, mediaDurations, mediaThumbnails)
- Keep legacy fields for backward compatibility

**Verify:** Run `cd frontend && npm run lint` — no TypeScript errors.

---

### 7. Create PostMediaCarousel Component

**Files:** `frontend/src/components/PostMediaCarousel.tsx` (new file)

**Changes:**
- Create functional component with props: `mediaUrls, mediaTypes, mediaThumbnails, mediaDurations, className, autoplayVideos, altText`
- State: `currentIndex`, `isPlaying`, `autoplayBlocked`
- Refs: `videoRef`, `containerRef`, `touchStartX`, `touchEndX`
- Implement navigation: `goToNext()`, `goToPrevious()`, `goToIndex()`
- Implement touch gestures: `handleTouchStart`, `handleTouchMove`, `handleTouchEnd` with 50px swipe threshold
- Implement keyboard navigation: Arrow left/right when container is focused
- Implement video autoplay with Intersection Observer (threshold 0.5)
- Render:
  - Screen reader live region for announcements
  - Aspect-video container with current media (img or video element)
  - Navigation arrows (hidden if single item) with proper aria-labels
  - Dot indicators (hidden if single item) with aria-current
  - Media counter badge (top-right, hidden if single item)
  - Autoplay blocked indicator overlay when needed
- Accessibility: `role="region"`, `aria-roledescription="carousel"`, `tabIndex={0}`, focus ring styling

**Verify:** Run `cd frontend && npm run lint` — no TypeScript errors.

---

### 8. Update MentorWorkspace Composer for Multiple Attachments

**Files:** `frontend/src/components/MentorWorkspace.tsx`

**Changes:**

**A. Update `handlePublish` function:**
- Add validation: `if (attachments.length > 10)` return error
- Separate attachments: `const images = attachments.filter(a => a.type === 'image').map(a => a.file)`
- Similar for videos
- Pass arrays to createPost: `images: images.length > 0 ? images : undefined`

**B. Add Attachment Editor Modal:**
- Display current attachment preview (image or video)
- Show thumbnail strip below with all attachments
- Each thumbnail is draggable with `draggable` attribute
- Implement drag handlers: `handleDragStart`, `handleDragOver`, `handleDrop`
- On drop, reorder `attachments` array and update `currentAttachmentIndex` appropriately
- Show position indicator: "1 of 5"
- Navigation between attachments via thumbnail clicks

**C. Cleanup attachment previews:**
- In useEffect watching `showComposer`, revoke all preview URLs when modal closes

**Verify:** Run `cd frontend && npm run lint` — no TypeScript errors. Manual testing: composer opens, attachments can be added and reordered.

---

### 9. Integrate Carousel into Post Display

**Files:** `frontend/src/components/MentorWorkspace.tsx`

**Changes:**
- In post card rendering, check `if (post.mediaUrls && post.mediaUrls.length > 0)`
- If true, render `<PostMediaCarousel mediaUrls={post.mediaUrls} mediaTypes={post.mediaTypes} ... />`
- Else, render legacy single-media display (existing img/video elements)
- Pass `altText={post.title}` to carousel for accessibility

**Files:** `frontend/src/components/LynqqWorkspace.tsx` (if exists)

**Changes:**
- Same integration pattern as MentorWorkspace

**Verify:** Run `cd frontend && npm run lint && npm run build` — builds successfully.

---

## Testing

### 10. Add Backend Unit Tests

**Files:** `backend/tests/posts.test.ts`

**Changes:**
- Add test: "lets a mentor publish with multiple images" (mock 3 images, verify mediaUrls.length === 3)
- Add test: "lets a mentor publish with mixed media" (mock 2 images + 1 video, verify order and types)
- Add test: "rejects more than 10 media items" (mock 11 files, expect 400 validation error)
- Add test: "rejects uploads exceeding 100MB total" (mock files with sizes totaling 101MB, expect 400)
- Add test: "populates legacy fields for backward compatibility" (verify imageUrl is first image, videoUrl is first video)
- Add test: "deletes post with multiple media items" (create post with 5 items, delete, verify cleanup called)

**Note:** Since Cloudinary is not configured in tests, these tests will fail at upload. Add conditional skip or mock `uploadPostMedia` to return fake UploadedMediaItem array.

**Verify:** Run `cd backend && npm test` — all tests pass (or skip with note about Cloudinary).

---

### 11. Manual Integration Testing

**Test cases:**
1. Create post with 1 image → verify displays correctly (no carousel UI clutter)
2. Create post with 5 images → verify carousel renders with navigation
3. Create post with 2 images + 2 videos → verify mixed media works, order preserved
4. Create post with 10 items → verify validation accepts
5. Try to create post with 11 items → verify validation rejects
6. Navigate carousel with arrow buttons → verify index changes
7. Navigate carousel with keyboard arrows → verify works when focused
8. Swipe carousel on mobile (or simulate touch) → verify navigation
9. Scroll video into view → verify autoplay triggers
10. Delete post with multiple media → verify no errors
11. View old post (created before this feature) → verify legacy display works
12. Reorder attachments in composer → verify drag-and-drop updates order

**Environment:** Local development (backend on :4000, frontend on :3000)

**Verify:** All test cases pass. Document any issues found.

---

## Documentation

### 12. Update API Documentation

**Files:** `docs/API.md` (if exists)

**Changes:**
- Update POST `/api/v1/posts` documentation:
  - Change request fields: `images: File[]` and `videos: File[]` (arrays)
  - Add validation rules: max 10 total, max 100MB total, per-file limits
  - Update response schema to include carousel fields
  - Add note about media order limitation (images before videos due to separate FormData fields)
- Update GET `/api/v1/posts` and GET `/api/v1/posts/:id` to show new response fields
- Add example requests/responses

**Verify:** Manual review — documentation is clear and accurate.

---

## Verification Summary

After completing all steps, run the full verification suite:

```bash
# Backend
cd backend
npm run lint
npm run build
npm test

# Frontend  
cd frontend
npm run lint
npm run build

# Full system (requires both running)
# Manual test: Create post with multiple media, verify carousel displays correctly
```

---

## Rollback Strategy

If issues are found after deployment:

1. **Frontend rollback:** Revert to legacy single-media display by commenting out carousel component conditional
2. **Backend rollback:** No rollback needed — new array fields default to empty, legacy fields still work
3. **Database:** No migration needed — old posts continue working, new posts populate both field sets

**Key point:** This is an additive change. Reverting frontend code returns system to single-media behavior without data loss.

---

## Digest

### Post Model (`backend/src/models/Post.ts`)
**Block to change:** Schema definition (lines 85-115 in current file)
- Add 5 new array fields: mediaUrls, mediaPublicIds, mediaTypes, mediaDurations, mediaThumbnails
- Add pre-save hook for array length validation
**Tests:** Currently no Post model unit tests; add integration tests in posts.test.ts
**Verified:** File structure matches Mongoose patterns in codebase; build command is `npm run build`

### Cloudinary Service (`backend/src/services/cloudinary.service.ts`)
**Block to change:** Add new exports at top and new functions at bottom (after line 234)
- Export MAX_TOTAL_UPLOAD_BYTES constant
- Add uploadPostMedia() and deletePostMedia() functions
**Tests:** No cloudinary.service.test.ts exists; will be tested via integration tests
**Verified:** Existing uploadPostImage/Video functions follow same pattern; uses Promise-based cloudinary upload_stream

### Multer Middleware (`backend/src/middleware/postUpload.ts`)
**Block to change:** Entire file (lines 11-39)
- Update limits.files to 10
- Update fileFilter to accept 'images' and 'videos' fieldnames (plural)
**Tests:** No unit tests for middleware; tested via route integration tests
**Verified:** Current limits object at lines 13-18; fileFilter at lines 19-39

### Post Routes (`backend/src/routes/post.routes.ts`)
**Block to change:** POST / route registration (lines 29-37)
- Change postUpload.fields() call to accept images[] and videos[]
**Tests:** Covered by posts.test.ts integration tests
**Verified:** Route uses multer fields() method; validate middleware is already in place

### Post Service (`backend/src/services/post.service.ts`)
**Block to change:** 
- PostUploadFiles interface (lines 23-26)
- PublicPost interface (lines 73-93)
- createPost function (lines 174-274)
- hydratePosts function (lines 128-172)
- deletePost function (lines 466-493)
**Tests:** posts.test.ts covers service via controller integration
**Verified:** 
- Build: `npm run build` (tsc)
- Test: `npm test` runs tsx --test on test files
- Current createPost handles single image/video; needs extension for arrays

### Post Controller (`backend/src/controllers/post.controller.ts`)
**Block to change:** create function (lines 10-18 approximately)
- Update files destructuring and pass to service
**Tests:** Covered by posts.test.ts
**Verified:** Controller is thin wrapper over service; uses asyncHandler

### Frontend Posts API (`frontend/src/lib/posts.ts`)
**Block to change:**
- Post interface (lines 24-45)
- CreatePostInput interface (lines 100-108)
- createPost function (lines 110-123)
- toInsightPost function (lines 60-98)
**Tests:** No unit tests; manual testing required
**Verified:** 
- Build: `npm run build` (vite build)
- Lint: `npm run lint` (tsc --noEmit)
- Uses FormData.append() pattern for file uploads

### PostMediaCarousel Component (`frontend/src/components/PostMediaCarousel.tsx`)
**Block to change:** New file, no existing code
- Create complete carousel component with all features from design
**Tests:** Manual testing only (no frontend test framework configured)
**Verified:** Project uses Lucide icons (imported from 'lucide-react'); Tailwind CSS for styling

### MentorWorkspace Component (`frontend/src/components/MentorWorkspace.tsx`)
**Block to change:**
- handlePublish function (around line 850-900, need to read more to find exact location)
- Attachment editor modal rendering (need to locate attachment rendering section)
- Post card rendering (need to locate post display section)
**Tests:** Manual testing only
**Verified:** 
- Component already has attachment state: `attachments: Attachment[]`
- Uses showComposer, showAttachmentEditor state
- Build verified with `npm run build`

### Posts Test File (`backend/tests/posts.test.ts`)
**Block to change:** Add new test cases after existing tests (after line 150+)
- Add tests for multi-media uploads
- Add tests for validation (10 item limit, 100MB limit)
**Tests:** This IS the test file
**Verified:**
- Test command: `npm test` (runs tsx --test)
- Uses supertest for request mocking
- Uses mongodb-memory-server for test database
- Cloudinary not configured in tests (env vars empty), so upload tests will need mocking or conditional skip

---

## Plan Complete

**Total items:** 12 implementation steps
**Estimated complexity:** Medium-High (backend changes are well-defined, frontend carousel requires careful implementation)
**Risk areas:** 
- Cloudinary batch upload rollback logic (must be atomic)
- Attachment reordering UX in composer
- Video autoplay behavior across browsers

**Dependencies:**
- Items 1-5 must complete before 6-9 (backend before frontend)
- Item 7 must complete before 8-9 (carousel component before integration)
- Testing (10-11) requires all implementation complete

d:\Personal Project\Link-Two\.agents\tasks\multi-carousel\PLAN.md
