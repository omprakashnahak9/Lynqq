/**
 * @api {get} /api/v1/admin/users List users (admin)
 * @apiName AdminListUsers
 * @apiGroup Admin
 * @apiVersion 1.0.0
 * @apiPermission admin
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object[]} data List of users.
 */

/**
 * @api {get} /api/v1/admin/experts/pending Pending expert applications (admin)
 * @apiName AdminPendingExperts
 * @apiGroup Admin
 * @apiVersion 1.0.0
 * @apiPermission admin
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object[]} data List of pending applications.
 */

/**
 * @api {post} /api/v1/admin/experts/:id/verify Verify expert (admin)
 * @apiName AdminVerifyExpert
 * @apiGroup Admin
 * @apiVersion 1.0.0
 * @apiPermission admin
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Expert id.
 * @apiSuccess (200) {Object} expert Updated expert.
 */
