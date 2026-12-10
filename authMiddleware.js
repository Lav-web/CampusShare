
const jwt = require('jsonwebtoken');

function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;

    // Expect: Authorization: Bearer <token>
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            error: 'AUTHENTICATION_REQUIRED',
            message: 'Please log in to access this resource'
        });
    }

    const token = authHeader.slice(7);

    try {
        // Verify the JWT
        const payload = jwt.verify(token, process.env.JWT_SECRET);

        // Check that the token contains a valid user ID and role
        if (
            !payload.studentId ||
            !['student', 'admin'].includes(payload.role)
        ) {
            return res.status(401).json({
                error: 'INVALID_TOKEN',
                message: 'The authentication token is invalid'
            });
        }

        // Make user details available to protected routes
        req.user = {
            studentId: payload.studentId,
            role: payload.role
        };

        next();

    } catch (error) {
        return res.status(401).json({
            error: 'INVALID_TOKEN',
            message: 'The token is invalid or has expired'
        });
    }
}

module.exports = authenticateToken;
