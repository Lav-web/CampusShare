
const express = require('express');
const router = express.Router();
const pool = require('../db');
const authenticateToken = require('../middleware/authMiddleware');

// All queue routes require a logged-in student.
router.use(authenticateToken);

/* POST /api/queue
   Join the waiting list using the authenticated student's ID.
*/
router.post('/', async (req, res) => {
    const studentId = req.user.studentId;
    const { kit_id } = req.body;

    if (!Number.isInteger(Number(kit_id)) || Number(kit_id) <= 0) {
        return res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'A valid kit_id is required'
        });
    }

    let client;

    try {
        client = await pool.connect();
        await client.query('BEGIN');

        const kit = await client.query(
            'SELECT id FROM project_kits WHERE id = $1',
            [kit_id]
        );

        if (kit.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({
                error: 'KIT_NOT_FOUND',
                message: 'Kit does not exist'
            });
        }

        const existing = await client.query(
            `SELECT id
             FROM reservation_queue
             WHERE student_id = $1
               AND kit_id = $2
               AND status IN ('waiting', 'notified')
             FOR UPDATE`,
            [studentId, kit_id]
        );

        if (existing.rowCount > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({
                error: 'ALREADY_IN_QUEUE',
                message: 'You already have an active queue entry for this kit'
            });
        }

        const result = await client.query(
            `INSERT INTO reservation_queue (student_id, kit_id)
             VALUES ($1, $2)
             RETURNING id, student_id, kit_id, status, joined_at`,
            [studentId, kit_id]
        );

        await client.query('COMMIT');

        return res.status(201).json({
            message: 'Successfully joined the reservation queue',
            queue_entry: result.rows[0]
        });

    } catch (error) {
        if (client) {
            await client.query('ROLLBACK').catch(() => {});
        }

        if (error.code === '23505') {
            return res.status(409).json({
                error: 'ALREADY_IN_QUEUE',
                message: 'You already have an active queue entry for this kit'
            });
        }

        console.error('Queue entry failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not join the queue'
        });
    } finally {
        if (client) {
            client.release();
        }
    }
});


/* GET /api/queue/mine
   View only the logged-in student's queue entries.
*/
router.get('/mine', async (req, res) => {
    try {
        const studentId = req.user.studentId;

        const result = await pool.query(
            `SELECT
                q.id AS queue_id,
                q.kit_id,
                pk.name AS kit_name,
                q.status,
                q.joined_at,
                CASE
                    WHEN q.status = 'waiting' THEN (
                        SELECT COUNT(*)::int
                        FROM reservation_queue earlier
                        WHERE earlier.kit_id = q.kit_id
                          AND earlier.status IN ('waiting', 'notified')
                          AND (
                              earlier.joined_at < q.joined_at
                              OR (
                                  earlier.joined_at = q.joined_at
                                  AND earlier.id < q.id
                              )
                          )
                    ) + 1
                    ELSE NULL
                END AS queue_position
             FROM reservation_queue q
             JOIN project_kits pk ON pk.id = q.kit_id
             WHERE q.student_id = $1
             ORDER BY q.joined_at DESC`,
            [studentId]
        );

        return res.status(200).json({
            count: result.rowCount,
            queue_entries: result.rows
        });

    } catch (error) {
        console.error('Fetching student queue failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not fetch your queue entries'
        });
    }
});


/* GET /api/queue/:kitId
   Return the active queue length without exposing student details.
*/
router.get('/:kitId', async (req, res) => {
    try {
        const { kitId } = req.params;

        if (!/^\d+$/.test(kitId) || Number(kitId) <= 0) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'kitId must be a positive integer'
            });
        }

        const kit = await pool.query(
            'SELECT id, name FROM project_kits WHERE id = $1',
            [kitId]
        );

        if (kit.rowCount === 0) {
            return res.status(404).json({
                error: 'KIT_NOT_FOUND',
                message: 'Kit does not exist'
            });
        }

        const result = await pool.query(
            `SELECT COUNT(*)::int AS queue_length
             FROM reservation_queue
             WHERE kit_id = $1
               AND status IN ('waiting', 'notified')`,
            [kitId]
        );

        return res.status(200).json({
            kit: kit.rows[0],
            queue_length: result.rows[0].queue_length
        });

    } catch (error) {
        console.error('Fetching queue failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not fetch the reservation queue'
        });
    }
});


/* DELETE /api/queue/:queueId
   Cancel only the authenticated student's own active queue entry.
*/
router.delete('/:queueId', async (req, res) => {
    const { queueId } = req.params;
    const studentId = req.user.studentId;

    if (!/^\d+$/.test(queueId) || Number(queueId) <= 0) {
        return res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'queueId must be a positive integer'
        });
    }

    try {
        const result = await pool.query(
            `UPDATE reservation_queue
             SET status = 'cancelled'
             WHERE id = $1
               AND student_id = $2
               AND status IN ('waiting', 'notified')
             RETURNING id, student_id, kit_id, status`,
            [queueId, studentId]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                error: 'QUEUE_ENTRY_NOT_FOUND',
                message: 'Active queue entry not found'
            });
        }

        return res.status(200).json({
            message: 'Queue entry cancelled successfully',
            queue_entry: result.rows[0]
        });

    } catch (error) {
        console.error('Queue cancellation failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not cancel queue entry'
        });
    }
});

module.exports = router;
