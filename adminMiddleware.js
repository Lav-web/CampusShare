
function authorizeAdmin(req, res, next) {
    // Check whether the logged-in user is an admin
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({
            error: 'ACCESS_DENIED',
            message: 'Access denied. Admin privileges required.'
        });
    }

    // User is an admin, so allow the request to continue
    next();
}

module.exports = authorizeAdmin;
