/**
 * @api {post} /api/v1/consultations Book consultation
 * @apiName BookConsultation
 * @apiGroup Consultations
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 *
 * @apiBody {String} expertId Expert id.
 * @apiBody {String} topic Consultation topic.
 * @apiBody {Number=30,60} durationMinutes Duration in minutes.
 * @apiBody {String} slot Selected time slot.
 *
 * @apiSuccess (201) {Object} consultation Created consultation (status: Confirmed).
 * @apiError (409) SlotUnavailable Slot already booked.
 */

/**
 * @api {get} /api/v1/consultations/:id Get consultation
 * @apiName GetConsultation
 * @apiGroup Consultations
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Consultation id.
 * @apiSuccess (200) {Object} consultation Consultation details.
 */

/**
 * @api {patch} /api/v1/consultations/:id Update consultation
 * @apiName UpdateConsultation
 * @apiGroup Consultations
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Consultation id.
 * @apiBody {String} [slot] New slot.
 * @apiBody {String="Pending","Confirmed","Completed","Cancelled"} [status] New status.
 * @apiSuccess (200) {Object} consultation Updated consultation.
 */

/**
 * @api {get} /api/v1/consultations List consultations (mentor)
 * @apiName ListConsultations
 * @apiGroup Consultations
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiQuery {String="Pending","Confirmed","Completed"} [status] Filter by status.
 * @apiSuccess (200) {Object[]} data List of consultations.
 */

/**
 * @api {post} /api/v1/consultations/:id/confirm Confirm consultation (mentor)
 * @apiName ConfirmConsultation
 * @apiGroup Consultations
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Consultation id.
 * @apiSuccess (200) {Object} consultation Confirmed consultation.
 */

/**
 * @api {post} /api/v1/consultations/:id/complete Complete consultation (mentor)
 * @apiName CompleteConsultation
 * @apiGroup Consultations
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Consultation id.
 * @apiSuccess (200) {Object} consultation Completed consultation.
 */
