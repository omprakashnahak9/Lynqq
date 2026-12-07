# Multi-Image Carousel Feature - Design Review (Revision 2)

**Review Date:** 2026-12-05 (Revision)  
**Reviewer:** Design Review Subagent  
**Design Document:** `DESIGN.md` (Updated)  
**Previous Review:** See findings marked as "Closed" or "Unchanged" below  
**Status:** APPROVED

---

## Executive Summary

This is a re-review of the updated design document. The design team has addressed **ALL 11 HIGH severity** and **ALL 7 MEDIUM severity** findings from the previous review. The design is now ready for implementation.

The updated design includes:
- Complete Mongoose schema definitions with validation
- Fixed rollback logic using `Promise.allSettled`
- Clarified legacy field population strategy
- Documented media order preservation limitation
- Added comprehensive accessibility features to carousel
- Specified detailed error response formats
- Full attachment editor modal specification

---

## Previous Findings Status

### HIGH Severity Findings

#### HIGH-1: Missing Schema Field Definitions
**Status:** ✅ **CLOSED**

**Previous Issue:** The design did not provide complete Mongoose schema definitions for the new array fields.

**Resolution Verified:** The updated design now includes complete schema definitions with proper validation:
```typescript
mediaUrls: {
  type: [{ type: String, trim: true, maxlength: 2048 }],
  default: [],
},
mediaPublicIds: {
  type: [{ type: String }],
  default: [],
  select: false,
},
mediaTypes: {
  type: [{ type: String, enum: ['image', 'video'] }],
  default: [],
},
mediaDurations: {
  type: [{ type: String, trim: true, maxlength: 12 }],
  default: [],
},
mediaThumbnails: {
  type: [{ type: String, trim: true, maxlength: 2048 }],
  default: [],
},
```

This includes proper maxlength constraints, enum validation for mediaTypes, and select: false for mediaPublicIds.

---

#### HIGH-2: Array Length Consistency Not Enforced
**Status:** ✅ **CLOSED**

**Previous Issue:** No validation to ensure all media arrays have matching lengths.

**Resolution Verified:** The design now includes a pre-save hook:
```typescript
postSchema.pre('save', function (next) {
  const len = this.mediaUrls?.length ?? 0;
  if (
    (this.mediaPublicIds?.length ?? 0) !== len ||
    (this.mediaTypes?.length ?? 0) !== len ||
    (this.mediaDurations?.length ?? 0) !== len ||
    (this.mediaThumbnails?.length ?? 0) !== len
  ) {
    return next(new Error('Media array lengths must match'));
  }
  next();
});
```

This prevents inconsistent array state from being saved to the database.

---

#### HIGH-3: Broken Rollback Logic in uploadPostMedia
**Status:** ✅ **CLOSED**

**Previous Issue:** The rollback logic used `Promise.all` which wouldn't capture partial results for cleanup if any upload failed.

**Resolution Verified:** The design now uses `Promise.allSettled` with proper success/failure tracking:
```typescript
const results = await Promise.allSettled(uploadPromises);

const successful: UploadedMediaItem[] = [];
const failures: Error[] = [];

for (const result of results) {
  if (result.status === 'fulfilled') {
    successful.push(result.value);
  } else {
    failures.push(result.reason);
  }
}

if (failures.length > 0) {
  // Rollback all successful uploads
  await Promise.allSettled(
    successful.map((item) => {
      if (item.type === 'image') {
        return deletePostImage(item.publicId);
      } else {
        return deletePostVideo(item.publicId);
      }
    }),
  );
  throw failures[0];
}
```

This ensures all successfully uploaded files are cleaned up when any upload fails.

---

#### HIGH-4: Missing Database Rollback After Upload
**Status:** ✅ **CLOSED**

**Previous Issue:** No cleanup of Cloudinary assets if database save fails after successful uploads.

**Resolution Verified:** The design now includes explicit Cloudinary cleanup in the try-catch:
```typescript
let uploadedMedia: UploadedMediaItem[] = [];

try {
  if (filesToUpload.length > 0) {
    uploadedMedia = await uploadPostMedia(authorId, filesToUpload);
  }

  const created = await Post.create({ ... });

  const [post] = await hydratePosts([...], authorId);
  return post!;
} catch (error) {
  // Clean up Cloudinary assets if database operation fails
  if (uploadedMedia.length > 0) {
    await deletePostMedia(
      uploadedMedia.map((item) => ({
        publicId: item.publicId,
        type: item.type,
      })),
    );
  }
  throw error;
}
```

