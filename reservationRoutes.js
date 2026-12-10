
const express = require('express');
const router = express.Router();
const pool = require('../db');
const authenticateToken = require('../middleware/authMiddleware');

// Promote the earliest eligible student in a kit's waiting list.
async function promoteNextStudent(client, kitId) {
    const availabilityResult = await client.query(
        `SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (
                WHERE c.status = 'available'
            )::int AS available
         FROM kit_components kc
         JOIN components c ON c.id = kc.component_id
         WHERE kc.kit_id = $1`,
        [kitId]
    );

    const { total, available } = availabilityResult.rows[0];

    if (total === 0 || total !== available) {
        return null;
    }

    const nextStudent = await client.query(
        `SELECT q.id
         FROM reservation_queue q
         WHERE q.kit_id = $1
           AND q.status = 'waiting'

           AND NOT EXISTS (
               SELECT 1
               FROM reservations r
               WHERE r.student_id = q.student_id
                 AND r.status IN ('reserved', 'borrowed')
                 AND r.due_at < NOW()
           )

           AND (
               SELECT COUNT(*)
               FROM reservations r
               WHERE r.student_id = q.student_id
                 AND r.status IN ('reserved', 'borrowed')
           ) < 2

         ORDER BY q.joined_at ASC, q.id ASC
         LIMIT 1
         FOR UPDATE OF q SKIP LOCKED`,
        [kitId]
    );

    if (nextStudent.rowCount === 0) {
        return null;
    }

    const updateResult = await client.query(
        `UPDATE reservation_queue
         SET status = 'notified'
         WHERE id = $1
         RETURNING id, student_id, kit_id, status`,
        [nextStudent.rows[0].id]
    );

    return updateResult.rows[0];
}


// =====================================================
// POST /api/reservations
// Create a reservation for the authenticated student
// =====================================================
router.post('/', authenticateToken, async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const { kit_id } = req.body || {};
        const studentId = req.user.studentId;

        if (
            !Number.isSafeInteger(Number(studentId)) ||
            Number(studentId) <= 0 ||
            kit_id === undefined ||
            kit_id === null ||
            kit_id === '' ||
            !Number.isSafeInteger(Number(kit_id)) ||
            Number(kit_id) <= 0
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'A valid kit_id is required'
            });
        }

        const kitId = Number(kit_id);

        client = await pool.connect();
        await client.query('BEGIN');
        transactionStarted = true;

        // Lock the student row to serialize borrowing-limit checks.
        const studentResult = await client.query(
            'SELECT id FROM students WHERE id = $1 FOR UPDATE',
            [studentId]
        );

        if (studentResult.rowCount === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                error: 'STUDENT_NOT_FOUND',
                message: 'Student does not exist'
            });
        }

        const kitResult = await client.query(
            'SELECT id FROM project_kits WHERE id = $1',
            [kitId]
        );

        if (kitResult.rowCount === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                error: 'KIT_NOT_FOUND',
                message: 'Project kit does not exist'
            });
        }

        // Prevent reservations when the student has overdue equipment.
        const overdueResult = await client.query(
            `SELECT id
             FROM reservations
             WHERE student_id = $1
               AND status IN ('reserved', 'borrowed')
               AND due_at < NOW()
             LIMIT 1`,
            [studentId]
        );

        if (overdueResult.rowCount > 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'OVERDUE_RESERVATION',
                message: 'Return overdue equipment before reserving another kit'
            });
        }

        // Lock all physical components in a consistent order.
        const componentsResult = await client.query(
            `SELECT c.id, c.name, c.status
             FROM kit_components kc
             JOIN components c ON c.id = kc.component_id
             WHERE kc.kit_id = $1
             ORDER BY c.id
             FOR UPDATE OF c`,
            [kitId]
        );

        if (componentsResult.rowCount === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'EMPTY_KIT',
                message: 'This kit has no components'
            });
        }

        const unavailable = componentsResult.rows.filter(
            component => component.status !== 'available'
        );

        if (unavailable.length > 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'COMPONENTS_UNAVAILABLE',
                message: 'The kit cannot be reserved because components are unavailable',
                components: unavailable
            });
        }

        // Check whether this kit has been offered to a waiting student.
        const notifiedResult = await client.query(
            `SELECT id, student_id
             FROM reservation_queue
             WHERE kit_id = $1
               AND status = 'notified'
             LIMIT 1
             FOR UPDATE`,
            [kitId]
        );

        if (
            notifiedResult.rowCount > 0 &&
            String(notifiedResult.rows[0].student_id) !== String(studentId)
        ) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'WAITLIST_PRIORITY',
                message: 'This kit is currently offered to a student on the waiting list.'
            });
        }

        // At most two active reservations per student.
        const activeResult = await client.query(
            `SELECT COUNT(*)::int AS total
             FROM reservations
             WHERE student_id = $1
               AND status IN ('reserved', 'borrowed')`,
            [studentId]
        );

        if (activeResult.rows[0].total >= 2) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'BORROWING_LIMIT_REACHED',
                message: 'A student can have at most 2 active reservations'
            });
        }

        // Create the reservation.
        const reservationResult = await client.query(
            `INSERT INTO reservations
                (student_id, kit_id, status, due_at)
             VALUES ($1, $2, 'reserved', NOW() + INTERVAL '7 days')
             RETURNING id, student_id, kit_id, status, reserved_at, due_at`,
            [studentId, kitId]
        );

        const reservation = reservationResult.rows[0];

        // Mark all kit components as reserved.
        await client.query(
            `UPDATE components
             SET status = 'reserved'
             WHERE id = ANY($1::bigint[])`,
            [componentsResult.rows.map(component => component.id)]
        );

        // Record custody events.
        for (const component of componentsResult.rows) {
            await client.query(
                `INSERT INTO custody_events
                    (reservation_id, component_id, student_id, event_type, notes)
                 VALUES ($1, $2, $3, 'reserved', $4)`,
                [
                    reservation.id,
                    component.id,
                    studentId,
                    'Component reserved as part of kit'
                ]
            );
        }

        // Remove the student's waiting-list entry after successful reservation.
        if (notifiedResult.rowCount > 0) {
            await client.query(
                `DELETE FROM reservation_queue
                 WHERE id = $1
                   AND student_id = $2
                   AND status = 'notified'`,
                [notifiedResult.rows[0].id, studentId]
            );
        }

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(201).json({
            message: 'Kit reserved successfully',
            reservation,
            components: componentsResult.rows.map(component => ({
                id: component.id,
                name: component.name,
                status: 'reserved'
            }))
        });

    } catch (error) {
        if (client && transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Reservation rollback failed:', rollbackError.message);
            }
        }

        console.error('Reservation failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not reserve kit'
        });
    } finally {
        if (client) client.release();
    }
});


