/**
 * @api {get} /api/v1/conversations List conversations
 * @apiName ListConversations
 * @apiGroup Messaging
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiSuccess (200) {Object[]} data List of conversation threads (expertId, lastMessage, unreadCount).
 */

/**
 * @api {get} /api/v1/conversations/:expertId/messages List messages
 * @apiName ListMessages
 * @apiGroup Messaging
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} expertId Expert id.
 * @apiQuery {Number} [page=1] Page number.
 * @apiQuery {Number} [limit=50] Page size.
 * @apiSuccess (200) {Object[]} data List of messages (id, sender, text, timestamp).
 */

/**
 * @api {post} /api/v1/conversations/:expertId/messages Send message
 * @apiName SendMessage
 * @apiGroup Messaging
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} expertId Expert id.
 * @apiBody {String} text Message text.
 * @apiSuccess (201) {Object} message Created message.
 */

/**
 * @api {post} /api/v1/conversations/:expertId/read Mark thread read
 * @apiName MarkThreadRead
 * @apiGroup Messaging
 * @apiVersion 1.0.0
 * @apiPermission authenticated
 * @apiHeader {String} Authorization Bearer access token.
 * @apiParam {String} expertId Expert id.
 * @apiSuccess (204) No content.
 */
