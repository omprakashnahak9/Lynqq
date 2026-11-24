/**
 * @api {get} /api/v1/notifications List notifications
 * @apiName ListNotifications
 * @apiGroup Notifications
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object[]} notifications List of notifications.
 */

/**
 * @api {post} /api/v1/notifications/:id/read Mark notification read
 * @apiName MarkNotificationRead
 * @apiGroup Notifications
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} id Notification id.
 * @apiSuccess (204) No content.
 */

/**
 * @api {post} /api/v1/notifications/read-all Mark all read
 * @apiName MarkAllNotificationsRead
 * @apiGroup Notifications
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (204) No content.
 */
