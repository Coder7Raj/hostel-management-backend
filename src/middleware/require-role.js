export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.membership || !req.roles) {
      return res.status(500).json({
        success: false,
        message: "Workspace authorization middleware is missing.",
      });
    }

    const hasRole = allowedRoles.some((role) => req.roles.includes(role));

    if (!hasRole) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });
    }

    next();
  };
};
