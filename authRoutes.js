
const express = require('express');
const router = express.Router();
const pool = require('../db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

/* POST /api/auth/login */
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // 1. Validate the input
        if (
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Email and password are required'
            });
        }

        // 2. Find the user by email, including their role
        const result = await pool.query(
            `SELECT id, name, email, password_hash, role
             FROM students
             WHERE email = $1`,
            [email.trim()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'INVALID_CREDENTIALS',
                message: 'Invalid email or password'
            });
        }

        const student = result.rows[0];

        // 3. Verify the submitted password
        const passwordMatches = await bcrypt.compare(
            password,
            student.password_hash
        );

        if (!passwordMatches) {
            return res.status(401).json({
                error: 'INVALID_CREDENTIALS',
                message: 'Invalid email or password'
            });
        }

        // 4. Create a signed JWT containing ID and role
        const token = jwt.sign(
            {
                studentId: student.id,
                role: student.role
            },
            process.env.JWT_SECRET,
            { expiresIn: '2h' }
        );

        // 5. Return the token and safe user details
        return res.status(200).json({
            message: 'Login successful',
            token,
            student: {
                id: student.id,
                name: student.name,
                email: student.email,
                role: student.role
            }
        });

    } catch (error) {
        console.error('Login failed:', error.message);

        return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR',
            message: 'Could not log in'
        });
    }
});

module.exports = router;
