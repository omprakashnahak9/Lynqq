/**
 * @api {post} /api/v1/auth/signup Signup
 * @apiName Signup
 * @apiGroup Auth
 * @apiVersion 1.0.0
 * @apiDescription Create a new user or mentor account.
 *
 * @apiBody {String} name Full name.
 * @apiBody {String} email Email address.
 * @apiBody {String} password Password (min 8 chars).
 * @apiBody {String="user","mentor"} role Account role.
 *
 * @apiSuccess (201) {Object} user Created user.
 * @apiSuccess (201) {String} user.id User id.
 * @apiSuccess (201) {String} user.name Full name.
 * @apiSuccess (201) {String} user.email Email.
 * @apiSuccess (201) {String} user.role Role.
 * @apiSuccess (201) {String} accessToken JWT access token.
 * @apiSuccess (201) {String} refreshToken JWT refresh token.
 *
 * @apiError (422) ValidationError Invalid input.
 * @apiError (409) Conflict Email already registered.
 */

/**
 * @api {post} /api/v1/auth/login Login
 * @apiName Login
 * @apiGroup Auth
 * @apiVersion 1.0.0
 *
 * @apiBody {String} email Email address.
 * @apiBody {String} password Password.
 *
 * @apiSuccess (200) {Object} user Authenticated user.
 * @apiSuccess (200) {String} accessToken JWT access token.
 * @apiSuccess (200) {String} refreshToken JWT refresh token.
 *
 * @apiError (401) Unauthorized Invalid credentials.
 */

/**
 * @api {post} /api/v1/auth/oauth/:provider OAuth login
 * @apiName OAuthLogin
 * @apiGroup Auth
 * @apiVersion 1.0.0
 * @apiParam {String="google","apple"} provider OAuth provider.
 * @apiBody {String} idToken Provider id token.
 *
 * @apiSuccess (200) {Object} user Authenticated user.
 * @apiSuccess (200) {String} accessToken JWT access token.
 * @apiSuccess (200) {String} refreshToken JWT refresh token.
 */

/**
 * @api {post} /api/v1/auth/forgot-password Forgot password
 * @apiName ForgotPassword
 * @apiGroup Auth
 * @apiVersion 1.0.0
 * @apiBody {String} email Email address.
 * @apiSuccess (204) No content.
 */

/**
 * @api {post} /api/v1/auth/refresh Refresh token
 * @apiName RefreshToken
 * @apiGroup Auth
 * @apiVersion 1.0.0
 * @apiBody {String} refreshToken Refresh token.
 * @apiSuccess (200) {String} accessToken New access token.
 */

/**
 * @api {post} /api/v1/auth/logout Logout
 * @apiName Logout
 * @apiGroup Auth
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (204) No content.
 */

/**
 * @api {get} /api/v1/auth/me Current user
 * @apiName Me
 * @apiGroup Auth
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object} user Current authenticated user.
 */
