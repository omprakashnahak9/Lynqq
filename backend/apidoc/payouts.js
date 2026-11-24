/**
 * @api {get} /api/v1/payouts/balance Get available balance
 * @apiName GetBalance
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Number} availableBalance Available balance.
 */

/**
 * @api {get} /api/v1/payouts/methods List payout methods
 * @apiName ListPayoutMethods
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object[]} methods Payout methods (id, kind, label, eta, custom).
 */

/**
 * @api {post} /api/v1/payouts/methods Add payout method
 * @apiName AddPayoutMethod
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiBody {String="bank","card","wallet"} kind Method kind.
 * @apiBody {String} label Display label.
 * @apiBody {Object} details Method details.
 * @apiSuccess (201) {Object} method Created payout method.
 */

/**
 * @api {delete} /api/v1/payouts/methods/:id Remove payout method
 * @apiName RemovePayoutMethod
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Method id.
 * @apiSuccess (204) No content.
 */

/**
 * @api {post} /api/v1/payouts/withdraw Withdraw funds
 * @apiName Withdraw
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiBody {Number} amount Amount to withdraw.
 * @apiBody {String} methodId Payout method id.
 * @apiSuccess (200) {String} status "success" or "failure".
 * @apiSuccess (200) {Number} amount Withdrawn amount.
 * @apiSuccess (200) {Object} method Method used.
 * @apiSuccess (200) {String} referenceId Reference id (success).
 * @apiSuccess (200) {String} timestamp Timestamp (success).
 * @apiSuccess (200) {Number} remainingBalance Remaining balance (success).
 * @apiSuccess (200) {String} reason Failure reason (failure).
 * @apiError (400) InsufficientBalance Insufficient balance.
 */

/**
 * @api {get} /api/v1/payouts/history Payout history
 * @apiName PayoutHistory
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiQuery {Number} [page=1] Page number.
 * @apiQuery {Number} [limit=20] Page size.
 * @apiSuccess (200) {Object[]} data List of payout transactions.
 */
