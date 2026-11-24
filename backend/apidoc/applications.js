/**
 * @api {post} /api/v1/applications Submit application
 * @apiName SubmitApplication
 * @apiGroup Applications
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 *
 * @apiBody {String} roleTitle Professional role title.
 * @apiBody {String} company Company name.
 * @apiBody {String} headlineRole Headline role.
 * @apiBody {String} sector Sector.
 * @apiBody {String} experienceYears Years of experience.
 * @apiBody {Number} hourlyRate Hourly rate.
 * @apiBody {String[]} expertise Expertise tags.
 * @apiBody {String[]} availabilitySlots Available slots.
 * @apiBody {String} portfolioUrl Portfolio URL.
 * @apiBody {String} pitch Pitch text.
 * @apiBody {Object[]} documents Uploaded documents.
 *
 * @apiSuccess (201) {Object} application Created application (status: Pending Approval).
 */

/**
 * @api {get} /api/v1/applications/me Get my application
 * @apiName GetMyApplication
 * @apiGroup Applications
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object} application Application details.
 * @apiError (404) NotFound No application found.
 */

/**
 * @api {delete} /api/v1/applications/me Withdraw application
 * @apiName WithdrawApplication
 * @apiGroup Applications
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (204) No content.
 */

/**
 * @api {get} /api/v1/applications List applications (admin)
 * @apiName ListApplications
 * @apiGroup Applications
 * @apiVersion 1.0.0
 * @apiPermission admin
 * @apiHeader {String} Authorization Bearer access token.
 * @apiQuery {String} [status] Filter by status.
 * @apiSuccess (200) {Object[]} data List of applications.
 */

/**
 * @api {patch} /api/v1/applications/:id Update application status (admin)
 * @apiName UpdateApplication
 * @apiGroup Applications
 * @apiVersion 1.0.0
 * @apiPermission admin
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Application id.
 * @apiBody {String} status New status (Approved/Rejected).
 * @apiSuccess (200) {Object} application Updated application.
 */