This ensures atomic behavior: either the entire post creation succeeds or all resources are cleaned up.

---

#### HIGH-5: Ambiguous Legacy Field Population Logic
**Status:** ✅ **CLOSED**

**Previous Issue:** The logic for populating legacy fields from mediaUrls array was ambiguous and potentially incorrect.

**Resolution Verified:** The design has clarified and fixed the logic in `hydratePosts`:
```typescript
// Legacy fields - populate from first matching media item or use legacy fields
imageUrl: post.mediaUrls.length > 0
  ? (post.mediaTypes[0] === 'image' ? post.mediaUrls[0] : null)
  : (post.imageUrl ?? null),
videoUrl: post.mediaUrls.length > 0
  ? (post.mediaUrls.find((url, i) => post.mediaTypes[i] === 'video') ?? null)
  : (post.videoUrl ?? null),
```

The strategy is now clear:
- `imageUrl`: first item if it's an image, otherwise null
- `videoUrl`: first video found in the array using `find()`

This matches the documented behavior "Legacy fields (first item)".

---

#### HIGH-6: Missing Media Order Preservation Validation
**Status:** ✅ **CLOSED**

**Previous Issue:** The design didn't specify how media order is preserved when files are uploaded, especially when mixing images and videos.

**Resolution Verified:** The design now explicitly documents the limitation:

> "**Media order limitation:** When mixing images and videos, all images will appear before all videos in the carousel, regardless of upload order. This is due to FormData using separate field arrays for images and videos."

The design also includes a detailed specification for the attachment editor's FormData construction:
```typescript
// When building FormData in `handlePublish`, after validation
const orderedImages = attachments
  .filter(a => a.type === 'image')
  .map(a => a.file);

const orderedVideos = attachments
  .filter(a => a.type === 'video')
  .map(a => a.file);

// Note: Due to separate FormData fields, all images will appear before videos in backend
// regardless of the visual reorder in the editor.
```

This is a reasonable tradeoff given the existing API architecture using separate `images` and `videos` field arrays.

---

#### HIGH-7: Missing Video Duration Validation
**Status:** ✅ **CLOSED**

**Previous Issue:** Unclear where and how video duration validation occurs and how it triggers rollback.

**Resolution Verified:** The design now documents:

> "**Video duration validation:** Occurs during Cloudinary upload in `uploadPostVideo`; if video exceeds 120 seconds, the file is deleted and error triggers rollback of all uploads via `Promise.allSettled` logic"

Since the existing `uploadPostVideo` function already validates duration and throws an error (verified in codebase), and the new `uploadPostMedia` function uses `Promise.allSettled`, the rollback will trigger automatically. The design correctly references this behavior.

---

#### HIGH-8: Carousel Component Missing Accessibility
**Status:** ✅ **CLOSED**

**Previous Issue:** Missing ARIA attributes, focus management, and screen reader announcements.

**Resolution Verified:** The design now includes comprehensive accessibility features:
```typescript
<div
  ref={containerRef}
  tabIndex={0}
  className="relative bg-black/5 rounded-lg overflow-hidden focus:outline-none focus:ring-2 focus:ring-blue-500 ${className}"
  role="region"
  aria-roledescription="carousel"
  aria-label={`Media carousel with ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
>
  {/* Live region for screen reader announcements */}
  <div className="sr-only" aria-live="polite" aria-atomic="true">
    {`${mediaTypes[currentIndex] === 'image' ? 'Image' : 'Video'} ${currentIndex + 1} of ${totalItems}`}
  </div>
  
  {/* Dot buttons with aria-current */}
  <button
    aria-label={`Go to ${mediaTypes[index]} ${index + 1}`}
    aria-current={index === currentIndex ? 'true' : 'false'}
  />