// =====================================================
// POST /api/reservations/:id/checkout
// Check out a reservation owned by the authenticated student
// =====================================================
router.post('/:id/checkout', authenticateToken, async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const reservationId = req.params.id;

        if (
            !/^[1-9]\d*$/.test(reservationId) ||
            !Number.isSafeInteger(Number(reservationId))
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'A valid reservation ID is required'
            });
        }

        client = await pool.connect();
        await client.query('BEGIN');
        transactionStarted = true;

        const reservationResult = await client.query(
            `SELECT id, student_id, kit_id, status
             FROM reservations
             WHERE id = $1
             FOR UPDATE`,
            [reservationId]
        );

        if (reservationResult.rowCount === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                error: 'RESERVATION_NOT_FOUND',
                message: 'Reservation does not exist'
            });
        }

        const reservation = reservationResult.rows[0];

        if (String(reservation.student_id) !== String(req.user.studentId)) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(403).json({
                error: 'FORBIDDEN',
                message: 'You are not allowed to check out this reservation'
            });
        }

        if (reservation.status !== 'reserved') {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'RESERVATION_NOT_READY',
                message: 'Only reserved equipment can be checked out'
            });
        }

        const componentsResult = await client.query(
            `SELECT c.id, c.name, c.status
             FROM kit_components kc
             JOIN components c ON c.id = kc.component_id
             WHERE kc.kit_id = $1
             ORDER BY c.id
             FOR UPDATE OF c`,
            [reservation.kit_id]
        );

        if (
            componentsResult.rowCount === 0 ||
            componentsResult.rows.some(
                component => component.status !== 'reserved'
            )
        ) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'COMPONENTS_UNAVAILABLE',
                message: 'All kit components must be reserved before checkout'
            });
        }

        for (const component of componentsResult.rows) {
            await client.query(
                `INSERT INTO custody_events
                    (reservation_id, component_id, student_id, event_type, notes)
                 VALUES ($1, $2, $3, 'checked_out', $4)`,
                [
                    reservationId,
                    component.id,
                    reservation.student_id,
                    'Equipment handed to student'
                ]
            );
        }

        await client.query(
            `UPDATE components
             SET status = 'borrowed'
             WHERE id = ANY($1::bigint[])`,
            [componentsResult.rows.map(component => component.id)]
        );

        await client.query(
            `UPDATE reservations
             SET status = 'borrowed'
             WHERE id = $1`,
            [reservationId]
        );

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(200).json({
            message: 'Kit checked out successfully',
            reservation_id: Number(reservationId),
            status: 'borrowed',
            components: componentsResult.rows.map(component => ({
                id: component.id,
                name: component.name,
                status: 'borrowed'
            }))
        });

    } catch (error) {
        if (client && transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Checkout rollback failed:', rollbackError.message);
            }
        }

        console.error('Checkout failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not check out kit'
        });
    } finally {
        if (client) client.release();
    }
});


