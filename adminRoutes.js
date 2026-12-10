
const express = require('express');
const router = express.Router();
const pool = require('../db');

// Import authentication and admin authorization middleware
const authenticateToken = require('../middleware/authMiddleware');
const authorizeAdmin = require('../middleware/adminMiddleware');


// Promote the earliest eligible student when a kit becomes fully available.
async function promoteNextStudent(client, kitId) {
    // Check that every component in the kit is available.
    const components = await client.query(
        `SELECT c.id, c.status
         FROM kit_components kc
         JOIN components c ON c.id = kc.component_id
         WHERE kc.kit_id = $1
         ORDER BY c.id
         FOR UPDATE OF c`,
        [kitId]
    );

    if (
        components.rowCount === 0 ||
        components.rows.some(c => c.status !== 'available')
    ) {
        return null;
    }

    // Don't create another offer if one is already pending.
    const existing = await client.query(
        `SELECT id
         FROM reservation_queue
         WHERE kit_id = $1
         AND status = 'notified'
         LIMIT 1
         FOR UPDATE`,
        [kitId]
    );

    if (existing.rowCount > 0) {
        return null;
    }

    // Get waiting students in FIFO order.
    const waitingEntries = await client.query(
        `SELECT id, student_id
         FROM reservation_queue
         WHERE kit_id = $1
         AND status = 'waiting'
         ORDER BY joined_at, id
         FOR UPDATE`,
        [kitId]
    );

    for (const entry of waitingEntries.rows) {
        const student = await client.query(
            `SELECT id
             FROM students
             WHERE id = $1
             FOR UPDATE`,
            [entry.student_id]
        );

        if (student.rowCount === 0) continue;

        // Skip students with overdue reservations.
        const overdue = await client.query(
            `SELECT EXISTS (
                SELECT 1
                FROM reservations
                WHERE student_id = $1
                AND status IN ('reserved', 'borrowed')
                AND due_at < NOW()
            ) AS has_overdue`,
            [entry.student_id]
        );

        if (overdue.rows[0].has_overdue) continue;

        // Maximum two active reservations.
        const active = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM reservations
             WHERE student_id = $1
             AND status IN ('reserved', 'borrowed')`,
            [entry.student_id]
        );

        if (active.rows[0].count >= 2) continue;

        // Don't offer a kit the student already has.
        const sameKit = await client.query(
            `SELECT 1
             FROM reservations
             WHERE student_id = $1
             AND kit_id = $2
             AND status IN ('reserved', 'borrowed')
             LIMIT 1`,
            [entry.student_id, kitId]
        );

        if (sameKit.rowCount > 0) continue;

        // Promote the first eligible student.
        const promoted = await client.query(
            `UPDATE reservation_queue
             SET status = 'notified'
             WHERE id = $1
             AND status = 'waiting'
             RETURNING id, student_id, kit_id, status, joined_at`,
            [entry.id]
        );

        if (promoted.rowCount > 0) {
            return promoted.rows[0];
        }
    }

    return null;
}

// Protect ALL routes in this file
router.use(authenticateToken);
router.use(authorizeAdmin);

// GET /api/admin/inventory
router.get('/inventory', async (req, res) => {
    try {
        const summary = await pool.query(
            `SELECT
                status,
                COUNT(*)::int AS count
             FROM components
             GROUP BY status
             ORDER BY status`
        );

        const attention = await pool.query(
            `SELECT
                id,
                name,
                serial_number,
                status
             FROM components
             WHERE status IN ('missing', 'maintenance')
             ORDER BY status, name`
        );

        return res.status(200).json({
            inventory_summary: summary.rows,
            components_needing_attention: attention.rows
        });
    } catch (error) {
        console.error('Inventory report failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not generate inventory report'
        });
    }
});


// POST /api/admin/components
// Add a new physical component to inventory
router.post('/components', async (req, res) => {
    try {
        const { name, serial_number } = req.body;

        if (!name || !serial_number) {
            return res.status(400).json({
                error: 'MISSING_FIELDS',
                message: 'Component name and serial number are required.'
            });
        }

        const result = await pool.query(
            `INSERT INTO components (name, serial_number)
             VALUES ($1, $2)
             RETURNING *`,
            [name.trim(), serial_number.trim()]
        );

        return res.status(201).json({
            message: 'Component added successfully.',
            component: result.rows[0]
        });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                error: 'DUPLICATE_SERIAL_NUMBER',
                message: 'A component with this serial number already exists.'
            });
        }

        console.error('Add component error:', error);
        return res.status(500).json({
            error: 'SERVER_ERROR',
            message: 'Could not add component.'
        });
    }
});


// PATCH /api/admin/components/:id/status
// Update the status of a physical component
router.patch('/components/:id/status', async (req, res) => {
    const client = await pool.connect();

    try {
        const componentId = Number(req.params.id);
        const { status } = req.body;

        const allowedStatuses = ['available', 'maintenance', 'missing'];

        if (!Number.isInteger(componentId) || componentId <= 0) {
            return res.status(400).json({
                message: 'Invalid component ID.'
            });
        }

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                message: 'Invalid component status.'
            });
        }

        await client.query('BEGIN');

        // Find all kits containing this component.
        const affectedKits = await client.query(
            `SELECT kit_id
             FROM kit_components
             WHERE component_id = $1
             ORDER BY kit_id`,
            [componentId]
        );

        // Lock components in a consistent order.
        await client.query(
            `SELECT c.id
             FROM components c
             JOIN kit_components kc ON kc.component_id = c.id
             WHERE kc.kit_id = ANY($1::bigint[])
             ORDER BY c.id
             FOR UPDATE OF c`,
            [affectedKits.rows.map(row => row.kit_id)]
        );

        // Update the component, unless it is currently reserved or borrowed.
        const result = await client.query(
            `UPDATE components
             SET status = $1
             WHERE id = $2
             AND status NOT IN ('reserved', 'borrowed')
             RETURNING *`,
            [status, componentId]
        );

        if (result.rowCount === 0) {
            await client.query('ROLLBACK');

            return res.status(409).json({
                message: 'Component not found or cannot be updated while reserved or borrowed.'
            });
        }

        const promotedQueueEntries = [];

        // If the component becomes available, check affected kits.
        if (status === 'available') {
            for (const kit of affectedKits.rows) {
                const promoted = await promoteNextStudent(
                    client,
                    kit.kit_id
                );

                if (promoted) {
                    promotedQueueEntries.push(promoted);
                }
            }
        }

        await client.query('COMMIT');

        return res.status(200).json({
            message: 'Component status updated successfully.',
            component: result.rows[0],
            promoted_queue_entries: promotedQueueEntries
        });

    } catch (error) {
        await client.query('ROLLBACK');

        console.error('Component status update error:', error);

        return res.status(500).json({
            message: 'Server error while updating component status.'
        });

    } finally {
        client.release();
    }
});
// POST /api/admin/kits
// Create a new kit and assign its components
router.post('/kits', async (req, res) => {
    const client = await pool.connect();

    try {
        const { name, description, component_ids } = req.body;

        if (!name || !Array.isArray(component_ids) || component_ids.length === 0) {
            return res.status(400).json({
                error: 'MISSING_FIELDS',
                message: 'Kit name and at least one component ID are required.'
            });
        }

        const ids = component_ids.map(Number);

        if (
            ids.some(id => !Number.isInteger(id) || id <= 0) ||
            new Set(ids).size !== ids.length
        ) {
            return res.status(400).json({
                error: 'INVALID_COMPONENT_IDS',
                message: 'Component IDs must be valid and unique.'
            });
        }

        await client.query('BEGIN');

        // Lock components in a consistent order.
        const components = await client.query(
            `SELECT id, status
             FROM components
             WHERE id = ANY($1::bigint[])
             ORDER BY id
             FOR UPDATE`,
            [ids]
        );

        if (components.rowCount !== ids.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({
                error: 'COMPONENT_NOT_FOUND',
                message: 'One or more components do not exist.'
            });
        }

        const unavailable = components.rows.some(
            component => component.status !== 'available'
        );

        if (unavailable) {
            await client.query('ROLLBACK');
            return res.status(409).json({
                error: 'COMPONENTS_UNAVAILABLE',
                message: 'All components must be available to create this kit.'
            });
        }

        const kitResult = await client.query(
            `INSERT INTO project_kits (name, description)
             VALUES ($1, $2)
             RETURNING *`,
            [name.trim(), description || null]
        );

        const kit = kitResult.rows[0];

        for (const id of ids) {
            await client.query(
                `INSERT INTO kit_components (kit_id, component_id)
                 VALUES ($1, $2)`,
                [kit.id, id]
            );
        }

        await client.query('COMMIT');

        return res.status(201).json({
            message: 'Kit created successfully.',
            kit,
            component_ids: ids
        });

    } catch (error) {
        await client.query('ROLLBACK');

        console.error('Create kit error:', error);

        return res.status(500).json({
            error: 'SERVER_ERROR',
            message: 'Could not create kit.'
        });

    } finally {
        client.release();
    }
});


// GET /api/admin/kits
// View all kits and their components
router.get('/kits', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                pk.id AS kit_id,
                pk.name AS kit_name,
                pk.description,
                pk.is_active,
                pk.created_at,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', c.id,
                            'name', c.name,
                            'serial_number', c.serial_number,
                            'status', c.status
                        )
                    ) FILTER (WHERE c.id IS NOT NULL),
                    '[]'
                ) AS components
            FROM project_kits pk
            LEFT JOIN kit_components kc ON pk.id = kc.kit_id
            LEFT JOIN components c ON kc.component_id = c.id
            GROUP BY pk.id
            ORDER BY pk.id;
        `);

        return res.status(200).json({
            count: result.rows.length,
            kits: result.rows
        });

    } catch (error) {
        console.error('Get admin kits error:', error);

        return res.status(500).json({
            error: 'SERVER_ERROR',
            message: 'Could not fetch kits.'
        });
    }
});