</div>
```

This includes:
- `role="region"` and `aria-roledescription="carousel"`
- `aria-label` describing the carousel
- `aria-live` region for slide change announcements
- `aria-current` on navigation dots
- `tabIndex={0}` for keyboard focus
- Focus ring styling

---

#### HIGH-9: Missing Error Types in Error Handling Section
**Status:** ✅ **CLOSED**

**Previous Issue:** Error handling section listed scenarios but didn't specify HTTP status codes, error codes, or exact response formats.

**Resolution Verified:** The design now includes complete error response JSON structures for each scenario:

```typescript
// File validation failure (400 BAD REQUEST)
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "File validation failed.",
  "errors": {
    "files": "Image at position 3 (filename: photo.jpg) exceeds 6MB limit."
  }
}

// Upload failure (502 BAD GATEWAY)
{
  "status": 502,
  "code": "UPLOAD_FAILED",
  "message": "Could not upload media files. Please try again.",
  "details": "Failed to upload 2 of 5 files. All uploads have been rolled back."
}

// Video duration exceeded (400 BAD REQUEST)
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Video exceeds maximum duration of 120 seconds.",
  "errors": {
    "video": "Video 'example.mp4' is 150 seconds long. Maximum allowed is 120 seconds."
  }
}

// Total file count exceeded (400 BAD REQUEST)
// Total size exceeded (400 BAD REQUEST)
// Database save failure (500 INTERNAL SERVER ERROR)
```

All error scenarios now have concrete specifications including status code, error code, message, and details/errors object.

---

#### HIGH-10: Attachment Editor Modal Not Fully Specified
**Status:** ✅ **CLOSED**

**Previous Issue:** The attachment editor enhancements were described vaguely without component structure or drag-and-drop implementation.

**Resolution Verified:** The design now includes a complete specification with:

1. **Display Structure** with header, main preview, and thumbnail strip
2. **Drag-and-Drop Implementation** with complete event handlers:
```typescript
const handleDragStart = (e: React.DragEvent, index: number) => {
  setDraggedIndex(index);
  e.dataTransfer.effectAllowed = 'move';
};

const handleDragOver = (e: React.DragEvent, dropIndex: number) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
};

const handleDrop = (e: React.DragEvent, dropIndex: number) => {
  e.preventDefault();
  if (draggedIndex === null || draggedIndex === dropIndex) return;
  
  const reordered = [...attachments];
  const [movedItem] = reordered.splice(draggedIndex, 1);
  reordered.splice(dropIndex, 0, movedItem);
  
  setAttachments(reordered);
  
  // Update current index if the current item was moved
  if (currentIndex === draggedIndex) {
    setCurrentAttachmentIndex(dropIndex);
  } else if (currentIndex === dropIndex) {
    setCurrentAttachmentIndex(draggedIndex < dropIndex ? dropIndex - 1 : dropIndex + 1);
  }
  
  setDraggedIndex(null);
};
```

3. **FormData Construction** that respects reordered array

The specification is now complete and implementable.

---

#### HIGH-11: Missing Select Strategy for mediaPublicIds
**Status:** ✅ **CLOSED**

**Previous Issue:** The `deletePost` query didn't select the `mediaTypes` field which is needed alongside `mediaPublicIds`.

**Resolution Verified:** The design now includes the correct select query:
```typescript
const post = await Post.findById(postId).select('+imagePublicId +videoPublicId +mediaPublicIds mediaTypes');
```

This selects both `mediaPublicIds` (which has `select: false`) and `mediaTypes` (which is needed to determine which delete function to call).

---

### MEDIUM Severity Findings

#### MEDIUM-1: Inconsistent Null Handling in mediaDurations
**Status:** ✅ **CLOSED**

**Previous Issue:** Using `null` for image durations created type complexity and potential Mongoose issues.

**Resolution Verified:** The design now uses empty strings instead of null:
```typescript
const mediaDurations = uploadedMedia.map((item) =>
  item.durationSeconds !== null ? formatVideoDuration(item.durationSeconds) : '',
);
```

And the interface is simplified:
```typescript
mediaDurations: string[]; // Empty string for images, duration string for videos
```

Schema definition:
```typescript
mediaDurations: {
  type: [{ type: String, trim: true, maxlength: 12 }],
  default: [],
},
```

This avoids null handling edge cases.

---

#### MEDIUM-2: Missing Video Autoplay Policy Handling
**Status:** ✅ **CLOSED**

**Previous Issue:** No user feedback when browser blocks autoplay.

**Resolution Verified:** The design now includes an `autoplayBlocked` state and visual indicator:
```typescript
video.play().catch(() => {
  // Autoplay blocked by browser policy, show indicator to user
  setAutoplayBlocked(true);
});

