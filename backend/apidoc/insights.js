/**
 * @api {get} /api/v1/insights List insights
 * @apiName ListInsights
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiQuery {String} [sector] Filter by sector.
 * @apiQuery {String} [expertId] Filter by expert.
 * @apiQuery {Number} [page=1] Page number.
 * @apiQuery {Number} [limit=20] Page size.
 * @apiSuccess (200) {Object[]} data List of insight posts.
 */

/**
 * @api {get} /api/v1/insights/:id Get insight
 * @apiName GetInsight
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiParam {String} id Insight id.
 * @apiSuccess (200) {Object} insight Insight details with comments.
 */

/**
 * @api {post} /api/v1/insights Create insight (mentor)
 * @apiName CreateInsight
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiBody {String} title Title.
 * @apiBody {String} excerpt Excerpt.
 * @apiBody {String} sector Sector.
 * @apiBody {String} readTime Read time.
 * @apiBody {String} [mediaVariant] Media variant.
 * @apiBody {String} [mediaTitle] Media title.
 * @apiBody {String} [mediaSubtitle] Media subtitle.
 * @apiSuccess (201) {Object} insight Created insight.
 */

/**
 * @api {patch} /api/v1/insights/:id Update insight (author)
 * @apiName UpdateInsight
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Insight id.
 * @apiBody {String} [title] Title.
 * @apiBody {String} [excerpt] Excerpt.
 * @apiSuccess (200) {Object} insight Updated insight.
 */

/**
 * @api {delete} /api/v1/insights/:id Delete insight (author)
 * @apiName DeleteInsight
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Insight id.
 * @apiSuccess (204) No content.
 */

/**
 * @api {post} /api/v1/insights/:id/like Like/unlike insight
 * @apiName ToggleLike
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Insight id.
 * @apiSuccess (200) {Boolean} liked Whether liked.
 * @apiSuccess (200) {Number} likes Total likes.
 */

/**
 * @api {post} /api/v1/insights/:id/bookmark Bookmark/unbookmark insight
 * @apiName ToggleBookmark
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Insight id.
 * @apiSuccess (200) {Boolean} bookmarked Whether bookmarked.
 */

/**
 * @api {post} /api/v1/insights/:id/comments Add comment
 * @apiName AddComment
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Insight id.
 * @apiBody {String} text Comment text.
 * @apiSuccess (201) {Object} comment Created comment.
 */

/**
 * @api {delete} /api/v1/insights/:id/comments/:commentId Delete comment
 * @apiName DeleteComment
 * @apiGroup Insights
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Insight id.
 * @apiParam {String} commentId Comment id.
 * @apiSuccess (204) No content.
 */