// GET /api/admin/components/all
// Fetch all components for admin management
router.get('/components/all', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, name, serial_number, status
             FROM components
             ORDER BY name, id`
        );

        return res.status(200).json({
            count: result.rows.length,
            components: result.rows
        });

    } catch (error) {
        console.error('Get all components error:', error);

        return res.status(500).json({
            error: 'SERVER_ERROR',
            message: 'Could not fetch components.'
        });
    }
});


// GET /api/admin/components
// Fetch components available for kit creation
router.get('/components', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, name, serial_number, status
             FROM components
             WHERE status = 'available'
             ORDER BY name, id`
        );

        return res.status(200).json({
            count: result.rows.length,
            components: result.rows
        });

    } catch (error) {
        console.error('Get available components error:', error);

        return res.status(500).json({
            error: 'SERVER_ERROR',
            message: 'Could not fetch available components.'
        });
    }
});


// GET all reservations for admin
router.get('/reservations', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
          r.id AS reservation_id,
          r.student_id,
          s.name AS student_name,
          s.email AS student_email,
          r.kit_id,
          pk.name AS kit_name,
          r.status,
          r.reserved_at,
          r.due_at,
          COUNT(DISTINCT c.id)::int AS component_count,
          COALESCE(
            jsonb_agg(
              DISTINCT jsonb_build_object(
                'id', c.id,
                'name', c.name
              )
            ) FILTER (WHERE c.id IS NOT NULL),
            '[]'::jsonb
          ) AS components
       FROM reservations r
       JOIN students s ON s.id = r.student_id
       JOIN project_kits pk ON pk.id = r.kit_id
       LEFT JOIN kit_components kc ON kc.kit_id = r.kit_id
       LEFT JOIN components c ON c.id = kc.component_id
       GROUP BY
          r.id,
          r.student_id,
          s.name,
          s.email,
          r.kit_id,
          pk.name,
          r.status,
          r.reserved_at,
          r.due_at
       ORDER BY r.reserved_at DESC`
    );

    return res.status(200).json({
      count: result.rows.length,
      reservations: result.rows
    });

  } catch (error) {
    console.error('Fetch all reservations failed:', error.message);

    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Could not fetch reservations'
    });
  }
});


module.exports = router;
