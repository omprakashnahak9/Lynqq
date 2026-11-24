/**
 * @api {get} /api/v1/experts List experts
 * @apiName ListExperts
 * @apiGroup Experts
 * @apiVersion 1.0.0
 *
 * @apiQuery {String} [sector] Filter by sector (Product & AI, Venture, Design, Growth).
 * @apiQuery {Boolean} [verified] Filter verified only.
 * @apiQuery {Boolean} [availableNow] Available now.
 * @apiQuery {Boolean} [isNew] New experts.
 * @apiQuery {String} [q] Search query.
 * @apiQuery {Number} [minRate] Minimum hourly rate.
 * @apiQuery {Number} [maxRate] Maximum hourly rate.
 * @apiQuery {String="rating","rate","sessions"} [sort] Sort field.
 * @apiQuery {Number} [page=1] Page number.
 * @apiQuery {Number} [limit=20] Page size.
 *
 * @apiSuccess (200) {Object[]} data List of experts.
 * @apiSuccess (200) {Number} page Current page.
 * @apiSuccess (200) {Number} limit Page size.
 * @apiSuccess (200) {Number} total Total count.
 * @apiSuccess (200) {Boolean} hasMore More pages available.
 */

/**
 * @api {get} /api/v1/experts/:id Get expert
 * @apiName GetExpert
 * @apiGroup Experts
 * @apiVersion 1.0.0
 * @apiParam {String} id Expert id.
 * @apiSuccess (200) {Object} expert Expert details.
 */

/**
 * @api {get} /api/v1/experts/:id/slots Get available slots
 * @apiName GetExpertSlots
 * @apiGroup Experts
 * @apiVersion 1.0.0
 * @apiParam {String} id Expert id.
 * @apiQuery {String} date Date (YYYY-MM-DD).
 * @apiSuccess (200) {String[]} slots Available time slots.
 */

/**
 * @api {post} /api/v1/experts/:id/favorite Toggle favorite
 * @apiName ToggleFavorite
 * @apiGroup Experts
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Expert id.
 * @apiSuccess (200) {Boolean} favorited Whether favorited.
 */

/**
 * @api {post} /api/v1/experts/:id/reviews Create review
 * @apiName CreateReview
 * @apiGroup Experts
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Expert id.
 * @apiBody {Number} rating Rating 1-5.
 * @apiBody {String} [text] Review text.
 * @apiSuccess (201) {Object} review Created review.
 */

/**
 * @api {get} /api/v1/experts/:id/reviews List reviews
 * @apiName ListReviews
 * @apiGroup Experts
 * @apiVersion 1.0.0
 * @apiParam {String} id Expert id.
 * @apiSuccess (200) {Object[]} reviews List of reviews.
 */