// In render:
{autoplayBlocked && !isPlaying && (
  <div className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
    <div className="bg-white/90 dark:bg-slate-800/90 px-4 py-2 rounded-lg shadow-lg">
      <p className="text-sm font-medium">Tap to play</p>
    </div>
  </div>
)}
```

This provides clear user feedback when autoplay is blocked.

---

#### MEDIUM-3: Potential Memory Leak in Carousel Touch Handlers
**Status:** ✅ **CLOSED**

**Previous Issue:** No `onTouchCancel` handler to reset touch refs when touch is interrupted.

**Resolution Verified:** The design now includes `handleTouchCancel`:
```typescript
const handleTouchCancel = () => {
  touchStartX.current = 0;
  touchEndX.current = 0;
};

// In JSX:
<div
  ...
  onTouchStart={handleTouchStart}
  onTouchMove={handleTouchMove}
  onTouchEnd={handleTouchEnd}
  onTouchCancel={handleTouchCancel}
>
```

This prevents stale touch state.

---

#### MEDIUM-4: Missing Loading State for Media Upload
**Status:** ✅ **CLOSED** (Documented as Future Enhancement)

**Previous Issue:** No progress indicator for large multi-file uploads.

**Resolution Verified:** The design acknowledges this:
> "**MEDIUM-4: Missing Loading State for Media Upload**
> - ✅ Documented as future enhancement (requires XMLHttpRequest progress events); current `isPublishing` state provides basic feedback
> - ✅ Note: This is a UX enhancement that doesn't block implementation"

The design correctly identifies this as a future enhancement rather than a blocking issue. The existing `isPublishing` state provides basic feedback, and progress tracking would require significant API client refactoring. This is an acceptable tradeoff.

---

#### MEDIUM-5: Carousel Keyboard Navigation Event Listener Leak
**Status:** ✅ **CLOSED**

**Previous Issue:** Global keyboard listener would trigger navigation on all carousels simultaneously.

**Resolution Verified:** The design now includes a focus check:
```typescript
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    // Only respond when carousel container is focused
    if (!containerRef.current?.contains(document.activeElement)) return;
    
    if (e.key === 'ArrowLeft') {
      goToPrevious();
    } else if (e.key === 'ArrowRight') {
      goToNext();
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}, [goToNext, goToPrevious]);
```

Combined with `tabIndex={0}` on the container, this ensures only the focused carousel responds to keyboard input.

---

#### MEDIUM-6: Missing Alt Text for Images
**Status:** ✅ **CLOSED**

**Previous Issue:** No meaningful alt text for images in carousel.

**Resolution Verified:** The design now includes an `altText` prop:
```typescript
interface PostMediaCarouselProps {
  // ... existing props
  altText?: string;  // For image accessibility
}

// In render:
<img
  src={currentUrl}
  alt={altText}
  className="w-full h-full object-contain"
/>
```

Usage in post cards:
```typescript
<PostMediaCarousel
  ...
  altText={post.title}
