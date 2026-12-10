
require('dotenv').config();
const bcrypt = require('bcryptjs');

const express = require('express');
const pool = require('./db');
const cors = require('cors');
const adminRoutes = require('./routes/adminRoutes');

const queueRoutes = require('./routes/queueRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const authRoutes = require('./routes/authRoutes');
const authenticateToken = require('./middleware/authMiddleware');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());
app.use('/api/auth', authRoutes);
app.use('/api/queue', queueRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reservations', reservationRoutes);

app.get('/api/auth/me', authenticateToken, (req, res) => {
    res.status(200).json({
        message: 'Authentication successful',
        student_id: req.user.studentId
    });
});

app.get('/api/components', async (req, res) => {
    try {
        const { status } = req.query;

        let query = `
            SELECT id, name, serial_number, status, created_at
            FROM components
        `;
        const values = [];

        if (status) {
            query += ' WHERE status = $1';
            values.push(status);
        }

        query += ' ORDER BY id';

        const result = await pool.query(query, values);

        res.json({
            count: result.rows.length,
            components: result.rows
        });
    } catch (error) {
        console.error('Failed to fetch components:', error.message);

        res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not retrieve components'
        });
    }
});

app.post('/api/components', async (req, res) => {
    try {
        const { name, serial_number } = req.body;

        if (!name || !serial_number) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Name and serial number are required'
            });
        }

        const result = await pool.query(
            `INSERT INTO components (name, serial_number)
             VALUES ($1, $2)
             RETURNING id, name, serial_number, status, created_at`,
            [name, serial_number]
        );

        res.status(201).json({
            message: 'Component created successfully',
            component: result.rows[0]
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                error: 'DUPLICATE_SERIAL_NUMBER',
                message: 'This serial number already exists'
            });
        }

        console.error('Failed to create component:', error.message);

        res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not create component'
        });
    }
});

// Basic health-check endpoint
app.get('/', (req, res) => {
    res.json({
        message: 'Welcome to CampusShare API!',
        status: 'Server is running'
    });
});

// Test the PostgreSQL connection
app.get('/api/health/db', async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT current_database() AS database, NOW() AS time'
        );

        res.json({
            status: 'connected',
            database: result.rows[0].database,
            serverTime: result.rows[0].time
        });
    } catch (error) {
        console.error('Database connection failed:', error.message);

        res.status(500).json({
            error: 'DATABASE_CONNECTION_FAILED',
            message: 'Could not connect to the database'
        });
    }
});

app.get('/api/kits', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                pk.id AS kit_id,
                pk.name AS kit_name,
                pk.description,
                c.id AS component_id,
                c.name AS component_name,
                c.serial_number,
                c.status,
                kc.quantity
            FROM project_kits pk
            LEFT JOIN kit_components kc ON kc.kit_id = pk.id
            LEFT JOIN components c ON c.id = kc.component_id
            ORDER BY pk.id, c.id
        `);

        res.json({
            count: result.rows.length,
            kits: result.rows
        });
    } catch (error) {
        console.error('Failed to fetch kits:', error.message);

        res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not retrieve project kits'
        });
    }
});

app.post('/api/kits', async (req, res) => {
    try {
        const { name, description } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Kit name is required'
            });
        }

        const result = await pool.query(
            `INSERT INTO project_kits (name, description)
             VALUES ($1, $2)
             RETURNING id, name, description, created_at`,
            [name.trim(), description || null]
        );

        res.status(201).json({
            message: 'Project kit created successfully',
            kit: result.rows[0]
        });
    } catch (error) {
        console.error('Failed to create kit:', error.message);

        res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not create project kit'
        });
    }
});

app.post('/api/kits/:kitId/components', async (req, res) => {
    try {
        const kitId = Number(req.params.kitId);
        const { component_id, quantity } = req.body;

        if (!Number.isSafeInteger(kitId) || kitId <= 0) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Invalid kit ID'
            });
        }

        if (!Number.isSafeInteger(component_id) || component_id <= 0) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'A valid component_id is required'
            });
        }

        const componentQuantity = quantity ?? 1;

        if (!Number.isSafeInteger(componentQuantity) || componentQuantity <= 0) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Quantity must be a positive integer'
            });
        }

        const result = await pool.query(
            `INSERT INTO kit_components (kit_id, component_id, quantity)
             VALUES ($1, $2, $3)
             RETURNING kit_id, component_id, quantity`,
            [kitId, component_id, componentQuantity]
        );

        res.status(201).json({
            message: 'Component linked to kit successfully',
            kitComponent: result.rows[0]
        });
    } catch (error) {
        if (error.code === '23503') {
            return res.status(404).json({
                error: 'NOT_FOUND',
                message: 'Kit or component does not exist'
            });
        }

        if (error.code === '23505') {
            return res.status(409).json({
                error: 'ALREADY_LINKED',
                message: 'This component is already linked to this kit'
            });
        }

        console.error('Failed to link component:', error.message);

        res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not link component to kit'
        });
    }
});


app.post('/api/students', async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Name, email, and password are required'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Password must be at least 8 characters'
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const result = await pool.query(
            `INSERT INTO students (name, email, password_hash)
             VALUES ($1, $2, $3)
             RETURNING id, name, email, created_at`,
            [name.trim(), email.trim().toLowerCase(), passwordHash]
        );

        res.status(201).json({
            message: 'Student registered successfully',
            student: result.rows[0]
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                error: 'EMAIL_ALREADY_EXISTS',
                message: 'A student with this email already exists'
            });
        }

        console.error('Student registration failed:', error.message);
        res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not register student'
        });
    }
});

app.listen(PORT, () => {
    console.log(`CampusShare API running at http://localhost:${PORT}`);
});