// =====================================================
// POST /api/reservations/:id/return
// Return a borrowed kit; classify every component
// =====================================================
router.post('/:id/return', authenticateToken, async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const reservationId = req.params.id;
        const body = req.body || {};
        const returnedComponentIds = body.returned_component_ids;
        const missingComponentIds = body.missing_component_ids === undefined
            ? []
            : body.missing_component_ids;

        if (
            !/^[1-9]\d*$/.test(reservationId) ||
            !Number.isSafeInteger(Number(reservationId))
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'A valid reservation ID is required'
            });
        }

        if (
            !Array.isArray(returnedComponentIds) ||
            !Array.isArray(missingComponentIds)
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'returned_component_ids and missing_component_ids must be arrays'
            });
        }

        const allSubmittedIds = [
            ...returnedComponentIds,
            ...missingComponentIds
        ];

        if (
            allSubmittedIds.some(
                id => !Number.isSafeInteger(id) || id <= 0
            ) ||
            new Set(allSubmittedIds).size !== allSubmittedIds.length
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Component IDs must be positive, unique integers and must not overlap'
            });
        }

        client = await pool.connect();
        await client.query('BEGIN');
        transactionStarted = true;

        const reservationResult = await client.query(
            `SELECT id, student_id, kit_id, status
             FROM reservations
             WHERE id = $1
             FOR UPDATE`,
            [reservationId]
        );

        if (reservationResult.rowCount === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                error: 'RESERVATION_NOT_FOUND',
                message: 'Reservation does not exist'
            });
        }

        const reservation = reservationResult.rows[0];

        if (String(reservation.student_id) !== String(req.user.studentId)) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(403).json({
                error: 'FORBIDDEN',
                message: 'You are not allowed to return this reservation'
            });
        }

        if (reservation.status !== 'borrowed') {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'RESERVATION_NOT_BORROWED',
                message: 'Only checked-out equipment can be returned'
            });
        }

        const componentsResult = await client.query(
            `SELECT c.id, c.name, c.status
             FROM kit_components kc
             JOIN components c ON c.id = kc.component_id
             WHERE kc.kit_id = $1
             ORDER BY c.id
             FOR UPDATE OF c`,
            [reservation.kit_id]
        );

        const kitComponents = componentsResult.rows;
        const kitIds = kitComponents.map(component => Number(component.id));

        if (
            kitIds.length === 0 ||
            allSubmittedIds.length !== kitIds.length ||
            allSubmittedIds.some(id => !kitIds.includes(id))
        ) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(400).json({
                error: 'INVALID_COMPONENTS',
                message: 'Specify every component in the kit exactly once as returned or missing'
            });
        }

        if (kitComponents.some(component => component.status !== 'borrowed')) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'COMPONENT_STATE_CONFLICT',
                message: 'All components must be borrowed before the kit can be returned'
            });
        }

        const missingSet = new Set(missingComponentIds);

        for (const component of kitComponents) {
            const componentId = Number(component.id);
            const isMissing = missingSet.has(componentId);
            const newStatus = isMissing ? 'missing' : 'available';
            const eventType = isMissing ? 'reported_missing' : 'returned';
            const note = isMissing
                ? 'Reported missing during kit return'
                : 'Returned by student';

            await client.query(
                `UPDATE components
                 SET status = $1
                 WHERE id = $2`,
                [newStatus, component.id]
            );

            await client.query(
                `INSERT INTO custody_events
                    (reservation_id, component_id, student_id, event_type, notes)
                 VALUES ($1, $2, $3, $4, $5)`,
                [
                    reservationId,
                    component.id,
                    reservation.student_id,
                    eventType,
                    note
                ]
            );
        }

        await client.query(
            `UPDATE reservations
             SET status = 'returned'
             WHERE id = $1`,
            [reservationId]
        );

        // Promote the next eligible waiting student if the entire kit is available.
        await promoteNextStudent(client, reservation.kit_id);

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(200).json({
            message: 'Kit return processed successfully',
            reservation_id: Number(reservationId),
            returned_component_ids: returnedComponentIds,
            missing_component_ids: missingComponentIds
        });

    } catch (error) {
        if (client && transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Return rollback failed:', rollbackError.message);
            }
        }

        console.error('Kit return failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not process kit return'
        });
    } finally {
        if (client) client.release();
    }
});


