/**
 * @api {get} /api/v1/users/:id Get user profile
 * @apiName GetUser
 * @apiGroup Users
 * @apiVersion 1.0.0
 * @apiParam {String} id User id.
 * @apiSuccess (200) {Object} user Public user profile.
 */

/**
 * @api {patch} /api/v1/users/me Update own profile
 * @apiName UpdateMe
 * @apiGroup Users
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiBody {String} [name] Full name.
 * @apiBody {String} [title] Title.
 * @apiBody {String} [company] Company.
 * @apiBody {String} [bio] Bio.
 * @apiSuccess (200) {Object} user Updated user.
 */

/**
 * @api {get} /api/v1/users/me/sessions My booked sessions
 * @apiName MySessions
 * @apiGroup Users
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object[]} sessions List of booked consultations.
 */
