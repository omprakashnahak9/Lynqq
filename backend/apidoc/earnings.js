/**
 * @api {get} /api/v1/earnings/summary Earnings summary
 * @apiName EarningsSummary
 * @apiGroup Earnings
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiQuery {String} [month] Month (YYYY-MM).
 * @apiSuccess (200) {Number} total Total earnings for month.
 * @apiSuccess (200) {Object[]} byCategory Breakdown by category.
 * @apiSuccess (200) {String} month Month.
 */

/**
 * @api {get} /api/v1/earnings/entries Earnings entries
 * @apiName EarningsEntries
 * @apiGroup Earnings
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiQuery {String} [month] Month (YYYY-MM).
 * @apiQuery {String} [category] Category filter.
 * @apiQuery {Number} [page=1] Page number.
 * @apiQuery {Number} [limit=20] Page size.
 * @apiSuccess (200) {Object[]} data List of earnings entries.
 */

/**
 * @api {get} /api/v1/earnings/months List months with data
 * @apiName EarningsMonths
 * @apiGroup Earnings
 * @apiVersion 1.0.0
 * @apiPermission mentor
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {String[]} months List of months (YYYY-MM).
 */