// =====================================================
// POST /api/reservations/:id/cancel
// Cancel a reservation that has not been checked out
// =====================================================
router.post('/:id/cancel', authenticateToken, async (req, res) => {
    let client;
    let transactionStarted = false;

    try {
        const reservationId = req.params.id;

        if (
            !/^[1-9]\d*$/.test(reservationId) ||
            !Number.isSafeInteger(Number(reservationId))
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'A valid reservation ID is required'
            });
        }

        client = await pool.connect();
        await client.query('BEGIN');
        transactionStarted = true;

        const reservationResult = await client.query(
            `SELECT id, student_id, kit_id, status
             FROM reservations
             WHERE id = $1
             FOR UPDATE`,
            [reservationId]
        );

        if (reservationResult.rowCount === 0) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(404).json({
                error: 'RESERVATION_NOT_FOUND',
                message: 'Reservation does not exist'
            });
        }

        const reservation = reservationResult.rows[0];

        if (String(reservation.student_id) !== String(req.user.studentId)) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(403).json({
                error: 'FORBIDDEN',
                message: 'You cannot cancel another student’s reservation'
            });
        }

        if (reservation.status !== 'reserved') {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'RESERVATION_NOT_CANCELLABLE',
                message: 'Only reserved reservations can be cancelled'
            });
        }

        const componentsResult = await client.query(
            `SELECT c.id, c.status
             FROM kit_components kc
             JOIN components c ON c.id = kc.component_id
             WHERE kc.kit_id = $1
             ORDER BY c.id
             FOR UPDATE OF c`,
            [reservation.kit_id]
        );

        const components = componentsResult.rows;

        if (
            components.length === 0 ||
            components.some(component => component.status !== 'reserved')
        ) {
            await client.query('ROLLBACK');
            transactionStarted = false;

            return res.status(409).json({
                error: 'COMPONENT_STATE_CONFLICT',
                message: 'The kit components are not all reserved; no changes were made'
            });
        }

        await client.query(
            `UPDATE reservations
             SET status = 'cancelled'
             WHERE id = $1`,
            [reservationId]
        );

        // Do not release a component still needed by another active reservation.
        await client.query(
            `UPDATE components c
             SET status = 'available'
             WHERE c.id = ANY($1::bigint[])
               AND c.status = 'reserved'
               AND NOT EXISTS (
                   SELECT 1
                   FROM kit_components other_kc
                   JOIN reservations other_r
                     ON other_r.kit_id = other_kc.kit_id
                   WHERE other_kc.component_id = c.id
                     AND other_r.id <> $2
                     AND other_r.status IN ('reserved', 'borrowed')
               )`,
            [
                components.map(component => component.id),
                reservationId
            ]
        );

        // Promote the next eligible waiting student if the entire kit is available.
        await promoteNextStudent(client, reservation.kit_id);

        await client.query('COMMIT');
        transactionStarted = false;

        return res.status(200).json({
            message: 'Reservation cancelled successfully',
            reservation_id: Number(reservationId),
            status: 'cancelled'
        });

    } catch (error) {
        if (client && transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Cancellation rollback failed:', rollbackError.message);
            }
        }

        console.error('Cancellation failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not cancel reservation'
        });
    } finally {
        if (client) client.release();
    }
});


// =====================================================
// GET /api/reservations
// Return reservations belonging to the logged-in student
// =====================================================
router.get('/', authenticateToken, async (req, res) => {
    try {
        const studentId = req.user.studentId;

        const result = await pool.query(
            `SELECT
                r.id AS reservation_id,
                r.kit_id,
                pk.name AS kit_name,
                pk.description,
                r.status,
                r.reserved_at,
                r.due_at,
                COUNT(c.id)::int AS component_count,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', c.id,
                            'name', c.name
                        ) ORDER BY c.id
                    ) FILTER (WHERE c.id IS NOT NULL),
                    '[]'::json
                ) AS components
             FROM reservations r
             JOIN project_kits pk ON pk.id = r.kit_id
             LEFT JOIN kit_components kc ON kc.kit_id = r.kit_id
             LEFT JOIN components c ON c.id = kc.component_id
             WHERE r.student_id = $1
             GROUP BY
                r.id,
                r.kit_id,
                pk.name,
                pk.description,
                r.status,
                r.reserved_at,
                r.due_at
             ORDER BY r.reserved_at DESC`,
            [studentId]
        );

        return res.status(200).json({
            count: result.rows.length,
            reservations: result.rows
        });

    } catch (error) {
        console.error('Fetch reservations failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not fetch reservations'
        });
    }
});

module.exports = router;