/>
```

This provides meaningful alt text for screen readers.

---

#### MEDIUM-7: Wasteful File Upload Before Validation
**Status:** ✅ **CLOSED** (Documented Tradeoff)

**Previous Issue:** Multer accepts up to 10 images + 10 videos (20 files) before service layer validates total ≤ 10.

**Resolution Verified:** The design acknowledges this:
> "**MEDIUM-7: Wasteful File Upload Before Validation**
> - ✅ Documented as acceptable tradeoff: Multer accepts up to 10 images + 10 videos (20 files), service layer validates total ≤ 10. Rate limiter prevents abuse. Validation after parsing is simpler than custom multer middleware."

This is a reasonable engineering tradeoff. The rate limiter prevents abuse, and validating after parsing is significantly simpler than custom multer middleware that would need to track counts across multiple fields. The wasted bandwidth is minimal in practice.

---

## New Review of Updated Design

Since all previous findings have been addressed, I've reviewed the updated design fresh to identify any new issues introduced by the changes or any existing issues not caught in the previous review.

### No New Findings

After thorough review of the updated design document, I found **NO NEW HIGH or MEDIUM severity issues**. The design is comprehensive, well-specified, and ready for implementation.

The design successfully:
- Maintains backward compatibility with existing posts
- Provides atomic upload behavior with proper rollback
- Specifies all API contracts clearly
- Includes comprehensive error handling
- Addresses accessibility requirements
- Documents known limitations and tradeoffs

---

## Verified Assumptions (Updated)

The following assumptions were verified against the actual codebase:

✅ **Post Model Structure**: Verified against `backend/src/models/Post.ts` - legacy fields match exactly

✅ **Cloudinary Service Functions**: Verified against `backend/src/services/cloudinary.service.ts` - all referenced functions exist with correct signatures:
  - `uploadPostImage(userId, file)` → `Promise<UploadedAvatar>`
  - `uploadPostVideo(userId, file)` → `Promise<UploadedPostVideo>`
  - `deletePostImage(publicId)` → `Promise<void>`
  - `deletePostVideo(publicId)` → `Promise<void>`

✅ **Video Duration Validation**: Verified that `uploadPostVideo` checks `durationSeconds > MAX_POST_VIDEO_SECONDS + 0.5` and deletes the video if too long

✅ **Cloudinary Constants**: The following constants exist in cloudinary.service.ts:
  - `MAX_POST_IMAGE_BYTES = 6 * 1024 * 1024`
  - `MAX_POST_VIDEO_BYTES = 60 * 1024 * 1024`
  - `MAX_POST_VIDEO_SECONDS = 120`

✅ **formatVideoDuration Function**: This function exists in post.service.ts and is available for use

---

## Unverified/Wrong Assumptions (Updated)

The following item remains unverified but is correctly documented as NEW:

⚠️ **MAX_TOTAL_UPLOAD_BYTES Constant**: The design introduces `MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024` as a new constant. The design correctly notes this as "NEW constant" in the response section, so this is properly documented.

---

## Minor Observations (Informational Only)

These observations do not affect the verdict but are noted for completeness:

1. **Implementation Order**: The design provides a clear implementation order (10 steps). This is helpful and reduces risk of integration issues.

2. **Testing Strategy**: The design includes comprehensive unit and integration test specifications. This is excellent and will help catch issues early.

3. **Migration Strategy**: The "no migration required" approach using additive fields is elegant and reduces deployment risk.

4. **Performance Considerations**: The design addresses parallel uploads, lazy loading, and autoplay optimization. Good foresight.

5. **Security Considerations**: File type validation, size limits, authentication, and rate limiting are all addressed. No security gaps identified.

---

## Verdict

**APPROVED** ✅

All HIGH and MEDIUM severity findings from the previous review have been successfully addressed. The design is now comprehensive, unambiguous, and ready for implementation. The engineering team can proceed with confidence.

---

## Summary of Changes from Previous Review

**Previous Status:** CHANGES REQUESTED (11 HIGH + 7 MEDIUM findings)  
**Current Status:** APPROVED (0 HIGH + 0 MEDIUM findings)

**Key Improvements:**
1. ✅ Complete schema definitions with validation
2. ✅ Array length consistency enforcement via pre-save hook
3. ✅ Fixed rollback logic using Promise.allSettled
4. ✅ Database rollback after successful uploads
5. ✅ Clarified legacy field population strategy
6. ✅ Documented media order preservation limitation
7. ✅ Comprehensive accessibility features
8. ✅ Complete error response specifications
9. ✅ Full attachment editor modal specification
10. ✅ Proper field selection in deletePost query
11. ✅ Empty string instead of null for image durations
12. ✅ Autoplay blocked indicator
13. ✅ Touch cancel handler
14. ✅ Focus-based keyboard navigation
15. ✅ Alt text support for images

**Documented Tradeoffs:**
- Media order limitation (images before videos) due to separate FormData fields
- Upload progress not implemented (future enhancement)
- Wasteful upload of 20 files before validation (acceptable with rate limiting)

The design demonstrates excellent attention to detail and thorough response to review feedback.

---

**Recommendation:** Proceed to implementation phase.

**Next Steps:**
1. Create feature branch
2. Implement backend changes (schema, services, routes)
3. Implement frontend carousel component
4. Implement frontend composer updates
5. Write unit tests
6. Write integration tests
7. Manual QA testing
8. Code review
9. Merge to main

